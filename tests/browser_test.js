/* The interface in Chromium (Playwright): drawing with the mouse and keys, rings, joining molecules, labels through
 * BlueMolDraft's dialogs, undo and redo, copy and paste, names, the panels, exports and saving (as downloads), opening
 * .bdraft, ChemDraw XML and SMILES files, the recovery of unsaved drawings, About and the help.
 *   node tests/browser_test.js                         (serves src/ on a local port; SERVE=desktop/www for the desktop page)
 *   PAGE=file:///…/dist/BlueMolDraft.html node tests/browser_test.js   (the single built file)
 *   OUT=dir for the screenshots (default /tmp/bdui); CHROME=/path/to/chrome to use a browser of this machine */
'use strict';
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = process.env.OUT || '/tmp/bdui';
let passed = 0, failed = 0;
const fails = [];
const check = (name, ok, detail) => { if (ok) passed++; else { failed++; fails.push(name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 300) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = t => { if (process.env.VERBOSE) console.log('· ' + t); };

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
  fs.mkdirSync(OUT, { recursive: true });
  let srv = null, url = process.env.PAGE;
  if (!url) { srv = await serve(process.env.SERVE ? path.resolve(ROOT, process.env.SERVE) : path.join(ROOT, 'src')); url = `http://127.0.0.1:${srv.address().port}/index.html`; }
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {});
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => { errors.push('pageerror: ' + e.message); if (process.env.VERBOSE) console.log('pageerror: ' + e.message + '\n' + (e.stack || '')); });
  page.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push('console: ' + m.text()); });
  const shot = n => page.screenshot({ path: path.join(OUT, n + '.png') });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const canvasBox = async () => page.$eval('#bd-svg', e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  // screen position of a world point
  const toScreen = (x, y) => ev(([x, y]) => {
    const svg = document.getElementById('bd-svg'), g = document.getElementById('bd-world'), r = svg.getBoundingClientRect();
    const m = /translate\(([-\d.]+),([-\d.]+)\) scale\(([-\d.]+)\)/.exec(g.getAttribute('transform'));
    return { x: r.x + (+m[1]) + x * (+m[3]), y: r.y + (+m[2]) + y * (+m[3]) };
  }, [x, y]);
  const doc = () => ev(() => { const d = BD.app.activeDoc(); return { n: d.molecules.length, atoms: d.molecules.reduce((s, m) => s + m.atoms.length, 0), bonds: d.molecules.reduce((s, m) => s + m.bonds.length, 0), dirty: d.dirty, title: d.title }; });
  const menu = async (dd, id) => { await page.click(`[data-dd="${dd}"]`); await page.click('#' + id); };
  const download = async (fn) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), fn()]); const p = await dl.path(); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(p) }; };
  const tool = sel => page.click(`#tool-rail ${sel}`);

  log('start-up');
  await page.goto(url);
  await page.waitForFunction(() => window.BD && BD.app && BD.app.activeDoc() && document.querySelector('#bd-svg line'), null, { timeout: 30000 });
  check('the welcome drawing', (await page.textContent('#hud-formula')).includes('C9H8O4'));
  check('the Build panel is filled at start-up (it was empty before 0.1.0)', (await page.$$('#panel .sec')).length >= 3);
  await page.waitForFunction(() => /RDKit ready/.test(document.getElementById('status-engine').textContent), null, { timeout: 30000 }).catch(() => {});
  check('RDKit loads', /RDKit ready/.test(await page.textContent('#status-engine')), await page.textContent('#status-engine'));
  check('the window title', (await page.title()).includes('Aspirin — BlueMolDraft'), await page.title());
  check('OH labels drawn with their hydrogen', await ev(() => /OH|HO/.test(document.getElementById('bd-svg').textContent)));
  await shot('01-start');

  log('properties');
  await page.click('#tabs button[data-tab="props"]');
  await page.waitForFunction(() => document.getElementById('panel').textContent.includes('BSYNRYMUTXBXSQ-UHFFFAOYSA-N'), null, { timeout: 20000 }).catch(() => {});
  check('InChIKey in Properties', (await page.textContent('#panel')).includes('BSYNRYMUTXBXSQ-UHFFFAOYSA-N'));
  check('the name in Properties', (await page.textContent('#panel')).includes('Aspirin'));

  log('drawing with the bond tool');
  await menu('dd-file', 'act-new');
  await sleep(200);
  check('a new drawing is empty', (await doc()).atoms === 0);
  await tool('.tool-btn[data-tool="bond"][data-order="1"][data-stereo="none"]');
  const cb = await canvasBox();
  await page.mouse.click(cb.x + cb.w * 0.3, cb.y + cb.h * 0.45);
  await sleep(150);
  let d = await doc();
  check('a click on empty space makes a bond', d.n === 1 && d.atoms === 2 && d.bonds === 1, d);
  // continue the chain from the end atom (zig-zag)
  const end = await ev(() => { const m = BD.app.activeDoc().molecules[0]; return m.atoms[1]; });
  let p = await toScreen(end.x, end.y);
  await page.mouse.click(p.x, p.y);
  await sleep(150);
  d = await doc();
  check('a click on an atom adds a bond to it', d.atoms === 3 && d.bonds === 2, d);
  const zig = await ev(() => { const a = BD.app.activeDoc().molecules[0].atoms; return Math.abs(a[2].y - a[0].y) < 1; });
  check('the chain zig-zags', zig);
  // click the first bond: single → double
  const b0 = await ev(() => { const m = BD.app.activeDoc().molecules[0], a = new Map(m.atoms.map(x => [x.id, x])), b = m.bonds[0]; return { x: (a.get(b.a1).x + a.get(b.a2).x) / 2, y: (a.get(b.a1).y + a.get(b.a2).y) / 2 }; });
  p = await toScreen(b0.x, b0.y);
  await page.mouse.click(p.x, p.y);
  await sleep(150);
  check('a click on a bond makes it double', await ev(() => BD.app.activeDoc().molecules[0].bonds[0].order === 2));
  // a key over an atom changes its element
  p = await toScreen(end.x, end.y);
  await page.mouse.move(p.x, p.y);
  await page.keyboard.press('o');
  await sleep(100);
  check('O over an atom makes it oxygen', await ev(() => BD.app.activeDoc().molecules[0].atoms[1].Z === 8));
  await page.keyboard.press('Control+z');
  await sleep(100);
  check('undo', await ev(() => BD.app.activeDoc().molecules[0].atoms[1].Z === 6));
  await page.keyboard.press('Control+y');
  await sleep(100);
  check('redo', await ev(() => BD.app.activeDoc().molecules[0].atoms[1].Z === 8));
  check('the drawing is marked as changed', (await doc()).dirty && (await page.title()).startsWith('•'));

  log('rings and joining molecules');
  await tool('.tool-btn[data-tool="ring"][data-ring="6"][data-arom="1"]');
  await page.mouse.click(cb.x + cb.w * 0.7, cb.y + cb.h * 0.45);
  await sleep(150);
  d = await doc();
  check('a benzene ring on empty space', d.n === 2 && d.atoms === 9, d);
  // drag a bond from the chain's last atom onto a ring atom: one molecule
  await tool('.tool-btn[data-tool="bond"][data-order="1"][data-stereo="none"]');
  const pair = await ev(() => { const ms = BD.app.activeDoc().molecules; return { a: ms[0].atoms[2], b: ms[1].atoms.reduce((m, x) => (x.x < m.x ? x : m)) }; });
  const pa = await toScreen(pair.a.x, pair.a.y), pb = await toScreen(pair.b.x, pair.b.y);
  await page.mouse.move(pa.x, pa.y);
  await page.mouse.down();
  await page.mouse.move((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, { steps: 4 });
  await page.mouse.move(pb.x, pb.y, { steps: 4 });
  await page.mouse.up();
  await sleep(200);
  d = await doc();
  check('a bond drawn onto another molecule joins them', d.n === 1 && d.atoms === 9 && d.bonds === 9, d);
  await shot('02-drawn');

  log('labels through the dialog');
  const lab = await ev(() => BD.app.activeDoc().molecules[0].atoms[0]);
  p = await toScreen(lab.x, lab.y);
  await page.mouse.dblclick(p.x, p.y);
  await page.waitForSelector('#dlg[open] input', { timeout: 5000 });
  await page.fill('#dlg[open] input', 'CO2Me');
  await page.keyboard.press('Enter');
  await sleep(250);
  check('double-click → CO2Me', await ev(() => BD.app.activeDoc().molecules[0].atoms[0].alias === 'CO2Me'));
  check('the label is drawn with a subscript', await ev(() => [...document.querySelectorAll('#bd-svg tspan')].some(t => t.textContent === '2' && t.getAttribute('dy'))));

  log('a reaction arrow and its dialog');
  await tool('.tool-btn[data-tool="arrow"]');
  const cbA = await canvasBox();
  await page.mouse.move(cbA.x + cbA.w * 0.55, cbA.y + cbA.h * 0.85);
  await page.mouse.down();
  await page.mouse.move(cbA.x + cbA.w * 0.8, cbA.y + cbA.h * 0.85, { steps: 6 });
  await page.mouse.up();
  await sleep(200);
  check('the arrow tool draws an arrow', await ev(() => BD.app.activeDoc().arrows.length === 1));
  await tool('.tool-btn[data-tool="select"]');
  const am = await ev(() => { const a = BD.app.activeDoc().arrows[0]; return { x: (a.x1 + a.x2) / 2, y: (a.y1 + a.y2) / 2 }; });
  p = await toScreen(am.x, am.y);
  await page.mouse.dblclick(p.x, p.y);
  await page.waitForSelector('#dlg[open] #dlg-arrow-kind', { timeout: 5000 }).catch(() => {});
  await page.selectOption('#dlg-arrow-kind', 'equilibrium').catch(() => {});
  await page.fill('#dlg-arrow-above', 'Et_{3}N').catch(() => {});
  await page.fill('#dlg-arrow-below', '0 °C').catch(() => {});
  await page.click('#dlg[open] .dlg-foot button:has-text("OK")').catch(() => {});
  await sleep(250);
  const arrNow = await ev(() => BD.app.activeDoc().arrows[0]);
  check('double-click on an arrow: its kind and conditions in one dialog', arrNow.kind === 'equilibrium' && arrNow.above === 'Et_{3}N' && arrNow.below === '0 °C', arrNow);
  check('the conditions are drawn with a subscript', await ev(() => [...document.querySelectorAll('#bd-svg tspan')].some(t => t.textContent === '3' && t.getAttribute('dy'))));
  await page.keyboard.press('Control+z');
  await sleep(150);
  check('undo takes the dialog back in one step', await ev(() => BD.app.activeDoc().arrows[0].kind !== 'equilibrium' && !BD.app.activeDoc().arrows[0].above));
  await page.keyboard.press('Control+y');
  await tool('.tool-btn[data-tool="bond"][data-order="1"][data-stereo="none"]');

  log('delete, select, copy and paste');
  const victim = await ev(() => BD.app.activeDoc().molecules[0].atoms[1]);
  p = await toScreen(victim.x, victim.y);
  await page.mouse.move(p.x, p.y);
  await page.keyboard.press('Delete');
  await sleep(150);
  d = await doc();
  check('Delete over an atom removes it and its bonds', d.atoms === 8, d);
  await page.keyboard.press('Control+z');
  await sleep(150);
  await tool('.tool-btn[data-tool="select"]');
  const any = await ev(() => BD.app.activeDoc().molecules[0].atoms[4]);
  p = await toScreen(any.x, any.y);
  await page.mouse.click(p.x, p.y);
  await sleep(150);
  check('a click with the select tool selects the molecule', await ev(() => BD.app.state.selAtoms.size === BD.app.activeDoc().molecules[0].atoms.length));
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await sleep(200);
  d = await doc();
  check('copy and paste a molecule', d.n === 2 && d.atoms === 18, d);
  await page.keyboard.press('Delete');
  await sleep(150);
  check('Delete removes the selection', (await doc()).n === 1);

  log('names and the stale title');
  await page.click('#tabs button[data-tab="build"]');
  await page.fill('#inp-name-smiles', 'but-2-ene');
  await page.click('#btn-resolve-insert');
  await sleep(500);
  check('insert by systematic name', await ev(() => BD.app.activeDoc().molecules.some(m => BD.engine.calcProperties(m).formula === 'C4H8')));
  check('the inserted molecule is named', /but-2-ene/.test(await page.textContent('#hud-name')), await page.textContent('#hud-name'));
  // change an atom of the inserted molecule the normal way (a key over the atom)
  const m2 = await ev(() => BD.app.selectedMol().atoms[1]);
  p = await toScreen(m2.x, m2.y);
  await tool('.tool-btn[data-tool="bond"][data-order="1"][data-stereo="none"]');
  await page.mouse.move(p.x, p.y);
  await page.keyboard.press('n');
  await sleep(600);
  check('a name that no longer fits the structure is dropped', !/but-2-ene/.test(await page.textContent('#hud-name')), await page.textContent('#hud-name'));

  log('exports and saving (downloads in a browser)');
  await menu('dd-file', 'act-new');
  await ev(() => BD.app.insertText('CC(=O)Oc1ccccc1C(=O)O'));
  await sleep(300);
  let f = await download(() => menu('dd-file', 'act-export-svg'));
  check('SVG export', /\.svg$/.test(f.name) && f.bytes.toString().startsWith('<?xml') && f.bytes.toString().includes('<svg'), f.name);
  f = await download(() => menu('dd-file', 'act-export-pdf'));
  check('PDF export', f.bytes.toString('latin1').startsWith('%PDF-1.4'), f.name);
  f = await download(() => menu('dd-file', 'act-export-eps'));
  check('EPS export', f.bytes.toString().startsWith('%!PS-Adobe-3.0 EPSF-3.0'), f.name);
  f = await download(() => menu('dd-file', 'act-export-png'));
  check('PNG export at 300 dpi', f.bytes[0] === 137 && f.bytes.includes('pHYs') && f.bytes.length > 3000, f.bytes.length);
  f = await download(() => menu('dd-file', 'act-export-jpeg'));
  check('JPEG export', f.bytes[0] === 0xff && f.bytes[1] === 0xd8, f.name);
  f = await download(() => menu('dd-file', 'act-save-cdxml'));
  check('ChemDraw XML export', f.bytes.toString().includes('<CDXML'), f.name);
  f = await download(() => menu('dd-file', 'act-save-mol'));
  check('molfile export', f.bytes.toString().includes('M  END'), f.name);
  const saved = await download(() => page.keyboard.press('Control+s'));
  const json = JSON.parse(saved.bytes.toString());
  check('Ctrl+S saves a .bdraft', /\.bdraft$/.test(saved.name) && json.app === 'BlueMolDraft' && json.molecules.length === 1, saved.name);
  fs.writeFileSync(path.join(OUT, 'saved.bdraft'), saved.bytes);

  log('opening files');
  const before = await ev(() => BD.app.state.docs.length);
  await page.setInputFiles('#file-input', [path.join(OUT, 'saved.bdraft'), path.join(ROOT, 'tests', 'fixtures', 'chemdraw-sample.cdxml')]);
  await page.waitForFunction(n => BD.app.state.docs.length >= n + 2, before, { timeout: 10000 }).catch(() => {});
  const opened = await ev(() => BD.app.state.docs.slice(-2).map(x => ({ name: x.fileName, n: x.molecules.length, arrows: x.arrows.length, above: x.arrows[0] && x.arrows[0].above })));
  check('a .bdraft file opens', opened.some(o => /saved\.bdraft$/.test(o.name) && o.n === 1), opened);
  check('a ChemDraw XML file opens with its arrow conditions', opened.some(o => /cdxml$/.test(o.name) && o.n === 1 && o.arrows === 1 && o.above === 'Et_{3}N'), opened);
  await shot('03-chemdraw-file');
  fs.writeFileSync(path.join(OUT, 'list.smi'), 'CCO ethanol\nCC(=O)O acetic acid\nc1ccccc1 benzene\n');
  await page.setInputFiles('#file-input', path.join(OUT, 'list.smi'));
  await page.waitForFunction(() => /list\.smi$/.test(BD.app.activeDoc().fileName || ''), null, { timeout: 10000 }).catch(() => {});
  check('a SMILES file with names opens as one drawing', await ev(() => BD.app.activeDoc().molecules.length === 3 && BD.app.activeDoc().molecules[2].title === 'benzene'));
  // a file from someone else is data: markup in its labels and text must stay text
  const hostile = '<img src=x onerror="window.__bdInjected=1">';
  const xmlText = hostile.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  fs.writeFileSync(path.join(OUT, 'hostile.cdxml'), `<?xml version="1.0" encoding="UTF-8" ?>
<CDXML><page id="1"><fragment id="2">
 <n id="3" p="100 100"/><n id="4" p="112.47 92.8" NodeType="Nickname"><t><s face="96">${xmlText}</s></t></n>
 <b id="5" B="3" E="4"/></fragment>
<t id="6" p="100 160"><s>${xmlText}</s></t></page></CDXML>`);
  await page.setInputFiles('#file-input', path.join(OUT, 'hostile.cdxml'));
  await page.waitForFunction(() => /hostile\.cdxml$/.test(BD.app.activeDoc().fileName || ''), null, { timeout: 10000 }).catch(() => {});
  await page.click('#tabs button[data-tab="props"]');
  await sleep(600);
  check('markup in a file is shown as text, never run', await ev(h => !window.__bdInjected && !document.querySelector('#panel img, #bd-svg img, #modal img') &&
    document.getElementById('panel').textContent.includes(h) && document.getElementById('bd-svg').textContent.includes(h), hostile));
  await page.click('#tabs button[data-tab="build"]');
  await page.click('#doc-list .doc-chip[title$="list.smi"] span');
  await sleep(200);

  log('the paste dialog');
  await page.keyboard.press('Control+Shift+V');
  await page.waitForSelector('#ta-paste', { timeout: 5000 });
  await page.fill('#ta-paste', 'OC(=O)c1ccccc1');
  await page.click('#btn-do-paste');
  await sleep(300);
  check('pasted SMILES joins the drawing', await ev(() => BD.app.activeDoc().molecules.length === 4));

  log('drawing stays responsive in a big figure');
  await menu('dd-file', 'act-new');
  await sleep(200);
  await ev(() => {
    const big = 'FC(F)(F)c1cc(NC(=S)N[C@@H]2CCCC[C@H]2N=P(c2ccc(OC)cc2)(c2ccc(OC)cc2)c2ccc3OC[C@@H](O)c3c2)cc(C(F)(F)F)c1';
    const d = BD.app.activeDoc();
    for (let k = 0; k < 6; k++) { const m = BD.engine.parseSmiles(big); m.atoms.forEach(a => { a.x += (k % 3) * 420 - 420; a.y += Math.floor(k / 3) * 380 - 190; }); d.molecules.push(m); }
    BD.app.refresh(); BD.app.editor.fitView();
  });
  await sleep(1500);
  await ev(() => { window.__lt = []; try { new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push(e.duration))).observe({ type: 'longtask' }); } catch (e) { window.__lt = null; } });
  await tool('.tool-btn[data-tool="bond"][data-order="1"][data-stereo="none"]');
  const cbB = await canvasBox();
  for (let k = 0; k < 4; k++) {
    const x0 = cbB.x + cbB.w * 0.15 + k * 26, y0 = cbB.y + cbB.h * 0.93;
    await page.mouse.move(x0, y0); await page.mouse.down();
    await page.mouse.move(x0 + 24, y0 - 12, { steps: 4 }); await page.mouse.up();
    await sleep(120);
  }
  await sleep(800);
  const lt = await ev(() => window.__lt);
  check('no pause over 200 ms after bonds in a figure with six large structures (there were 3–4 s pauses)', lt === null || Math.max(0, ...lt) < 200, lt);
  await page.click('#doc-list .doc-chip[title$="list.smi"] span');
  await sleep(200);

  log('energy profiles');
  await menu('dd-file', 'act-new');
  await sleep(200);
  await page.selectOption('#sel-style', 'acs-1996');
  await tool('.tool-btn[data-tool="profile"]');
  const cbP = await canvasBox();
  const PX = f => cbP.x + cbP.w * f, PY = f => cbP.y + cbP.h * f;
  for (const [fx, fy, ts] of [[0.15, 0.75, false], [0.27, 0.70, false], [0.39, 0.35, true], [0.51, 0.68, false]]) {
    if (ts) await page.keyboard.down('Shift');
    await page.mouse.click(PX(fx), PY(fy));
    if (ts) await page.keyboard.up('Shift');
    await sleep(120);
  }
  let pf = await ev(() => { const p = BD.app.activeDoc().profiles[0]; return p && { n: p.points.length, links: p.links.length, kinds: p.points.map(q => q.kind).join(), e: p.points.map(q => q.e) }; });
  check('the profile tool: clicks for minima, Shift+click for a transition state, each joined to the last', pf && pf.n === 4 && pf.links === 3 && pf.kinds === 'min,min,ts,min', pf);
  check('energies follow the height of the clicks (the first point is 0)', pf && pf.e[0] === 0 && pf.e[2] > pf.e[1] && pf.e[2] > pf.e[3], pf && pf.e);
  // drag the transition state up: its energy goes up, its place along x follows
  let tsAt = await ev(() => { const p = BD.app.activeDoc().profiles[0]; return BD.profiles.pos(p, p.points[2]); });
  p = await toScreen(tsAt.x, tsAt.y);
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + 10, p.y - 40, { steps: 5 }); await page.mouse.up();
  await sleep(150);
  const e2 = await ev(() => BD.app.activeDoc().profiles[0].points[2].e);
  check('dragging a point up raises its energy', e2 > pf.e[2] + 1, [pf.e[2], e2]);
  // double-click the point: name and exact energy
  tsAt = await ev(() => { const p = BD.app.activeDoc().profiles[0]; return BD.profiles.pos(p, p.points[2]); });
  p = await toScreen(tsAt.x, tsAt.y);
  await page.mouse.dblclick(p.x, p.y);
  await page.waitForSelector('#dlg[open] #dlg-pt-name', { timeout: 5000 }).catch(() => {});
  await page.fill('#dlg-pt-name', 'TS1').catch(() => {});
  await page.fill('#dlg-pt-e', '16,5').catch(() => {});
  await page.click('#dlg[open] .dlg-foot button:has-text("OK")').catch(() => {});
  await sleep(200);
  const tsPt = await ev(() => BD.app.activeDoc().profiles[0].points[2]);
  check('double-click on a point: its name and energy (a decimal comma works)', tsPt.name === 'TS1' && tsPt.e === 16.5, tsPt);
  check('the profile is drawn (names, values, curves)', await ev(() => /TS1/.test(document.getElementById('bd-svg').textContent) && /16\.5/.test(document.getElementById('bd-svg').textContent) &&
    [...document.querySelectorAll('#bd-svg path')].some(e => /C/.test(e.getAttribute('d') || ''))));
  // a click on a line changes it; Esc then a click starts a second profile
  const lnk = await ev(() => { const p = BD.app.activeDoc().profiles[0], lp = BD.profiles.linkPath(p, p.links[1]), pts = BD.profiles.sample(lp.cmds, 10); return pts[Math.floor(pts.length / 2)]; });
  p = await toScreen(lnk[0], lnk[1]);
  const styleBefore = await ev(() => BD.profiles.resolvedStyle(BD.app.activeDoc().profiles[0], BD.app.activeDoc().profiles[0].links[1]));
  await page.mouse.click(p.x, p.y);
  await sleep(150);
  const styleAfter = await ev(() => BD.profiles.resolvedStyle(BD.app.activeDoc().profiles[0], BD.app.activeDoc().profiles[0].links[1]));
  check('a click on a line changes how it is drawn', styleBefore !== styleAfter, [styleBefore, styleAfter]);
  await page.keyboard.press('Escape');
  await page.mouse.click(PX(0.7), PY(0.85));
  await sleep(150);
  check('Esc, then a click: a new profile', await ev(() => BD.app.activeDoc().profiles.length === 2));
  await page.keyboard.press('Control+z');
  await sleep(150);
  check('undo removes it', await ev(() => BD.app.activeDoc().profiles.length === 1));
  // a text of a point dragged with the profile tool moves alone; the corner handle resizes the profile
  const nameLab = await ev(() => { const p = BD.app.activeDoc().profiles[0], q = p.points[2], l = BD.profiles.labelsOf(p, q, BD.styles.get('acs-1996')).find(x => x.role === 'name'); return { x: l.x, y: (l.box[1] + l.box[3]) / 2, px: q.x, e: q.e }; });
  p = await toScreen(nameLab.x, nameLab.y);
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + 30, p.y - 20, { steps: 5 }); await page.mouse.up();
  await sleep(150);
  const moved = await ev(() => { const q = BD.app.activeDoc().profiles[0].points[2]; return { labels: q.labels, x: q.x, e: q.e }; });
  check('dragging a name moves the name, not the point', moved.labels && moved.labels.name && moved.labels.name[0] > 5 && moved.x === nameLab.px && moved.e === nameLab.e, moved);
  const corner = await ev(() => { const p = BD.app.activeDoc().profiles[0], B = BD.profiles.axesBox(p, BD.styles.get('acs-1996')); return { x: B.x1, y: B.y0, scale: p.scale, x0: B.x0, y1: B.y1 }; });
  p = await toScreen(corner.x, corner.y);
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + 60, p.y - 40, { steps: 6 }); await page.mouse.up();
  await sleep(150);
  const rs = await ev(() => { const p = BD.app.activeDoc().profiles[0], B = BD.profiles.axesBox(p, BD.styles.get('acs-1996')); return { x: B.x1, y: B.y0, scale: p.scale, x0: B.x0, y1: B.y1 }; });
  check('the corner handle resizes the profile; the bottom-left corner stays', rs.x > corner.x + 20 && rs.scale > corner.scale && Math.abs(rs.x0 - corner.x0) < 0.5 && Math.abs(rs.y1 - corner.y1) < 0.5, [corner, rs]);
  await page.keyboard.press('Control+z');
  await sleep(150);
  check('…and undo brings the size back', await ev(s0 => Math.abs(BD.app.activeDoc().profiles[0].scale - s0) < 1e-9, corner.scale));
  // Insert › Energy profile from a table: paste a table with a branch into the grid
  const pasteInto = (sel, text) => ev(([sel, text]) => {
    const inp = document.querySelector(sel); inp.focus();
    const dt = new DataTransfer(); dt.setData('text/plain', text);
    inp.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [sel, text]);
  await menu('dd-insert', 'act-new-profile');
  await page.waitForSelector('#dlg[open] .pe-grid input', { timeout: 5000 }).catch(() => {});
  await pasteInto('#dlg .pe-grid tbody tr:first-child input[data-k="name"]', 'Name\tΔG (kcal/mol)\tType\tFrom\tPath\nR\t0.0\t\t\tA\nRC\t-1.2\nTS1-ox\t17.4\nINT1-ox\t5.1\nTS2-ox\t21.6\nP\t-4.5\nTS2b\t24.0\t\tINT1-ox\tB\nINT2b\t2.0\nTS3b\t15.1\nP\t\t\tTS3b\tB');
  await sleep(400);
  let grid = await ev(() => ({ rows: [...document.querySelectorAll('#dlg .pe-grid tbody tr')].filter(tr => tr.querySelector('input').value).length, img: (document.querySelector('#dlg .pe-img').getAttribute('src') || '').slice(0, 30),
    from: document.querySelector('#dlg .pe-grid tbody tr:nth-child(7) input[data-k="from"]').value, chips: document.querySelectorAll('#dlg .pe-path').length }));
  check('the table editor: a pasted block fills the grid by its header', grid.rows === 10 && grid.from === 'INT1-ox', grid);
  check('…with a live preview and a colour for each pathway', /^data:image\/svg\+xml/.test(grid.img) && grid.chips === 2, grid);
  // Enter goes down a row and keeps the dialog open
  await page.click('#dlg .pe-grid tbody tr:nth-child(2) input[data-k="energy"]');
  await page.keyboard.press('Enter');
  check('Enter in the grid goes down a row', await ev(() => document.activeElement && document.activeElement.dataset.k === 'energy' && document.activeElement.closest('tr').dataset.i === '2' && !!document.querySelector('#dlg[open]')));
  // a mistake: reported on its row, and OK keeps the dialog open
  await page.fill('#dlg .pe-grid tbody tr:nth-child(3) input[data-k="energy"]', '17,4x');
  await sleep(300);
  check('a mistake is reported with its row', await ev(() => /row 3: the energy “17,4x” is not a number/.test(document.querySelector('#dlg .pe-msgs').textContent) && document.querySelector('#dlg .pe-grid tbody tr:nth-child(3)').classList.contains('bad')));
  await page.click('#dlg[open] .dlg-foot button:has-text("Create")');
  await sleep(200);
  check('…and Create waits until it is corrected', await ev(() => !!document.querySelector('#dlg[open]') && BD.app.activeDoc().profiles.length === 1));
  await page.fill('#dlg .pe-grid tbody tr:nth-child(3) input[data-k="energy"]', '17,4');
  await page.fill('#dlg .pe-settings input[placeholder^="ΔG"]', 'ΔG_{sol}');
  await page.click('#dlg[open] .dlg-foot button:has-text("Create")');
  await sleep(400);
  pf = await ev(() => { const ps = BD.app.activeDoc().profiles, p = ps[ps.length - 1]; return { count: ps.length, n: p.points.length, ts: p.points.filter(q => q.kind === 'ts').length, q: p.quantity, paths: BD.profiles.pathsOf(p).join(), e: p.points[2].e }; });
  check('Insert › Energy profile from a table: a profile with two pathways', pf.count === 2 && pf.n === 9 && pf.ts === 4 && pf.q === 'ΔG_{sol}' && pf.paths === 'A,B' && pf.e === 17.4, pf);
  check('…placed below what was drawn, not over it', await ev(() => { const [a, b] = BD.app.activeDoc().profiles, S = BD.styles.get('acs-1996'); return BD.profiles.axesBox(b, S).y0 > BD.profiles.axesBox(a, S).y1; }));
  // double-click on the axes: the table of the profile; a changed energy keeps a point moved by hand
  await ev(() => { const ps = BD.app.activeDoc().profiles, p = ps[ps.length - 1]; p.points.find(q => q.name === 'TS2b').x += 25; });
  const axis = await ev(() => { const ps = BD.app.activeDoc().profiles, B = BD.profiles.axesBox(ps[ps.length - 1], BD.styles.get('acs-1996')); return { x: B.x0, y: (B.y0 + B.y1) / 2 }; });
  p = await toScreen(axis.x, axis.y);
  await page.mouse.dblclick(p.x, p.y);
  await page.waitForSelector('#dlg[open] .pe-grid input', { timeout: 5000 }).catch(() => {});
  const tbl = await ev(() => [...document.querySelectorAll('#dlg .pe-grid tbody tr')].map(tr => tr.querySelector('input[data-k="name"]').value + ':' + tr.querySelector('input[data-k="from"]').value).filter(v => v !== ':').join(' '));
  check('double-click on the axes: the table of the profile, From only where needed', tbl === 'R: RC: TS1-ox: INT1-ox: TS2-ox: TS2b:INT1-ox INT2b: TS3b: P:TS2-ox, TS3b', tbl);
  const row = await ev(() => [...document.querySelectorAll('#dlg .pe-grid tbody tr')].findIndex(tr => tr.querySelector('input[data-k="name"]').value === 'TS2b') + 1);
  await page.fill(`#dlg .pe-grid tbody tr:nth-child(${row}) input[data-k="energy"]`, '26');
  await page.click('#dlg[open] .dlg-foot button:has-text("OK")');
  await sleep(300);
  const kept = await ev(() => { const ps = BD.app.activeDoc().profiles, p = ps[ps.length - 1], q = p.points.find(x => x.name === 'TS2b'), r = p.points.find(x => x.name === 'INT1-ox'); return { e: q.e, dx: q.x - r.x, step: BD.profiles.stepOf(p) }; });
  check('…a new energy, and the point moved by hand stays where it was', kept.e === 26 && Math.abs(kept.dx - kept.step - 25) < 1e-6, kept);
  // a table from a spreadsheet file (Open a table…, and File › Open of an .xlsx)
  await menu('dd-insert', 'act-new-profile');
  await page.waitForSelector('#dlg[open] .pe-grid input', { timeout: 5000 }).catch(() => {});
  await page.setInputFiles('#dlg input[type=file]', path.join(ROOT, 'tests', 'fixtures', 'profile-table.ods'));
  await sleep(500);
  grid = await ev(() => ({ rows: [...document.querySelectorAll('#dlg .pe-grid tbody tr')].filter(tr => tr.querySelector('input').value).length, msg: document.querySelector('#dlg .pe-msgs').textContent }));
  check('Open a table…: an OpenDocument spreadsheet', grid.rows === 9 && /Opened profile-table\.ods: 9 rows/.test(grid.msg) && /first sheet with values, “Profile”/.test(grid.msg), grid);
  await page.keyboard.press('Escape');
  await sleep(150);
  await page.setInputFiles('#file-input', path.join(ROOT, 'tests', 'fixtures', 'profile-table.xlsx'));
  await page.waitForSelector('#dlg[open] .pe-grid input', { timeout: 5000 }).catch(() => {});
  await sleep(400);
  check('File › Open of an Excel table: a new energy profile from it', await ev(() => [...document.querySelectorAll('#dlg .pe-grid tbody tr')].filter(tr => tr.querySelector('input').value).length === 9));
  await page.keyboard.press('Control+Enter');
  await sleep(400);
  check('…Ctrl+Enter creates it', await ev(() => BD.app.activeDoc().profiles.length === 3 && !document.querySelector('#dlg[open]')));
  await shot('06-energy-profiles');
  const svgFig = await download(() => menu('dd-file', 'act-export-svg'));
  check('profiles are exported, in the colours of their pathways', /TS1-ox/.test(svgFig.bytes.toString()) && /stroke-dasharray/.test(svgFig.bytes.toString()) && svgFig.bytes.toString().includes(await ev(() => BD.profiles.PATH_COLORS[0])), svgFig.name);
  const cdx = await download(() => menu('dd-file', 'act-save-cdxml'));
  check('…and saved to ChemDraw XML with their tag and colours', /BlueMolDraft energy profile/.test(cdx.bytes.toString()) && /<curve /.test(cdx.bytes.toString()) && / color="4"/.test(cdx.bytes.toString()));

  log('the pen');
  await tool('.tool-btn[data-tool="pen"]');
  await page.mouse.click(PX(0.62), PY(0.2));
  await page.mouse.move(PX(0.7), PY(0.1)); await page.mouse.down(); await page.mouse.move(PX(0.75), PY(0.1), { steps: 4 }); await page.mouse.up();
  await page.mouse.click(PX(0.85), PY(0.25));
  await page.keyboard.press('Enter');
  await sleep(150);
  let shp = await ev(() => BD.app.activeDoc().shapes.map(s => ({ n: s.points.length, smooth: s.points.map(q => !!q.cout).join() })));
  check('the pen: a click is a corner, a drag a smooth point, Enter finishes', shp.length === 1 && shp[0].n === 3 && shp[0].smooth === 'false,true,false', shp);
  await page.mouse.click(PX(0.62), PY(0.4)); await page.mouse.click(PX(0.7), PY(0.3)); await page.mouse.click(PX(0.78), PY(0.4)); await page.mouse.click(PX(0.62), PY(0.4));
  await sleep(150);
  shp = await ev(() => BD.app.activeDoc().shapes.map(s => s.closed));
  check('a click on the first point closes the curve', shp.length === 2 && shp[1] === true, shp);
  await page.click('#doc-list .doc-chip[title$="list.smi"] span');
  await sleep(200);

  log('styles, 3D, about, help');
  await page.selectOption('#sel-style', 'acs-1996');
  await sleep(200);
  check('the ACS style draws black on white', await ev(() => getComputedStyle(document.getElementById('bd-svg')).backgroundColor === 'rgb(255, 255, 255)'));
  await shot('04-acs');
  await page.click('#tabs button[data-tab="3dbio"]');
  await sleep(600);
  check('a 3D model with MMFF94', /MMFF94s\+/.test(await page.textContent('#info-3d')), await page.textContent('#info-3d'));
  await menu('dd-help', 'act-about');
  await page.waitForSelector('#dlg[open]', { timeout: 5000 });
  const about = await page.textContent('#dlg');
  check('About BlueMolDraft (version, author, vibe-coded note)', about.includes('BlueMolDraft ' + require('../package.json').version) && about.includes('Frederico Henrique Do. C. R. Ferreira') && /vibe-coded/.test(about));
  check('no updater in a browser', !(await page.isVisible('#act-updates')));
  await shot('05-about');
  await page.keyboard.press('Escape');
  await sleep(150);
  await page.keyboard.press('F1');
  await page.waitForSelector('#modal-backdrop:not(.hidden)', { timeout: 5000 }).catch(() => {});
  check('F1 shows the shortcuts', (await page.textContent('#modal')).includes('Shortcuts and guide'));
  await page.click('#modal-close');

  log('recovery after a crash');
  await page.waitForFunction(() => !!localStorage.getItem('bluedraft.autosave'), null, { timeout: 5000 }).catch(() => {});
  check('unsaved drawings are kept for recovery', await ev(() => !!localStorage.getItem('bluedraft.autosave')));
  page.removeAllListeners('dialog');
  page.on('dialog', dlg => dlg.accept());
  await page.reload();
  await page.waitForSelector('#dlg[open]', { timeout: 10000 }).catch(() => {});
  check('the recovery question at start-up', /Recover unsaved drawings/.test(await page.textContent('#dlg').catch(() => '')));
  await page.click('#dlg[open] .dlg-foot button:has-text("Recover")').catch(() => {});
  await sleep(500);
  check('drawings are recovered', await ev(() => BD.app.state.docs.length > 1 && BD.app.state.docs.some(x => x.dirty && x.molecules.length === 4)));
  await shot('06-recovered');

  check('no errors in the page', errors.length === 0, errors.slice(0, 5));
  await browser.close();
  if (srv) srv.close();
  for (const x of fails) console.log('  FAIL ' + x);
  console.log((failed ? '✗ ' : '✓ ') + 'browser: ' + passed + ' passed' + (failed ? ', ' + failed + ' failed' : '') + ' (screenshots in ' + OUT + ')');
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
