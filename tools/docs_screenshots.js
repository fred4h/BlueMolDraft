// The pictures of the documentation (docs/images), made from the built page in Chromium:
//     python3 tools/build.py && node tools/docs_screenshots.js        (CHROME=/path/to/chrome to use this machine's)
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

(async () => {
  const root = path.join(__dirname, '..'), out = path.join(root, 'docs', 'images');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {});
  const page = await browser.newPage({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 1 });
  await page.goto('file://' + path.join(root, 'dist', 'BlueMolDraft.html'));
  await page.waitForFunction(() => window.BD && BD.app && BD.app.activeDoc());
  await page.waitForFunction(() => /RDKit ready/.test(document.getElementById('status-engine').textContent), null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(out, 'welcome.png') });
  // a reaction scheme in the ACS style, on the light interface
  await page.click('#act-theme');
  await page.evaluate(() => {
    const d = BD.app.activeDoc();
    const sal = BD.engine.parseSmiles('O=C(O)c1ccccc1O'), anh = BD.engine.parseSmiles('CC(=O)OC(C)=O'), asp = BD.engine.parseSmiles('CC(=O)Oc1ccccc1C(=O)O');
    const place = (m, x) => { const b = BD.reactions.molBounds(m); m.atoms.forEach(a => { a.x += x - b.cx; a.y -= b.cy; }); return m; };
    sal.title = 'salicylic acid'; anh.title = 'acetic anhydride'; asp.title = 'aspirin';
    d.molecules = [place(sal, -330), place(anh, -110), place(asp, 260)];
    d.arrows = [{ id: 'a1', kind: 'forward', x1: 20, y1: 0, x2: 150, y2: 0, above: 'H_{2}SO_{4} (cat.)', below: '90 °C, 15 min' }];
    d.annotations = [{ id: 't1', kind: 'text', x: -215, y: 10, text: '+' }, { id: 't2', kind: 'text', x: -380, y: 150, text: 'Scheme 1. Synthesis of aspirin (yield 85 %).' }];
    d.title = 'Scheme 1';
    d.styleId = 'acs-1996';
  });
  await page.evaluate(() => { BD.app.state.selectedMolId = BD.app.activeDoc().molecules[0].id; BD.app.refresh(); });
  await page.click('#tabs button[data-tab="rxn"]');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, 'scheme.png') });
  await page.evaluate(() => { BD.app.state.selectedMolId = BD.app.activeDoc().molecules[2].id; BD.app.refresh(); });
  await page.click('#tabs button[data-tab="props"]');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, 'properties.png') });
  // a figure as exported (SVG drawn by the browser)
  const svg = await page.evaluate(() => BD.render.exportSVG(BD.app.activeDoc()));
  fs.writeFileSync(path.join(out, 'scheme.svg'), svg);
  // an energy profile with two pathways from a table, with the profile tool on (its handles and current point show)
  const example = n => fs.readFileSync(path.join(root, 'docs', 'examples', n), 'utf8');
  await page.evaluate(text => {
    const d = BD.app.activeDoc();
    d.molecules = []; d.arrows = []; d.annotations = []; d.shapes = [];
    d.profiles = [BD.profiles.fromTable(text, 0, 0).profile];
    d.title = 'Energy profile';
    BD.app.refresh();
  }, example('two-pathways.tsv'));
  await page.click('#tool-rail .tool-btn[data-tool="profile"]');
  await page.evaluate(() => BD.app.editor.fitView());
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(out, 'energy-profile.png') });
  fs.writeFileSync(path.join(out, 'energy-profile.svg'), await page.evaluate(() => BD.render.exportSVG(BD.app.activeDoc())));
  // the table editor (Insert › Energy profile from a table) with the same table pasted into it
  await page.click('[data-dd="dd-insert"]');
  await page.click('#act-new-profile');
  await page.waitForSelector('#dlg[open] .pe-grid input');
  await page.evaluate(text => {
    const inp = document.querySelector('#dlg .pe-grid input[data-k="name"]'); inp.focus();
    const dt = new DataTransfer(); dt.setData('text/plain', text);
    inp.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, example('two-pathways.tsv'));
  await page.click('#dlg .pe-grid tbody tr:nth-child(6) input[data-k="energy"]');
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(out, 'profile-editor.png') });
  await page.keyboard.press('Escape');
  // the example tables of docs/energy-profiles.md as they print (ACS style), at twice the size for sharp pictures
  const shots = [['single-pathway.tsv', 'profile-single.png', {}], ['two-pathways.tsv', 'profile-two-pathways.png', {}],
    ['three-pathways.tsv', 'profile-three-pathways.png', {}], ['hartree.csv', 'profile-hartree.png', { energies: 'absolute', unit: 'kcal' }]];
  const fig = await browser.newPage({ deviceScaleFactor: 2 });
  for (const [table, png, input] of shots) {
    const svgText = await page.evaluate(([text, input]) => {
      const r = BD.profiles.fromTable(text, 0, 0, { input });
      return BD.render.exportSVG({ styleId: 'acs-1996', molecules: [], profiles: [r.profile] }, { margin: 8 });
    }, [example(table), input]);
    await fig.setContent(`<body style="margin:0;background:#fff">${svgText}</body>`);
    await (await fig.$('svg')).screenshot({ path: path.join(out, png) });
  }
  await browser.close();
  console.log('pictures in', out);
})();
