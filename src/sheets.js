/* BlueMolDraft — spreadsheet files as tables of text (BD.sheets), for the tables of energy profiles: Excel workbooks
 * (.xlsx, .xlsm) and OpenDocument spreadsheets (.ods). The cells are read as BluePlot reads them (same author, MIT),
 * from ECMA-376 (SpreadsheetML) and ODF 1.2; numbers keep the digits the file stores.
 *   read(bytes, name)  → { sheets: [{ name, rows: [[cell text…]…] }] } (sheets without cells are left out)
 *   toText(rows)       → the rows as tab-separated lines (what BD.profiles.readTable reads)
 *   kind(name, bytes)  → 'xlsx' | 'ods' | 'xls' | 'text' */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};

  // ---------------------------------------------------------------- minimal XML
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const unxml = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] !== '#') return ENT[e] !== undefined ? ENT[e] : m;
    const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1);
    return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '\ufffd';
  });
  const attrs = s => { const o = {}, re = /([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g; let m; while ((m = re.exec(s))) o[m[1]] = unxml(m[3] !== undefined ? m[3] : m[4]); return o; };
  /** Walk an XML text: cb(type: 'open' | 'close' | 'text', name, attrs | text, selfClosing). */
  function xmlWalk(xml, cb) {
    const re = /<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][\s\S]*?>|([^<]+)/g;
    let m;
    while ((m = re.exec(xml))) {
      if (m[2]) { if (m[1]) cb('close', m[2]); else { cb('open', m[2], attrs(m[3] || ''), !!m[4]); if (m[4]) cb('close', m[2]); } }
      else if (m[5] !== undefined) cb('text', null, m[5]);
      else if (m[6] !== undefined) cb('text', null, unxml(m[6]));
    }
  }
  const letterIndex = s => { let n = 0; for (const ch of s) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
  const cellRef = r => { const m = /^([A-Z]+)(\d+)$/.exec(String(r || '').toUpperCase()); return m && m[1].length <= 3 ? [letterIndex(m[1]), +m[2] - 1] : null; };
  const MAX_CELLS = 2e6;

  // ---------------------------------------------------------------- Excel
  function readXlsx(bytes) {
    const z = BD.zip.readZip(bytes), wb = z.text('xl/workbook.xml');
    if (!wb) throw new Error('This ZIP file is not an Excel workbook (xl/workbook.xml is missing).');
    const rels = {}, list = [], strings = [];
    xmlWalk(z.text('xl/_rels/workbook.xml.rels') || '', (t, n, a) => { if (t === 'open' && /Relationship$/.test(n)) rels[a.Id] = a.Target; });
    xmlWalk(wb, (t, n, a) => {
      if (t === 'open' && /(^|:)sheet$/.test(n)) list.push({ name: a.name, target: rels[a['r:id']] || rels[Object.keys(a).filter(k => /:id$/.test(k)).map(k => a[k])[0]] });
    });
    const sst = z.text('xl/sharedStrings.xml');
    // shared strings, without the phonetic guides (<rPh>) of East Asian text
    if (sst) {
      let cur = null, inT = false, rph = 0;
      xmlWalk(sst, (t, n, x) => {
        if (t === 'open' && /(^|:)si$/.test(n)) cur = '';
        else if (t === 'close' && /(^|:)si$/.test(n)) { strings.push(cur); cur = null; }
        else if (/(^|:)rPh$/.test(n || '')) rph += t === 'open' ? 1 : t === 'close' ? -1 : 0;
        else if (t === 'open' && /(^|:)t$/.test(n)) inT = true;
        else if (t === 'close' && /(^|:)t$/.test(n)) inT = false;
        else if (t === 'text' && inT && !rph && cur !== null) cur += x;
      });
    }
    const sheets = [];
    for (const sh of list) {
      const part = sh.target ? (sh.target.startsWith('/') ? sh.target.slice(1) : 'xl/' + sh.target.replace(/^\.\//, '')) : null;
      const xml = part ? z.text(part) : null;
      if (!xml) continue;
      const rows = [];
      let cell = null, inV = false, inIs = false, val = '', row = -1, colAt = -1, count = 0;
      xmlWalk(xml, (t, n, a) => {
        // a cell's place: its r ("B3"), or after the cell before it when r is left out (the format allows it)
        if (t === 'open' && /(^|:)row$/.test(n)) { row = a.r && +a.r > 0 ? +a.r - 1 : row + 1; colAt = -1; }
        else if (t === 'open' && /(^|:)c$/.test(n)) { const ref = a.r ? cellRef(a.r) : [colAt + 1, Math.max(row, 0)]; if (ref) colAt = ref[0]; cell = { ref, t: a.t || 'n' }; val = ''; }
        else if (t === 'open' && /(^|:)v$/.test(n)) inV = true;
        else if (t === 'close' && /(^|:)v$/.test(n)) inV = false;
        else if (t === 'open' && /(^|:)is$/.test(n)) inIs = true;
        else if (t === 'close' && /(^|:)is$/.test(n)) inIs = false;
        else if (t === 'text' && (inV || inIs) && cell) val += a;
        else if (t === 'close' && /(^|:)c$/.test(n) && cell) {
          if (cell.ref) {
            const v = cell.t === 's' ? (strings[+val] === undefined ? '' : strings[+val]) : cell.t === 'e' ? '' : cell.t === 'b' ? (val === '1' ? 'TRUE' : 'FALSE') : val;
            const [ci, ri] = cell.ref;
            if (v !== '' && ci < 16384 && ri < 1048576 && count++ < MAX_CELLS) (rows[ri] = rows[ri] || [])[ci] = String(v);
          }
          cell = null;
        }
      });
      const filled = tidy(rows);
      if (filled.length) sheets.push({ name: sh.name || 'Sheet' + (sheets.length + 1), rows: filled });
    }
    return { sheets };
  }

  // ---------------------------------------------------------------- OpenDocument
  function readOds(bytes) {
    const z = BD.zip.readZip(bytes), xml = z.text('content.xml');
    if (!xml) throw new Error('This file is not an OpenDocument spreadsheet (content.xml is missing).');
    const sheets = [];
    let sheet = null, row = null, cell = null, rowRep = 1, inP = 0, text = '';
    const pushCell = () => {
      const v = /^(float|percentage|currency)$/.test(cell.type || '') && cell.value !== undefined ? cell.value : text;
      for (let k = 0; k < cell.rep; k++) row.push(v);
      cell = null;
    };
    xmlWalk(xml, (t, n, a, self) => {
      if (t === 'open' && n === 'table:table') sheet = { name: a['table:name'] || 'Sheet' + (sheets.length + 1), rows: [] };
      else if (t === 'close' && n === 'table:table') { if (sheet) { sheet.rows = tidy(sheet.rows); if (sheet.rows.length) sheets.push(sheet); } sheet = null; }
      else if (t === 'open' && n === 'table:table-row' && sheet) { row = []; rowRep = Math.min(+a['table:number-rows-repeated'] || 1, 1000); }
      else if (t === 'close' && n === 'table:table-row' && sheet && row) {
        // rows repeated to the bottom of the sheet are empty: kept once
        const filled = row.some(v => v !== '');
        for (let r = 0; r < (filled ? rowRep : 1) && sheet.rows.length < 100000; r++) sheet.rows.push(row.slice());
        row = null;
      } else if (t === 'open' && (n === 'table:table-cell' || n === 'table:covered-table-cell') && row) {
        cell = { rep: Math.min(+a['table:number-columns-repeated'] || 1, 1024), type: a['office:value-type'], value: a['office:value'] };
        text = '';
        if (self) pushCell();
      } else if (t === 'close' && (n === 'table:table-cell' || n === 'table:covered-table-cell') && cell) pushCell();
      else if (t === 'open' && n === 'text:p' && cell) { if (inP++ === 0 && text) text += ' '; }
      else if (t === 'close' && n === 'text:p') inP = Math.max(0, inP - 1);
      else if (t === 'open' && n === 'text:s' && cell && inP) text += ' '.repeat(Math.min(+a['text:c'] || 1, 100));
      else if (t === 'text' && inP && cell) text += a;
    });
    return { sheets };
  }

  /** Rows with the empty cells and rows at their ends taken away, every cell a string. */
  function tidy(rows) {
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] || [];
      const cells = Array.from({ length: r.length }, (_, k) => (r[k] === undefined || r[k] === null ? '' : String(r[k])));
      let n = cells.length;
      while (n && !cells[n - 1].trim()) n--;
      out.push(cells.slice(0, n));
    }
    while (out.length && !out[out.length - 1].length) out.pop();
    while (out.length && !out[0].length) out.shift();
    return out;
  }

  const isZip = b => b && b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;
  const isCfb = b => b && b.length > 8 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
  function kind(name, bytes) {
    const ext = (/\.([a-z0-9]+)$/i.exec(String(name || '')) || [])[1] || '';
    if (/^xls[xm]$/i.test(ext)) return 'xlsx';
    if (/^ods$/i.test(ext)) return 'ods';
    if (/^xls$/i.test(ext) || isCfb(bytes)) return 'xls';
    if (isZip(bytes)) {
      try { const z = BD.zip.readZip(bytes); return z.names.includes('content.xml') ? 'ods' : z.names.includes('xl/workbook.xml') ? 'xlsx' : 'zip'; } catch (e) { return 'zip'; }
    }
    return 'text';
  }
  function read(bytes, name) {
    const k = kind(name, bytes);
    if (k === 'xlsx') return readXlsx(bytes);
    if (k === 'ods') return readOds(bytes);
    if (k === 'xls') throw new Error('Old Excel workbooks (.xls) are not read: save the sheet as .xlsx, .ods or CSV.');
    if (k === 'zip') throw new Error('This ZIP file is not a spreadsheet (an .xlsx or .ods file).');
    throw new Error('Not a spreadsheet file: tables in text (.csv, .tsv, .txt) are read as text.');
  }
  /** Rows as tab-separated lines; tabs and line breaks inside a cell become spaces. */
  const toText = rows => rows.map(r => r.map(c => String(c === undefined || c === null ? '' : c).replace(/[\t\r\n]+/g, ' ').trim()).join('\t')).join('\n');

  BD.sheets = { read, readXlsx, readOds, toText, kind, xmlWalk };
})(typeof window !== 'undefined' ? window : globalThis);
