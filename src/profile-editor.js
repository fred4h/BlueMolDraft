/* BlueMolDraft — the table of an energy profile (BD.profileEditor): a grid with one row per point (Name, Energy, Type,
 * From, Path, Note, Line, Step), the settings of the profile and a preview drawn as the profile will print. Rows are
 * typed, pasted from a spreadsheet or opened from a file (.csv, .tsv, .txt, .xlsx, .ods). The rules of the table are
 * those of BD.profiles.graphFromTable (docs/energy-profiles.md); this module only edits the table.
 *   open({styleId, profile, file}) → Promise of {text, input, settings, paths, relayout, warnings} | 'delete' | null
 *     (profile: the profile whose table is edited, none for a new profile; file: {name, bytes} of a table to start with)
 *   serialize(rows), rowsFromText(text), cellsFromPaste(text, firstKey), toRows(message): the grid without a page */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};
  const KEYS = ['name', 'energy', 'type', 'from', 'path', 'note', 'line', 'step'];
  const MORE = ['note', 'line', 'step'];
  const TITLES = { name: 'Name', energy: 'Energy', type: 'Type', from: 'From', path: 'Path', note: 'Note', line: 'Line', step: 'Step' };
  const TIPS = {
    name: 'The name of the point (bold under a level, over a top). The same name in another row is the same point: that is how branches join.',
    energy: 'Its energy. A name used again needs no energy.',
    type: 'TS for a transition state, min for a minimum; empty: names starting with TS are transition states.',
    from: 'The points it comes from, by name (several: a merge), or start. Empty: the row above.',
    path: 'The pathway of the point and of the lines into it (its colour and legend entry). Empty: the pathway it comes from.',
    note: 'A second line under the name (conditions, a short description).',
    line: 'How the lines into this point are drawn: curve, smooth, dashed or solid. Empty: automatic.',
    step: 'The column of the point along the reaction coordinate (1, 2, 3…). Empty: one after the points it comes from.'
  };
  const HEADER = KEYS.map(k => TITLES[k]).join('\t');
  const blank = () => ({ name: '', energy: '', type: '', from: '', path: '', note: '', line: '', step: '' });
  const clean = v => String(v === undefined || v === null ? '' : v).replace(/[\t\r\n]+/g, ' ').trim();
  const isBlank = r => KEYS.every(k => !clean(r[k]));

  /** The grid as the text of a table: a header, then one line per row (an empty row stays an empty line, so line n + 1
   *  of the text is row n of the grid). */
  function serialize(rows) {
    return [HEADER].concat(rows.map(r => (isBlank(r) ? '' : KEYS.map(k => clean(r[k])).join('\t')))).join('\n');
  }
  /** A table's text (typed, pasted or read from a file, with or without a header) as rows of the grid. */
  function rowsFromText(text) {
    return BD.profiles.readTable(text).rows.map(r => ({ name: r.name, energy: r.energy, type: r.type, from: r.from, path: r.path, note: r.note, line: r.lineStyle, step: r.step }));
  }
  /** Pasted text → {header: [keys] | null, cells: [[…]]}: tab-separated (from a spreadsheet), else one cell per line;
   *  pasted into the Name column, lines are read as a table would be (semicolons, commas, "name energy TS"). */
  function cellsFromPaste(text, firstKey) {
    const lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
    const tabs = lines.some(l => l.includes('\t'));
    // a table aligned with spaces under its header (copied from a text file or from documentation)
    const al = !tabs && BD.profiles.alignedHeader(lines[0].replace(/\s+$/, ''));
    if (al) return { header: al.header, cells: lines.slice(1).filter(l => l.trim() && !/^\s*#/.test(l)).map(l => BD.profiles.alignedCells(l, al.at)) };
    const cells = lines.map(l => {
      if (tabs) return l.split('\t').map(c => c.trim().replace(/^"(.*)"$/, '$1'));
      if (firstKey !== 'name') return [l.trim()];
      return BD.profiles.splitLine(l).cells;
    });
    let header = null;
    if (cells.length) {
      const keys = cells[0].map(c => BD.profiles.headerKey(c));
      if (keys.includes('name') && keys.includes('energy')) { header = keys; cells.shift(); }
    }
    return { header, cells };
  }
  /** A message about a line of the table, about a row of the grid instead (the grid's text has a header line). */
  const toRows = msg => msg.replace(/\bline (\d+)/g, (m, n) => 'row ' + (n - 1));
  const rowsIn = msg => [...msg.matchAll(/\brow (\d+)/g)].map(m => +m[1] - 1);
  /** References to rows (#3) follow their rows when rows are inserted, deleted or moved. */
  function renumber(before, after) {
    const index = list => { const m = new Map(); let n = 0; for (const r of list) if (!isBlank(r)) m.set(r, ++n); return m; };
    const a = index(before), b = index(after), byOld = new Map([...a].map(([r, n]) => [n, r]));
    for (const r of after) r.from = String(r.from || '').replace(/#(\d+)/g, (m, n) => { const row = byOld.get(+n); return row && b.has(row) ? '#' + b.get(row) : m; });
  }

  if (typeof document === 'undefined') { BD.profileEditor = { serialize, rowsFromText, cellsFromPaste, toRows, renumber }; return; }
  const el = (...a) => BD.ui.el(...a);
  const num = v => { const x = parseFloat(String(v).replace(/\u2212/g, '-').replace(',', '.')); return isFinite(x) ? x : null; };
  const EXAMPLE = [['R', '0.0'], ['TS1', '18.2'], ['INT1', '4.5'], ['TS2', '21.0'], ['P', '−6.3']];
  const ENERGIES = [['relative', 'Relative, as typed'], ['kcal', 'Absolute in hartree → kcal mol⁻¹'], ['kj', 'Absolute in hartree → kJ mol⁻¹'], ['ev', 'Absolute in hartree → eV']];

  function open(o) {
    o = o || {};
    const PR = BD.profiles, styleId = o.styleId || 'acs-1996', S = BD.styles.get(styleId), ptPer = S.ptPerUnit || 0.36;
    const editing = !!o.profile, base = o.profile || PR.create(0, 0);
    let rows = editing ? rowsFromText(PR.tableOf(base)) : [];
    rows.push(blank());
    if (!editing) while (rows.length < 8) rows.push(blank());
    let cur = 0, timer = null, last = null, pathKeys = '';
    const paths = JSON.parse(JSON.stringify(base.paths || {}));

    // ---------------------------------------------------------------- the grid
    const more = el('input', { type: 'checkbox', checked: rows.some(r => MORE.some(k => clean(r[k]))) });
    const head = el('tr');
    const tbody = el('tbody');
    const table = el('table.pe-grid', el('thead', head), tbody);
    const shown = () => KEYS.filter(k => more.checked || !MORE.includes(k));
    function renderHead() {
      head.replaceChildren(el('th.pe-n', '#'), ...shown().map(k => el('th', { title: TIPS[k] }, TITLES[k] + (k === 'energy' && energies.value !== 'relative' ? ' (Eh)' : ''))));
    }
    function rowEl(r, i) {
      const empty = rows.every(isBlank);
      return el('tr', { 'data-i': i, class: i === cur ? 'cur' : null }, el('td.pe-n', String(i + 1)),
        ...shown().map(k => el('td', el('input', { 'data-k': k, value: r[k] || '', spellcheck: false, autocomplete: 'off', title: TIPS[k],
          placeholder: !editing && empty && EXAMPLE[i] ? (k === 'name' ? EXAMPLE[i][0] : k === 'energy' ? EXAMPLE[i][1] : '') : '',
          inputmode: k === 'energy' || k === 'step' ? 'decimal' : null }))));
    }
    function renderGrid(focus) {
      renderHead();
      tbody.replaceChildren(...rows.map(rowEl));
      if (focus) focusCell(focus[0], focus[1]);
    }
    function focusCell(i, k) {
      const tr = tbody.children[Math.max(0, Math.min(rows.length - 1, i))];
      const inp = tr && (tr.querySelector(`input[data-k="${k}"]`) || tr.querySelector('input'));
      if (inp) { inp.focus(); inp.select(); }
    }
    const rowIndex = t => { const tr = t && t.closest ? t.closest('tr') : null; return tr && tr.dataset.i !== undefined ? +tr.dataset.i : -1; };
    function setCur(i) {
      if (i === cur || i < 0) return;
      const old = tbody.children[cur];
      if (old) old.classList.remove('cur');
      cur = i;
      if (tbody.children[cur]) tbody.children[cur].classList.add('cur');
      schedule(60);
    }
    /** One empty row always waits at the end. */
    function keepBlankEnd() {
      if (!isBlank(rows[rows.length - 1])) { rows.push(blank()); tbody.appendChild(rowEl(rows[rows.length - 1], rows.length - 1)); }
    }
    /** A change of the rows' order or number: references to rows (#n) follow their rows (not for rows pasted or
     *  opened, whose references are their own), the grid is drawn again. */
    function restructure(fn, focusRow, focusKey, ownRefs) {
      const before = rows.slice();
      fn();
      if (!rows.length) rows.push(blank());
      if (!ownRefs) renumber(before, rows);
      cur = Math.max(0, Math.min(rows.length - 1, focusRow));
      if (!isBlank(rows[rows.length - 1])) rows.push(blank());
      renderGrid([cur, focusKey || 'name']);
      schedule(0);
    }
    tbody.addEventListener('input', e => {
      const i = rowIndex(e.target), k = e.target.dataset.k;
      if (i < 0 || !k) return;
      rows[i][k] = e.target.value;
      // the example in grey goes once something is typed
      if (!editing) for (const x of tbody.querySelectorAll('input[placeholder]')) if (x.placeholder) x.placeholder = '';
      keepBlankEnd();
      schedule();
    });
    tbody.addEventListener('focusin', e => setCur(rowIndex(e.target)));
    tbody.addEventListener('keydown', e => {
      const i = rowIndex(e.target), k = e.target.dataset.k;
      if (i < 0 || !k) return;
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) return;   // the dialog's OK
      if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        // Enter goes down a row (as in a spreadsheet; Shift+Enter up), and never closes the dialog
        e.preventDefault(); e.stopPropagation();
        const up = e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey);
        if (!up && i === rows.length - 1) { rows.push(blank()); tbody.appendChild(rowEl(rows[rows.length - 1], rows.length - 1)); }
        focusCell(up ? i - 1 : i + 1, k);
      }
    });
    tbody.addEventListener('paste', e => {
      const text = e.clipboardData && e.clipboardData.getData('text/plain');
      if (!text || !/[\t\n]/.test(text.replace(/\s+$/, ''))) return;   // one cell: pasted as usual
      e.preventDefault();
      pasteAt(rowIndex(e.target), e.target.dataset.k, text);
    });
    /** Cells pasted from a spreadsheet or a text: from this cell to the right and down; a header row puts each column
     *  where its title says. */
    function pasteAt(i, k, text) {
      const { header, cells } = cellsFromPaste(text, k);
      if (header && header.some(h => MORE.includes(h))) more.checked = true;
      const cols = shown(), start = Math.max(0, cols.indexOf(k));
      restructure(() => {
        cells.forEach((line, n) => {
          while (rows.length <= i + n) rows.push(blank());
          const r = rows[i + n];
          line.forEach((c, j) => {
            const key = header ? header[j] : cols[start + j];
            if (key && KEYS.includes(key)) r[key] = c;
          });
        });
      }, i + cells.length - 1, k, true);
    }

    // ---------------------------------------------------------------- the tools above the grid
    const fileIn = el('input', { type: 'file', accept: '.csv,.tsv,.txt,.dat,.xlsx,.xlsm,.ods,text/csv,text/plain', style: { display: 'none' } });
    fileIn.addEventListener('change', async () => {
      const f = fileIn.files && fileIn.files[0];
      fileIn.value = '';
      if (f) await loadFile(f.name, new Uint8Array(await f.arrayBuffer()));
    });
    /** The system's Open dialog in the desktop app, the browser's file chooser elsewhere. */
    async function pickFile() {
      if (BD.native && BD.native.openDialog) {
        try {
          const list = await BD.native.openDialog({ multiple: false });
          if (list && list[0]) await loadFile(list[0].name, await list[0].read());
        } catch (err) { info = { error: String((err && err.message) || err) }; showMessages(last); }
        return;
      }
      fileIn.click();
    }
    /** A table from a file: text tables as typed ones, spreadsheets from their first sheet with cells. */
    async function loadFile(name, bytes) {
      let text, note = '';
      try {
        if (BD.sheets.kind(name, bytes) === 'text') text = new TextDecoder('utf-8').decode(bytes).replace(/^\ufeff/, '');
        else {
          const wb = BD.sheets.read(bytes, name);
          if (!wb.sheets.length) throw new Error('The spreadsheet has no cells with values.');
          text = BD.sheets.toText(wb.sheets[0].rows);
          if (wb.sheets.length > 1) note = `Read the first sheet with values, “${wb.sheets[0].name}” (the file has ${wb.sheets.length}).`;
        }
      } catch (err) { info = { error: `${name}: ${err.message || err}` }; showMessages(last); return; }
      const got = rowsFromText(text);
      if (!got.length) { info = { error: `${name}: no rows with values.` }; showMessages(last); return; }
      if (got.some(r => MORE.some(k => clean(r[k])))) more.checked = true;
      info = { note: `Opened ${name}: ${got.length} row${got.length > 1 ? 's' : ''}.` + (note ? ' ' + note : '') };
      restructure(() => { rows = got; }, 0, 'name', true);
    }
    let info = null;   // a message from the last action (a file opened, the table copied)
    const btn = (label, title, fn) => el('button.btn.sm', { type: 'button', title, onclick: fn }, label);
    const tools = el('div.pe-tools',
      btn('Insert row', 'A new row under the current one', () => restructure(() => rows.splice(cur + 1, 0, blank()), cur + 1, 'name')),
      btn('Delete row', 'Delete the current row', () => restructure(() => rows.splice(cur, 1), cur, 'name')),
      btn('Move up', 'Move the current row up', () => { if (cur > 0) restructure(() => { const r = rows.splice(cur, 1)[0]; rows.splice(cur - 1, 0, r); }, cur - 1); }),
      btn('Move down', 'Move the current row down', () => { if (cur < rows.length - 1) restructure(() => { const r = rows.splice(cur, 1)[0]; rows.splice(cur + 1, 0, r); }, cur + 1); }),
      el('span.pe-gap'),
      btn('Open a table…', 'A table from a file: CSV, TSV or text, Excel (.xlsx) or OpenDocument (.ods)', () => pickFile()),
      btn('Copy table', 'Copy the table (tab-separated, for a spreadsheet or a text file)', () => copyTable()),
      el('label.dlg-check.pe-more', { title: 'Note, Line and Step' }, more, ' More columns'), fileIn);
    more.addEventListener('change', () => renderGrid([cur, 'name']));
    async function copyTable() {
      const used = KEYS.filter(k => ['name', 'energy', 'type', 'from'].includes(k) || rows.some(r => clean(r[k])));
      const text = [used.map(k => TITLES[k]).join('\t')].concat(rows.filter(r => !isBlank(r)).map(r => used.map(k => clean(r[k])).join('\t'))).join('\n') + '\n';
      let ok = false;
      try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); ok = true; } } catch (err) { ok = false; }
      if (!ok) {
        const ta = el('textarea', { style: { position: 'fixed', left: '-9999px' } });
        ta.value = text; dlgBody.appendChild(ta); ta.select();
        try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
        ta.remove();
      }
      info = ok ? { note: 'Table copied: paste it into a spreadsheet or a text file.' } : { error: 'The table could not be copied here.' };
      showMessages(last);
    }

    // ---------------------------------------------------------------- settings
    const inp = (value, attrs) => el('input.inp', Object.assign({ type: 'text', value: value === null || value === undefined ? '' : String(value), spellcheck: false, autocomplete: 'off' }, attrs || {}));
    const energies = el('select.inp', ENERGIES.map(([v, l]) => el('option', { value: v }, l)));
    const reference = el('select.inp');
    const f = {
      quantity: inp(base.quantity, { placeholder: 'ΔG, ΔG_{sol}, ΔE, E_{rel}' }),
      unit: inp(base.unit, { placeholder: 'kcal mol^{−1}' }),
      xLabel: inp(base.xLabel, { placeholder: 'Reaction coordinate (or empty)' }),
      decimals: inp(base.decimals, { inputmode: 'numeric' }),
      scale: inp(+(base.scale * ptPer).toFixed(3), { inputmode: 'decimal' }),
      step: inp(+(PR.stepOf(base) * ptPer).toFixed(2), { inputmode: 'decimal' }),
      level: inp(+(PR.levelWidth(base) * ptPer).toFixed(2), { inputmode: 'decimal' }),
      axes: el('input', { type: 'checkbox', checked: base.axes !== false }),
      legend: el('input', { type: 'checkbox', checked: base.legend !== false })
    };
    const relayout = editing ? el('input', { type: 'checkbox' }) : null;
    // a unit as plain text, with superscripts and subscripts as such characters where there are some (kcal mol⁻¹)
    const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '-': '⁻', '−': '⁻', '+': '⁺' };
    const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉' };
    const pretty = t => String(t || '').replace(/\^\{([^}]*)\}/g, (m, x) => ([...x].every(c => SUP[c]) ? [...x].map(c => SUP[c]).join('') : x))
      .replace(/_\{([^}]*)\}/g, (m, x) => ([...x].every(c => SUB[c]) ? [...x].map(c => SUB[c]).join('') : x)).replace(/\\(bf|it)\{([^}]*)\}/g, '$2');
    const unitWord = () => pretty(f.unit.value) || 'unit';
    const scaleLabel = el('span', 'Height of 1 ' + unitWord() + ' (pt)');
    energies.addEventListener('change', () => {
      // the unit follows the conversion when it was one of the usual ones
      const std = Object.values(PR.UNIT_LABEL);
      if (energies.value !== 'relative' && (!f.unit.value.trim() || std.includes(f.unit.value.trim()))) f.unit.value = PR.UNIT_LABEL[energies.value];
      reference.disabled = energies.value === 'relative';
      renderHead(); scaleLabel.textContent = 'Height of 1 ' + unitWord() + ' (pt)';
      schedule(0);
    });
    reference.disabled = true;
    f.unit.addEventListener('input', () => { scaleLabel.textContent = 'Height of 1 ' + unitWord() + ' (pt)'; });
    const pair = (label, field, tip) => [el('label.dlg-label', { title: tip || '' }, label), field];
    const settings = el('div.pe-settings',
      el('div.dlg-grid.pe-cols',
        ...pair('Energies', energies, 'Energies as typed, or absolute energies in hartree (from a calculation) made relative to one point'),
        ...pair('Relative to', reference, 'The point whose energy is zero (energies in hartree)'),
        ...pair('Axis title', f.quantity), ...pair('Unit', f.unit),
        ...pair('Horizontal axis', f.xLabel), ...pair('Decimals', f.decimals),
        ...pair(scaleLabel, f.scale, 'How tall one energy unit is drawn'), ...pair('Step between columns (pt)', f.step, 'The distance between two columns of points'),
        ...pair('Width of a level (pt)', f.level), el('span'), el('span'),
        el('label.dlg-check', f.axes, ' Axes'), el('label.dlg-check', { title: 'One entry per named pathway, when there are two pathways or more' }, f.legend, ' Legend of the pathways')),
      el('div.pe-paths-wrap', el('span.dlg-label', 'Colours of the pathways'), el('div.pe-paths')),
      relayout ? el('label.dlg-check', { title: 'Points moved by hand go back to their columns, texts to their places' }, relayout, ' Lay out again from the table (forget the moves made by hand)') : null);
    for (const x of [f.quantity, f.unit, f.xLabel, f.decimals, f.scale, f.step, f.level]) x.addEventListener('input', () => schedule());
    for (const x of [f.axes, f.legend, reference, relayout].filter(Boolean)) x.addEventListener('change', () => schedule(0));
    function readSettings() {
      const out = { quantity: f.quantity.value.trim(), unit: f.unit.value.trim(), xLabel: f.xLabel.value.trim(), axes: f.axes.checked, legend: f.legend.checked };
      const d = num(f.decimals.value), s = num(f.scale.value), st = num(f.step.value), w = num(f.level.value);
      if (d !== null) out.decimals = Math.max(0, Math.min(4, Math.round(d)));
      if (s !== null && s > 0) out.scale = s / ptPer;
      if (st !== null && st > 0) out.step = st / ptPer;
      if (w !== null && w > 0) out.levelWidth = w / ptPer;
      return out;
    }
    const inputOpts = () => (energies.value === 'relative' ? {} : { energies: 'absolute', unit: energies.value, reference: reference.value || undefined });
    function updateReferences() {
      const names = [...new Set(rows.map(r => clean(r.name)).filter(n => n && !/^#/.test(n)))];
      const key = names.join('\u0001');
      if (reference.dataset.key === key) return;
      const keep = reference.value;
      reference.replaceChildren(el('option', { value: '' }, 'The first row'), ...names.map(n => el('option', { value: n }, n)));
      reference.value = names.includes(keep) ? keep : '';
      reference.dataset.key = key;
    }
    /** One colour per pathway: the chosen one, or the automatic one (the profile's ink for the first pathway). */
    function updatePaths(prof) {
      const list = PR.pathsOf(prof), key = list.join('\u0001') + '|' + JSON.stringify(paths);
      if (key === pathKeys) return;
      pathKeys = key;
      const box = settings.querySelector('.pe-paths');
      box.replaceChildren(...list.map(name => {
        const auto = !(paths[name] && paths[name].color);
        const c = el('input', { type: 'color', value: PR.pathColor(prof, name) || prof.color || S.ink || '#000000', title: 'The colour of this pathway' });
        c.addEventListener('input', () => { paths[name] = { color: c.value }; schedule(0); });
        const reset = el('button.btn.sm.pe-auto', { type: 'button', title: 'The automatic colour', disabled: auto, onclick: () => { delete paths[name]; schedule(0); } }, 'auto');
        return el('span.pe-path', c, el('span', name || (list.length > 1 ? 'main' : 'all points')), reset);
      }));
    }

    // ---------------------------------------------------------------- preview and messages
    const img = el('img.pe-img', { alt: 'Preview of the energy profile' });
    const msgs = el('div.pe-msgs', { role: 'status' });
    const previewBox = el('div.pe-preview', img, el('p.dlg-note.pe-cap', 'Preview, as it will print. The ring marks the point of the current row.'));
    function compute() {
      const text = serialize(rows), input = inputOpts(), settingsNow = readSettings();
      let prof = null, res;
      if (editing && !(relayout && relayout.checked)) {
        prof = PR.normalize(JSON.parse(JSON.stringify(base)));
        res = PR.applyTable(prof, text, { input, settings: settingsNow });
      } else {
        res = PR.fromTable(text, base.x || 0, base.y || 0, { input, settings: settingsNow });
        prof = res.profile;
      }
      if (prof) prof.paths = JSON.parse(JSON.stringify(paths));
      return { text, input, settings: settingsNow, errors: res.errors.map(toRows), warnings: res.warnings.map(toRows), profile: res.errors.length ? null : prof, lineIds: res.lineIds || {} };
    }
    function showMessages(r) {
      const items = [];
      const empty = rows.every(isBlank);
      if (info && info.error) items.push(el('p.pe-err', info.error));
      if (info && info.note) items.push(el('p.pe-note', info.note));
      if (r && !empty) {
        for (const m of r.errors) items.push(el('p.pe-err', m));
        for (const m of r.warnings) items.push(el('p.pe-warn', m));
        if (r.profile && energies.value === 'relative' && r.profile.points.length > 1 && r.profile.points.every(q => Math.abs(q.e) > 50)) {
          items.push(el('p.pe-note', 'These energies look like absolute energies in hartree: choose “Absolute in hartree” under Energies to make them relative.'));
        }
      }
      if (empty) items.push(el('p.pe-note', 'One row per point: its name and its energy, from left to right. Paste a table from a spreadsheet into the first cell, or open one from a file.'));
      msgs.replaceChildren(...items);
      // the rows with mistakes
      const bad = new Set(), warn = new Set();
      if (r && !empty) { r.errors.forEach(m => rowsIn(m).forEach(i => bad.add(i))); r.warnings.forEach(m => rowsIn(m).forEach(i => warn.add(i))); }
      [...tbody.children].forEach((tr, i) => { tr.classList.toggle('bad', bad.has(i)); tr.classList.toggle('warn', !bad.has(i) && warn.has(i)); });
    }
    function preview() {
      timer = null;
      updateReferences();
      const r = compute();
      last = r;
      showMessages(r);
      if (r.profile && r.profile.points.length) {
        const pointId = r.lineIds[cur + 2] || null;
        const doc = { styleId, molecules: [], arrows: [], curvedArrows: [], annotations: [], shapes: [], profiles: [r.profile] };
        const svg = BD.render.exportSVG(doc, { margin: 8, editor: { profile: { id: r.profile.id, pointId } } });
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        img.classList.remove('stale');
        updatePaths(r.profile);
      } else img.classList.add('stale');
    }
    function schedule(ms) {
      if (timer) clearTimeout(timer);
      timer = setTimeout(preview, ms === undefined ? 140 : ms);
    }

    // ---------------------------------------------------------------- the dialog
    const gridWrap = el('div.pe-grid-wrap', table);
    const dlgBody = el('div.pe', el('div.pe-main', el('div.pe-left', tools, gridWrap, msgs), previewBox), settings);
    renderGrid();
    preview();
    if (o.file && o.file.bytes) loadFile(o.file.name || 'table', o.file.bytes);
    const ok = () => {
      if (timer) { clearTimeout(timer); preview(); }
      const r = last || compute();
      if (rows.every(isBlank)) { info = { error: 'The table is empty: one row per point, its name and its energy.' }; showMessages(r); return BD.ui.KEEP_OPEN; }
      if (r.errors.length || !r.profile) {
        msgs.classList.remove('flash'); void msgs.offsetWidth; msgs.classList.add('flash');
        return BD.ui.KEEP_OPEN;
      }
      return { text: r.text, input: r.input, settings: r.settings, paths: JSON.parse(JSON.stringify(paths)), relayout: !!(relayout && relayout.checked), warnings: r.warnings };
    };
    const buttons = (editing ? [{ label: 'Delete profile', value: 'delete', danger: true }] : []).concat([{ label: 'Cancel', value: null }, { label: editing ? 'OK' : 'Create', primary: true, value: ok }]);
    return BD.ui.dialog({ title: editing ? 'Energy profile' : 'New energy profile', body: dlgBody, wide: 'x', className: 'pe-dlg', focus: '.pe-grid input', buttons });
  }

  BD.profileEditor = { open, serialize, rowsFromText, cellsFromPaste, toRows, renumber };
})(typeof window !== 'undefined' ? window : globalThis);
