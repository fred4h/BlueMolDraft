/* BlueMolDraft — the application (BD.app): documents (tabs), files (open, save, save as, export through the desktop
 * app's dialogs or the browser's downloads), the side panels (build, properties, reaction, spectra, 3D, plugins),
 * the spectrum plot, menus and shortcuts, About and the updater (as in BlueMolecule and BluePlot), and the recovery
 * of unsaved drawings after a crash. */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};
  const VERSION = '0.2.0';
  BD.version = VERSION;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = s => String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const state = {
    docs: [],
    activeDocId: null,
    nextDocNum: 1,
    activeTab: 'build',
    plotMode: 'h1', // 'h1' | 'c13' | 'ms'
    plotCollapsed: false,
    spectraState: 'fresh', // 'fresh' | 'stale' | 'computing'
    autoSpectra: true,
    theme: 'dark',
    selectedMolId: null,
    selAtoms: new Set(),
    selBonds: new Set(),
    highlightAtoms: new Set(),
    showStereo: false,
    showMapNos: false,
    stereoMap: { atomStereo: {}, bondStereo: {} },
    issues: [],
    props: null,
    inchi: { inchi: '', inchiKey: '' },
    nmr: null,
    isoPattern: [],
    adduct: '[M+H]+',
    cleaveResult: null,
    tautomers: [],
    substructQuery: '',
    markushInputs: { R1: 'Me, OMe, F, CF3', R2: 'H, Cl, NH2' },
    markushResults: [],
    helmInput: 'PEPTIDE1{A.G.S.K}$$$$',
    helmResult: null,
    viewer3d: null,
    viewer3dStyle: 'ballstick',
    viewer3dLabels: false,
    data3d: null,
    pluginOutputs: {},
    resolvedName: '',
    figure: { dpi: 300, transparent: false, margin: 6 }
  };

  let editor = null;
  let toastTimer = 0;

  function activeDoc() {
    return state.docs.find(d => d.id === state.activeDocId) || state.docs[0];
  }

  function selectedMol() {
    const doc = activeDoc();
    if (!doc || !doc.molecules.length) return null;
    return doc.molecules.find(m => m.id === state.selectedMolId) || doc.molecules[0];
  }

  function toast(msg, isError) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.toggle('error', !!isError);
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), isError ? 5200 : 2800);
    const sm = $('#status-msg');
    if (sm) sm.textContent = msg;
  }

  async function copyText(text, label) {
    const s = String(text || '');
    if (!s) { toast('Nothing to copy', true); return; }
    const native = await BD.native.copyText(s);
    if (native === true) { toast(label || 'Copied to the clipboard'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(s).then(() => toast(label || 'Copied to clipboard'), () => fallbackCopy(s, label));
    } else {
      fallbackCopy(s, label);
    }
  }
  function fallbackCopy(s, label) {
    const ta = document.createElement('textarea');
    ta.value = s;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast(label || 'Copied to clipboard'); } catch (e) { toast('Copy blocked by browser', true); }
    ta.remove();
  }

  const MIME = { bdraft: 'application/x-bluemoldraft', cdxml: 'chemical/x-cdxml', mol: 'chemical/x-mdl-molfile', sdf: 'chemical/x-mdl-sdfile', rxn: 'chemical/x-mdl-rxnfile', smi: 'chemical/x-daylight-smiles',
    svg: 'image/svg+xml', pdf: 'application/pdf', eps: 'application/postscript', png: 'image/png', tiff: 'image/tiff', jpg: 'image/jpeg', json: 'application/json' };
  const safeName = s => (String(s || 'drawing').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim() || 'drawing').slice(0, 120);
  const baseName = d => safeName((d && d.title) || 'drawing').replace(/\.(bdraft|cdxml|mol|sdf|sd|rxn|smi|smiles|txt|json)$/i, '');
  /** Save bytes or text: the system's Save dialog in the desktop app, a download in a browser. Resolves the host's
   *  answer ({ok, cancelled, fileId, name}) or {ok: true, download: true}. */
  async function saveFile(filename, content) {
    const bytes = content instanceof Uint8Array ? content : new TextEncoder().encode(String(content));
    const r = await BD.native.save(filename, bytes);
    if (r) {
      if (r.cancelled) return r;
      if (!r.ok) { toast('Could not save: ' + (r.error || 'unknown error'), true); return r; }
      toast('Saved ' + (r.name || filename));
      return r;
    }
    const ext = (filename.split('.').pop() || '').toLowerCase();
    const blob = new Blob([bytes], { type: MIME[ext === 'jpeg' ? 'jpg' : ext] || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast('Downloaded ' + filename);
    return { ok: true, download: true, name: filename };
  }

  /** A figure of the drawing: SVG, PDF and EPS from the vector painters, PNG, TIFF and JPEG at the figure
   *  resolution (File › Figure settings). Bond lengths and fonts follow the drawing's style (ACS: 14.4 pt bonds). */
  async function exportFigure(kind) {
    const d = activeDoc();
    if (!d || !BD.render.bounds(d, {})) { toast('The drawing is empty', true); return; }
    const f = state.figure, opts = { transparent: f.transparent, margin: f.margin, stereo: state.showStereo ? state.stereoMap : null, showMapNos: state.showMapNos };
    try {
      if (kind === 'svg') return saveFile(baseName(d) + '.svg', BD.render.exportSVG(d, opts));
      if (kind === 'pdf') return saveFile(baseName(d) + '.pdf', BD.render.exportPDF(d, opts));
      if (kind === 'eps') return saveFile(baseName(d) + '.eps', BD.render.exportEPS(d, opts));
      const img = BD.render.rasterize(d, Object.assign({}, opts, { dpi: f.dpi, transparent: kind === 'jpeg' ? false : f.transparent }));
      if (kind === 'tiff') return saveFile(baseName(d) + '.tiff', BD.imagex.tiff(img, { dpi: f.dpi, level: 6 }));
      if (kind === 'jpeg') return saveFile(baseName(d) + '.jpg', BD.imagex.jpeg(img, { dpi: f.dpi, quality: 95 }));
      return saveFile(baseName(d) + '.png', BD.imagex.png(img, { dpi: f.dpi }));
    } catch (e) { toast('Export failed: ' + e.message, true); }
  }
  async function figureSettings() {
    const f = state.figure, el = BD.ui.el;
    const dpi = el('input.inp', { type: 'number', min: 72, max: 2400, step: 1, value: f.dpi });
    const transp = el('input', { type: 'checkbox' }); transp.checked = !!f.transparent;
    const margin = el('input.inp', { type: 'number', min: 0, max: 72, step: 1, value: f.margin });
    const S = BD.styles.get(activeDoc().styleId);
    const v = await BD.ui.dialog({ title: 'Figure settings', body: el('div.dlg-form',
      el('label.dlg-label', 'Resolution of PNG, TIFF and JPEG pictures (dots per inch)'), dpi,
      el('label.dlg-check', transp, ' Transparent background (PNG, TIFF, SVG, PDF)'),
      el('label.dlg-label', 'Margin around the drawing (points)'), margin,
      el('p.dlg-note', 'Sizes follow the drawing style (' + S.name + '): ' + S.bondLengthPt + ' pt bonds, ' + S.lineWidthPt + ' pt lines, ' + S.labelSizePt + ' pt labels. Change the style in the toolbar.')),
    buttons: [{ label: 'Cancel', value: null }, { label: 'OK', value: true, primary: true }] });
    if (!v) return;
    f.dpi = Math.max(72, Math.min(2400, parseInt(dpi.value, 10) || 300));
    f.transparent = transp.checked;
    f.margin = Math.max(0, Math.min(72, parseFloat(margin.value) || 0));
    try { localStorage.setItem('bluedraft.figure', JSON.stringify(f)); } catch (e) { /* ignore */ }
  }

  // ---------------- Undo / Redo ----------------
  function pushSnapshot(doc) {
    const d = doc || activeDoc();
    if (!d) return;
    d.undo.push(JSON.stringify({
      molecules: d.molecules, arrows: d.arrows, curvedArrows: d.curvedArrows,
      annotations: d.annotations, reagentTable: d.reagentTable, profiles: d.profiles, shapes: d.shapes
    }));
    if (d.undo.length > 100) d.undo.shift();
    d.redo = [];
    markDirty(d);
  }
  function markDirty(d) {
    d = d || activeDoc();
    if (!d) return;
    d.dirty = true;
    updateTitle();
    scheduleAutosave();
  }
  function updateTitle() {
    const d = activeDoc();
    const t = d ? (d.dirty ? '• ' : '') + (d.title || 'Untitled') : '';
    if (typeof document !== 'undefined') document.title = (t ? t + ' — ' : '') + 'BlueMolDraft';
    const el = $('#doc-title');
    if (el) el.textContent = d ? (d.fileName || d.title || 'Untitled') + (d.dirty ? ' •' : '') : '';
    renderDocList();
  }

  function undo() {
    const d = activeDoc();
    if (!d || !d.undo.length) { toast('Nothing to undo'); return; }
    d.redo.push(JSON.stringify({
      molecules: d.molecules, arrows: d.arrows, curvedArrows: d.curvedArrows,
      annotations: d.annotations, reagentTable: d.reagentTable, profiles: d.profiles, shapes: d.shapes
    }));
    Object.assign(d, JSON.parse(d.undo.pop()));
    markDirty(d);
    onDocChanged();
    editor.render();
  }

  function redo() {
    const d = activeDoc();
    if (!d || !d.redo.length) { toast('Nothing to redo'); return; }
    d.undo.push(JSON.stringify({
      molecules: d.molecules, arrows: d.arrows, curvedArrows: d.curvedArrows,
      annotations: d.annotations, reagentTable: d.reagentTable, profiles: d.profiles, shapes: d.shapes
    }));
    Object.assign(d, JSON.parse(d.redo.pop()));
    markDirty(d);
    onDocChanged();
    editor.render();
  }

  // ---------------- Document Lifecycle ----------------
  function createDoc(title, initialMolOrSpec) {
    const id = 'doc_' + (state.nextDocNum++);
    const doc = {
      id,
      title: title || `Drawing ${state.nextDocNum - 1}`,
      mode: 'structure',
      styleId: state.theme === 'dark' ? 'bluemoldraft-dark' : 'bluemoldraft-light',
      fileId: null,
      fileName: null,
      dirty: false,
      molecules: [],
      arrows: [],
      curvedArrows: [],
      annotations: [],
      reagentTable: [],
      profiles: [],
      shapes: [],
      undo: [],
      redo: []
    };
    if (initialMolOrSpec) {
      if (initialMolOrSpec.molecules) Object.assign(doc, initialMolOrSpec, { undo: [], redo: [] });
      else doc.molecules.push(initialMolOrSpec);
      doc.styleId = BD.styles.normalize(doc.styleId);
      for (const k of ['arrows', 'curvedArrows', 'annotations', 'reagentTable', 'profiles', 'shapes']) if (!Array.isArray(doc[k])) doc[k] = [];
    }
    state.docs.push(doc);
    state.activeDocId = id;
    state.selectedMolId = doc.molecules[0] ? doc.molecules[0].id : null;
    renderDocList();
    syncToolbarToDoc();
    onDocChanged({ immediate: true });
    if (editor) editor.fitView();
    return doc;
  }

  async function closeDoc(id) {
    const target = state.docs.find(d => d.id === id);
    if (target && target.dirty && !(await BD.ui.confirm('Close “' + (target.title || 'Untitled') + '”?', 'It has changes that are not saved.', { ok: 'Close without saving', danger: true }))) return;
    if (state.docs.length <= 1) {
      const d = activeDoc();
      pushSnapshot(d);
      d.molecules = []; d.arrows = []; d.curvedArrows = []; d.annotations = []; d.reagentTable = []; d.profiles = []; d.shapes = [];
      d.fileId = null; d.fileName = null; d.title = 'Drawing'; d.dirty = false; d.undo = []; d.redo = [];
      updateTitle();
      onDocChanged();
      editor.render();
      return;
    }
    const idx = state.docs.findIndex(d => d.id === id);
    if (idx >= 0) state.docs.splice(idx, 1);
    if (state.activeDocId === id) state.activeDocId = state.docs[Math.max(0, idx - 1)].id;
    state.selectedMolId = activeDoc().molecules[0]?.id || null;
    renderDocList();
    syncToolbarToDoc();
    onDocChanged();
    if (editor) editor.fitView();
  }

  function renderDocList() {
    const el = $('#doc-list');
    el.innerHTML = '';
    for (const d of state.docs) {
      const chip = document.createElement('div');
      chip.className = 'doc-chip' + (d.id === state.activeDocId ? ' active' : '') + (d.dirty ? ' dirty' : '');
      chip.title = d.fileName || d.title || '';
      chip.innerHTML = `<span>${esc(d.title)}${d.dirty ? ' •' : ''}</span><button class="x" title="Close">&times;</button>`;
      chip.addEventListener('click', e => {
        if (e.target.classList.contains('x')) { closeDoc(d.id); return; }
        state.activeDocId = d.id;
        state.selectedMolId = d.molecules[0]?.id || null;
        state.selAtoms = new Set(); state.selBonds = new Set();
        updateTitle();
        syncToolbarToDoc();
        onDocChanged({ immediate: true });
        editor.fitView();
        renderPanel();
      });
      el.appendChild(chip);
    }
    const addBtn = document.createElement('button');
    addBtn.className = 'btn sm';
    addBtn.textContent = '+';
    addBtn.title = 'New drawing';
    addBtn.onclick = () => createDoc();
    el.appendChild(addBtn);
  }

  function syncToolbarToDoc() {
    const doc = activeDoc();
    if (!doc) return;
    $('#sel-style').value = doc.styleId;
    $('#mode-structure').classList.toggle('on', doc.mode === 'structure');
    $('#mode-draw').classList.toggle('on', doc.mode === 'draw');
    $('#status-mode').textContent = doc.mode === 'structure' ? 'Structure Mode' : 'Draw Mode';
  }

  // ---------------- Recompute Chemistry on Change (Fast Path + Debounced + Diffused Spectra) ----------------
  let inchiToken = 0;
  let chemTimer = 0;
  let spectraTimer = 0;

  /** Ultra-fast O(N) formula & MW preview during active drawing (<0.1ms). */
  function quickHud(mol) {
    if (!mol || !mol.atoms || !mol.atoms.length) {
      $('#hud-formula').textContent = 'Formula: —';
      $('#hud-mw').textContent = 'MW: —';
      $('#hud-name').textContent = 'Empty drawing';
      return;
    }
    const bondSum = new Map();
    for (const a of mol.atoms) bondSum.set(a.id, 0);
    for (const b of mol.bonds) {
      const o = b.order >= 1 ? b.order : 1;
      bondSum.set(b.a1, (bondSum.get(b.a1) || 0) + o);
      bondSum.set(b.a2, (bondSum.get(b.a2) || 0) + o);
    }
    const counts = {};
    let mw = 0;
    for (const a of mol.atoms) {
      const z = a.Z > 0 ? a.Z : (a.alias ? 0 : 6);
      const sym = a.alias || BD.el.symbol(z);
      if (!a.alias && z > 0) {
        counts[sym] = (counts[sym] || 0) + 1;
        mw += BD.el.mass[z] || 0;
        const valList = BD.el.DEFAULT_VALENCES[z];
        if (valList) {
          const used = Math.round(bondSum.get(a.id) || 0);
          const targetV = valList.find(v => v >= used) || valList[valList.length - 1];
          const h = Math.max(0, targetV - used + (a.charge || 0) * (z === 6 ? -1 : 1));
          if (h > 0) { counts.H = (counts.H || 0) + h; mw += h * BD.el.mass[1]; }
        }
      }
    }
    const hasC = (counts.C || 0) > 0;
    const fStr = Object.entries(counts)
      .sort(([a], [b]) => (hasC ? (a === 'C' ? -2 : b === 'C' ? 2 : a === 'H' ? -1 : b === 'H' ? 1 : a.localeCompare(b)) : a.localeCompare(b)))
      .map(([k, v]) => (v > 1 ? k + v : k)).join('') || `${mol.atoms.length} atoms`;
    $('#hud-formula').textContent = `Formula: ${fStr}`;
    $('#hud-mw').textContent = mw > 0 ? `MW: ~${mw.toFixed(2)} g/mol` : 'MW: —';
    $('#hud-name').textContent = mol.title || `${mol.atoms.length} atoms · ${mol.bonds.length} bonds`;
  }

  function updateDiffuseOverlay() {
    const body = $('#plot-body');
    const ov = $('#plot-diffuse-overlay');
    const lbl = $('#diffuse-label');
    const btn = $('#btn-sim-spectra-overlay');
    const headBtn = $('#btn-sim-spectra-head');
    if (!body || !ov) return;

    const mol = selectedMol();
    const hasMol = !!(mol && mol.atoms && mol.atoms.length);
    if (!hasMol) {
      body.classList.remove('diffused');
      ov.classList.add('hidden');
      if (headBtn) headBtn.classList.add('hidden');
      return;
    }

    const isStale = state.spectraState === 'stale';
    const isComputing = state.spectraState === 'computing';
    body.classList.toggle('diffused', isStale || isComputing);
    ov.classList.toggle('hidden', !isStale && !isComputing);
    if (headBtn) headBtn.classList.toggle('hidden', !isStale);

    if (isComputing) {
      lbl.textContent = 'Simulating ¹H / ¹³C NMR & MS isotopes…';
      if (btn) btn.classList.add('hidden');
    } else if (isStale) {
      lbl.textContent = state.autoSpectra
        ? 'Structure updated — spectra diffused while drawing (auto-simulating shortly)…'
        : 'Structure modified — spectra paused for fast drawing';
      if (btn) btn.classList.remove('hidden');
    }
  }

  function runChemistryNow() {
    const doc = activeDoc();
    if (!doc) return;
    // never while the user is drawing: the line under the pointer comes first
    if (editor && editor.isBusy && editor.isBusy()) { clearTimeout(chemTimer); chemTimer = setTimeout(runChemistryNow, 150); return; }
    const mol = selectedMol();
    state.stereoMap = { atomStereo: {}, bondStereo: {} };
    state.issues = [];
    state.props = null;
    state.resolvedName = '';

    for (const m of doc.molecules) {
      if (!m.atoms.length) continue;
      try {
        const st = BD.engine.perceiveStereo(m);
        Object.assign(state.stereoMap.atomStereo, st.atomStereo);
        Object.assign(state.stereoMap.bondStereo, st.bondStereo);
        state.issues.push(...BD.engine.checkChemistry(m));
      } catch (e) { /* ignore incomplete graph */ }
    }

    if (mol && mol.atoms.length) {
      try {
        state.props = BD.engine.calcProperties(mol);
        // a title (from a name, a template or a file) belongs to the structure it came with: once the structure
        // changes, the name is worked out again instead of staying wrong
        if (mol.title && !mol.titleKey) mol.titleKey = state.props.canonicalId;
        if (mol.title && mol.titleKey !== state.props.canonicalId) { mol.title = ''; mol.titleKey = null; }
        state.resolvedName = mol.title || BD.engine.structureToName(mol);
        if (state.substructQuery.trim()) {
          const hits = BD.engine.substructMatch(mol, state.substructQuery);
          state.highlightAtoms = new Set(hits.flat());
        }
        // the InChI is shown only in Properties: worked out when that panel is open (or opened later)
        if (state.activeTab === 'props') requestInchi(mol);
      } catch (e) { /* ignore incomplete molecule */ }
    } else {
      state.inchi = { inchi: '', inchiKey: '' };
    }

    try {
      doc.reagentTable = BD.reactions.buildStoichiometry(doc, doc.reagentTable);
    } catch (e) { doc.reagentTable = []; }

    updateHud();
    if (editor) editor.render();
    if (state.activeTab === 'props' || state.activeTab === 'rxn') renderPanel();
  }

  function simulateSpectraNow() {
    clearTimeout(spectraTimer);
    const mol = selectedMol();
    if (!mol || !mol.atoms.length) {
      state.nmr = null;
      state.isoPattern = [];
      state.spectraState = 'fresh';
      updateDiffuseOverlay();
      renderSpectrumPlot();
      return;
    }
    state.spectraState = 'computing';
    updateDiffuseOverlay();

    // Yield 1 macrotask so the diffused computing state paints smoothly before running NMR/MS math
    setTimeout(() => {
      try {
        const curMol = selectedMol();
        if (!curMol || !curMol.atoms.length) return;
        state.nmr = BD.spectroscopy.predictNMR(curMol);
        state.isoPattern = BD.spectroscopy.calcIsotopePattern(curMol, { adduct: state.adduct });
        state.spectraState = 'fresh';
      } catch (e) {
        state.spectraState = 'fresh';
      }
      updateDiffuseOverlay();
      renderSpectrumPlot();
      if (state.activeTab === 'spectra') renderPanel();
    }, 16);
  }

  function onDocChanged(opts) {
    opts = opts || {};
    const mol = selectedMol();
    clearTimeout(chemTimer);
    clearTimeout(spectraTimer);

    if (opts.immediate) {
      state.spectraState = mol && mol.atoms.length ? 'computing' : 'fresh';
      runChemistryNow();
      simulateSpectraNow();
      return;
    }

    // Interactive drawing fast path: zero blocking chemistry/NMR/MS on pointerup!
    quickHud(mol);
    if (mol && mol.atoms.length) {
      state.spectraState = 'stale';
      updateDiffuseOverlay();
    } else {
      state.nmr = null;
      state.isoPattern = [];
      state.spectraState = 'fresh';
      updateDiffuseOverlay();
      renderSpectrumPlot();
    }

    chemTimer = setTimeout(runChemistryNow, 220);
    if (state.autoSpectra && mol && mol.atoms.length && (!state.plotCollapsed || state.activeTab === 'spectra')) {
      spectraTimer = setTimeout(simulateSpectraNow, 1400);
    }
  }

  function updateHud() {
    const p = state.props;
    $('#hud-formula').textContent = p ? `Formula: ${p.formula}` : 'Formula: —';
    $('#hud-mw').textContent = p ? `MW: ${p.molecularWeight.toFixed(2)} g/mol` : 'MW: —';
    $('#hud-name').textContent = state.resolvedName || (p ? 'No name found' : 'Empty drawing');
    $('#hud-name').title = state.resolvedName ? '' : (p ? 'BlueMolDraft names its list of common compounds and simple chains; for others, insert by name with PubChem allowed (Build panel).' : '');
  }

  // ---------------- Bottom Interactive Spectrum Plot ----------------
  function renderSpectrumPlot() {
    const svg = $('#plot-svg');
    if (!svg) return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const NS = 'http://www.w3.org/2000/svg';
    const el = (t, a, txt) => {
      const node = document.createElementNS(NS, t);
      for (const [k, v] of Object.entries(a || {})) if (v !== null && v !== undefined) node.setAttribute(k, String(v));
      if (txt !== undefined) node.textContent = txt;
      return node;
    };
    const r = svg.getBoundingClientRect();
    const W = Math.max(360, r.width || 700), H = Math.max(120, r.height || 170);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const fg = getComputedStyle(document.documentElement).getPropertyValue('--plot-fg').trim() || '#9fb0c6';
    const grid = getComputedStyle(document.documentElement).getPropertyValue('--plot-grid').trim() || 'rgba(140,165,200,0.15)';
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#4f8cff';

    const padL = 36, padR = 20, padT = 16, padB = 26;
    const pw = W - padL - padR, ph = H - padT - padB;
    svg.appendChild(el('line', { x1: padL, y1: H - padB, x2: W - padR, y2: H - padB, stroke: fg, 'stroke-opacity': 0.5 }));

    if (state.plotMode === 'ms') {
      const peaks = state.isoPattern || [];
      $('#plot-summary').textContent = peaks.length ? `${state.adduct} base peak m/z ${peaks.reduce((a, b) => b.intensity > a.intensity ? b : a).mz}` : 'No structure';
      if (!peaks.length) return;
      const minMz = Math.floor(peaks[0].mz - 1), maxMz = Math.ceil(peaks[peaks.length - 1].mz + 1);
      const span = Math.max(2, maxMz - minMz);
      for (const p of peaks) {
        const x = padL + ((p.mz - minMz) / span) * pw;
        const y = H - padB - (p.intensity / 100) * ph;
        svg.appendChild(el('line', { x1: x, y1: H - padB, x2: x, y2: y, stroke: accent, 'stroke-width': 2.2 }));
        if (p.intensity >= 12) {
          svg.appendChild(el('text', { x, y: y - 4, fill: fg, 'font-size': 9.5, 'text-anchor': 'middle', class: 'mono' }, p.mz.toFixed(2)));
        }
      }
      for (let t = 0; t <= 4; t++) {
        const val = minMz + (span * t) / 4;
        const x = padL + (t / 4) * pw;
        svg.appendChild(el('text', { x, y: H - 8, fill: fg, 'font-size': 10, 'text-anchor': 'middle', class: 'mono' }, val.toFixed(1)));
      }
      return;
    }

    const nmr = state.nmr;
    if (!nmr) { $('#plot-summary').textContent = 'Draw a structure to predict NMR'; return; }
    const isH1 = state.plotMode === 'h1';
    const curve = isH1 ? nmr.protonCurve : nmr.carbonCurve;
    const peaks = isH1 ? nmr.proton : nmr.carbon;
    const xMin = 0, xMax = isH1 ? 13 : 220;
    $('#plot-summary').textContent = `${peaks.length} ${isH1 ? '¹H' : '¹³C'} signal(s), estimated by simple increment rules — click a shift to find its atom`;

    // Reversed chemical shift axis (high ppm left, 0 ppm right)
    const toX = ppm => padL + ((xMax - ppm) / (xMax - xMin)) * pw;
    const maxY = Math.max(0.1, ...curve.ys);
    const toY = y => H - padB - (y / maxY) * ph * 0.88;

    const ticks = isH1 ? [12, 10, 8, 6, 4, 2, 0] : [220, 180, 140, 100, 60, 20, 0];
    for (const tk of ticks) {
      const x = toX(tk);
      svg.appendChild(el('line', { x1: x, y1: padT, x2: x, y2: H - padB, stroke: grid }));
      svg.appendChild(el('text', { x, y: H - 8, fill: fg, 'font-size': 10, 'text-anchor': 'middle', class: 'mono' }, `${tk} ppm`));
    }

    let d = '';
    for (let i = 0; i < curve.xs.length; i++) {
      d += (i === 0 ? 'M' : 'L') + `${toX(curve.xs[i]).toFixed(1)},${toY(curve.ys[i]).toFixed(1)} `;
    }
    svg.appendChild(el('path', { d, fill: 'none', stroke: accent, 'stroke-width': 1.5 }));

    peaks.slice(0, 16).forEach((p, idx) => {
      const x = toX(p.shift);
      const yLbl = padT + 10 + (idx % 2) * 12;
      const lbl = el('text', {
        x, y: yLbl, fill: fg, 'font-size': 9.5, 'text-anchor': 'middle',
        style: 'cursor:pointer;', class: 'mono'
      }, `${p.shift}`);
      lbl.addEventListener('click', () => {
        state.highlightAtoms = new Set(p.atomId ? [p.atomId] : []);
        editor.render();
        toast(`${p.environment}: δ ${p.shift} ppm ${p.multiplet ? '(' + p.multiplet + ')' : ''}`);
      });
      svg.appendChild(lbl);
    });
  }

  // ---------------- Sidebar Panel Renderers ----------------
  function renderPanel() {
    const panel = $('#panel');
    if (!panel) return;
    if (state.activeTab === 'build') renderBuildTab(panel);
    else if (state.activeTab === 'props') renderPropsTab(panel);
    else if (state.activeTab === 'rxn') renderRxnTab(panel);
    else if (state.activeTab === 'spectra') renderSpectraTab(panel);
    else if (state.activeTab === '3dbio') render3DBioTab(panel);
    else if (state.activeTab === 'plugins') renderPluginsTab(panel);
  }

  function insertMolToCanvas(mol) {
    const doc = activeDoc();
    pushSnapshot(doc);
    // Offset beside existing molecules if canvas already occupied
    if (doc.molecules.length) {
      let maxX = -Infinity;
      for (const m of doc.molecules) for (const a of m.atoms) if (a.x > maxX) maxX = a.x;
      const b = BD.reactions.molBounds(mol);
      const shiftX = (isFinite(maxX) ? maxX + 120 : 0) - b.minX;
      mol.atoms.forEach(a => { a.x += shiftX; });
    }
    doc.molecules.push(mol);
    state.selectedMolId = mol.id;
    if (mol.title) { try { mol.titleKey = BD.engine.calcProperties(mol).canonicalId; } catch (e) { /* named later */ } }
    markDirty(doc);
    onDocChanged({ immediate: true });
    editor.fitView();
  }

  function renderBuildTab(panel) {
    const mol = selectedMol();
    const abbrKeys = Object.keys(BD.engine.ABBREVIATIONS).slice(0, 24);
    panel.innerHTML = `
      <div class="sec">
        <h3>Name / IUPAC / SMILES / CAS Input</h3>
        <div class="row-flex">
          <input class="inp" id="inp-name-smiles" placeholder="aspirin, 50-78-2, 2-methylpropan-1-ol, c1ccccc1..." style="flex:1;">
          <button class="btn accent" id="btn-resolve-insert">Insert</button>
        </div>
        <div class="row-flex" style="margin-top:6px;">
          <button class="btn sm" id="btn-pubchem-fetch">Fetch PubChem</button>
          <label style="font-size:11px; color:var(--muted); display:inline-flex; gap:4px; align-items:center;">
            <input type="checkbox" id="chk-allow-net" ${BD.fetchdb.isAllowed() ? 'checked' : ''}> Allow PubChem network
          </label>
        </div>
      </div>

      <div class="sec">
        <h3>Substructure Search Highlight</h3>
        <div class="row-flex">
          <input class="inp" id="inp-substruct" value="${esc(state.substructQuery)}" placeholder="SMILES/fragment e.g. c1ccccc1 or C(=O)O" style="flex:1;">
          <button class="btn sm" id="btn-substruct-clear">Clear</button>
        </div>
      </div>

      <div class="sec">
        <h3>Superatom / Group Shortcuts (Click to Apply / Expand)</h3>
        <div class="row-flex" style="gap:4px;">
          ${abbrKeys.map(k => `<button class="btn sm abbr-btn" data-abbr="${esc(k)}">${esc(k)}</button>`).join('')}
        </div>
        <div class="row-flex" style="margin-top:6px;">
          <button class="btn sm accent" id="btn-expand-sel">Expand All Groups on Selected</button>
        </div>
      </div>

      <div class="sec">
        <h3>Chemical &amp; BioDraw Templates</h3>
        <div class="tpl-grid">
          ${BD.templates.LIBRARY.slice(0, 18).map(t =>
            `<button class="tpl-card" data-tpl="${esc(t.id)}"><span class="tpl-cat">${esc(t.cat)}</span>${esc(t.name)}</button>`
          ).join('')}
        </div>
      </div>

      <div class="sec">
        <h3>Glassware &amp; BioDraw Stencils (Draw Mode)</h3>
        <div class="tpl-grid">
          ${Object.entries(BD.templates.STENCILS).map(([id, st]) =>
            `<button class="tpl-card" data-stencil="${esc(id)}"><span class="tpl-cat">${esc(st.cat)}</span>${esc(st.name)}</button>`
          ).join('')}
        </div>
      </div>
    `;

    const doResolve = async () => {
      const q = $('#inp-name-smiles').value.trim();
      if (!q) return;
      try {
        // Try SMILES first if it contains ring digits/smiles syntax or valid parse
        let m = null, src = 'SMILES';
        if (/[=#()[\]1-9]/.test(q) && !q.includes(' ') && !/^\d+-\d+-\d+$/.test(q)) {
          try { m = BD.engine.parseSmiles(q); } catch (e) { m = null; }
        }
        if (!m) {
          const res = await BD.engine.nameToStructureAsync(q);
          m = res.mol; src = res.source;
        }
        insertMolToCanvas(m);
        toast(`Inserted "${q}" (${src})`);
      } catch (e) {
        try {
          const m = BD.engine.parseSmiles(q);
          insertMolToCanvas(m);
          toast(`Inserted SMILES "${q}"`);
        } catch (e2) {
          toast(e.message, true);
        }
      }
    };
    $('#btn-resolve-insert').onclick = doResolve;
    $('#inp-name-smiles').onkeydown = e => { if (e.key === 'Enter') doResolve(); };

    $('#chk-allow-net').onchange = e => {
      BD.fetchdb.setAllowed(e.target.checked);
      toast(e.target.checked ? 'PubChem allowed: names BlueMolDraft cannot read are looked up there' : 'PubChem not allowed: BlueMolDraft works offline');
    };
    $('#btn-pubchem-fetch').onclick = async () => {
      const q = $('#inp-name-smiles').value.trim();
      if (!q) { toast('Enter a compound name or CID first', true); return; }
      try {
        const res = await BD.fetchdb.fetchPubChemByName(q);
        insertMolToCanvas(res.mol);
        toast(`Fetched CID ${res.cid} from PubChem`);
      } catch (e) { toast(e.message, true); }
    };

    $('#inp-substruct').oninput = e => {
      state.substructQuery = e.target.value;
      if (mol && state.substructQuery.trim()) {
        const hits = BD.engine.substructMatch(mol, state.substructQuery);
        state.highlightAtoms = new Set(hits.flat());
      } else {
        state.highlightAtoms = new Set();
      }
      editor.render();
    };
    $('#btn-substruct-clear').onclick = () => {
      state.substructQuery = '';
      state.highlightAtoms = new Set();
      $('#inp-substruct').value = '';
      editor.render();
    };

    $$('.abbr-btn', panel).forEach(btn => {
      btn.onclick = () => {
        const abbr = btn.dataset.abbr;
        const m = selectedMol();
        if (!m || !state.selAtoms.size) {
          toast(`Select an atom first, or double-click any atom and type "${abbr}"`);
          return;
        }
        pushSnapshot();
        for (const aid of state.selAtoms) {
          const a = m.atoms.find(x => x.id === aid);
          if (a) { a.alias = abbr; a.symbol = abbr; a.Z = 0; }
        }
        onDocChanged();
        editor.render();
      };
    });

    $('#btn-expand-sel').onclick = () => {
      const m = selectedMol();
      if (!m) return;
      pushSnapshot();
      const exp = BD.engine.expandAbbreviations(m);
      m.atoms = exp.atoms; m.bonds = exp.bonds;
      onDocChanged();
      editor.render();
      toast('Expanded superatom abbreviations');
    };

    $$('[data-tpl]', panel).forEach(btn => {
      btn.onclick = () => {
        const m = BD.templates.buildTemplate(btn.dataset.tpl);
        insertMolToCanvas(m);
        toast(`Inserted ${m.title}`);
      };
    });

    $$('[data-stencil]', panel).forEach(btn => {
      btn.onclick = () => {
        setMode('draw');
        editor.setTool('stencil');
        editor.setStencilId(btn.dataset.stencil);
        toast(`Click on canvas to stamp ${BD.templates.STENCILS[btn.dataset.stencil].name}`);
      };
    });
  }

  /** The InChI of a molecule through RDKit, kept per structure (state.inchiFor), then Properties drawn again. */
  function requestInchi(mol) {
    if (!mol || !mol.atoms.length) return;
    let key;
    try { key = BD.engine.calcProperties(mol).canonicalId; } catch (e) { return; }
    if (state.inchiFor === key || state.inchiAsked === key) return;
    state.inchiAsked = key;
    const tok = ++inchiToken;
    BD.engine.getInchi(mol).then(res => {
      if (tok !== inchiToken) return;
      state.inchi = res; state.inchiFor = key;
      if (state.activeTab === 'props') renderPanel();
    });
  }

  function renderPropsTab(panel) {
    const p = state.props;
    const mol = selectedMol();
    if (p && mol && state.inchiFor !== p.canonicalId) { state.inchi = { inchi: '', inchiKey: '' }; requestInchi(mol); }
    if (!p || !mol) {
      panel.innerHTML = `<div class="sec"><p style="color:var(--muted);">Draw or insert a molecule to inspect chemical properties, pKa, InChI, stereochemistry, and tautomers.</p></div>`;
      return;
    }
    const compStr = p.composition.map(c => `${c.symbol} ${Number(c.percent).toFixed(2)}`).join(', ');
    const stereoAtoms = Object.values(state.stereoMap.atomStereo).filter(Boolean);
    const stereoBonds = Object.values(state.stereoMap.bondStereo).filter(Boolean);

    panel.innerHTML = `
      <div class="sec">
        <h3>Identity &amp; Descriptors</h3>
        <div class="kv">
          <div class="k">Name</div><div class="v">${esc(state.resolvedName || '—')}</div>
          <div class="k">Formula</div><div class="v mono">${esc(p.formula)}</div>
          <div class="k">Exact Mass</div><div class="v mono">${p.exactMass.toFixed(5)} Da</div>
          <div class="k">Mol. Weight</div><div class="v mono">${p.molecularWeight.toFixed(3)} g/mol</div>
          <div class="k">Elemental %</div><div class="v mono">${esc(compStr)}</div>
          <div class="k">cLogP / LogS</div><div class="v mono">${p.logP} / ${p.logS}</div>
          <div class="k">TPSA</div><div class="v mono">${p.tpsa} Å²</div>
          <div class="k">HBD / HBA</div><div class="v mono">${p.hbd} / ${p.hba}</div>
          <div class="k">Rot. Bonds</div><div class="v mono">${p.rotatableBonds}</div>
          <div class="k">Rings (Arom)</div><div class="v mono">${p.ringCount} (${p.aromaticRingCount})</div>
          <div class="k">Lipinski Ro5</div><div class="v"><span class="pill ${p.lipinskiViolations === 0 ? 'ok' : 'warn'}">${p.lipinskiViolations} violation(s)</span></div>
          <div class="k">Druglikeness</div><div class="v mono">${p.druglikeness} (Score ${p.drugScore})</div>
          <div class="k">CIP Stereo</div><div class="v mono">${stereoAtoms.length ? stereoAtoms.join(', ') : 'None'} ${stereoBonds.length ? '| ' + stereoBonds.join(', ') : ''}</div>
        </div>
      </div>

      <div class="sec">
        <h3>Estimated pKa Sites</h3>
        ${p.pKaSites.length
          ? `<table class="tbl"><thead><tr><th>Type</th><th>Motif</th><th>Est. pKa</th></tr></thead><tbody>
              ${p.pKaSites.map(s => `<tr class="click pka-row" data-aid="${esc(s.atomId || '')}"><td><span class="pill ${s.kind === 'acidic' ? 'warn' : 'ok'}">${esc(s.kind)}</span></td><td>${esc(s.group)}</td><td class="mono">${s.pKa}</td></tr>`).join('')}
            </tbody></table>`
          : `<div style="color:var(--muted); font-size:12px;">No strongly ionizable groups detected (pH 0–14).</div>`}
      </div>

      <div class="sec">
        <h3>Identifiers (SMILES / InChI / InChIKey)</h3>
        <div class="codebox" style="margin-bottom:6px;">${esc(p.smiles)}</div>
        <div class="codebox">${esc(state.inchi.inchiKey ? state.inchi.inchiKey + '\n' + state.inchi.inchi : state.inchiFor === p.canonicalId ? 'InChI not available (RDKit did not load)' : 'Working out the InChI…')}</div>
      </div>

      <div class="sec">
        <h3>Chemistry Validation (${state.issues.length})</h3>
        ${state.issues.length
          ? state.issues.map(i => `<div style="margin-bottom:4px;"><span class="pill ${i.severity === 'error' ? 'bad' : 'warn'}">${esc(i.severity)}</span> ${esc(i.message)}</div>`).join('')
          : `<span class="pill ok">All valences &amp; charges valid</span>`}
      </div>

      <div class="sec">
        <h3>Tautomers <button class="btn sm" id="btn-find-tauts" style="margin-left:6px;">Enumerate</button></h3>
        <div id="taut-list">
          ${state.tautomers.length
            ? state.tautomers.map((t, idx) => `<button class="btn sm taut-btn" data-tidx="${idx}" style="margin:2px;">${esc(t.tautomerRule)}: ${esc(t.smiles)}</button>`).join('')
            : `<span style="color:var(--muted); font-size:12px;">Click Enumerate to explore keto-enol, lactam-lactim, and imine-enamine forms.</span>`}
        </div>
      </div>
    `;

    $$('.pka-row', panel).forEach(tr => {
      tr.onclick = () => {
        state.highlightAtoms = new Set(tr.dataset.aid ? [tr.dataset.aid] : []);
        editor.render();
      };
    });

    $('#btn-find-tauts').onclick = () => {
      try {
        state.tautomers = BD.engine.findTautomers(mol, { max: 8 });
        renderPanel();
        toast(`Found ${state.tautomers.length} tautomeric form(s)`);
      } catch (e) { toast(e.message, true); }
    };

    $$('.taut-btn', panel).forEach(b => {
      b.onclick = () => {
        const t = state.tautomers[parseInt(b.dataset.tidx, 10)];
        if (!t) return;
        pushSnapshot();
        const doc = activeDoc();
        const i = doc.molecules.findIndex(x => x.id === mol.id);
        const aligned = BD.engine.clean2D(t);
        const oldC = BD.reactions.molBounds(mol), newC = BD.reactions.molBounds(aligned);
        aligned.atoms.forEach(a => { a.x += oldC.cx - newC.cx; a.y += oldC.cy - newC.cy; });
        aligned.id = mol.id;
        doc.molecules[i] = aligned;
        onDocChanged();
        editor.render();
      };
    });
  }

  function renderRxnTab(panel) {
    const doc = activeDoc();
    const rxn = BD.reactions.interpretReaction(doc);
    const bal = rxn.hasReaction ? BD.reactions.analyzeBalance(rxn.reactants, rxn.products) : null;
    const rows = doc.reagentTable || [];

    panel.innerHTML = `
      <div class="sec">
        <h3>Reaction Scheme &amp; Atom Mapping</h3>
        <div class="row-flex" style="margin-bottom:8px;">
          <button class="btn sm accent" id="btn-map-atoms">Auto-Map Atoms</button>
          <button class="btn sm" id="btn-toggle-map">${state.showMapNos ? 'Hide' : 'Show'} Map #</button>
        </div>
        ${bal
          ? `<div class="kv">
              <div class="k">Stoichiometry</div>
              <div class="v"><span class="pill ${bal.balanced ? 'ok' : 'warn'}">${bal.balanced ? 'Balanced' : 'Unbalanced (' + Object.entries(bal.delta).map(([k, v]) => (v > 0 ? '+' : '') + v + k).join(' ') + ')'}</span></div>
              <div class="k">Atom Economy</div>
              <div class="v mono">${bal.atomEconomy}%</div>
            </div>`
          : `<div style="color:var(--muted); font-size:12px;">Draw a reaction arrow (→) or press Ctrl+Right on a molecule to build a reaction scheme.</div>`}
      </div>

      <div class="sec">
        <h3>Stoichiometry / Reagent Table</h3>
        ${rows.length
          ? `<table class="tbl">
              <thead><tr><th>Lim</th><th>Species</th><th>Equiv</th><th>mmol</th><th>Mass (mg)</th><th>Vol (µL)</th></tr></thead>
              <tbody>
                ${rows.map((r, i) => `
                  <tr>
                    <td>${r.role === 'reactant' ? `<input type="radio" name="lim" class="lim-rad" data-idx="${i}" ${r.limiting ? 'checked' : ''}>` : `<span class="pill">${esc(r.role.slice(0, 4))}</span>`}</td>
                    <td title="${esc(r.smiles)}"><b>${esc(r.name.slice(0, 14))}</b><div class="mono" style="font-size:10px;color:var(--muted);">${r.mw.toFixed(2)}</div></td>
                    <td><input type="number" step="0.1" class="st-equiv" data-idx="${i}" value="${r.equiv}" ${r.limiting ? 'disabled' : ''}></td>
                    <td><input type="number" step="0.1" class="st-mmol" data-idx="${i}" value="${r.mmol}" ${!r.limiting ? 'disabled' : ''}></td>
                    <td class="mono">${r.massMg !== null ? r.massMg : '—'}</td>
                    <td class="mono">${r.volumeUl !== null ? r.volumeUl : '—'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>`
          : `<div style="color:var(--muted); font-size:12px;">No reactants/products on canvas yet.</div>`}
      </div>

      <div class="sec">
        <h3>Markush &amp; R-Group Enumeration</h3>
        <p style="font-size:11.5px; color:var(--muted); margin:0 0 6px;">Label attachment atoms on your scaffold as <code>R1</code>, <code>R2</code> (double-click atom), then list substituents:</p>
        <div class="kv" style="margin-bottom:6px;">
          <div class="k">R1 List</div><div class="v"><input class="inp" id="inp-r1" value="${esc(state.markushInputs.R1)}"></div>
          <div class="k">R2 List</div><div class="v"><input class="inp" id="inp-r2" value="${esc(state.markushInputs.R2)}"></div>
        </div>
        <div class="row-flex">
          <button class="btn sm accent" id="btn-markush-enum">Enumerate Library</button>
          <button class="btn sm" id="btn-markush-collect">Collect Canvas MCS</button>
        </div>
        <div id="markush-out" style="margin-top:8px;">
          ${state.markushResults.length
            ? `<div style="font-size:11.5px; margin-bottom:4px;">Generated ${state.markushResults.length} analogs:</div>
               <div class="codebox">${esc(state.markushResults.slice(0, 12).map(m => `${m.title}: ${m.properties.formula} (MW ${m.properties.molecularWeight}) — ${m.properties.smiles}`).join('\n'))}</div>`
            : ''}
        </div>
      </div>
    `;

    $('#btn-map-atoms').onclick = () => {
      if (!rxn.reactants.length || !rxn.products.length) { toast('Need reactants and products across an arrow', true); return; }
      pushSnapshot();
      const res = BD.reactions.mapReactionAtoms(rxn.reactants, rxn.products);
      state.showMapNos = true;
      onDocChanged();
      editor.render();
      toast(`Mapped ${res.mapped} conserved atoms`);
    };
    $('#btn-toggle-map').onclick = () => {
      state.showMapNos = !state.showMapNos;
      editor.render();
      renderPanel();
    };

    $$('.lim-rad', panel).forEach(rad => {
      rad.onchange = () => {
        const idx = parseInt(rad.dataset.idx, 10);
        doc.reagentTable.forEach((r, i) => { r.limiting = (i === idx); });
        doc.reagentTable = BD.reactions.recalculateStoichiometry(doc.reagentTable);
        renderPanel();
      };
    });
    $$('.st-equiv', panel).forEach(inp => {
      inp.onchange = () => {
        const idx = parseInt(inp.dataset.idx, 10);
        doc.reagentTable[idx].equiv = parseFloat(inp.value) || 1;
        doc.reagentTable = BD.reactions.recalculateStoichiometry(doc.reagentTable);
        renderPanel();
      };
    });
    $$('.st-mmol', panel).forEach(inp => {
      inp.onchange = () => {
        const idx = parseInt(inp.dataset.idx, 10);
        doc.reagentTable[idx].mmol = parseFloat(inp.value) || 1;
        doc.reagentTable = BD.reactions.recalculateStoichiometry(doc.reagentTable);
        renderPanel();
      };
    });

    $('#btn-markush-enum').onclick = () => {
      state.markushInputs.R1 = $('#inp-r1').value;
      state.markushInputs.R2 = $('#inp-r2').value;
      const mol = selectedMol();
      if (!mol) { toast('Select a scaffold with R1/R2 labels', true); return; }
      try {
        state.markushResults = BD.reactions.enumerateMarkush(mol, { R1: state.markushInputs.R1, R2: state.markushInputs.R2 }, { max: 24 });
        renderPanel();
        toast(`Enumerated ${state.markushResults.length} Markush compounds`);
      } catch (e) { toast(e.message, true); }
    };
    $('#btn-markush-collect').onclick = () => {
      if (doc.molecules.length < 2) { toast('Place 2+ molecules on canvas to collect MCS scaffold', true); return; }
      try {
        const res = BD.reactions.collectMarkush(doc.molecules);
        toast(`Shared MCS core: ${res.coreSmiles}`);
      } catch (e) { toast(e.message, true); }
    };
  }

  function renderSpectraTab(panel) {
    const nmr = state.nmr;
    const iso = state.isoPattern || [];
    const staleBanner = state.spectraState !== 'fresh'
      ? `<div class="spectra-banner">
           <span>${state.spectraState === 'computing' ? 'Simulating ¹H / ¹³C NMR & MS…' : 'Structure modified — spectra paused while drawing.'}</span>
           <button class="btn sm accent" id="btn-sim-spectra-tab">${state.spectraState === 'computing' ? 'Running…' : 'Simulate Now'}</button>
         </div>`
      : '';
    panel.innerHTML = `
      ${staleBanner}
      <div class="sec">
        <h3>MS Isotope Distribution &amp; Adducts</h3>
        <div class="row-flex" style="margin-bottom:6px;">
          <select id="sel-adduct" class="inp" style="width:120px;">
            ${['[M]+', '[M+H]+', '[M+Na]+', '[M-H]-'].map(a => `<option value="${a}" ${state.adduct === a ? 'selected' : ''}>${a}</option>`).join('')}
          </select>
          <button class="btn sm" id="btn-show-ms-plot">Plot MS</button>
        </div>
        ${iso.length
          ? `<table class="tbl"><thead><tr><th>m/z</th><th>Rel. Int (%)</th><th>Prob</th></tr></thead><tbody>
              ${iso.slice(0, 8).map(p => `<tr><td class="mono">${p.mz.toFixed(4)}</td><td class="mono">${p.intensity.toFixed(1)}%</td><td class="mono">${(p.probability * 100).toFixed(2)}%</td></tr>`).join('')}
            </tbody></table>`
          : `<div style="color:var(--muted); font-size:12px;">No molecule selected.</div>`}
      </div>

      <div class="sec">
        <h3>Mass Fragmentation Cleaver (✂ Tool)</h3>
        ${state.cleaveResult && state.cleaveResult.fragments.length
          ? `<table class="tbl"><thead><tr><th>Formula</th><th>Exact Mass (Rad)</th><th>Sat. Mass</th></tr></thead><tbody>
              ${state.cleaveResult.fragments.map(f => `<tr class="click frag-row" data-aids="${esc(f.atomIds.join(','))}"><td class="mono">${esc(f.saturatedFormula)}</td><td class="mono">${f.radicalExactMass.toFixed(4)}</td><td class="mono">${f.saturatedExactMass.toFixed(4)}</td></tr>`).join('')}
            </tbody></table>`
          : `<div style="color:var(--muted); font-size:12px;">Select the <b>✂ Cleaver</b> tool on the left rail and drag across any bond(s) to compute cleaved fragment masses.</div>`}
      </div>

      <div class="sec">
        <p class="note">The NMR shifts are rough estimates from simple increment rules (typically within 0.5 ppm for ¹H and 10 ppm for ¹³C on ordinary organic molecules, worse elsewhere): for orientation, not for assigning spectra.</p>
        <h3>¹H NMR Shift Assignments</h3>
        ${nmr && nmr.proton.length
          ? `<table class="tbl"><thead><tr><th>δ (ppm)</th><th>Mult (J)</th><th>Int</th><th>Environment</th></tr></thead><tbody>
              ${nmr.proton.map(p => `<tr class="click nmr-row" data-aid="${esc(p.atomId || '')}"><td class="mono">${p.shift}</td><td class="mono">${esc(p.multiplet)}${p.jHz ? ` (${p.jHz})` : ''}</td><td class="mono">${p.integration}H</td><td>${esc(p.environment)}</td></tr>`).join('')}
            </tbody></table>`
          : `<div style="color:var(--muted); font-size:12px;">No ¹H signals predicted.</div>`}
      </div>

      <div class="sec">
        <h3>¹³C NMR Shift Assignments</h3>
        ${nmr && nmr.carbon.length
          ? `<table class="tbl"><thead><tr><th>δ (ppm)</th><th>Atom</th><th>Environment</th></tr></thead><tbody>
              ${nmr.carbon.map(c => `<tr class="click nmr-row" data-aid="${esc(c.atomId || '')}"><td class="mono">${c.shift}</td><td class="mono">${esc(c.label)}</td><td>${esc(c.environment)}</td></tr>`).join('')}
            </tbody></table>`
          : ''}
      </div>
    `;

    const simTabBtn = $('#btn-sim-spectra-tab', panel);
    if (simTabBtn) simTabBtn.onclick = simulateSpectraNow;
    $('#sel-adduct').onchange = e => {
      state.adduct = e.target.value;
      const mol = selectedMol();
      if (mol) state.isoPattern = BD.spectroscopy.calcIsotopePattern(mol, { adduct: state.adduct });
      renderSpectraTab(panel);
      if (state.plotMode === 'ms') renderSpectrumPlot();
    };
    $('#btn-show-ms-plot').onclick = () => { setPlotMode('ms'); };

    $$('.nmr-row', panel).forEach(r => {
      r.onclick = () => { state.highlightAtoms = new Set(r.dataset.aid ? [r.dataset.aid] : []); editor.render(); };
    });
    $$('.frag-row', panel).forEach(r => {
      r.onclick = () => { state.highlightAtoms = new Set((r.dataset.aids || '').split(',').filter(Boolean)); editor.render(); };
    });
  }

  function render3DBioTab(panel) {
    const mol = selectedMol();
    panel.innerHTML = `
      <div class="sec">
        <h3>Interactive 3D Molecular Viewer &amp; MMFF94</h3>
        <div class="row-flex" style="margin-bottom:6px;">
          <select id="sel-3d-style" class="inp" style="width:125px;">
            ${[['ballstick', 'Ball & Stick'], ['sticks', 'Sticks'], ['spacefill', 'Spacefill CPK'], ['wire', 'Wireframe']].map(([v, l]) =>
              `<option value="${v}" ${state.viewer3dStyle === v ? 'selected' : ''}>${l}</option>`
            ).join('')}
          </select>
          <button class="btn sm accent" id="btn-gen-3d">New 3D model</button>
          <label style="font-size:11px; color:var(--muted);"><input type="checkbox" id="chk-3d-lbl" ${state.viewer3dLabels ? 'checked' : ''}> Labels</label>
        </div>
        <canvas id="viewer3d-canvas" width="350" height="240"></canvas>
        <div id="info-3d" style="margin-top:5px; font-size:11.5px; color:var(--muted);"></div>
      </div>

      <div class="sec">
        <h3>HELM Biopolymer &amp; Conjugate Notation</h3>
        <input class="inp" id="inp-helm" value="${esc(state.helmInput)}" style="margin-bottom:6px;">
        <div class="row-flex">
          <button class="btn sm accent" id="btn-parse-helm">Parse &amp; Render HELM</button>
        </div>
        <div id="helm-out" style="margin-top:8px;">
          ${state.helmResult ? `
            <div style="display:flex; flex-wrap:wrap; gap:4px; margin-bottom:6px;">
              ${state.helmResult.polymers.map(pol => pol.monomers.map((mon, idx) =>
                `<span class="pill ok">${esc(pol.kind[0])}${idx + 1}: ${esc(mon)}</span>`
              ).join('<span style="color:var(--faint);">—</span>')).join(' | ')}
            </div>
            ${state.helmResult.peptideSmiles ? `<div class="codebox">${esc(state.helmResult.peptideSmiles)}</div>` : ''}
          ` : ''}
        </div>
      </div>
    `;

    const cv = $('#viewer3d-canvas');
    state.viewer3d = BD.renderer3d.createViewer(cv);
    state.viewer3d.setStyle(state.viewer3dStyle);
    state.viewer3d.setLabels(state.viewer3dLabels);

    const refresh3D = () => {
      if (!mol || !mol.atoms.length) { state.viewer3d.setData({ atoms: [], bonds: [] }); return; }
      state.data3d = BD.engine.generate3D(mol, { minimize: true });
      state.viewer3d.setData(state.data3d);
      $('#info-3d').textContent = state.data3d.energy !== null
        ? `Method: ${state.data3d.method} | Energy: ${state.data3d.energy} kcal/mol | ${state.data3d.atoms.length} atoms`
        : `Method: ${state.data3d.method} | ${state.data3d.atoms.length} atoms`;
    };
    refresh3D();

    $('#btn-gen-3d').onclick = refresh3D;
    $('#sel-3d-style').onchange = e => {
      state.viewer3dStyle = e.target.value;
      state.viewer3d.setStyle(state.viewer3dStyle);
    };
    $('#chk-3d-lbl').onchange = e => {
      state.viewer3dLabels = e.target.checked;
      state.viewer3d.setLabels(state.viewer3dLabels);
    };

    $('#btn-parse-helm').onclick = () => {
      state.helmInput = $('#inp-helm').value.trim();
      try {
        const res = BD.cdxml.parseHELM(state.helmInput);
        state.helmResult = res;
        if (res.peptideSmiles) {
          const pm = BD.engine.parseSmiles(res.peptideSmiles);
          pm.title = state.helmInput;
          insertMolToCanvas(pm);
        }
        renderPanel();
        toast(`Parsed HELM (${res.polymers.length} polymer chain(s))`);
      } catch (e) { toast(e.message, true); }
    };
  }

  function renderPluginsTab(panel) {
    const list = BD.plugins.list();
    panel.innerHTML = `
      <div class="sec">
        <h3>Plugins</h3>
        ${list.map(p => `
          <div style="border:1px solid var(--line); border-radius:8px; padding:8px; margin-bottom:8px; background:var(--panel-2);">
            <div class="row-flex" style="justify-content:space-between;">
              <strong>${esc(p.name)}</strong>
              <input type="checkbox" class="plg-toggle" data-id="${esc(p.id)}" ${p.enabled ? 'checked' : ''}>
            </div>
            <div style="font-size:11.5px; color:var(--muted); margin:4px 0;">${esc(p.description)}</div>
            <div class="row-flex" style="justify-content:space-between;">
              <span style="font-size:10.5px; color:var(--faint);">Perms: ${esc(p.permissions.join(', '))}</span>
              <button class="btn sm accent plg-run" data-id="${esc(p.id)}">Run</button>
            </div>
            ${state.pluginOutputs[p.id] ? `<div class="codebox" style="margin-top:6px;">${esc(state.pluginOutputs[p.id])}</div>` : ''}
          </div>
        `).join('')}
      </div>

      <div class="sec">
        <h3>AI Agent / MCP Server &amp; Headless CLI</h3>
        <p style="font-size:11.5px; color:var(--muted); margin:0 0 6px;">
          BlueMolDraft includes a deterministic local stdio MCP server (<code>bluemoldraft-mcp</code>), CLI (<code>bluemoldraft</code>), and Agent Skill (<code>skills/bluemoldraft/SKILL.md</code>) using the exact same chemistry core.
        </p>
        <div class="codebox">{
  "mcpServers": {
    "bluemoldraft": {
      "command": "node",
      "args": ["cli/bluemoldraft_mcp.js"]
    }
  }
}</div>
        <button class="btn sm" id="btn-copy-mcp" style="margin-top:6px;">Copy MCP Config JSON</button>
      </div>
    `;

    $$('.plg-toggle', panel).forEach(chk => {
      chk.onchange = () => {
        BD.plugins.setEnabled(chk.dataset.id, chk.checked);
        toast(`${chk.dataset.id} ${chk.checked ? 'enabled' : 'disabled'}`);
      };
    });
    $$('.plg-run', panel).forEach(btn => {
      btn.onclick = async () => {
        try {
          const res = await BD.plugins.runPlugin(btn.dataset.id, activeDoc(), selectedMol());
          state.pluginOutputs[btn.dataset.id] = res.result.summary || JSON.stringify(res.result, null, 2);
          renderPanel();
        } catch (e) { toast(e.message, true); }
      };
    });
    $('#btn-copy-mcp').onclick = () => copyText(JSON.stringify({
      mcpServers: { bluemoldraft: { command: 'node', args: ['cli/bluemoldraft_mcp.js'] } }
    }, null, 2), 'Copied MCP JSON config');
  }

  // ---------------- Mode, Plots & Modals ----------------
  function setMode(mode) {
    const doc = activeDoc();
    if (!doc) return;
    doc.mode = mode;
    syncToolbarToDoc();
    if (editor) editor.setTool(mode === 'draw' ? 'select' : 'bond');
    $$('#tool-rail .tool-btn').forEach(b => {
      b.classList.toggle('on', b.dataset.tool === (mode === 'draw' ? 'select' : 'bond') && (!b.dataset.order || b.dataset.order === '1'));
    });
    const sm = $('#status-msg');
    if (sm) {
      sm.textContent = mode === 'draw'
        ? 'Draw Mode: drag molecules/boxes or place Text, TLC plates, Quiz grids, and Stencils.'
        : 'Point at an atom and press C, N, O, S, P, F, L (Cl), B (Br) or I; double-click it for a label such as OMe or Ph.';
    }
  }

  function setPlotMode(mode) {
    state.plotMode = mode;
    $('#spec-h1').classList.toggle('on', mode === 'h1');
    $('#spec-c13').classList.toggle('on', mode === 'c13');
    $('#spec-ms').classList.toggle('on', mode === 'ms');
    if (state.spectraState === 'stale') simulateSpectraNow();
    else renderSpectrumPlot();
  }

  function showModal(title, html, onMount) {
    const bd = $('#modal-backdrop'), m = $('#modal');
    m.innerHTML = `<h2>${esc(title)}</h2>${html}<div class="row-flex" style="justify-content:flex-end; margin-top:12px;"><button class="btn" id="modal-close">Close</button></div>`;
    bd.classList.remove('hidden');
    $('#modal-close').onclick = () => bd.classList.add('hidden');
    if (onMount) onMount(m, () => bd.classList.add('hidden'));
  }

  function openPasteModal() {
    showModal('Paste SMILES, MOL, SDF, CDXML, or HELM', `
      <textarea id="ta-paste" class="inp" rows="7" style="height:auto; font-family:var(--mono); font-size:11.5px;" placeholder="Paste SMILES, MDL MOL, ChemDraw CDXML, or HELM string..."></textarea>
      <div class="row-flex" style="margin-top:8px;">
        <button class="btn accent" id="btn-do-paste">Import to Canvas</button>
      </div>
    `, (m, close) => {
      $('#btn-do-paste', m).onclick = () => {
        const txt = $('#ta-paste', m).value.trim();
        if (!txt) return;
        try {
          insertText(txt);
          close();
        } catch (e) { toast(e.message, true); }
      };
    });
  }

  const stripExt = n => String(n || '').replace(/\.(bdraft|cdxml|mol|sdf|sd|rxn|smi|smiles|txt|json)$/i, '');
  function importAnyText(txt, filename, fileId) {
    const s = String(txt || '').replace(/^\uFEFF/, '').trim();
    if (!s) throw new Error('The file is empty');
    if (root.BlueLink && root.BlueLink.isLink(filename, s)) return openLink(s, filename);
    // a drawing that was never changed (the welcome aspirin) gives way to the first file opened
    const fresh = state.docs.length === 1 && !activeDoc().dirty && !activeDoc().fileName;
    const replaceFresh = () => { if (fresh && state.docs.length > 1) { const old = state.docs.shift(); if (state.activeDocId === old.id) state.activeDocId = state.docs[0].id; renderDocList(); } };
    if (s.startsWith('{') && /"(BlueMolDraft|BlueDraft)"/.test(s)) {   // files saved before the rename say BlueDraft
      const parsed = BD.cdxml.parseBDraftJSON(s);
      const d = createDoc(stripExt(filename) || parsed.title, parsed);
      d.fileName = filename || null;
      d.fileId = fileId || null;
      d.dirty = false;
      replaceFresh();
      updateTitle();
      toast('Opened ' + (filename || 'the drawing'));
      return d;
    }
    if (/<CDXML\b/i.test(s)) {
      const parsed = BD.cdxml.parseCDXML(s);
      const d = createDoc(stripExt(filename) || 'ChemDraw drawing', parsed);
      d.fileName = filename || null;
      replaceFresh();
      updateTitle();
      toast('Opened ' + (filename || 'the ChemDraw drawing') + (parsed.warnings && parsed.warnings.length ? ' (not read: ' + parsed.warnings.join(', ') + ')' : ''), !!(parsed.warnings && parsed.warnings.length));
      return d;
    }
    if (s.startsWith('$RXN')) {
      const rxn = BD.cdxml.parseRXN(s);
      const doc = createDoc(stripExt(filename) || 'Reaction');
      rxn.reactants.forEach((m, i) => { m.atoms.forEach(a => { a.x -= 180 + i * 130; }); doc.molecules.push(m); });
      doc.arrows.push({ id: BD.engine.uid('arr'), kind: 'forward', x1: -60, y1: 0, x2: 60, y2: 0, above: '', below: '' });
      rxn.products.forEach((m, i) => { m.atoms.forEach(a => { a.x += 180 + i * 130; }); doc.molecules.push(m); });
      doc.fileName = filename || null;
      replaceFresh();
      updateTitle();
      onDocChanged({ immediate: true });
      editor.fitView();
      toast('Opened the reaction');
      return doc;
    }
    if (s.includes('$$$$') && s.includes('M  END')) {
      const mols = BD.engine.parseSdf(s);
      const doc = createDoc(stripExt(filename) || 'SD file');
      mols.slice(0, 48).forEach((m, i) => {
        const col = i % 4, row = Math.floor(i / 4);
        m.atoms.forEach(a => { a.x += col * 200; a.y += row * 180; });
        doc.molecules.push(m);
      });
      doc.fileName = filename || null;
      replaceFresh();
      updateTitle();
      onDocChanged({ immediate: true });
      editor.fitView();
      toast(mols.length > 48 ? `Opened the first 48 of ${mols.length} molecules` : `Opened ${mols.length} molecule(s)`);
      return doc;
    }
    // a molfile or SMILES opened from a file becomes a drawing of its own; pasted, it joins the current one
    const place = (mol, what) => {
      if (filename && !importAnyText.inserting) {
        const d = createDoc(stripExt(filename), mol);
        d.fileName = filename;
        replaceFresh();
        updateTitle();
        toast('Opened ' + filename);
        return d;
      }
      insertMolToCanvas(mol);
      toast('Inserted ' + what);
      return activeDoc();
    };
    if (s.includes('M  END')) return place(BD.engine.parseMol(s), 'the molfile');
    if (/^(PEPTIDE|RNA|DNA|CHEM)\d+\{/.test(s)) {
      const h = BD.cdxml.parseHELM(s);
      state.helmInput = s;
      state.helmResult = h;
      if (!h.peptideSmiles) throw new Error('Only short peptides in HELM can be drawn (up to 20 amino acids).');
      return place(BD.engine.parseSmiles(h.peptideSmiles), 'the peptide');
    }
    // SMILES files: one per line, the name after the SMILES
    const lines = s.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
    if (lines.length > 1) {
      const d = createDoc(stripExt(filename) || 'SMILES');
      lines.slice(0, 48).forEach((ln, i) => {
        const [smi, ...nm] = ln.split(/\s+/);
        const m = BD.engine.parseSmiles(smi);
        if (nm.length) m.title = nm.join(' ');
        const b = BD.reactions.molBounds(m);
        m.atoms.forEach(a => { a.x += (i % 4) * 220 - b.cx; a.y += Math.floor(i / 4) * 200 - b.cy; });
        d.molecules.push(m);
      });
      d.fileName = filename || null;
      replaceFresh();
      updateTitle();
      onDocChanged({ immediate: true });
      editor.fitView();
      toast(`Opened ${Math.min(48, lines.length)} molecule(s)`);
      return d;
    }
    const [smi, ...nm] = lines[0].split(/\s+/);
    const mol = BD.engine.parseSmiles(smi);
    if (nm.length) mol.title = nm.join(' ');
    return place(mol, 'the SMILES');
  }
  // ---------------- the Blue suite: links with BlueMolecule and BlueMolPlot (src/blue-link.js, docs/blue-link.md) ----------------
  /** A link from another Blue app: each molecule a drawing of its own, laid out from its SMILES (a 3D structure seen
   *  flat is no drawing), else from its molfile; tables are for BlueMolPlot. */
  function openLink(text, filename) {
    const L = root.BlueLink, link = L.parse(text), from = link.from.app || 'another app';
    let doc = null, n = 0;
    const skipped = link.warnings.slice();
    for (const it of link.items) {
      if (it.type !== 'molecule') { skipped.push('the table “' + it.name + '” is for BlueMolPlot'); continue; }
      let mol = null;
      try { if (it.smiles) mol = BD.engine.parseSmiles(it.smiles); } catch (e) { mol = null; }
      if (!mol && it.format === 'mol' && it.data) mol = BD.engine.parseMol(it.data);
      if (!mol) { skipped.push('“' + it.name + '” could not be drawn' + (it.format && it.format !== 'mol' ? ' (a ' + it.format + ' structure without SMILES)' : '')); continue; }
      if (!mol.title && it.name) mol.title = it.name;
      doc = createDoc(it.name || stripExt(filename) || 'From ' + from, mol);
      doc.fileName = null;
      n++;
    }
    if (!n) throw new Error('nothing here for BlueMolDraft' + (skipped.length ? ' (' + skipped.join('; ') + ')' : ''));
    updateTitle();
    onDocChanged({ immediate: true });
    editor.fitView();
    toast(n + ' structure' + (n > 1 ? 's' : '') + ' from ' + from + (skipped.length ? ' (' + skipped.join('; ') + ')' : ''), !!skipped.length && n === 0);
    return doc;
  }
  /** Hands a link to another Blue app: the desktop app starts that app with it; in a browser it is saved, to be
   *  opened there with File → Open. */
  async function sendLink(link) {
    const L = root.BlueLink, target = L.APPS[link.to].name, text = L.stringify(link), file = L.fileName(link);
    let r = null;
    try { r = BD.native.sendLink ? await BD.native.sendLink(link.to, file, text) : null; } catch (e) { r = { ok: false, error: e.message || String(e) }; }
    if (r && r.ok) { toast('Sent to ' + target); return r; }
    if (r) { toast(r.error || (target + ' could not be started.'), true); return r; }
    await saveFile(file, text);
    toast('Saved ' + file + ': open it in ' + target + ' (File → Open).');
    return null;
  }
  /** The selected molecule (or every molecule of the drawing, up to 20) to BlueMolecule, which builds it in 3D. */
  async function sendTo3D() {
    const L = root.BlueLink, doc = activeDoc();
    if (!doc || !doc.molecules.length) { toast('Draw a structure first.', true); return null; }
    const chosen = state.selectedMolId && doc.molecules.length > 1 ? [selectedMol()] : doc.molecules.slice(0, 20);
    const items = [];
    chosen.forEach((m, k) => {
      let smiles = '', molfile = '';
      try { smiles = BD.engine.toSmiles(m); } catch (e) { smiles = ''; }
      try { molfile = BD.engine.toMol(m); } catch (e) { molfile = ''; }
      if (smiles || molfile) items.push(L.molecule((m.title || baseName(doc)) + (chosen.length > 1 && !m.title ? '_' + (k + 1) : ''), { smiles, format: molfile ? 'mol' : '', data: molfile }));
    });
    if (!items.length) { toast('These structures cannot be written as SMILES or molfiles.', true); return null; }
    return sendLink(L.make({ app: 'BlueMolDraft', version: VERSION }, 'bluemolecule', baseName(doc), items));
  }
  /** The spectrum on show (predicted ¹H or ¹³C NMR, or the MS isotope pattern) to BlueMolPlot: its curve and peaks as
   *  a worksheet, and the graph (the ppm axis from high to low, as here). */
  async function sendSpectrum() {
    const L = root.BlueLink, doc = activeDoc(), name = baseName(doc), mode = state.plotMode;
    let item;
    if (mode === 'ms') {
      const peaks = state.isoPattern || [];
      if (!peaks.length) { toast('Draw a structure to see its isotope pattern first.', true); return null; }
      item = L.table('MS ' + (state.adduct || ''), [{ name: 'm/z', role: 'X', values: peaks.map(p => p.mz) }, { name: 'Relative intensity', units: '%', role: 'Y', values: peaks.map(p => p.intensity) }],
        { title: 'Isotope pattern of ' + name + (state.adduct ? ' ' + state.adduct : ''), series: [{ x: 0, y: 1, name: 'Relative intensity', type: 'stem' }], x: { title: 'm/z' }, y: { title: 'Relative intensity (%)' } },
        'Calculated by BlueMolDraft ' + VERSION);
    } else {
      const nmr = state.nmr, h1 = mode !== 'c13';
      if (!nmr) { toast('Draw a structure (and simulate) to predict its NMR spectrum first.', true); return null; }
      const curve = h1 ? nmr.protonCurve : nmr.carbonCurve, peaks = h1 ? nmr.proton : nmr.carbon, nuc = h1 ? '¹H' : '¹³C';
      item = L.table(nuc + ' NMR', [
        { name: 'δ ' + nuc, units: 'ppm', role: 'X', values: curve.xs }, { name: 'Intensity', role: 'Y', values: curve.ys },
        { name: 'δ ' + nuc, units: 'ppm', role: 'X', values: peaks.map(p => p.shift) }, { name: h1 ? 'Integration' : 'Peaks', role: 'Y', values: peaks.map(p => (h1 ? p.integration || 1 : 1)) },
        { name: 'Assignment', role: 'label', values: peaks.map(p => [p.label, p.environment].filter(Boolean).join(' · ')) }],
      { title: 'Predicted ' + nuc + ' NMR of ' + name, series: [{ x: 0, y: 1, name: 'Simulated', type: 'line' }, { x: 2, y: 3, name: h1 ? 'Signals (integration)' : 'Signals', type: 'stem', axis: h1 ? 'y2' : undefined }],
        x: { title: 'δ(' + nuc + ') (ppm)', reverse: true }, y: { title: 'Intensity' }, y2: h1 ? { title: 'Integration' } : undefined },
      'Predicted by BlueMolDraft ' + VERSION + ' from simple increment rules: an estimate, not a calculation');
    }
    return sendLink(L.make({ app: 'BlueMolDraft', version: VERSION }, 'bluemolplot', (mode === 'ms' ? 'Isotope pattern' : mode === 'c13' ? '13C NMR' : '1H NMR') + ' of ' + name, [item]));
  }

  /** Pasted text joins the current drawing. */
  function insertText(txt) {
    importAnyText.inserting = true;
    try { return importAnyText(txt, ''); } finally { importAnyText.inserting = false; }
  }

  function showHelpModal() {
    showModal('Shortcuts and guide', `
      <div class="kv" style="margin-bottom:8px;">
        <div class="k">Click / drag (bond tool)</div><div class="v">A bond from an atom (or a new molecule on empty space); drag onto an atom to close a ring or join two molecules</div>
        <div class="k">Click a bond</div><div class="v">Single → double → triple; with a wedge or hash tool, a second click turns the wedge round</div>
        <div class="k">Key over an atom</div><div class="v">C N O S P F, L for Cl, B for Br, I, H; + and − change the charge</div>
        <div class="k">Key over a bond</div><div class="v">1, 2, 3 set the bond order</div>
        <div class="k">Double-click</div><div class="v">An atom: element, abbreviation (Ph, OMe, CO2Me, Boc…) or R-group. An arrow: its conditions. A text: edit it</div>
        <div class="k">Select tool</div><div class="v">Click a molecule to select and move it, Shift+drag an atom to move only that atom, drag on empty space for a box; drop an atom on another molecule's atom to join them</div>
        <div class="k">Del / Backspace</div><div class="v">Delete the selection, or the atom or bond under the pointer</div>
        <div class="k">Ctrl+C / Ctrl+V</div><div class="v">Copy and paste molecules (the copy is also on the clipboard as SMILES)</div>
        <div class="k">Ctrl+→</div><div class="v">A copy of the molecule after a new reaction arrow (as in ChemDraw)</div>
        <div class="k">Ctrl+Shift+K</div><div class="v">Clean up the structure (bond lengths and angles)</div>
        <div class="k">Ctrl+S, Ctrl+Shift+S, Ctrl+O</div><div class="v">Save, save as, open</div>
        <div class="k">Wheel, middle button, Alt+drag</div><div class="v">Zoom at the pointer, pan; Ctrl+0 fits the drawing</div>
        <div class="k">Curved arrows</div><div class="v">Shift while drawing, or double-click one, for a fishhook (one electron)</div>
        <div class="k">Text</div><div class="v">CH_{2}Cl_{2} for subscripts, mol^{−1} for superscripts, \\alpha \\Delta for Greek</div>
        <div class="k">TLC plates</div><div class="v">Drag a spot up or down for its Rf; Shift+drag makes it tail</div>
        <div class="k">Energy profile tool</div><div class="v">Click for a minimum (a level), Shift+click for a transition state; each new point is joined to the last one (a parabola to a transition state, a dashed line between minima). Drag a level or a top to move the point (Shift keeps its energy), drag a value or a name to move that text, drag the filled corner handle to resize the profile (Shift keeps its proportions), click a line to change how it is drawn, double-click a point for its name, energy, note, pathway and colour, double-click the axes for the table of the profile and its settings; Esc starts a new profile. Insert › Energy profile from a table (or File › Open of a .csv, .xlsx or .ods file) builds a profile with branches from a table</div>
        <div class="k">Pen tool</div><div class="v">Click for corners, drag for smooth curves, Shift for 15° steps; click the first point to close the curve; double-click or Enter to finish; drag a curve's points and handles to change it (Alt: one handle alone); double-click a curve for dashes, bold and arrowheads</div>
      </div>
    `);
  }

  // ---------------- Files ----------------
  const decodeText = bytes => {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { return new TextDecoder('latin1').decode(bytes); }
  };
  /** A document from the desktop app (command line, Open with, the Open dialog): {name, size, fileId, read()}. */
  async function openHandle(h) {
    try {
      if (h.size > 64 * 1048576) throw new Error('the file is larger than 64 MB');
      const bytes = await h.read();
      if (isTableFile(h.name)) { await newProfileFromTable({ name: h.name, bytes }); return; }
      importAnyText(decodeText(bytes), h.name, /\.bdraft$/i.test(h.name) ? h.fileId : null);
    } catch (e) { toast('Could not open ' + h.name + ': ' + e.message, true); }
  }
  async function openFiles() {
    if (BD.native.openDialog) {
      const list = await BD.native.openDialog({ multiple: true });
      if (list) for (const h of list) await openHandle(h);
      return;
    }
    $('#file-input').click();
  }
  function openBrowserFiles(files) {
    for (const f of Array.from(files || [])) {
      const rd = new FileReader();
      rd.onload = () => {
        try {
          if (isTableFile(f.name)) newProfileFromTable({ name: f.name, bytes: new Uint8Array(rd.result) });
          else importAnyText(decodeText(new Uint8Array(rd.result)), f.name);
        } catch (err) { toast('Could not open ' + f.name + ': ' + err.message, true); }
      };
      rd.readAsArrayBuffer(f);
    }
  }
  /** Save the drawing as .bdraft: again to its file (no dialog) when it came from one, else through Save as. */
  async function saveDoc(asNew) {
    const d = activeDoc();
    if (!d) return false;
    const json = BD.cdxml.toBDraftJSON(d);
    if (!asNew && d.fileId && BD.native.kind === 'tauri-app') {
      const r = await BD.native.write(d.fileId, new TextEncoder().encode(json));
      if (r && r.ok) { d.dirty = false; updateTitle(); scheduleAutosave(); toast('Saved ' + (d.fileName || d.title)); return true; }
      toast('Could not save: ' + ((r && r.error) || 'unknown error') + ' — choose where to save it.', true);
    }
    const r = await saveFile(baseName(d) + '.bdraft', json);
    if (!r || r.cancelled || !r.ok) return false;
    if (r.fileId) { d.fileId = r.fileId; d.fileName = r.name || d.fileName; }
    if (r.name) d.title = stripExt(r.name);
    d.dirty = false;
    updateTitle();
    scheduleAutosave();
    return true;
  }
  /** Before the updater restarts the program: unsaved drawings are saved or let go. */
  async function confirmDiscard() {
    const dirty = state.docs.filter(d => d.dirty);
    if (!dirty.length) return true;
    const v = await BD.ui.dialog({ title: 'Unsaved drawings', body: dirty.length === 1 ? '“' + (dirty[0].title || 'Untitled') + '” has changes that are not saved.' : dirty.length + ' drawings have changes that are not saved.',
      buttons: [{ label: 'Cancel', value: null }, { label: 'Discard the changes', value: 'discard', danger: true }, { label: 'Save first', value: 'save', primary: true }] });
    if (v === 'discard') return true;
    if (v !== 'save') return false;
    for (const d of dirty) { state.activeDocId = d.id; if (!(await saveDoc(false))) return false; }
    return true;
  }

  // ---------------- Recovery of unsaved drawings ----------------
  const AUTOSAVE_KEY = 'bluedraft.autosave';
  let autosaveTimer = 0;
  function scheduleAutosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => {
      try {
        const dirty = state.docs.filter(d => d.dirty && (d.molecules.length || d.arrows.length || d.annotations.length || d.curvedArrows.length || (d.profiles || []).length || (d.shapes || []).length));
        if (!dirty.length) { localStorage.removeItem(AUTOSAVE_KEY); return; }
        localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({ time: Date.now(), docs: dirty.map(d => ({ name: d.fileName, json: BD.cdxml.toBDraftJSON(d) })) }));
      } catch (e) { /* storage full or unavailable */ }
    }, 1200);
  }
  async function offerRecovery() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(AUTOSAVE_KEY) || 'null'); } catch (e) { saved = null; }
    if (!saved || !Array.isArray(saved.docs) || !saved.docs.length) return;
    const when = new Date(saved.time).toLocaleString();
    const v = await BD.ui.dialog({ title: 'Recover unsaved drawings?', body: 'BlueMolDraft closed on ' + when + ' with ' + saved.docs.length + ' unsaved drawing' + (saved.docs.length > 1 ? 's' : '') + '.',
      buttons: [{ label: 'Discard them', value: false }, { label: 'Recover', value: true, primary: true }] });
    if (!v) { try { localStorage.removeItem(AUTOSAVE_KEY); } catch (e) { /* ignore */ } return; }
    for (const r of saved.docs) {
      try { const d = importAnyText(r.json, r.name || 'Recovered.bdraft'); if (d) { d.dirty = true; d.fileId = null; } } catch (e) { toast('Could not recover a drawing: ' + e.message, true); }
    }
    updateTitle();
  }

  // ---------------- About and updates (the desktop app, as in BlueMolecule and BluePlot) ----------------
  async function about() {
    const info = await BD.native.info().catch(() => null);
    const T = window.BD_TAURI || {}, el = BD.ui.el;
    const logo = el('div.about-logo');
    logo.innerHTML = document.querySelector('.brand svg') ? document.querySelector('.brand svg').outerHTML : '';
    const v = await BD.ui.dialog({ title: 'About BlueMolDraft', body: el('div.about', logo,
      el('h2', 'BlueMolDraft ' + VERSION),
      el('p', 'Chemical structures and reaction schemes for publications, in the spirit of ChemDraw and ChemSketch.'),
      el('p', 'By Frederico Henrique Do. C. R. Ferreira · MIT License'),
      el('p', el('a', { href: 'https://github.com/fred4h/BlueMolDraft', target: '_blank', rel: 'noopener' }, 'github.com/fred4h/BlueMolDraft')),
      el('p.dim', 'Running as ' + (BD.native.kind === 'tauri-app' ? 'the desktop app' + (info ? ' on ' + info.os : '') + (T.appImage ? ' (AppImage)' : '') : 'a web page') + '. Chemistry by OpenChemLib ' + '(BSD) and RDKit (BSD, for InChI).'),
      el('div.vibe', 'A vibe-coded project: the code was written by AI assistants following the author’s instructions, and is checked with automated tests. As with any software, check results that matter — names, formulas, masses and the drawing itself.')),
    buttons: (BD.native.updates ? [{ label: 'Check for updates…', value: 'updates' }] : []).concat([{ label: 'Close', value: null, primary: true }]) });
    if (v === 'updates') checkUpdates(true);
  }
  // the check at start-up is on unless unticked (as in BlueMolecule and BlueMolPlot); a new key since 0.2.0, so that
  // copies of 0.1.0, where it was off until ticked, start with it on too
  const UPDATES_KEY = 'bluedraft.updates.atStart';
  function updatesAuto() { try { return localStorage.getItem(UPDATES_KEY) !== '0'; } catch (e) { return true; } }
  function setUpdatesAuto(on) { try { localStorage.setItem(UPDATES_KEY, on ? '1' : '0'); } catch (e) { /* ignore */ } }
  const plainNotes = s => String(s).replace(/\r\n?/g, '\n').replace(/^#{1,6}\s+/gm, '').replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1').replace(/\[([^\]\n]+)\]\((?:https?:[^)\s]+)\)/g, '$1').replace(/^(\s*)[-*]\s+/gm, '$1• ').trim();
  function updateErrorText(s) {
    s = String(s || '');
    if (/valid release JSON|\b404\b/i.test(s)) return 'GitHub did not give the update information. A new release is probably still being prepared (its files appear about twenty minutes after it is published): try again later.';
    if (/platform\b.*\bnot found|`platforms`/i.test(s)) return 'The newest release has no update for this system yet (its files may still be building): try again later.';
    if (/signature|minisign/i.test(s)) return 'The update did not carry a valid BlueMolDraft signature, so nothing was installed. Download the new version from the Releases page instead.';
    if (/error sending request|dns|resolve|connect|network|timed? ?out|unreachable|offline|tls|certificate/i.test(s)) return 'BlueMolDraft could not reach GitHub. Check the internet connection (and any proxy or firewall), then try again.';
    return 'The check did not succeed.';
  }
  /** Help › Check for updates (manual), or the check at start-up, on unless unticked (quiet unless there is a new version). */
  async function checkUpdates(manual) {
    manual = manual !== false;
    const up = BD.native.updates, el = BD.ui.el;
    if (!up) { if (manual) toast('Updates come with the desktop app; this is the web page.'); return; }
    let r;
    try { r = await up.check(); } catch (e) { r = { supported: up.supported, available: false, error: String((e && e.message) || e) }; }
    r = r || {};
    if (!manual) { if (r.available) toast('BlueMolDraft ' + r.version + ' is available: Help › Check for updates.'); return; }
    const auto = el('input', { type: 'checkbox', 'data-upd': 'auto' });
    auto.checked = updatesAuto();
    const box = r.supported === false ? [] : [el('label.dlg-check', auto, ' Check for updates when BlueMolDraft starts'),
      el('p.dlg-note', 'A check asks GitHub for the latest release and sends nothing else. It never happens unless you ask or tick this box, and BlueMolDraft uses the network for nothing else (PubChem only when you allow it).')];
    const keep = () => { if (r.supported !== false) setUpdatesAuto(auto.checked); };
    if (!r.available) {
      await BD.ui.dialog({ title: 'Updates', body: el('div.upd', el('p', r.supported === false && r.error ? r.error : r.error ? updateErrorText(r.error) : 'BlueMolDraft ' + r.current + ' is the latest version.'),
        r.error && r.supported !== false ? el('p.dlg-note', 'The updater said: ' + r.error) : null, box) });
      keep();
      return;
    }
    const self = up.selfInstall !== false;
    const v = await BD.ui.dialog({ title: 'BlueMolDraft ' + r.version + ' is available', body: el('div.upd',
      el('p', 'You have version ' + r.current + (r.date ? '; this one was released on ' + String(r.date).slice(0, 10) : '') + '.'),
      r.notes ? el('div.upd-notes', plainNotes(r.notes)) : null,
      self ? null : el('p.dlg-note', 'This is a .deb installation: install the new .deb package from the Releases page to update.'), box),
    buttons: [{ label: 'Later', value: null }, { label: self ? 'Install and restart' : 'Open the Releases page', value: 'go', primary: true }] });
    keep();
    if (v !== 'go') return;
    if (!self) { up.openReleases(); return; }
    if (!(await confirmDiscard())) return;
    toast('Downloading and installing the update…');
    try { await up.install(); } catch (e) { const m = String((e && e.message) || e); toast('The update was not installed. ' + updateErrorText(m) + ' (' + m + ')', true); }
  }

  /** Insert › Energy profile from a table: names and energies (typed, pasted or opened from a file) become a profile
   *  drawn to scale, with its branches. file: {name, bytes} of a table opened with File › Open. */
  async function newProfileFromTable(file) {
    const d = activeDoc();
    const res = await BD.profileEditor.open({ styleId: d.styleId, file: file && file.bytes ? file : null });
    if (!res || res === 'delete') return;
    const r = BD.profiles.fromTable(res.text, 0, 0, { input: res.input, settings: res.settings });
    if (!r.profile) { toast(r.errors[0] || 'The table has no points.', true); return; }
    r.profile.paths = res.paths || {};
    editor.insertProfile(r.profile);
    setRailTool('profile');
    editor.fitView();
    const n = r.profile.points.length, paths = BD.profiles.pathsOf(r.profile).length;
    toast(`Energy profile with ${n} point${n > 1 ? 's' : ''}` + (paths > 1 ? ` on ${paths} pathways` : '') + (r.warnings.length ? ` (${r.warnings.length} note${r.warnings.length > 1 ? 's' : ''}: ${r.warnings[0]})` : ''));
  }
  /** Tables (CSV, TSV, Excel, OpenDocument) open as a new energy profile. */
  const isTableFile = name => /\.(csv|tsv|xlsx|xlsm|ods)$/i.test(String(name || ''));

  // ---------------- Boot & Event Wiring ----------------
  function setRailTool(t) {
    const btn = $(`#tool-rail .tool-btn[data-tool="${t}"]`);
    if (btn) btn.click();
  }
  function wireUI() {
    const selStyle = $('#sel-style');
    for (const st of BD.styles.list()) {
      const opt = document.createElement('option');
      opt.value = st.id;
      opt.textContent = st.name;
      opt.title = st.description;
      selStyle.appendChild(opt);
    }
    selStyle.onchange = e => {
      const doc = activeDoc();
      pushSnapshot(doc);
      doc.styleId = e.target.value;
      editor.render();
      toast(`Style: ${BD.styles.get(doc.styleId).name}`);
    };

    // menus
    $$('[data-dd]').forEach(btn => {
      btn.onclick = e => {
        e.stopPropagation();
        const target = $('#' + btn.dataset.dd);
        const wasOpen = target.classList.contains('open');
        $$('.dropdown').forEach(d => d.classList.remove('open'));
        if (!wasOpen) target.classList.add('open');
      };
    });
    document.addEventListener('click', () => $$('.dropdown').forEach(d => d.classList.remove('open')));
    $('#act-updates').style.display = BD.native.updates ? '' : 'none';

    // File
    const need = fn => () => { const m = selectedMol(); if (!m || !m.atoms.length) { toast('Draw or select a molecule first', true); return; } fn(m); };
    $('#act-new').onclick = () => createDoc();
    $('#act-open').onclick = openFiles;
    $('#file-input').onchange = e => { openBrowserFiles(e.target.files); e.target.value = ''; };
    $('#act-save').onclick = () => saveDoc(false);
    $('#act-save-as').onclick = () => saveDoc(true);
    $('#act-paste-struct').onclick = openPasteModal;
    $('#act-save-cdxml').onclick = () => saveFile(baseName(activeDoc()) + '.cdxml', BD.cdxml.toCDXML(activeDoc()));
    $('#act-save-mol').onclick = need(m => saveFile(safeName(m.title || baseName(activeDoc())) + '.mol', BD.engine.toMol(m)));
    $('#act-save-sdf').onclick = () => { const d = activeDoc(); if (!d.molecules.length) { toast('The drawing has no molecules', true); return; } saveFile(baseName(d) + '.sdf', BD.engine.toSdf(d.molecules)); };
    $('#act-save-rxn').onclick = () => {
      const d = activeDoc(), rxn = BD.reactions.interpretReaction(d);
      if (!rxn.reactants.length || !rxn.products.length) { toast('A reaction needs molecules on both sides of an arrow', true); return; }
      saveFile(baseName(d) + '.rxn', BD.cdxml.toRXN(rxn.reactants, rxn.products));
    };
    $('#act-send-bluemolecule').onclick = () => sendTo3D();
    $('#act-send-spectrum').onclick = () => sendSpectrum();
    $('#act-save-smi').onclick = () => { const d = activeDoc(); if (!d.molecules.length) { toast('The drawing has no molecules', true); return; } saveFile(baseName(d) + '.smi', d.molecules.map(m => BD.engine.toSmiles(m) + (m.title ? ' ' + m.title.replace(/\s+/g, '_') : '')).join('\n') + '\n'); };
    $('#act-export-svg').onclick = () => exportFigure('svg');
    $('#act-export-pdf').onclick = () => exportFigure('pdf');
    $('#act-export-eps').onclick = () => exportFigure('eps');
    $('#act-export-png').onclick = () => exportFigure('png');
    $('#act-export-tiff').onclick = () => exportFigure('tiff');
    $('#act-export-jpeg').onclick = () => exportFigure('jpeg');
    $('#act-figure-settings').onclick = figureSettings;

    // Edit
    $('#act-undo').onclick = undo;
    $('#act-redo').onclick = redo;
    const doCopy = () => {
      const mols = editor.copySelection();
      if (!mols) { toast('Nothing selected to copy', true); return; }
      copyText(mols.map(m => BD.engine.toSmiles(m)).join('.'), `Copied ${mols.length > 1 ? mols.length + ' molecules' : 'the molecule'} (SMILES on the clipboard)`);
    };
    const doPaste = () => { if (!editor.paste()) openPasteModal(); };
    $('#act-copy').onclick = doCopy;
    $('#act-paste').onclick = doPaste;
    $('#act-delete').onclick = () => { if (!editor.deleteSelection()) toast('Nothing selected', true); };
    $('#act-select-all').onclick = () => editor.handleHotkey({ key: 'a', ctrlKey: true, target: document.body });
    $('#act-copy-smiles').onclick = need(m => copyText(BD.engine.toSmiles(m), 'Copied SMILES'));
    $('#act-copy-inchi').onclick = need(async m => {
      const res = await BD.engine.getInchi(m);
      if (!res.inchi) { toast('InChI needs RDKit, which has not loaded', true); return; }
      copyText(`${res.inchi}\nInChIKey=${res.inchiKey}`, 'Copied InChI and InChIKey');
    });
    $('#act-copy-mol').onclick = need(m => copyText(BD.engine.toMol(m), 'Copied the molfile'));
    $('#act-copy-cdxml').onclick = () => copyText(BD.cdxml.toCDXML(activeDoc()), 'Copied ChemDraw XML');
    $('#act-copy-svg').onclick = () => copyText(BD.render.exportSVG(activeDoc(), { transparent: state.figure.transparent }), 'Copied SVG');
    $('#act-new-profile').onclick = () => newProfileFromTable();
    $('#act-profile-tool').onclick = () => setRailTool('profile');
    $('#act-pen-tool').onclick = () => setRailTool('pen');
    $('#act-clear').onclick = () => {
      const d = activeDoc();
      pushSnapshot(d);
      d.molecules = []; d.arrows = []; d.curvedArrows = []; d.annotations = []; d.reagentTable = []; d.profiles = []; d.shapes = [];
      onDocChanged();
      editor.render();
    };

    // Structure
    const doClean2D = () => {
      const d = activeDoc(), m = selectedMol();
      if (!m || !m.atoms.length) return;
      pushSnapshot(d);
      const cleaned = BD.engine.clean2D(m, { bondLength: BD.styles.get(d.styleId).bondLength });
      cleaned.title = m.title; cleaned.titleKey = m.titleKey;
      d.molecules[d.molecules.findIndex(x => x.id === m.id)] = cleaned;
      onDocChanged();
      editor.render();
      toast('Cleaned up the structure');
    };
    $('#act-clean-2d').onclick = doClean2D;
    $('#act-clean-3d').onclick = () => { state.activeTab = '3dbio'; $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === '3dbio')); renderPanel(); };
    $('#act-expand-abbr').onclick = need(m => {
      pushSnapshot();
      const exp = BD.engine.expandAbbreviations(m);
      m.atoms = exp.atoms; m.bonds = exp.bonds;
      onDocChanged();
      editor.render();
    });
    $('#act-check-chem').onclick = () => {
      runChemistryNow();
      state.activeTab = 'props';
      $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === 'props'));
      renderPanel();
      toast(state.issues.length ? `${state.issues.length} note(s) about the chemistry: see Properties` : 'No valence or charge problems found');
    };
    $('#act-toggle-stereo').onclick = () => { state.showStereo = !state.showStereo; $('#act-toggle-stereo').classList.toggle('checked', state.showStereo); editor.render(); };
    $('#act-toggle-map').onclick = () => { state.showMapNos = !state.showMapNos; $('#act-toggle-map').classList.toggle('checked', state.showMapNos); editor.render(); };
    $('#act-map-rxn').onclick = () => {
      const rxn = BD.reactions.interpretReaction(activeDoc());
      if (!rxn.reactants.length || !rxn.products.length) { toast('A reaction needs molecules on both sides of an arrow', true); return; }
      pushSnapshot();
      const res = BD.reactions.mapReactionAtoms(rxn.reactants, rxn.products);
      state.showMapNos = true;
      onDocChanged();
      editor.render();
      toast(`Mapped ${res.mapped} atoms`);
    };
    $('#act-tautomers').onclick = () => {
      state.activeTab = 'props';
      $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === 'props'));
      const m = selectedMol();
      if (m) state.tautomers = BD.engine.findTautomers(m, { max: 8 });
      renderPanel();
    };
    $('#act-pubchem-link').onclick = need(m => BD.native.openUrl(BD.fetchdb.pubchemSearchUrl(BD.engine.toSmiles(m))));
    $('#act-reaxys-link').onclick = need(m => BD.native.openUrl(BD.fetchdb.reaxysSearchUrl(BD.engine.toSmiles(m))));

    // Help
    $('#act-help').onclick = showHelpModal;
    $('#act-user-guide').onclick = () => BD.native.openUrl('https://github.com/fred4h/BlueMolDraft/blob/main/docs/user-guide.md');
    $('#act-report').onclick = () => BD.native.openUrl('https://github.com/fred4h/BlueMolDraft/issues');
    $('#act-updates').onclick = () => checkUpdates(true);
    $('#act-about').onclick = about;
    const brand = $('.brand');
    if (brand) { brand.style.cursor = 'pointer'; brand.title = 'About BlueMolDraft'; brand.onclick = about; }

    // modes, fit, theme
    $('#mode-structure').onclick = () => setMode('structure');
    $('#mode-draw').onclick = () => setMode('draw');
    $('#act-fit').onclick = () => editor.fitView();
    $('#act-theme').onclick = () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', state.theme);
      try { localStorage.setItem('bluedraft.theme', state.theme); } catch (e) { /* ignore */ }
      const d = activeDoc();
      if (d && (d.styleId === 'bluemoldraft-dark' || d.styleId === 'bluemoldraft-light')) {
        d.styleId = state.theme === 'dark' ? 'bluemoldraft-dark' : 'bluemoldraft-light';
        syncToolbarToDoc();
      }
      editor.render();
      renderSpectrumPlot();
      if (state.viewer3d) state.viewer3d.render();
    };

    // tools
    const TOOL_HINTS = {
      profile: 'Profile: click = minimum · Shift+click = transition state · drag a level = move it · drag a text = move the text · corner handle = resize · double-click = edit (the axes: the table) · Esc = new profile',
      pen: 'Pen: click = corner · drag = curve · Shift = 15° · click the first point = close · double-click or Enter = finish'
    };
    $$('#tool-rail .tool-btn').forEach(btn => {
      btn.onclick = () => {
        $$('#tool-rail .tool-btn').forEach(b => b.classList.remove('on'));
        btn.classList.add('on');
        const t = btn.dataset.tool;
        editor.setTool(t);
        if (TOOL_HINTS[t]) { const sm = $('#status-msg'); if (sm) sm.textContent = TOOL_HINTS[t]; }
        if (t === 'bond') editor.setBondStyle(parseFloat(btn.dataset.order || '1'), btn.dataset.stereo || 'none');
        if (t === 'ring') editor.setRingConfig(parseInt(btn.dataset.ring || '6', 10), btn.dataset.arom === '1');
        if (t === 'arrow') editor.setArrowKind(btn.dataset.arrow || 'forward');
      };
    });
    $$('.qel').forEach(btn => {
      btn.onclick = () => {
        $$('.qel').forEach(b => b.classList.remove('on'));
        btn.classList.add('on');
        editor.setElement(btn.dataset.el);
        const cur = editor.getTool();
        if (cur !== 'bond' && cur !== 'chain') setRailTool('bond');
      };
    });

    // side panel
    $$('#tabs button').forEach(btn => {
      btn.onclick = () => {
        $$('#tabs button').forEach(b => b.classList.remove('on'));
        btn.classList.add('on');
        state.activeTab = btn.dataset.tab;
        renderPanel();
        if (state.activeTab === 'spectra' && state.spectraState === 'stale') simulateSpectraNow();
      };
    });

    // spectrum plot
    $('#spec-h1').onclick = () => setPlotMode('h1');
    $('#spec-c13').onclick = () => setPlotMode('c13');
    $('#spec-ms').onclick = () => setPlotMode('ms');
    $('#btn-sim-spectra-head').onclick = simulateSpectraNow;
    $('#btn-sim-spectra-overlay').onclick = simulateSpectraNow;
    $('#chk-auto-spectra').onchange = e => {
      state.autoSpectra = !!e.target.checked;
      updateDiffuseOverlay();
      if (state.autoSpectra && state.spectraState === 'stale') { clearTimeout(spectraTimer); spectraTimer = setTimeout(simulateSpectraNow, 1400); }
    };
    $('#act-toggle-plot').onclick = () => {
      state.plotCollapsed = !state.plotCollapsed;
      $('#center').classList.toggle('plot-collapsed', state.plotCollapsed);
      $('#act-toggle-plot').textContent = state.plotCollapsed ? 'Expand' : 'Collapse';
      if (!state.plotCollapsed) { if (state.spectraState === 'stale' && state.autoSpectra) simulateSpectraNow(); else renderSpectrumPlot(); }
      setTimeout(() => editor.render(), 50);
    };

    // resizers
    const resV = $('#resizer-v');
    resV.addEventListener('pointerdown', e => {
      const startX = e.clientX;
      const startW = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--sidebar-w'), 10) || 390;
      const onMove = ev => { document.documentElement.style.setProperty('--sidebar-w', Math.max(260, Math.min(640, startW - (ev.clientX - startX))) + 'px'); };
      const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); editor.render(); };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
    const resH = $('#resizer-h');
    resH.addEventListener('pointerdown', e => {
      const startY = e.clientY;
      const startH = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--plot-h'), 10) || 210;
      const onMove = ev => { document.documentElement.style.setProperty('--plot-h', Math.max(90, Math.min(420, startH - (ev.clientY - startY))) + 'px'); renderSpectrumPlot(); };
      const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); editor.render(); };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    // keyboard
    window.addEventListener('keydown', e => {
      if (BD.ui.isOpen()) return;
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      const inField = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT');
      if (e.key === 'F1') { e.preventDefault(); showHelpModal(); return; }
      if (mod && k === 's') { e.preventDefault(); saveDoc(e.shiftKey); return; }
      if (mod && k === 'o') { e.preventDefault(); openFiles(); return; }
      if (mod && k === 'n') { e.preventDefault(); createDoc(); return; }
      if (inField) return;
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && k === 'y') { e.preventDefault(); redo(); return; }
      if (mod && e.shiftKey && k === 'k') { e.preventDefault(); doClean2D(); return; }
      if (mod && e.shiftKey && k === 'v') { e.preventDefault(); openPasteModal(); return; }
      if (mod && k === 'c' && !e.shiftKey) { if (window.getSelection && String(window.getSelection())) return; e.preventDefault(); doCopy(); return; }
      if (mod && k === 'v' && !e.shiftKey) { e.preventDefault(); doPaste(); return; }
      if (mod && k === '0') { e.preventDefault(); editor.fitView(); return; }
      if (mod && (k === '=' || k === '+')) { e.preventDefault(); editor.zoomBy(1.2); return; }
      if (mod && k === '-') { e.preventDefault(); editor.zoomBy(1 / 1.2); return; }
      if (editor && editor.handleHotkey(e)) e.preventDefault();
    });

    // files dropped on the window (the desktop app passes drops to the page)
    window.addEventListener('dragover', e => { if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    window.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) { e.preventDefault(); openBrowserFiles(e.dataTransfer.files); } });
    window.addEventListener('beforeunload', e => { if (BD.native.kind !== 'tauri-app' && state.docs.some(d => d.dirty)) { e.preventDefault(); e.returnValue = ''; } });
    window.addEventListener('resize', () => { if (editor) editor.render(); renderSpectrumPlot(); });
  }

  function boot() {
    try {
      const th = localStorage.getItem('bluedraft.theme');
      if (th === 'light' || th === 'dark') { state.theme = th; document.documentElement.setAttribute('data-theme', th); }
      const f = JSON.parse(localStorage.getItem('bluedraft.figure') || 'null');
      if (f && typeof f === 'object') Object.assign(state.figure, f);
    } catch (e) { /* defaults */ }
    editor = BD.canvas2d.mountEditor($('#bd-svg'), {
      getDoc: activeDoc,
      getSelectedMol: selectedMol,
      getStereoMap: () => state.stereoMap,
      getIssues: () => state.issues,
      getHighlightAtoms: () => state.highlightAtoms,
      getSelAtoms: () => state.selAtoms,
      getSelBonds: () => state.selBonds,
      getFlag: k => state[k],
      setSelectedMolId: id => { state.selectedMolId = id; },
      setSelection: (atoms, bonds) => { state.selAtoms = new Set(atoms); state.selBonds = new Set(bonds); quickHud(selectedMol()); },
      pushSnapshot,
      onDocChanged,
      undo,
      prompt: (title, label, value, opts) => BD.ui.prompt(title, label, value, opts),
      onCleaveResult: res => {
        state.cleaveResult = res;
        if (res.fragments.length) {
          state.activeTab = 'spectra';
          $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === 'spectra'));
          renderPanel();
          toast(`Cut ${res.cutBonds.length} bond(s): ${res.fragments.length} fragment(s)`);
        }
      }
    });

    wireUI();

    // a welcome drawing; files given to the desktop app replace it as long as it is untouched
    const aspirin = BD.engine.parseSmiles('CC(=O)Oc1ccccc1C(=O)O');
    aspirin.title = 'Aspirin';
    createDoc('Aspirin', aspirin);
    renderPanel();
    updateTitle();
    BD.native.onOpenFile(h => openHandle(h));

    BD.engine.initRDKit().then(rd => {
      $('#status-engine').textContent = rd ? 'OpenChemLib 9.26 · RDKit ready' : 'OpenChemLib 9.26 (InChI unavailable)';
      const mol = selectedMol();
      state.inchiFor = null; state.inchiAsked = null;
      if (rd && mol && mol.atoms.length && state.activeTab === 'props') requestInchi(mol);
    });
    const T = window.BD_TAURI || {};
    // one-off work that would otherwise land on the first stroke
    const idle = window.requestIdleCallback || (f => setTimeout(f, 1500));
    idle(() => BD.engine.warmUp(), { timeout: 4000 });
    if (!T.selfTest) setTimeout(offerRecovery, 600);
    if (BD.native.updates && BD.native.updates.supported && updatesAuto() && !T.selfTest) setTimeout(() => checkUpdates(false), 8000);
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    window.addEventListener('DOMContentLoaded', boot);
  }
  /** After a script changed the document directly: chemistry, panels, title and view brought up to date. */
  function refresh() { syncToolbarToDoc(); onDocChanged({ immediate: true }); updateTitle(); renderPanel(); if (editor) editor.fitView(); }
  BD.app = { state, version: VERSION, activeDoc, selectedMol, importAnyText, insertText, saveDoc, openFiles, exportFigure, checkUpdates, about, refresh, sendTo3D, sendSpectrum, get editor() { return editor; } };
})(typeof window !== 'undefined' ? window : globalThis);
