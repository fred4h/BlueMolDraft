/* The desktop app's side of BD.native (kind 'tauri-app'), in headless Chromium with a stand-in for Tauri's
 * window.__TAURI__ (ported from BluePlot's and BlueMolecule's test of the same name): documents from the command line
 * and later launches, the Open and Save dialogs, saving again without a dialog, the clipboard, web links, the built-in
 * updater (the dialog, release notes, the opt-in check at start-up, the AppImage, .deb and test-build cases,
 * failures) and the self-test script of the cloud builds (desktop/src-tauri/src/selftest.js). The Rust side is built
 * and started on each system by .github/workflows/desktop.yml.
 *   node tests/browser_tauri_bridge_test.js        (PAGE=… to test another page; CHROME=/path/to/chrome) */
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist', 'BlueMolDraft.html');
const PAGE = process.env.PAGE || 'file://' + DIST;
const FIX = path.join(ROOT, 'tests', 'fixtures');
let passed = 0, failed = 0;
const fails = [];
const check = (name, ok, detail) => { if (ok) passed++; else { failed++; fails.push(name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 400) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = t => { if (process.env.VERBOSE) console.log('· ' + t); };

/** window.__TAURI__ and window.BD_TAURI as the desktop app gives them, with its commands answered in the page. */
function mockTauri(files, opts) {
  return `(() => {
    const files = ${JSON.stringify(files)};
    const opts = ${JSON.stringify(opts || {})};
    const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const store = {}; let next = 0;
    const doc = f => { const id = 'f' + (++next); store[id] = bytes(f.b64); return { name: f.name, size: store[id].length, fileId: id }; };
    const listeners = {};
    const emit = (name, payload) => (listeners[name] || []).slice().forEach(cb => cb({ payload }));
    window.__calls = [];
    window.__tauriMock = { later: f => emit('bd-open', doc(f)), close: () => { if (window.__unsaved) emit('bd-close', null); else window.__quit = true; } };
    window.BD_TAURI = Object.freeze({ version: '0.1.0', os: opts.os || 'linux', appImage: opts.appImage !== false, memTotal: 16e9, memAvailable: 8e9,
      updates: !!opts.updates, selfTest: !!opts.selfTest, selfTestFiles: files.map(f => f.name) });
    window.__TAURI__ = {
      core: { invoke: async (cmd, args) => {
        window.__calls.push([cmd, args]);
        switch (cmd) {
          case 'bd_ready': return files.map(doc);
          case 'bd_read': { const b = store[args.fileId]; if (!b) throw 'This file is not open in BlueMolDraft.'; return b.slice(args.offset, Math.min(b.length, args.offset + args.length)).buffer; }
          case 'bd_open_dialog': return opts.dialogCancel ? null : [doc(opts.dialogFile)];
          case 'bd_save': { if (opts.saveCancel) return { ok: false, cancelled: true }; const id = 'f' + (++next); store[id] = bytes(args.data); window.__saved = { name: args.name, size: store[id].length, fileId: id }; return { ok: true, cancelled: false, fileId: id, name: args.name }; }
          case 'bd_write': { if (!store[args.fileId]) return { ok: false, error: 'not open' }; store[args.fileId] = bytes(args.data); window.__written = { fileId: args.fileId, size: store[args.fileId].length }; return { ok: true }; }
          case 'bd_copy': window.__copied = args.text; return true;
          case 'bd_log': return null;
          case 'bd_open_url': window.__opened = args.url; return null;
          case 'bd_info': return { version: '0.1.0', os: opts.os || 'linux', memTotal: 16e9, memAvailable: 8e9, updates: !!opts.updates };
          case 'bd_unsaved': window.__unsaved = args.unsaved; return null;
          case 'bd_close_heard': return null;
          case 'bd_quit': window.__quit = true; return null;
          case 'bd_self_test_close': window.__tauriMock.close(); return null;
          case 'bd_update_check': if (opts.checkThrows) throw opts.checkThrows; return opts.update || { supported: true, available: false, current: '0.1.0' };
          case 'bd_update_install': if (opts.installThrows) throw opts.installThrows; window.__installed = true; return null;
          case 'bd_self_test_done': window.__report = args; return null;
          default: throw 'unknown command ' + cmd;
        }
      } },
      event: { listen: async (name, cb) => { (listeners[name] = listeners[name] || []).push(cb); return () => { listeners[name] = listeners[name].filter(f => f !== cb); }; } }
    };
  })();`;
}

(async () => {
  if (!process.env.PAGE && !fs.existsSync(DIST)) { console.error('dist/BlueMolDraft.html is missing: run python3 tools/build.py first'); process.exit(2); }
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {});
  const b64 = f => fs.readFileSync(path.join(FIX, f)).toString('base64');
  const files = [{ name: 'aspirin.smi', b64: b64('aspirin.smi') }, { name: 'chemdraw-sample.cdxml', b64: b64('chemdraw-sample.cdxml') }];
  const errors = [];
  const open = async (init, extra) => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await ctx.addInitScript(init);
    if (extra) await ctx.addInitScript(extra);
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    await page.goto(PAGE);
    await page.waitForFunction(() => window.BD && BD.app && BD.app.activeDoc() && BD.native);
    return page;
  };
  const opened = page => page.evaluate(() => BD.app.state.docs.filter(d => d.fileName).map(d => [d.fileName, d.molecules.length]));
  const dlgText = page => page.$eval('#dlg', e => e.textContent.replace(/\s+/g, ' '));
  const dlgButtons = page => page.$$eval('#dlg[open] .dlg-foot button', b => b.map(x => x.textContent));
  const clickDlg = async (page, label) => { await page.click(`#dlg[open] .dlg-foot button:has-text("${label}")`); await sleep(150); };
  const help = async (page, id) => { await page.click('[data-dd="dd-help"]'); await page.click('#' + id); };
  const waitDlg = (page, re) => page.waitForFunction(r => { const d = document.getElementById('dlg'); return d && d.open && new RegExp(r).test(d.textContent); }, re.source, { timeout: 5000 });

  log('documents from the command line, a later launch, the Open dialog');
  let page = await open(mockTauri(files, { dialogFile: { name: 'drawing.bdraft', b64: Buffer.from(JSON.stringify({ app: 'BlueMolDraft', version: '0.1.0', title: 'From the dialog', styleId: 'acs-1996', molecules: [], arrows: [], curvedArrows: [], annotations: [] })).toString('base64') } }));
  check('the desktop bridge', await page.evaluate(() => BD.native.kind === 'tauri-app' && !!BD.native.openDialog && !!BD.native.updates));
  await page.waitForFunction(() => BD.app.state.docs.filter(d => d.fileName).length >= 2, null, { timeout: 15000 }).catch(() => {});
  const got = await opened(page);
  check('files given at start-up open as drawings', got.length === 2 && got.every(g => g[1] > 0), got);
  check('they replace the untouched welcome drawing', await page.evaluate(() => !BD.app.state.docs.some(d => d.title === 'Aspirin' && !d.fileName)));
  await page.evaluate(b => window.__tauriMock.later({ name: 'later.smi', b64: b }), Buffer.from('c1ccncc1 pyridine\n').toString('base64'));
  await page.waitForFunction(() => BD.app.state.docs.some(d => d.fileName === 'later.smi'), null, { timeout: 10000 }).catch(() => {});
  check('a file from a later launch ("Open with") opens', await page.evaluate(() => BD.app.state.docs.some(d => d.fileName === 'later.smi' && d.molecules[0].title === 'pyridine')));
  await page.keyboard.press('Control+o');
  await page.waitForFunction(() => BD.app.state.docs.some(d => d.fileName === 'drawing.bdraft'), null, { timeout: 10000 }).catch(() => {});
  check('Ctrl+O uses the host Open dialog', await page.evaluate(() => window.__calls.some(c => c[0] === 'bd_open_dialog') && BD.app.state.docs.some(d => d.fileName === 'drawing.bdraft' && d.fileId)));

  log('saving: the Save dialog once, then saving again without it');
  await page.evaluate(() => { const d = BD.app.state.docs.find(x => x.fileName === 'later.smi'); BD.app.state.activeDocId = d.id; });
  await page.keyboard.press('Control+s');
  await page.waitForFunction(() => !!window.__saved, null, { timeout: 10000 }).catch(() => {});
  const saved = await page.evaluate(() => window.__saved);
  check('Save goes through the host Save dialog, as .bdraft', !!saved && /\.bdraft$/.test(saved.name) && saved.size > 100, saved);
  check('saved, the drawing is clean', await page.evaluate(() => !BD.app.activeDoc().dirty && !!BD.app.activeDoc().fileId));
  await page.evaluate(() => { BD.app.insertText('CCO'); });
  check('a change marks it again', await page.evaluate(() => BD.app.activeDoc().dirty));
  const nSaves = await page.evaluate(() => window.__calls.filter(c => c[0] === 'bd_save').length);
  await page.keyboard.press('Control+s');
  await page.waitForFunction(() => !!window.__written, null, { timeout: 10000 }).catch(() => {});
  check('saving again writes the same file, without a dialog', await page.evaluate(n => !!window.__written && window.__written.fileId === window.__saved.fileId && window.__calls.filter(c => c[0] === 'bd_save').length === n, nSaves));
  const back = await page.evaluate(() => {
    const call = window.__calls.filter(c => c[0] === 'bd_write').pop();
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(call[1].data), c => c.charCodeAt(0)))).molecules.length;
  }).catch(e => 'error: ' + e.message);
  check('what was written is the drawing', back === 2, back);
  await page.evaluate(() => { const d = BD.app.state.docs.find(x => x.fileName === 'drawing.bdraft'); BD.app.state.activeDocId = d.id; BD.app.insertText('CCN'); });
  await page.keyboard.press('Control+s');
  await sleep(400);
  check('a .bdraft opened from a file is saved back to it', await page.evaluate(() => { const d = BD.app.activeDoc(); return window.__calls.some(c => c[0] === 'bd_write' && c[1].fileId === d.fileId) && !d.dirty; }));
  const exportsBefore = await page.evaluate(() => window.__calls.filter(c => c[0] === 'bd_save').length);
  await page.click('[data-dd="dd-file"]');
  await page.click('#act-export-pdf');
  await sleep(400);
  check('exports go through the host Save dialog', await page.evaluate(n => { const c = window.__calls.filter(x => x[0] === 'bd_save'); return c.length === n + 1 && /\.pdf$/.test(c[c.length - 1][1].name); }, exportsBefore));

  log('clipboard and web links');
  await page.click('[data-dd="dd-edit"]');
  await page.click('#act-copy-smiles');
  await sleep(200);
  check('copying goes through the host clipboard', await page.evaluate(() => typeof window.__copied === 'string' && window.__copied.length > 0), await page.evaluate(() => window.__copied));
  await page.evaluate(() => { window.open('https://github.com/fred4h/BlueMolDraft/issues'); });
  check('window.open of a web address opens the default browser', await page.evaluate(() => window.__opened === 'https://github.com/fred4h/BlueMolDraft/issues'));
  await help(page, 'act-report');
  check('Help › Report a problem opens the issues page', await page.evaluate(() => window.__opened === 'https://github.com/fred4h/BlueMolDraft/issues'));
  await page.context().close();

  log('an update for the AppImage: the dialog, notes as text, the opt-in box, unsaved work, install');
  const notes = 'Fixes <b>things</b>.\n- one\n- **two** in `x.cdxml`, see [the guide](https://example.org/g)';
  page = await open(mockTauri(files, { updates: true, update: { supported: true, available: true, current: '0.1.0', version: '0.1.1', date: '2026-12-01T00:00:00Z', notes } }));
  await page.waitForFunction(() => BD.app.state.docs.filter(d => d.fileName).length >= 2, null, { timeout: 10000 });
  await page.evaluate(() => BD.app.insertText('CCO'));
  check('Help offers Check for updates', await page.isVisible('#act-updates').catch(() => false) || await page.evaluate(() => document.getElementById('act-updates').style.display !== 'none'));
  await help(page, 'act-about');
  await waitDlg(page, /About BlueMolDraft/);
  const aboutBtns = await dlgButtons(page);
  check('About offers Check for updates and says AppImage', aboutBtns.includes('Check for updates…') && /\(AppImage\)/.test(await dlgText(page)), aboutBtns);
  await clickDlg(page, 'Check for updates');
  await waitDlg(page, /0\.1\.1 is available/);
  const upd = await page.$eval('#dlg', e => ({ text: e.textContent.replace(/\s+/g, ' '), notesHtml: e.querySelector('.upd-notes').innerHTML, notesText: e.querySelector('.upd-notes').textContent }));
  check('the update dialog: versions, date, the opt-in box', /You have version 0\.1\.0; this one was released on 2026-12-01/.test(upd.text) && /Check for updates when BlueMolDraft starts/.test(upd.text), upd.text);
  check('release notes are shown as text, never as markup', upd.notesHtml.includes('&lt;b&gt;things&lt;/b&gt;') && !upd.notesHtml.includes('<b>'), upd.notesHtml);
  check('release notes without their Markdown marks', /• one\n• two in x\.cdxml, see the guide$/.test(upd.notesText), upd.notesText);
  check('an AppImage installs by itself', (await dlgButtons(page)).includes('Install and restart'));
  check('the box is off at first', !(await page.$eval('#dlg [data-upd="auto"]', e => e.checked)));
  await page.check('#dlg [data-upd="auto"]');
  await clickDlg(page, 'Install and restart');
  await waitDlg(page, /Unsaved drawings/);
  check('unsaved drawings are asked about before the restart', /not saved/.test(await dlgText(page)) && !(await page.evaluate(() => window.__installed)));
  await clickDlg(page, 'Discard the changes');
  await page.waitForFunction(() => window.__installed === true, null, { timeout: 5000 }).catch(() => {});
  check('Install and restart installs; the start-up check is now on', await page.evaluate(() => window.__installed === true && localStorage.getItem('bluedraft.updates.auto') === '1'));
  await page.context().close();

  log('cancelling at the unsaved-drawings question installs nothing');
  page = await open(mockTauri(files, { updates: true, update: { supported: true, available: true, current: '0.1.0', version: '0.1.1' } }));
  await page.waitForFunction(() => BD.app.state.docs.filter(d => d.fileName).length >= 2, null, { timeout: 10000 });
  await page.evaluate(() => BD.app.insertText('CCO'));
  await help(page, 'act-updates');
  await waitDlg(page, /0\.1\.1 is available/);
  check('without notes or a date, the dialog still reads well', /You have version 0\.1\.0\./.test(await dlgText(page)) && !(await page.$('#dlg .upd-notes')));
  await clickDlg(page, 'Install and restart');
  await waitDlg(page, /Unsaved drawings/);
  await clickDlg(page, 'Cancel');
  await sleep(200);
  check('Cancel keeps the program and the work', await page.evaluate(() => !window.__installed && BD.app.state.docs.some(d => d.dirty)));
  await page.context().close();

  log('nothing unsaved installs at once; a failed install says why');
  page = await open(mockTauri([], { updates: true, update: { supported: true, available: true, current: '0.1.0', version: '0.1.1' }, installThrows: 'signature verification failed: the update was signed with another key' }));
  await help(page, 'act-updates');
  await waitDlg(page, /0\.1\.1 is available/);
  await clickDlg(page, 'Install and restart');
  await page.waitForFunction(() => /was not installed/.test(document.getElementById('toast').textContent), null, { timeout: 5000 }).catch(() => {});
  const toastText = await page.$eval('#toast', e => e.textContent);
  check('no question without changes; a bad signature is explained', await page.evaluate(() => window.__calls.some(c => c[0] === 'bd_update_install')) && /valid BlueMolDraft signature/.test(toastText), toastText);
  await page.context().close();

  log('a .deb installation is updated from the Releases page');
  page = await open(mockTauri([], { updates: true, appImage: false, update: { supported: true, available: true, current: '0.1.0', version: '0.1.1' } }));
  await help(page, 'act-updates');
  await waitDlg(page, /0\.1\.1 is available/);
  const debBtns = await dlgButtons(page);
  check('the .deb case', debBtns.includes('Open the Releases page') && !debBtns.includes('Install and restart') && /\.deb installation/.test(await dlgText(page)), debBtns);
  await clickDlg(page, 'Open the Releases page');
  check('which opens in the browser', await page.evaluate(() => window.__opened) === 'https://github.com/fred4h/BlueMolDraft/releases/latest');
  check('and installs nothing', !(await page.evaluate(() => window.__calls.some(c => c[0] === 'bd_update_install'))));
  await page.context().close();

  log('the latest version, a test build, an unreachable GitHub, a release still building');
  page = await open(mockTauri([], { updates: true, update: { supported: true, available: false, current: '0.1.0' } }));
  await help(page, 'act-updates');
  await waitDlg(page, /Updates/);
  const latest = await dlgText(page);
  check('up to date', /BlueMolDraft 0\.1\.0 is the latest version/.test(latest) && /Check for updates when BlueMolDraft starts/.test(latest), latest);
  await page.check('#dlg [data-upd="auto"]');
  await clickDlg(page, 'Close');
  check('Close keeps the box', await page.evaluate(() => localStorage.getItem('bluedraft.updates.auto') === '1'));
  await page.context().close();
  page = await open(mockTauri([], { updates: false, update: { supported: false, available: false, current: '0.1.0',
    error: 'This copy of BlueMolDraft was built without the update key (a test or source build), so it does not look for updates. The AppImage and installers on the Releases page do.' } }));
  await help(page, 'act-updates');
  await waitDlg(page, /without the update key/);
  const tb = await dlgText(page);
  check('a build without the key says so as a note, not as a failed check, and offers no start-up check', !/did not succeed/.test(tb) && !/when BlueMolDraft starts/.test(tb) && !/updater said/.test(tb), tb);
  await page.context().close();
  page = await open(mockTauri([], { updates: true, update: { supported: true, available: false, current: '0.1.0', error: 'error sending request for url (https://github.com/fred4h/BlueMolDraft/releases/latest/download/latest.json): dns error' } }));
  await help(page, 'act-updates');
  await waitDlg(page, /could not reach GitHub/);
  check('no network: plain words, and what the updater said', /The updater said: error sending request/.test(await dlgText(page)));
  await page.context().close();
  page = await open(mockTauri([], { updates: true, checkThrows: 'Could not fetch a valid release JSON from the remote' }));
  await help(page, 'act-updates');
  await waitDlg(page, /still being prepared/);
  check('a release whose files are still building', true);
  await page.context().close();

  log('the start-up check: only when ticked');
  page = await open(mockTauri([], { updates: true, update: { supported: true, available: true, current: '0.1.0', version: '0.2.0' } }), `try { localStorage.setItem('bluedraft.updates.auto', '1'); } catch (e) {}`);
  await page.waitForFunction(() => /0\.2\.0 is available/.test(document.getElementById('toast').textContent), null, { timeout: 15000 }).catch(() => {});
  check('with the box ticked, start-up tells about a new version', /0\.2\.0 is available: Help › Check for updates/.test(await page.$eval('#toast', e => e.textContent)) && !(await page.evaluate(() => !!(document.getElementById('dlg') && document.getElementById('dlg').open))));
  await page.context().close();
  page = await open(mockTauri([], { updates: true, update: { supported: true, available: true, current: '0.1.0', version: '0.2.0' } }));
  await sleep(9000);
  check('without it, BlueMolDraft never checks by itself', !(await page.evaluate(() => window.__calls.some(c => c[0] === 'bd_update_check'))));
  await page.context().close();

  log('tables for energy profiles: a spreadsheet opened with the app, and Open a table… through the host dialog');
  page = await open(mockTauri([], { dialogFile: { name: 'profile-table.ods', b64: b64('profile-table.ods') } }));
  await page.evaluate(b => window.__tauriMock.later({ name: 'profile-table.xlsx', b64: b }), b64('profile-table.xlsx'));
  await page.waitForSelector('#dlg[open] .pe-grid input', { timeout: 10000 }).catch(() => {});
  await sleep(300);
  const filled = () => page.evaluate(() => [...document.querySelectorAll('#dlg .pe-grid tbody tr')].filter(tr => tr.querySelector('input').value).length);
  check('a spreadsheet opened with BlueMolDraft is the table of a new energy profile', await filled() === 9, await filled());
  await page.evaluate(() => { document.querySelector('#dlg .pe-grid tbody tr input').value = ''; });
  await page.click('#dlg[open] .pe-tools button:has-text("Open a table")');
  await page.waitForFunction(() => /Opened profile-table\.ods/.test(document.querySelector('#dlg .pe-msgs').textContent), null, { timeout: 10000 }).catch(() => {});
  check('Open a table… uses the host Open dialog', await page.evaluate(() => window.__calls.some(c => c[0] === 'bd_open_dialog')) && await filled() === 9);
  await page.keyboard.press('Control+Enter');
  await sleep(400);
  check('…and Ctrl+Enter draws the profile', await page.evaluate(() => (BD.app.activeDoc().profiles || []).length === 1 && BD.profiles.pathsOf(BD.app.activeDoc().profiles[0]).join() === 'A,B' && !document.querySelector('#dlg[open]')));
  await page.context().close();

  log('the web page has no updater');
  {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push('pageerror: ' + e.message));
    await p.goto(PAGE);
    await p.waitForFunction(() => window.BD && BD.app && BD.app.activeDoc());
    check('no Check for updates in a browser', (await p.evaluate(() => BD.native.kind === 'browser' && BD.native.updates === null && document.getElementById('act-updates').style.display === 'none')));
    await ctx.close();
  }

  log('closing the window with unsaved work');
  {
    const p = await open(mockTauri([]));
    const close = async () => { await p.evaluate(() => window.__tauriMock.close()); await sleep(200); };
    const quit = () => p.evaluate(() => !!window.__quit);
    check('nothing unsaved: the app is not told otherwise', !(await p.evaluate(() => window.__unsaved)));
    await p.evaluate(() => { BD.app.insertText('CCO'); });
    await sleep(100);
    check('a change is reported as unsaved work', (await p.evaluate(() => window.__unsaved)) === true);
    await close();
    await waitDlg(p, /Unsaved drawings/).catch(() => {});
    check('the close button asks about unsaved work', /not saved/.test(await dlgText(p).catch(() => '')) && !(await quit()));
    check('the app hears that the page asks', await p.evaluate(() => window.__calls.some(c => c[0] === 'bd_close_heard')));
    await close();
    check('a second click does not ask twice', (await p.$$('dialog[open]')).length === 1 && (await dlgButtons(p)).length === 3);
    await clickDlg(p, 'Cancel');
    check('Cancel keeps the window', !(await quit()) && !(await p.$('dialog[open]')));
    await close();
    await clickDlg(p, 'Save first');
    await sleep(300);
    check('Save first saves, then the program closes', (await quit()) && !!(await p.evaluate(() => window.__saved)));
    await p.context().close();
    const q = await open(mockTauri([]));
    await q.evaluate(() => { BD.app.insertText('CCO'); });
    await sleep(1800);
    check('a recovery copy is kept meanwhile', await q.evaluate(() => !!localStorage.getItem('bluedraft.autosave')));
    await q.evaluate(() => window.__tauriMock.close());
    await sleep(200);
    await clickDlg(q, 'Discard the changes');
    await sleep(200);
    check('Discard closes the program', await q.evaluate(() => !!window.__quit));
    await sleep(1500);
    check('and leaves no recovery copy of what was discarded', !(await q.evaluate(() => localStorage.getItem('bluedraft.autosave'))));
    await q.context().close();
  }

  log('the self-test script of the cloud builds');
  const selfTest = fs.readFileSync(path.join(ROOT, 'desktop', 'src-tauri', 'src', 'selftest.js'), 'utf8');
  page = await open(mockTauri(files, { selfTest: true, updates: true }), selfTest);
  await page.waitForFunction(() => !!window.__report, null, { timeout: 60000 }).catch(() => {});
  const rep = await page.evaluate(() => window.__report && window.__report.report);
  check('the self-test passes and reports', !!rep && rep.ok === true && Object.values(rep.checks).every(Boolean), rep);
  check('the self-test sends a picture', await page.evaluate(() => !!(window.__report && window.__report.image && window.__report.image.length > 2000)));
  check('the self-test never checks for updates nor asks about recovery', !(await page.evaluate(() => window.__calls.some(c => c[0] === 'bd_update_check') || !!(document.getElementById('dlg') && document.getElementById('dlg').open))));
  await page.context().close();

  await browser.close();
  const real = errors.filter(e => !/favicon/.test(e));
  check('no page errors', real.length === 0, real);
  if (failed) { console.log('✗ browser (desktop bridge): ' + failed + ' failed, ' + passed + ' passed'); fails.forEach(f => console.log('  FAIL: ' + f)); process.exit(1); }
  console.log('✓ browser (desktop bridge): ' + passed + ' passed');
})().catch(e => { console.error(e); process.exit(1); });
