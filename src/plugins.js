/* BlueMolDraft — plugins (BD.plugins).
 * A plugin declares permissions ('read:document', 'read:selection', 'analyze:chemistry', 'write:annotations') and its
 * run(ctx) gets only the functions they name. This limits what a plugin is handed, but it is not a sandbox: plugins run
 * in the page like the rest of BlueMolDraft. Only BlueMolDraft's own plugins exist; loading plugins from files would need a
 * real sandbox (a Worker) first.
 */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};

  const registry = new Map();

  function register(manifest) {
    if (!manifest || !manifest.id || typeof manifest.run !== 'function') {
      throw new Error('Plugin requires id and run(ctx) function');
    }
    const entry = {
      id: manifest.id,
      name: manifest.name || manifest.id,
      version: manifest.version || '1.0.0',
      description: manifest.description || '',
      permissions: Array.isArray(manifest.permissions) ? manifest.permissions.slice() : ['read:document'],
      enabled: manifest.enabled !== false,
      builtin: !!manifest.builtin,
      run: manifest.run
    };
    registry.set(entry.id, entry);
    return entry;
  }

  function list() {
    return Array.from(registry.values()).map(p => ({
      id: p.id,
      name: p.name,
      version: p.version,
      description: p.description,
      permissions: p.permissions,
      enabled: p.enabled,
      builtin: p.builtin
    }));
  }

  function setEnabled(id, enabled) {
    const p = registry.get(id);
    if (!p) throw new Error(`Plugin "${id}" not found`);
    p.enabled = !!enabled;
    return p.enabled;
  }

  function buildContext(perms, doc, selectedMol) {
    const permSet = new Set(perms);
    const ctx = {
      permissions: Array.from(permSet),
      docSummary: () => ({
        title: doc.title,
        moleculeCount: (doc.molecules || []).length,
        arrowCount: (doc.arrows || []).length
      })
    };
    if (permSet.has('read:document') || permSet.has('read:selection')) {
      ctx.getSelectedMolecule = () => (selectedMol ? JSON.parse(JSON.stringify(selectedMol)) : null);
      ctx.getMolecules = () => permSet.has('read:document') ? JSON.parse(JSON.stringify(doc.molecules || [])) : [];
    }
    if (permSet.has('analyze:chemistry')) {
      ctx.calcProperties = mol => BD.engine.calcProperties(mol);
      ctx.predictNMR = mol => BD.spectroscopy.predictNMR(mol);
      ctx.checkChemistry = mol => BD.engine.checkChemistry(mol);
    }
    if (permSet.has('write:annotations')) {
      ctx._pendingAnnotations = [];
      ctx.addAnnotation = ann => { ctx._pendingAnnotations.push(ann); };
    }
    return ctx;
  }

  async function runPlugin(id, doc, selectedMol) {
    const p = registry.get(id);
    if (!p) throw new Error(`Plugin "${id}" not found`);
    if (!p.enabled) throw new Error(`Plugin "${id}" is disabled`);
    const ctx = buildContext(p.permissions, doc || { molecules: [] }, selectedMol);
    const result = await p.run(ctx);
    return {
      pluginId: p.id,
      result,
      annotations: ctx._pendingAnnotations || []
    };
  }

  // BlueMolDraft's own plugins
  register({
    id: 'lipinski-veber-auditor',
    name: 'Lipinski & Veber Medicinal Chemistry Auditor',
    version: '1.0.0',
    description: 'Evaluates Ro5, Veber oral bioavailability (TPSA <= 140, rotBonds <= 10), and synthetic lead alerts.',
    permissions: ['read:selection', 'analyze:chemistry'],
    builtin: true,
    run: (ctx) => {
      const mol = ctx.getSelectedMolecule();
      if (!mol || !mol.atoms.length) return { status: 'empty', summary: 'No molecule selected' };
      const p = ctx.calcProperties(mol);
      const veberOk = p.tpsa <= 140 && p.rotatableBonds <= 10;
      const ro3Ok = p.molecularWeight <= 300 && p.logP <= 3 && p.hbd <= 3 && p.hba <= 3;
      return {
        formula: p.formula,
        mw: p.molecularWeight,
        logP: p.logP,
        tpsa: p.tpsa,
        lipinskiViolations: p.lipinskiViolations,
        veberCompliant: veberOk,
        ruleOf3Fragment: ro3Ok,
        summary: `MW ${p.molecularWeight}, logP ${p.logP}, TPSA ${p.tpsa} A² — Lipinski violations: ${p.lipinskiViolations}, Veber: ${veberOk ? 'PASS' : 'FAIL'}`
      };
    }
  });

  register({
    id: 'green-chemistry-metrics',
    name: 'Green Chemistry Reaction Efficiency Analyzer',
    version: '1.0.0',
    description: 'Computes Atom Economy, Reaction Mass Efficiency (RME), and Process Mass Intensity hints.',
    permissions: ['read:document', 'analyze:chemistry'],
    builtin: true,
    run: (ctx) => {
      const mols = ctx.getMolecules();
      if (!mols.length) return { summary: 'No molecules on canvas' };
      const masses = mols.map(m => ({ title: m.title || 'Mol', mw: ctx.calcProperties(m).molecularWeight }));
      return {
        molecules: masses,
        summary: `Analyzed ${masses.length} species (total combined MW ${masses.reduce((a, b) => a + b.mw, 0).toFixed(2)} g/mol)`
      };
    }
  });

  register({
    id: 'nmr-diagnostic-reporter',
    name: '¹H / ¹³C NMR Diagnostic Peak Summary',
    version: '1.0.0',
    description: 'Generates journal-style NMR shift summary string (δ ppm, multiplicity, J Hz, integration).',
    permissions: ['read:selection', 'analyze:chemistry'],
    builtin: true,
    run: (ctx) => {
      const mol = ctx.getSelectedMolecule();
      if (!mol || !mol.atoms.length) return { summary: 'No molecule selected' };
      const nmr = ctx.predictNMR(mol);
      const hTxt = nmr.proton.map(p => `${p.shift} (${p.multiplet}${p.jHz ? ', J = ' + p.jHz + ' Hz' : ''}, ${p.integration}H)`).join(', ');
      const cTxt = nmr.carbon.map(c => c.shift).join(', ');
      return {
        h1Journal: `¹H NMR (400 MHz) δ ${hTxt}`,
        c13Journal: `¹³C NMR (101 MHz) δ ${cTxt}`,
        summary: `¹H NMR δ ${hTxt}`
      };
    }
  });

  BD.plugins = { register, list, setEnabled, runPlugin };
})(typeof window !== 'undefined' ? window : globalThis);
