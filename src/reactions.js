/* BlueMolDraft — reaction interpretation, stoichiometry/reagent table, atom mapping, atom economy, and Markush enumeration/collection.
 * Dual Browser + Node.js module attaching to BD.reactions.
 */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};

  const RAW_DENSITIES = {
    'CCO': 0.789, 'CO': 0.792, 'ClCCl': 1.326, 'ClC(Cl)Cl': 1.489, 'C1CCOC1': 0.889,
    'CN(C)C=O': 0.944, 'CS(C)=O': 1.100, 'CCOC(C)=O': 0.902, 'CC#N': 0.786,
    'CCN(CC)CC': 0.726, 'CCN(C(C)C)C(C)C': 0.742, 'CC(=O)O': 1.049, 'CC(=O)OC(C)=O': 1.082,
    'c1ccccc1': 0.876, 'Cc1ccccc1': 0.867, 'c1ccncc1': 0.982, 'O': 0.998
  };
  let CANON_DENSITIES = null;
  function getDensity(smi) {
    if (!CANON_DENSITIES) {
      CANON_DENSITIES = Object.create(null);
      const OCL = BD.engine.getOCL();
      for (const [k, v] of Object.entries(RAW_DENSITIES)) {
        CANON_DENSITIES[k] = v;
        if (OCL) {
          try { CANON_DENSITIES[OCL.Molecule.fromSmiles(k).toIsomericSmiles()] = v; } catch (e) { /* ignore */ }
        }
      }
    }
    return CANON_DENSITIES[smi] || null;
  }

  function molCenter(mol) {
    const atoms = mol.atoms || [];
    if (!atoms.length) return { x: 0, y: 0 };
    let x = 0, y = 0;
    for (const a of atoms) { x += a.x; y += a.y; }
    return { x: x / atoms.length, y: y / atoms.length };
  }

  function molBounds(mol) {
    const atoms = mol.atoms || [];
    if (!atoms.length) return { minX: 0, minY: 0, maxX: 0, maxY: 0, cx: 0, cy: 0 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const a of atoms) {
      if (a.x < minX) minX = a.x;
      if (a.y < minY) minY = a.y;
      if (a.x > maxX) maxX = a.x;
      if (a.y > maxY) maxY = a.y;
    }
    return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
  }

  /** Interpret canvas molecules and arrows into reactants, conditions, and products. */
  function interpretReaction(doc) {
    const mols = (doc.molecules || []).filter(m => m.atoms && m.atoms.length > 0);
    const arrows = doc.arrows || [];
    if (!arrows.length) {
      return { hasReaction: false, reactants: mols, reagents: [], products: [], arrow: null };
    }
    const arr = arrows[0];
    const axMid = (arr.x1 + arr.x2) / 2;
    const ayMid = (arr.y1 + arr.y2) / 2;
    const minAx = Math.min(arr.x1, arr.x2) - 18;
    const maxAx = Math.max(arr.x1, arr.x2) + 18;
    const forwardDir = arr.x2 >= arr.x1 ? 1 : -1;

    const reactants = [], reagents = [], products = [];
    for (const m of mols) {
      const c = molCenter(m);
      if (c.x >= minAx && c.x <= maxAx && Math.abs(c.y - ayMid) > 12) {
        reagents.push(m);
      } else if ((c.x - axMid) * forwardDir < 0) {
        reactants.push(m);
      } else {
        products.push(m);
      }
    }
    reactants.sort((a, b) => molCenter(a).x - molCenter(b).x);
    products.sort((a, b) => molCenter(a).x - molCenter(b).x);

    return { hasReaction: true, reactants, reagents, products, arrow: arr };
  }

  function atomFormulaCounts(mol) {
    // from the element counts BlueMolDraft keeps per structure (calcProperties is remembered until the molecule changes)
    const counts = {};
    for (const c of BD.engine.calcProperties(mol).composition) counts[c.symbol] = c.count;
    return counts;
  }

  /** Check stoichiometric atom balance and compute atom economy across reactants -> products. */
  function analyzeBalance(reactants, products) {
    const rSum = {}, pSum = {};
    let rMW = 0, pMW = 0;
    for (const m of reactants) {
      const props = BD.engine.calcProperties(m);
      rMW += props.molecularWeight;
      const c = atomFormulaCounts(m);
      for (const [k, v] of Object.entries(c)) rSum[k] = (rSum[k] || 0) + v;
    }
    for (const m of products) {
      const props = BD.engine.calcProperties(m);
      pMW += props.molecularWeight;
      const c = atomFormulaCounts(m);
      for (const [k, v] of Object.entries(c)) pSum[k] = (pSum[k] || 0) + v;
    }
    const allSyms = new Set([...Object.keys(rSum), ...Object.keys(pSum)]);
    const delta = {};
    let balanced = true;
    for (const s of allSyms) {
      const d = (pSum[s] || 0) - (rSum[s] || 0);
      if (d !== 0) { balanced = false; delta[s] = d; }
    }
    const atomEconomy = rMW > 0 && pMW > 0 ? +((pMW / rMW) * 100).toFixed(1) : 0;
    return { balanced, reactantAtoms: rSum, productAtoms: pSum, delta, atomEconomy };
  }

  /** Build or recalculate a live Stoichiometry / Reagent Table from interpreted reaction roles. */
  function buildStoichiometry(doc, prevRows) {
    const rxn = interpretReaction(doc);
    const prevById = new Map((prevRows || []).map(r => [r.molId, r]));
    const rows = [];

    const addRole = (mol, role) => {
      const props = BD.engine.calcProperties(mol);
      const prev = prevById.get(mol.id);
      const smi = props.smiles;
      const density = prev && prev.density ? prev.density : getDensity(smi);
      rows.push({
        molId: mol.id,
        role,
        name: mol.title || BD.engine.structureToName(mol) || props.formula,
        formula: props.formula,
        mw: props.molecularWeight,
        exactMass: props.exactMass,
        smiles: smi,
        density,
        limiting: prev ? !!prev.limiting : false,
        equiv: prev && isFinite(prev.equiv) ? prev.equiv : (role === 'catalyst' ? 0.05 : 1.0),
        mmol: prev && isFinite(prev.mmol) ? prev.mmol : 1.0,
        massMg: prev && isFinite(prev.massMg) ? prev.massMg : null,
        volumeUl: null,
        yieldPct: prev && isFinite(prev.yieldPct) ? prev.yieldPct : 100
      });
    };

    rxn.reactants.forEach(m => addRole(m, 'reactant'));
    rxn.reagents.forEach(m => addRole(m, 'reagent'));
    rxn.products.forEach(m => addRole(m, 'product'));

    // Ensure exactly one limiting reactant when reactants exist
    const reactantRows = rows.filter(r => r.role === 'reactant');
    if (reactantRows.length && !reactantRows.some(r => r.limiting)) {
      reactantRows[0].limiting = true;
      reactantRows[0].equiv = 1.0;
    }

    return recalculateStoichiometry(rows);
  }

  function recalculateStoichiometry(rows) {
    const out = rows.map(r => Object.assign({}, r));
    const lim = out.find(r => r.limiting) || out.find(r => r.role === 'reactant') || out[0];
    if (!lim) return out;

    const baseMmol = isFinite(lim.mmol) && lim.mmol > 0 ? lim.mmol : 1.0;
    lim.mmol = +baseMmol.toFixed(3);
    lim.equiv = 1.0;

    for (const r of out) {
      if (r.role === 'product') {
        r.mmol = +(baseMmol * (r.equiv || 1.0)).toFixed(3);
        const theoMg = r.mmol * r.mw;
        if (r.massMg !== null && isFinite(r.massMg) && theoMg > 0) {
          r.yieldPct = +((r.massMg / theoMg) * 100).toFixed(1);
        } else {
          r.massMg = +theoMg.toFixed(2);
          r.yieldPct = 100.0;
        }
      } else {
        if (!r.limiting) r.mmol = +(baseMmol * (isFinite(r.equiv) ? r.equiv : 1.0)).toFixed(3);
        r.massMg = +(r.mmol * r.mw).toFixed(2);
      }
      r.volumeUl = r.density && r.density > 0 ? +((r.massMg / r.density)).toFixed(1) : null;
    }
    return out;
  }

  /** Automatically assign atom-atom map numbers across reactants and products via MCS / element-degree matching. */
  function mapReactionAtoms(reactants, products) {
    const OCL = BD.engine.getOCL();
    if (!OCL || !reactants.length || !products.length) return { mapped: 0 };
    let nextMap = 1;
    // Clear existing map numbers
    for (const m of [...reactants, ...products]) {
      for (const a of m.atoms) a.mapNo = 0;
    }

    const mappedProdAtoms = new Set();
    for (const rMol of reactants) {
      const rOcl = BD.engine.toOCL(rMol).ocl;
      for (const pMol of products) {
        const pOcl = BD.engine.toOCL(pMol).ocl;
        try {
          const mcs = new OCL.MCS();
          mcs.set(rOcl, pOcl);
          const core = mcs.getMCS();
          if (!core || core.getAllAtoms() < 2) continue;
          const sssR = new OCL.SSSearcher();
          sssR.setFragment(core);
          sssR.setMolecule(rOcl);
          const sssP = new OCL.SSSearcher();
          sssP.setFragment(core);
          sssP.setMolecule(pOcl);
          if (sssR.findFragmentInMolecule() && sssP.findFragmentInMolecule()) {
            const matchR = sssR.getMatchList()[0];
            const matchP = sssP.getMatchList()[0];
            for (let k = 0; k < matchR.length; k++) {
              const ra = rMol.atoms[matchR[k]];
              const pa = pMol.atoms[matchP[k]];
              if (ra && pa && !ra.mapNo && !mappedProdAtoms.has(pa.id)) {
                ra.mapNo = nextMap;
                pa.mapNo = nextMap;
                mappedProdAtoms.add(pa.id);
                nextMap++;
              }
            }
          }
        } catch (e) { /* fallback below */ }
      }
    }
    return { mapped: nextMap - 1 };
  }

  /** Detect R-group attachment labels (R, R1, R2, X...) on a Markush scaffold molecule. */
  function detectMarkushSites(mol) {
    const sites = [];
    for (const a of (mol.atoms || [])) {
      const label = (a.alias || a.symbol || '').trim();
      if (/^(R\d*|X\d*|Ar|Het)$/i.test(label) && a.Z <= 0) {
        sites.push({ atomId: a.id, label });
      }
    }
    return sites;
  }

  /** Enumerate Markush R-group combinations into concrete BlueMolDraft molecules.
   *  @param {object} scaffoldMol - molecule containing R1, R2, ... dummy vertices
   *  @param {object} rGroupMap - e.g. { R1: ['Me', 'OMe', 'F'], R2: ['Cl', 'CF3'] }
   */
  function enumerateMarkush(scaffoldMol, rGroupMap, opts) {
    const maxTotal = (opts && opts.max) || 48;
    const sites = detectMarkushSites(scaffoldMol);
    if (!sites.length) throw new Error('No Markush R-group labels (R1, R2, X...) found on scaffold');

    const keys = [...new Set(sites.map(s => s.label))];
    const lists = keys.map(k => {
      const raw = rGroupMap[k];
      const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[,;\n]+/).map(s => s.trim()).filter(Boolean);
      return arr.length ? arr : ['H'];
    });

    // Cartesian product capped at maxTotal
    let combos = [{}];
    for (let i = 0; i < keys.length; i++) {
      const next = [];
      for (const c of combos) {
        for (const val of lists[i]) {
          next.push(Object.assign({}, c, { [keys[i]]: val }));
          if (next.length >= maxTotal) break;
        }
        if (next.length >= maxTotal) break;
      }
      combos = next;
    }

    const results = [];
    for (const combo of combos) {
      const m = BD.engine.cloneMol(scaffoldMol);
      const toRemove = new Set();
      for (const site of sites) {
        const val = combo[site.label];
        const atom = m.atoms.find(a => a.id === site.atomId);
        if (!atom) continue;
        if (val === 'H') {
          toRemove.add(atom.id);
        } else if (BD.engine.ABBREVIATIONS[val]) {
          atom.alias = val;
          atom.symbol = val;
          atom.Z = 0;
        } else if (BD.el.toZ(val) > 0) {
          atom.Z = BD.el.toZ(val);
          atom.symbol = BD.el.symbol(atom.Z);
          atom.alias = null;
        } else {
          // Try SMILES substituent with optional attachment *
          try {
            const fragSmi = val.includes('*') ? val : val + '*';
            const OCL = BD.engine.getOCL();
            const oclFrag = OCL.Molecule.fromSmiles(fragSmi.replace('*', '[U]'));
            // Replace dummy via inline expansion using temporary alias registry
            BD.engine.ABBREVIATIONS['__TMP_R__'] = fragSmi;
            atom.alias = '__TMP_R__';
            atom.symbol = '__TMP_R__';
            atom.Z = 0;
            const expanded = BD.engine.expandAbbreviations(m);
            delete BD.engine.ABBREVIATIONS['__TMP_R__'];
            m.atoms = expanded.atoms;
            m.bonds = expanded.bonds;
            void oclFrag;
          } catch (e) {
            atom.alias = val;
            atom.symbol = val;
          }
        }
      }
      if (toRemove.size) {
        m.atoms = m.atoms.filter(a => !toRemove.has(a.id));
        m.bonds = m.bonds.filter(b => !toRemove.has(b.a1) && !toRemove.has(b.a2));
      }
      const cleaned = BD.engine.clean2D(m, { bondLength: (opts && opts.bondLength) || 36 });
      const props = BD.engine.calcProperties(cleaned);
      cleaned.title = keys.map(k => `${k}=${combo[k]}`).join(', ');
      cleaned.markushAssignment = combo;
      cleaned.properties = props;
      results.push(cleaned);
    }
    return results;
  }

  /** Collect a series of molecules into a common MCS core scaffold + R-group substituent summary. */
  function collectMarkush(mols) {
    const OCL = BD.engine.getOCL();
    if (!OCL || !mols || mols.length < 2) throw new Error('Need at least 2 molecules to collect into a Markush scaffold');
    let coreOcl = BD.engine.toOCL(mols[0]).ocl;
    for (let i = 1; i < mols.length; i++) {
      const mcs = new OCL.MCS();
      mcs.set(coreOcl, BD.engine.toOCL(mols[i]).ocl);
      const nextCore = mcs.getMCS();
      if (nextCore && nextCore.getAllAtoms() > 0) coreOcl = nextCore;
    }
    const coreMol = BD.engine.fromOCL(coreOcl, { inventCoords: true });
    coreMol.title = 'Shared Core Scaffold';
    const coreSmiles = coreOcl.toIsomericSmiles();

    const rows = mols.map((m, idx) => {
      const props = BD.engine.calcProperties(m);
      return {
        index: idx + 1,
        title: m.title || `Compound ${idx + 1}`,
        smiles: props.smiles,
        formula: props.formula,
        mw: props.molecularWeight,
        deltaMass: +(props.molecularWeight - BD.engine.calcProperties(coreMol).molecularWeight).toFixed(2)
      };
    });
    return { coreMol, coreSmiles, rows };
  }

  BD.reactions = {
    DENSITIES: RAW_DENSITIES,
    getDensity,
    molBounds,
    interpretReaction,
    analyzeBalance,
    buildStoichiometry,
    recalculateStoichiometry,
    mapReactionAtoms,
    detectMarkushSites,
    enumerateMarkush,
    collectMarkush
  };
})(typeof window !== 'undefined' ? window : globalThis);
