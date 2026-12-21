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
  // an energy profile from a table of values, with the profile tool on (its handles and current point show)
  await page.evaluate(() => {
    const d = BD.app.activeDoc();
    const rows = BD.profiles.parseTable('Da3-cf3\t0.0\nDa3-cf1\t2.9\nTS1-Da3-nitro\t16.5\nMS-Da3-nitro\t3.8\nTS2-Da3-MT-si\t22.8\nMS-Da3-MT-si\t15.8\nTSP-Da3-MT-si\t21.2\nMSP-Da3-MT-si\t11.6\nMSsi + Da3-cf3\t-3.3').rows;
    d.molecules = []; d.arrows = []; d.annotations = []; d.shapes = [];
    d.profiles = [BD.profiles.fromRows(rows, 0, 0)];
    d.title = 'Energy profile';
    BD.app.refresh();
  });
  await page.click('#tool-rail .tool-btn[data-tool="profile"]');
  await page.evaluate(() => BD.app.editor.fitView());
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(out, 'energy-profile.png') });
  fs.writeFileSync(path.join(out, 'energy-profile.svg'), await page.evaluate(() => BD.render.exportSVG(BD.app.activeDoc())));
  await browser.close();
  console.log('pictures in', out);
})();
