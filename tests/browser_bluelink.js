/* The Blue link in BlueMolDraft (Chromium, Playwright): links from BlueMolecule open as drawings (from their SMILES),
 * "Open in BlueMolecule (3D)" and "→ BlueMolPlot" send what they should. In a browser the links are downloaded,
 * which is what the desktop app hands over to the other app.
 *   node tests/browser_bluelink.js        (serves src/ on a local port; PAGE=file:///…/dist/BlueMolDraft.html for the built file) */
'use strict';
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
let passed = 0, failed = 0;
const fails = [];
const check = (name, ok, detail) => { if (ok) passed++; else { failed++; fails.push(name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 300) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function serve(dir) {
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      const rel = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '') || 'index.html';
      const full = path.resolve(dir, rel);
      if (!full.startsWith(path.resolve(dir)) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
      fs.createReadStream(full).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

(async () => {
  let srv = null, url = process.env.PAGE;
  if (!url) { srv = await serve(path.join(ROOT, 'src')); url = `http://127.0.0.1:${srv.address().port}/index.html`; }
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {});
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push('console: ' + m.text()); });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const menu = async (dd, id) => { await page.click(`[data-dd="${dd}"]`); await page.click('#' + id); };
  const download = async fn => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), fn()]); const p = await dl.path(); return { name: dl.suggestedFilename(), text: fs.readFileSync(p, 'utf8') }; };
  try {
    await page.goto(url);
    await page.waitForFunction(() => window.BD && BD.app && BD.app.activeDoc() && window.BlueLink && document.querySelector('#bd-svg line'), null, { timeout: 30000 });

    // ------------------------------------------------------------ links received from BlueMolecule
    const water3d = 'water\n  BlueMolecule\n\n  3  2  0  0  0  0  0  0  0  0999 V2000\n    0.0000    0.0000    0.1173 O   0  0\n    0.0000    0.7572   -0.4692 H   0  0\n    0.0000   -0.7572   -0.4692 H   0  0\n  1  2  1  0\n  1  3  1  0\nM  END\n';
    const link = { format: 'blue-link', version: 1, from: { app: 'BlueMolecule', version: '2.8.0' }, to: 'bluemoldraft', title: 'two',
      items: [{ type: 'molecule', name: 'phenol', smiles: 'Oc1ccccc1' }, { type: 'molecule', name: 'water', smiles: 'O', format: 'mol', data: water3d }, { type: 'table', name: 't', columns: [{ name: 'a', values: [1] }] }] };
    const n0 = await ev(() => BD.app.state.docs.length);
    let r = await ev(l => { const d = BD.app.importAnyText(JSON.stringify(l), 'two.bdraftlink'); return { n: BD.app.state.docs.length, title: d.title, toast: document.getElementById('toast').textContent }; }, link);
    check('each molecule of a link becomes a drawing', r.n === n0 + 2, r);
    r = await ev(() => BD.app.state.docs.slice(-2).map(d => ({ t: d.title, heavy: d.molecules[0].atoms.filter(a => a.el !== 'H').length, xs: d.molecules[0].atoms.map(a => Math.round(a.x)) })));
    check('drawn from their SMILES (laid out in 2D, not a flat view of the 3D structure)', r[0].t === 'phenol' && r[0].heavy === 7 && r[1].t === 'water' && r[1].heavy === 1, r);
    check('the toast says where they came from, and that the table is for BlueMolPlot', /2 structures from BlueMolecule/.test(await page.textContent('#toast')) && /for BlueMolPlot/.test(await page.textContent('#toast')), await page.textContent('#toast'));
    r = await ev(() => { try { BD.app.importAnyText(JSON.stringify({ format: 'blue-link', version: 1, items: [{ type: 'table', name: 't', columns: [{ name: 'a', values: [1] }] }] }), 'x.bdraftlink'); return 'opened'; } catch (e) { return e.message; } });
    check('a link with tables only is refused with a reason', /nothing here for BlueMolDraft/.test(r), r);
    r = await ev(() => { try { BD.app.importAnyText('{"format":"blue-link","version":3,"items":[{"type":"molecule","smiles":"C"}]}', 'n.bdraftlink'); return 'opened'; } catch (e) { return e.message; } });
    check('a link from a newer app asks for an update', /newer app/.test(r), r);

    // ------------------------------------------------------------ Open in BlueMolecule (3D)
    await ev(() => BD.app.importAnyText('c1ccc(cc1)C(=O)O benzoic_acid', 'benzoic.smi'));
    await sleep(200);
    let f = await download(() => menu('dd-file', 'act-send-bluemolecule'));
    let L = await ev(t => BlueLink.parse(t), f.text);
    check('Open in BlueMolecule saves a .bmollink in a browser', /\.bmollink$/.test(f.name) && L.to === 'bluemolecule' && L.from.app === 'BlueMolDraft', f.name);
    check('with the SMILES and a molfile of the drawing', L.items.length === 1 && /c1ccccc1/.test(L.items[0].smiles) && /=O/.test(L.items[0].smiles) && L.items[0].format === 'mol' && /M {2}END/.test(L.items[0].data), L.items[0].smiles);

    // ------------------------------------------------------------ → BlueMolPlot
    // the spectra follow the drawing by themselves (Auto); Simulate Now shows only when they are out of date
    if (await page.isVisible('#btn-sim-spectra-head')) await page.click('#btn-sim-spectra-head');
    await page.waitForFunction(() => BD.app.state.nmr && BD.app.state.nmr.proton.length > 0 && BD.app.state.spectraState !== 'stale', null, { timeout: 15000 });
    f = await download(() => page.click('#act-send-spectrum'));
    L = await ev(t => BlueLink.parse(t), f.text);
    const t = L.items[0];
    check('the ¹H spectrum goes to BlueMolPlot', /\.bplotlink$/.test(f.name) && L.to === 'bluemolplot' && t.type === 'table' && /¹H NMR/.test(t.name), f.name);
    check('curve, signals with integrations and their assignments', t.columns.length === 5 && t.columns[0].units === 'ppm' && t.columns[0].values.length > 100 && t.columns[3].values.every(v => v >= 1) && t.columns[4].role === 'label',
      t.columns.map(c => [c.name, c.units, c.role, c.values.length]));
    check('its graph: a line and sticks on a second axis, ppm from high to low', t.graph.series.map(s => s.type).join() === 'line,stem' && t.graph.series[1].axis === 'y2' && t.graph.x.reverse === true && /ppm/.test(t.graph.x.title), t.graph);
    await page.click('#spec-ms');
    await page.waitForFunction(() => (BD.app.state.isoPattern || []).length > 0, null, { timeout: 15000 });
    f = await download(() => page.click('#act-send-spectrum'));
    L = await ev(t => BlueLink.parse(t), f.text);
    check('the isotope pattern goes as sticks of m/z', L.items[0].columns[0].name === 'm/z' && L.items[0].graph.series[0].type === 'stem' && L.items[0].columns[0].values[0] > 122 && L.items[0].columns[0].values[0] < 124.1, L.items[0].columns[0].values.slice(0, 3));
    check('no errors in the page', errors.length === 0, errors.slice(0, 5));
  } finally {
    await browser.close();
    if (srv) srv.close();
  }
  for (const x of fails) console.log('  FAIL ' + x);
  console.log((failed ? '✗ ' : '✓ ') + 'Blue link: ' + passed + ' passed' + (failed ? ', ' + failed + ' failed' : ''));
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
