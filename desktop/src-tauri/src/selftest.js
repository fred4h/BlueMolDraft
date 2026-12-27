/* BlueMolDraft desktop self-test (bluemoldraft --self-test=report.json [files…]), run by the cloud builds on each system.
 * It checks what the desktop engine must do: the page starts, the files named on the command line arrive through the
 * native bridge and open as drawings, the drawing is exported as SVG, PDF and a picture (canvas), RDKit's WebAssembly
 * loads from the app's own files (InChIKey), MMFF94 runs, and a save goes through the host. The host writes the report
 * (and report.png) and exits: 0 when every check passed. */
(function () {
  'use strict';
  if (!window.BD_TAURI || !window.BD_TAURI.selfTest || window.top !== window) return;
  const rep = { started: new Date().toISOString(), checks: {}, errors: [] };
  const invoke = (cmd, args) => window.__TAURI__.core.invoke(cmd, args);
  window.addEventListener('error', e => rep.errors.push(String((e && e.message) || e)));
  window.addEventListener('unhandledrejection', e => rep.errors.push('unhandled rejection: ' + String((e && e.reason && e.reason.message) || (e && e.reason))));
  const wait = (test, ms, what) => new Promise((resolve, reject) => {
    const t0 = Date.now();
    (function poll() {
      let v = null;
      try { v = test(); } catch (e) { v = null; }
      if (v) return resolve(v);
      if (Date.now() - t0 > ms) return reject(new Error('timed out waiting for ' + what));
      setTimeout(poll, 100);
    })();
  });
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  async function run() {
    const t0 = performance.now();
    await wait(() => window.BD && window.BD.app && window.BD.app.state && window.BD.native && window.BD.app.state.docs.length, 60000, 'the app');
    const BD = window.BD, app = BD.app;
    rep.version = app.version;
    rep.userAgent = navigator.userAgent;
    rep.nativeKind = BD.native.kind;
    rep.checks.bridge = BD.native.kind === 'tauri-app';
    const want = (window.BD_TAURI.selfTestFiles || []).length;
    const opened = () => app.state.docs.filter(d => d.fileName);
    await wait(() => opened().length >= Math.max(1, want), 60000, 'the files');
    const docs = opened();
    rep.files = docs.map(d => ({ name: d.fileName, molecules: d.molecules.length, arrows: d.arrows.length }));
    rep.checks.files = docs.length >= Math.max(1, want) && docs.every(d => d.molecules.length > 0);
    const d = docs[0], mol = d.molecules[0];
    rep.formula = BD.engine.calcProperties(mol).formula;
    rep.checks.chemistry = !!rep.formula;
    // figures: vector and a picture through the canvas
    rep.checks.vector = BD.render.exportSVG(d).length > 1000 && BD.render.exportPDF(d).length > 1000;
    const img = BD.render.rasterize(d, { dpi: 150 });
    const png = BD.imagex.png(img, { dpi: 150 });
    rep.checks.picture = png.length > 2000;
    // RDKit's WebAssembly from the app's files
    const inchi = await BD.engine.getInchi(mol);
    rep.inchiKey = inchi.inchiKey;
    rep.checks.inchi = /^[A-Z]{14}-[A-Z]{10}-[A-Z]$/.test(inchi.inchiKey || '');
    const m3d = BD.engine.generate3D(mol, { minimize: true });
    rep.method3d = m3d.method;
    rep.checks.mmff = /MMFF94/.test(m3d.method);
    // a save through the host (written next to the report in self-test mode), then again without a dialog
    const saved = await BD.native.save('self-test.bdraft', new TextEncoder().encode(BD.cdxml.toBDraftJSON(d)));
    rep.checks.save = !!(saved && saved.ok);
    if (saved && saved.fileId) rep.checks.write = !!(await BD.native.write(saved.fileId, new TextEncoder().encode('overwritten'))).ok;
    // the window's close button with unsaved work: the page asks, and the window stays when the answer is Cancel
    let asked = false;
    await window.__TAURI__.event.listen('bd-close', () => { asked = true; });
    d.dirty = true;
    BD.native.setUnsaved(true);
    await new Promise(r => setTimeout(r, 300));
    await invoke('bd_self_test_close');
    const box = await wait(() => { const q = document.querySelector('dialog[open]'); return q && /not saved/i.test(q.textContent) && q; }, 8000, 'the question about unsaved work').catch(() => null);
    rep.checks.closeAsks = asked && !!box;
    const cancel = box && Array.from(box.querySelectorAll('button')).find(b => /^cancel$/i.test(b.textContent.trim()));
    if (cancel) cancel.click();
    await new Promise(r => setTimeout(r, 500));
    rep.checks.closeCancelled = !!cancel && !document.querySelector('dialog[open]');
    rep.seconds = +((performance.now() - t0) / 1000).toFixed(2);
    rep.ok = Object.values(rep.checks).every(Boolean) && rep.errors.length === 0;
    await invoke('bd_self_test_done', { report: rep, image: b64(png) });
  }
  const start = () => run().catch(e => {
    rep.error = String((e && e.stack) || e);
    rep.ok = false;
    invoke('bd_self_test_done', { report: rep, image: null });
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
