/* BlueMolDraft — unified chemistry kernel (BD.engine).
 * Combines OpenChemLib (SMILES, MOL/SDF, 2D clean, CIP R/S & E/Z, MMFF94 3D conformers, logP/logS/TPSA/druglikeness)
 * with RDKit WASM (InChI/InChIKey, SMARTS, descriptors), plus offline superatom expansion, tautomer enumeration,
 * valence validation, pKa estimation, and IUPAC/CAS Name <-> Structure translation (with local OPSIN sidecar hook).
 * Dual Browser + Node.js module.
 */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};

  function getOCL() {
    if (root.OCL) return root.OCL;
    if (typeof require === 'function') {
      try { return require('./vendor/openchemlib-bundle.js'); } catch (e) { /* ignore */ }
    }
    return null;
  }

  let rdkitInstance = null;
  let rdkitPromise = null;

  async function initRDKit() {
    if (rdkitInstance) return rdkitInstance;
    if (rdkitPromise) return rdkitPromise;
    rdkitPromise = (async () => {
      let factory = root.initRDKitModule;
      if (!factory && typeof require === 'function') {
        try { factory = require('./vendor/RDKit_minimal.js'); } catch (e) { /* ignore */ }
      }
      if (typeof factory !== 'function') return null;
      const opts = {};
      if (typeof root.BD_RDKIT_WASM_B64 === 'string' && root.BD_RDKIT_WASM_B64.length) {
        // the single-file page carries the WebAssembly as base64; RDKit's build takes it through instantiateWasm
        // (it ignores wasmBinary, and a page opened from a file may not fetch files beside it)
        const bin = atob(root.BD_RDKIT_WASM_B64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        opts.instantiateWasm = (imports, done) => {
          WebAssembly.instantiate(bytes, imports).then(r => done(r.instance), e => { console.warn('RDKit could not start: ' + e.message); });
          return {};
        };
      } else if (typeof window !== 'undefined' && typeof location !== 'undefined' && location.protocol !== 'file:') {
        opts.locateFile = f => 'vendor/' + f;
      } else if (typeof process !== 'undefined' && process.versions && process.versions.node) {
        const path = require('path');
        opts.locateFile = f => path.join(__dirname, 'vendor', f);
      }
      try {
        rdkitInstance = await factory(opts);
        return rdkitInstance;
      } catch (e) {
        return null;
      }
    })();
    return rdkitPromise;
  }

  function withRdMol(rd, text, fn) {
    if (!rd || !text) return null;
    let m = null;
    try {
      m = rd.get_mol(text);
      if (!m || !m.is_valid()) return null;
      return fn(m);
    } catch (e) {
      return null;
    } finally {
      if (m && typeof m.delete === 'function') m.delete();
    }
  }

  // Superatom / Functional group abbreviations mapped to SMILES (first atom is attachment point *)
  const ABBREVIATIONS = {
    'Me': 'C*', 'Et': 'CC*', 'Pr': 'CCC*', 'nPr': 'CCC*', 'iPr': 'CC(C)*',
    'Bu': 'CCCC*', 'nBu': 'CCCC*', 'iBu': 'CC(C)C*', 'sBu': 'CCC(C)*', 'tBu': 'CC(C)(C)*',
    'Ph': 'c1ccccc1*', 'Bn': 'c1ccccc1C*', 'Bz': 'O=C(c1ccccc1)*', 'Ac': 'CC(=O)*',
    'Boc': 'CC(C)(C)OC(=O)*', 'Fmoc': 'O=C(OCC1c2ccccc2-c2ccccc12)*', 'Cbz': 'O=C(OCc1ccccc1)*',
    'TFA': 'O=C(C(F)(F)F)*', 'Ts': 'Cc1ccc(S(=O)(=O)*)cc1', 'Ms': 'CS(=O)(=O)*', 'Tf': 'O=S(=O)(C(F)(F)F)*',
    'OTs': 'Cc1ccc(S(=O)(=O)O*)cc1', 'OMs': 'CS(=O)(=O)O*', 'OTf': 'O=S(=O)(C(F)(F)F)O*',
    'OMe': 'CO*', 'OEt': 'CCO*', 'OtBu': 'CC(C)(C)O*', 'OBn': 'c1ccccc1CO*', 'OAc': 'CC(=O)O*', 'OBz': 'O=C(c1ccccc1)O*',
    'OH': 'O*', 'SH': 'S*', 'SMe': 'CS*', 'SO2Me': 'CS(=O)(=O)*', 'SO3H': 'O=S(=O)(O)*', 'PO3H2': 'O=P(O)(O)*',
    'NH2': 'N*', 'NMe2': 'CN(C)*', 'NEt2': 'CCN(CC)*', 'NHAc': 'CC(=O)N*', 'NHBoc': 'CC(C)(C)OC(=O)N*',
    'NO2': 'O=[N+]([O-])*', 'CN': 'N#C*', 'NC': '[C-]#[N+]*', 'N3': '[N-]=[N+]=N*',
    'CF3': 'FC(F)(F)*', 'CCl3': 'ClC(Cl)(Cl)*', 'CHO': 'O=C*', 'COOH': 'O=C(O)*', 'CO2H': 'O=C(O)*',
    'COOMe': 'COC(=O)*', 'CO2Me': 'COC(=O)*', 'COOEt': 'CCOC(=O)*', 'CO2Et': 'CCOC(=O)*', 'CONH2': 'NC(=O)*',
    'TMS': 'C[Si](C)(C)*', 'TES': 'CC[Si](CC)(CC)*', 'TBS': 'CC(C)(C)[Si](C)(C)*', 'TBDMS': 'CC(C)(C)[Si](C)(C)*',
    'B(OH)2': 'OB(O)*', 'BPin': 'CC1(C)OB(OC1(C)C)*'
  };

  // Offline common, drug, reagent, solvent, and CAS dictionary
  const NAME_ENTRIES = [
    ['aspirin', 'CC(=O)Oc1ccccc1C(=O)O', ['acetylsalicylic acid', '2-acetoxybenzoic acid', '50-78-2']],
    ['caffeine', 'Cn1cnc2c1c(=O)n(C)c(=O)n2C', ['1,3,7-trimethylxanthine', '58-08-2']],
    ['ibuprofen', 'CC(C)Cc1ccc(C(C)C(=O)O)cc1', ['15687-27-1']],
    ['acetaminophen', 'CC(=O)Nc1ccc(O)cc1', ['paracetamol', 'tylenol', '103-90-2']],
    ['naproxen', 'COc1ccc2cc(C(C)C(=O)O)ccc2c1', ['22204-53-1']],
    ['penicillin g', 'CC1(C)SC2C(NC(=O)Cc3ccccc3)C(=O)N2C1C(=O)O', ['benzylpenicillin', '61-33-6']],
    ['dopamine', 'NCCc1ccc(O)c(O)c1', ['51-61-6']],
    ['serotonin', 'NCCc1c[nH]c2ccc(O)cc12', ['50-67-9']],
    ['adrenaline', 'CNC[C@H](O)c1ccc(O)c(O)c1', ['epinephrine', '51-43-4']],
    ['nicotine', 'CN1CCC[C@H]1c1cccnc1', ['54-11-5']],
    ['morphine', 'CN1CC[C@]23c4c5ccc(O)c4O[C@H]2[C@@H](O)C=C[C@H]3[C@H]1C5', ['57-27-2']],
    ['cholesterol', 'C[C@H](CCCC(C)C)[C@H]1CC[C@@H]2[C@@]1(CC[C@H]3[C@H]2CC=C4[C@@]3(CC[C@@H](C4)O)C)C', ['57-88-5']],
    ['glucose', 'OC[C@H]1OC(O)[C@H](O)[C@@H](O)[C@@H]1O', ['d-glucose', 'dextrose', '50-99-7']],
    ['sucrose', 'OC[C@H]1O[C@H](O[C@]2(CO)O[C@H](CO)[C@@H](O)[C@@H]2O)[C@H](O)[C@@H](O)[C@@H]1O', ['57-50-1']],
    ['vanillin', 'COc1cc(C=O)ccc1O', ['121-33-5']],
    ['menthol', 'CC(C)[C@@H]1CC[C@@H](C)C[C@H]1O', ['89-78-1']],
    ['camphor', 'CC1(C)C2CCC1(C)C(=O)C2', ['76-22-2']],
    ['atropine', 'CN1C2CCC1CC(OC(=O)C(CO)c1ccccc1)C2', ['51-55-8']],
    ['quinine', 'C=C[C@H]1CN2CC[C@H]1C[C@H]2[C@@H](O)c1ccnc2ccc(OC)cc12', ['130-95-0']],
    ['paclitaxel', 'CC(=O)O[C@H]1C(=O)[C@@]2(C)[C@@H](O)C[C@H]3OC[C@@]3(OC(C)=O)[C@H]2[C@H](OC(=O)c2ccccc2)[C@]2(O)C[C@H](OC(=O)[C@H](O)[C@@H](NC(=O)c3ccccc3)c3ccccc3)C(C)=C1C2(C)C', ['taxol', '33069-62-4']],
    ['sildenafil', 'CCCc1nn(C)c2c(=O)[nH]c(-c3cc(S(=O)(=O)N4CCN(C)CC4)ccc3OCC)nc12', ['139755-83-2']],
    ['imatinib', 'Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1', ['152459-95-5']],
    ['benzene', 'c1ccccc1', ['71-43-2']],
    ['toluene', 'Cc1ccccc1', ['methylbenzene', '108-88-3']],
    ['xylene', 'Cc1ccc(C)cc1', ['p-xylene', '106-42-3']],
    ['naphthalene', 'c1ccc2ccccc2c1', ['91-20-3']],
    ['anthracene', 'c1ccc2cc3ccccc3cc2c1', ['120-12-7']],
    ['pyridine', 'c1ccncc1', ['110-86-1']],
    ['pyrimidine', 'c1cncnc1', ['289-95-2']],
    ['pyrrole', 'c1cc[nH]c1', ['109-97-7']],
    ['furan', 'c1ccoc1', ['110-00-9']],
    ['thiophene', 'c1ccsc1', ['110-02-1']],
    ['imidazole', 'c1c[nH]cn1', ['288-32-4']],
    ['indole', 'c1ccc2[nH]ccc2c1', ['120-72-9']],
    ['quinoline', 'c1ccc2ncccc2c1', ['91-22-5']],
    ['purine', 'c1ncc2[nH]cnc2n1', ['120-73-0']],
    ['piperidine', 'C1CCNCC1', ['110-89-4']],
    ['pyrrolidine', 'C1CCNC1', ['123-75-1']],
    ['morpholine', 'C1COCCN1', ['110-91-8']],
    ['piperazine', 'C1CNCCN1', ['110-85-0']],
    ['tetrahydrofuran', 'C1CCOC1', ['thf', '109-99-9']],
    ['dioxane', 'C1COCCO1', ['1,4-dioxane', '123-91-1']],
    ['dmf', 'CN(C)C=O', ['dimethylformamide', 'n,n-dimethylformamide', '68-12-2']],
    ['dmso', 'CS(C)=O', ['dimethyl sulfoxide', '67-68-5']],
    ['dcm', 'ClCCl', ['dichloromethane', 'methylene chloride', '75-09-2']],
    ['chloroform', 'ClC(Cl)Cl', ['trichloromethane', '67-66-3']],
    ['ethyl acetate', 'CCOC(C)=O', ['etoac', '141-78-6']],
    ['acetonitrile', 'CC#N', ['mecn', '75-05-8']],
    ['acetone', 'CC(C)=O', ['propanone', 'propan-2-one', '67-64-1']],
    ['ethanol', 'CCO', ['64-17-5']],
    ['methanol', 'CO', ['67-56-1']],
    ['isopropanol', 'CC(C)O', ['propan-2-ol', '2-propanol', '67-63-0']],
    ['water', 'O', ['7732-18-5']],
    ['acetic acid', 'CC(=O)O', ['ethanoic acid', '64-19-7']],
    ['benzoic acid', 'O=C(O)c1ccccc1', ['65-85-0']],
    ['salicylic acid', 'O=C(O)c1ccccc1O', ['69-72-7']],
    ['phenol', 'Oc1ccccc1', ['108-95-2']],
    ['aniline', 'Nc1ccccc1', ['62-53-3']],
    ['benzaldehyde', 'O=Cc1ccccc1', ['100-52-7']],
    ['acetophenone', 'CC(=O)c1ccccc1', ['98-86-2']],
    ['styrene', 'C=Cc1ccccc1', ['100-42-5']],
    ['urea', 'NC(N)=O', ['57-13-6']],
    ['glycine', 'NCC(=O)O', ['56-40-6']],
    ['alanine', 'C[C@H](N)C(=O)O', ['l-alanine', '56-41-7']],
    ['phenylalanine', 'N[C@@H](Cc1ccccc1)C(=O)O', ['l-phenylalanine', '63-91-2']],
    ['tryptophan', 'N[C@@H](Cc1c[nH]c2ccccc12)C(=O)O', ['l-tryptophan', '73-22-3']],
    ['cysteine', 'N[C@@H](CS)C(=O)O', ['l-cysteine', '52-90-4']],
    ['boc2o', 'CC(C)(C)OC(=O)OC(=O)OC(C)(C)C', ['di-tert-butyl dicarbonate', '24424-99-5']],
    ['triethylamine', 'CCN(CC)CC', ['et3n', 'tea', '121-44-8']],
    ['dipea', 'CCN(C(C)C)C(C)C', ['hunigs base', '7087-68-5']],
    ['dmap', 'CN(C)c1ccncc1', ['4-dimethylaminopyridine', '1122-58-3']],
    ['edc', 'CCN=C=NCCCN(C)C', ['edci', '1892-57-5']],
    ['hatu', 'CN(C)C(=[N+](C)C)On1nnc2cccnc21', ['148893-10-1']],
    ['cisplatin', 'N[Pt](N)(Cl)Cl', ['15663-27-1']],
    ['ferrocene', 'c1cc[cH-]c1.c1cc[cH-]c1.[Fe+2]', ['102-54-5']],
    ['cyclohexane', 'C1CCCCC1', ['110-82-7']],
    ['cyclopentane', 'C1CCCC1', ['287-92-3']],
    ['cyclopropane', 'C1CC1', ['75-19-4']],
    ['adamantane', 'C1C2CC3CC1CC(C2)C3', ['281-23-2']],
    ['biphenyl', 'c1ccc(-c2ccccc2)cc1', ['92-52-4']],
    ['coumarin', 'O=c1ccc2ccccc2o1', ['91-64-5']],
    ['cinnamaldehyde', 'O=C/C=C/c1ccccc1', ['104-55-2']]
  ];

  const NAME_TO_SMILES = Object.create(null);
  const CANON_TO_NAME = Object.create(null);

  function buildNameMaps() {
    const OCL = getOCL();
    for (const [name, smi, aliases] of NAME_ENTRIES) {
      NAME_TO_SMILES[name.toLowerCase()] = { name, smiles: smi };
      for (const a of aliases) NAME_TO_SMILES[a.toLowerCase()] = { name, smiles: smi };
      if (OCL) {
        try {
          const m = OCL.Molecule.fromSmiles(smi);
          const canon = m.getCanonizedIDCode(0);
          if (!CANON_TO_NAME[canon]) CANON_TO_NAME[canon] = name;
        } catch (e) { /* skip */ }
      }
    }
  }

  let nextIdCounter = 1;
  function uid(prefix) { return (prefix || 'id') + '_' + (nextIdCounter++); }

  function createEmptyMol(title) {
    return { id: uid('mol'), title: title || '', atoms: [], bonds: [] };
  }

  function cloneMol(mol) {
    return {
      id: mol.id || uid('mol'),
      title: mol.title || '',
      atoms: (mol.atoms || []).map(a => Object.assign({}, a)),
      bonds: (mol.bonds || []).map(b => Object.assign({}, b))
    };
  }

  function normalizeMol(mol) {
    const el = BD.el;
    const out = createEmptyMol(mol && mol.title);
    if (mol && mol.id) out.id = mol.id;
    const idMap = new Map();
    for (const a of (mol && mol.atoms) || []) {
      const sym = a.symbol || (a.Z ? el.symbol(a.Z) : 'C');
      const Z = a.Z !== undefined ? a.Z : Math.max(0, el.toZ(sym));
      const id = a.id || uid('a');
      const atom = {
        id,
        symbol: a.alias ? a.alias : sym,
        Z: a.alias ? 0 : Z,
        x: Number(a.x) || 0,
        y: Number(a.y) || 0,
        z: Number(a.z) || 0,
        charge: a.charge || 0,
        isotope: a.isotope || 0,
        radical: a.radical || 0,
        explicitH: a.explicitH !== undefined ? a.explicitH : null,
        alias: a.alias || null,
        mapNo: a.mapNo || 0,
        color: a.color || null,
        highlight: a.highlight || null,
        esrType: a.esrType || 0,
        esrGroup: a.esrGroup || 0
      };
      idMap.set(id, atom);
      out.atoms.push(atom);
    }
    for (const b of (mol && mol.bonds) || []) {
      if (!idMap.has(b.a1) || !idMap.has(b.a2) || b.a1 === b.a2) continue;
      out.bonds.push({
        id: b.id || uid('b'),
        a1: b.a1,
        a2: b.a2,
        order: b.order || 1,
        stereo: b.stereo || 'none',
        color: b.color || null,
        highlight: b.highlight || null
      });
      if (b.centered) out.bonds[out.bonds.length - 1].centered = true;
    }
    if (mol && Array.isArray(mol.ringFills)) out.ringFills = mol.ringFills.map(r => Object.assign({}, r));
    if (mol && mol.titleKey) out.titleKey = mol.titleKey;
    return out;
  }

  /** Expand any superatom/abbreviation aliases (Boc, Ph, OTs, CF3...) into explicit heavy atoms for chemical calculations. */
  function expandAbbreviations(mol) {
    const OCL = getOCL();
    const base = normalizeMol(mol);
    if (!OCL) return base;
    const hasAlias = base.atoms.some(a => a.alias && ABBREVIATIONS[a.alias]);
    if (!hasAlias) return base;

    const out = cloneMol(base);
    for (const atom of base.atoms) {
      if (!atom.alias || !ABBREVIATIONS[atom.alias]) continue;
      const smi = ABBREVIATIONS[atom.alias];
      try {
        const frag = OCL.Molecule.fromSmiles(smi.replace('*', '[U]'));
        frag.inventCoordinates();
        let anchorIdx = -1;
        for (let i = 0; i < frag.getAllAtoms(); i++) {
          if (frag.getAtomicNo(i) === 92) { anchorIdx = i; break; }
        }
        if (anchorIdx < 0 || frag.getConnAtoms(anchorIdx) < 1) continue;
        const attachIdx = frag.getConnAtom(anchorIdx, 0);
        const target = out.atoms.find(x => x.id === atom.id);
        if (!target) continue;

        // Find incoming bond angle on target atom to orient the expanded fragment away cleanly
        const nbrBond = out.bonds.find(b => b.a1 === target.id || b.a2 === target.id);
        let dirX = 1, dirY = 0;
        if (nbrBond) {
          const otherId = nbrBond.a1 === target.id ? nbrBond.a2 : nbrBond.a1;
          const other = out.atoms.find(x => x.id === otherId);
          if (other) {
            const dx = target.x - other.x, dy = target.y - other.y;
            const len = Math.hypot(dx, dy) || 1;
            dirX = dx / len; dirY = dy / len;
          }
        }
        const ax = frag.getAtomX(anchorIdx), ay = frag.getAtomY(anchorIdx);
        const tx = frag.getAtomX(attachIdx), ty = frag.getAtomY(attachIdx);
        const fdx = tx - ax, fdy = ty - ay;
        const flen = Math.hypot(fdx, fdy) || 1;
        const ang = Math.atan2(dirY, dirX) - Math.atan2(fdy, fdx);
        const scale = 38 / flen;
        const c = Math.cos(ang), s = Math.sin(ang);

        const idxToId = new Map();
        for (let i = 0; i < frag.getAllAtoms(); i++) {
          if (i === anchorIdx) continue;
          const rx = (frag.getAtomX(i) - tx) * scale;
          const ry = (frag.getAtomY(i) - ty) * scale;
          const nx = target.x + rx * c - ry * s;
          const ny = target.y + rx * s + ry * c;
          if (i === attachIdx) {
            target.Z = frag.getAtomicNo(i);
            target.symbol = BD.el.symbol(target.Z);
            target.charge = frag.getAtomCharge(i);
            target.alias = null;
            idxToId.set(i, target.id);
          } else {
            const nid = uid('a');
            idxToId.set(i, nid);
            const z = frag.getAtomicNo(i);
            out.atoms.push({
              id: nid, Z: z, symbol: BD.el.symbol(z),
              x: nx, y: ny, z: 0, charge: frag.getAtomCharge(i),
              isotope: frag.getAtomMass(i), radical: 0, explicitH: null,
              alias: null, mapNo: 0, color: atom.color, highlight: atom.highlight,
              esrType: 0, esrGroup: 0
            });
          }
        }
        for (let b = 0; b < frag.getAllBonds(); b++) {
          const i1 = frag.getBondAtom(0, b), i2 = frag.getBondAtom(1, b);
          if (i1 === anchorIdx || i2 === anchorIdx) continue;
          out.bonds.push({
            id: uid('b'),
            a1: idxToId.get(i1),
            a2: idxToId.get(i2),
            order: oclBondToOrder(OCL, frag.getBondType(b)),
            stereo: oclBondToStereo(OCL, frag.getBondType(b)),
            color: null, highlight: null
          });
        }
      } catch (e) { /* skip invalid alias */ }
    }
    return out;
  }

  function oclBondToOrder(OCL, bt) {
    if (bt === OCL.Molecule.cBondTypeDouble) return 2;
    if (bt === OCL.Molecule.cBondTypeTriple) return 3;
    if (bt === OCL.Molecule.cBondTypeDelocalized) return 1.5;
    if (bt === OCL.Molecule.cBondTypeMetalLigand) return 0.5;
    return 1;
  }

  function oclBondToStereo(OCL, bt) {
    if (bt === OCL.Molecule.cBondTypeUp) return 'up';
    if (bt === OCL.Molecule.cBondTypeDown) return 'down';
    if (bt === OCL.Molecule.cBondTypeCross) return 'either';
    return 'none';
  }

  function orderStereoToOclBond(OCL, order, stereo) {
    if (stereo === 'up') return OCL.Molecule.cBondTypeUp;
    if (stereo === 'down') return OCL.Molecule.cBondTypeDown;
    if (stereo === 'either') return OCL.Molecule.cBondTypeCross;
    if (order === 2) return OCL.Molecule.cBondTypeDouble;
    if (order === 3) return OCL.Molecule.cBondTypeTriple;
    if (order === 1.5) return OCL.Molecule.cBondTypeDelocalized;
    if (order === 0.5) return OCL.Molecule.cBondTypeMetalLigand;
    return OCL.Molecule.cBondTypeSingle;
  }

  /** R, R1, R', R'', * — a label for any atom (an R group or attachment point), not an abbreviation. */
  function isGenericLabel(label) {
    return /^(R\d*'*|\*)$/.test(String(label || '').trim()) && !ABBREVIATIONS[String(label).trim()];
  }

  /** Which atoms of an OpenChemLib molecule are "any atom" query atoms (* in SMILES, A in molfiles). Its JS API has no
   *  getter for the flag, so the molfile it writes tells. */
  function anyAtoms(ocl) {
    if (!ocl.isFragment || !ocl.isFragment()) return null;
    const n = ocl.getAllAtoms();
    const flags = new Array(n).fill(false);
    let found = false;
    try {
      const lines = ocl.toMolfileV3().split(/\r?\n/);
      let inAtoms = false, k = 0;
      for (const line of lines) {
        if (/^M {2}V30 BEGIN ATOM/.test(line)) { inAtoms = true; continue; }
        if (/^M {2}V30 END ATOM/.test(line)) break;
        if (!inAtoms) continue;
        const f = line.slice(7).trim().split(/\s+/);
        if (k < n && (f[1] === 'A' || f[1] === '*' || f[1] === 'Q')) { flags[k] = true; found = true; }
        k++;
      }
    } catch (e) { return null; }
    return found ? flags : null;
  }

  function toOCL(mol, opts) {
    const OCL = getOCL();
    if (!OCL) throw new Error('OpenChemLib engine unavailable');
    const expanded = opts && opts.keepAliases ? normalizeMol(mol) : expandAbbreviations(mol);
    const ocl = new OCL.Molecule(expanded.atoms.length, expanded.bonds.length);
    const idxMap = new Map();

    // Scale coordinates so OCL median bond ~ 1.5
    const scale = 1 / 25;
    // R groups (R, R1, R', *) count as carbon in properties (checkChemistry says so). For writing files they become
    // stand-ins that are turned into * (SMILES) or R# and A (molfiles) afterwards, see toSmiles and toMol.
    const placeholders = opts && opts.generic === 'placeholder' && !expanded.atoms.some(a => a.Z === 92);
    expanded.atoms.forEach((a, i) => {
      const generic = !(a.Z > 0) && isGenericLabel(a.alias || a.symbol);
      const rNo = generic ? +(String(a.alias || a.symbol).match(/^R(\d+)$/) || [0, 0])[1] : 0;
      const z = generic && placeholders ? (opts.molfile && rNo >= 1 && rNo <= 16 ? 141 + rNo : 92)
        : a.Z > 0 ? a.Z : (BD.el.toZ(a.symbol) > 0 ? BD.el.toZ(a.symbol) : 6);
      const idx = ocl.addAtom(z);
      if (generic && placeholders && z === 92 && rNo && !opts.molfile) ocl.setAtomMass(idx, rNo);
      idxMap.set(a.id, idx);
      ocl.setAtomX(idx, a.x * scale);
      ocl.setAtomY(idx, a.y * scale);
      if (a.z) ocl.setAtomZ(idx, a.z * scale);
      if (a.charge) ocl.setAtomCharge(idx, a.charge);
      if (a.isotope && !(generic && placeholders)) ocl.setAtomMass(idx, a.isotope);
      if (a.radical) ocl.setAtomRadical(idx, a.radical);
      if (a.mapNo) ocl.setAtomMapNo(idx, a.mapNo, false);
      if (a.alias && (opts && opts.keepAliases)) ocl.setAtomCustomLabel(idx, a.alias);
      if (a.esrType) ocl.setAtomESR(idx, a.esrType, a.esrGroup || 0);
    });
    for (const b of expanded.bonds) {
      const i1 = idxMap.get(b.a1), i2 = idxMap.get(b.a2);
      if (i1 === undefined || i2 === undefined || i1 === i2) continue;
      const bIdx = ocl.addBond(i1, i2);
      ocl.setBondType(bIdx, orderStereoToOclBond(OCL, b.order, b.stereo));
    }
    ocl.ensureHelperArrays(OCL.Molecule.cHelperCIP);
    return { ocl, idxMap, expanded, placeholders: placeholders && expanded.atoms.some(a => !(a.Z > 0) && isGenericLabel(a.alias || a.symbol)) };
  }

  function fromOCL(ocl, opts) {
    const OCL = getOCL();
    opts = opts || {};
    const bondLength = opts.bondLength || 40;
    if (opts.inventCoords && ocl.getAllAtoms() > 0) {
      ocl.inventCoordinates();
    }
    ocl.ensureHelperArrays(OCL.Molecule.cHelperCIP);

    const n = ocl.getAllAtoms();
    const m = ocl.getAllBonds();

    // Measure current median bond length to normalize smoothly to target pixel bondLength
    const lens = [];
    for (let b = 0; b < m; b++) {
      const i1 = ocl.getBondAtom(0, b), i2 = ocl.getBondAtom(1, b);
      const d = Math.hypot(ocl.getAtomX(i1) - ocl.getAtomX(i2), ocl.getAtomY(i1) - ocl.getAtomY(i2));
      if (d > 1e-4) lens.push(d);
    }
    lens.sort((a, b) => a - b);
    const curLen = lens.length ? lens[Math.floor(lens.length / 2)] : 1.5;
    const scale = bondLength / curLen;

    let cx = 0, cy = 0;
    for (let i = 0; i < n; i++) { cx += ocl.getAtomX(i); cy += ocl.getAtomY(i); }
    if (n > 0) { cx /= n; cy /= n; }

    const out = createEmptyMol(opts.title || '');
    const ids = [];
    const generic = anyAtoms(ocl);
    for (let i = 0; i < n; i++) {
      const rawZ = ocl.getAtomicNo(i);
      const rGroup = rawZ >= 142 && rawZ <= 157 ? rawZ - 141 : 0;        // R# atoms of molfiles
      const isAny = rGroup > 0 || !!(generic && generic[i]);
      const z = isAny ? 0 : rawZ;
      const custom = ocl.getAtomCustomLabel ? ocl.getAtomCustomLabel(i) : null;
      const label = rGroup ? 'R' + rGroup
        : isAny ? (custom && isGenericLabel(custom) ? custom : 'R' + (ocl.getAtomMapNo(i) || ''))
        : custom;
      const id = uid('a');
      ids.push(id);
      out.atoms.push({
        id,
        Z: z,
        symbol: label || BD.el.symbol(z),
        alias: label && (ABBREVIATIONS[label] || isAny) ? label : null,
        x: +((ocl.getAtomX(i) - cx) * scale + (opts.centerX || 0)).toFixed(2),
        y: +((ocl.getAtomY(i) - cy) * scale + (opts.centerY || 0)).toFixed(2),
        z: 0,
        charge: ocl.getAtomCharge(i),
        isotope: ocl.getAtomMass(i),
        radical: ocl.getAtomRadical(i),
        explicitH: null,
        mapNo: isAny ? 0 : ocl.getAtomMapNo(i),
        color: null,
        highlight: null,
        esrType: ocl.getAtomESRType(i),
        esrGroup: ocl.getAtomESRGroup(i)
      });
    }
    for (let b = 0; b < m; b++) {
      const i1 = ocl.getBondAtom(0, b), i2 = ocl.getBondAtom(1, b);
      const bt = ocl.getBondType(b);
      out.bonds.push({
        id: uid('b'),
        a1: ids[i1],
        a2: ids[i2],
        order: oclBondToOrder(OCL, bt),
        stereo: oclBondToStereo(OCL, bt),
        color: null,
        highlight: null
      });
    }
    return out;
  }

  function parseSmiles(smiles, opts) {
    const OCL = getOCL();
    if (!OCL) throw new Error('OpenChemLib engine unavailable');
    const txt = String(smiles || '').trim();
    if (!txt) throw new Error('Empty SMILES string');
    const ocl = OCL.Molecule.fromSmiles(txt);
    return fromOCL(ocl, Object.assign({ inventCoords: true }, opts));
  }

  function toSmiles(mol, opts) {
    opts = opts || {};
    const { ocl, placeholders } = toOCL(mol, { generic: 'placeholder' });
    const smi = opts.isomeric === false ? ocl.toSmiles() : ocl.toIsomericSmiles();
    // R groups: [1U] → [*:1] (R1), [U] → * (R, R', *)
    return placeholders ? smi.replace(/\[(\d+)U\]/g, '[*:$1]').replace(/\[U\]/g, '*') : smi;
  }

  function parseMol(molblock, opts) {
    const OCL = getOCL();
    if (!OCL) throw new Error('OpenChemLib engine unavailable');
    const ocl = OCL.Molecule.fromMolfile(String(molblock || ''));
    return fromOCL(ocl, opts);
  }

  function toMol(mol, opts) {
    opts = opts || {};
    const { ocl, placeholders } = toOCL(mol, { generic: 'placeholder', molfile: true });
    const text = opts.v3000 ? ocl.toMolfileV3() : ocl.toMolfile();
    if (!placeholders) return text;
    // R1–R16 are written as R# (with M  RGP) by OpenChemLib; R, R' and * as A (any atom)
    return opts.v3000
      ? text.replace(/^(M {2}V30 \d+ )U( )/gm, '$1A$2')
      : text.split('\n').map(l => /^\s*-?\d+\.\d{4}\s+-?\d+\.\d{4}\s+-?\d+\.\d{4} U {2}/.test(l) ? l.slice(0, 31) + 'A  ' + l.slice(34) : l).join('\n');
  }

  function parseSdf(sdfText, opts) {
    const OCL = getOCL();
    if (!OCL) throw new Error('OpenChemLib engine unavailable');
    const parser = new OCL.SDFileParser(String(sdfText || ''));
    const out = [];
    while (parser.next()) {
      const m = parser.getMolecule();
      const fields = {};
      for (const name of parser.getFieldNames()) fields[name] = parser.getField(name);
      const parsed = fromOCL(m, opts);
      parsed.fields = fields;
      out.push(parsed);
    }
    return out;
  }

  function toSdf(mols) {
    return mols.map(m => {
      let block = toMol(m);
      if (m.fields) {
        for (const [k, v] of Object.entries(m.fields)) {
          block += `>  <${k}>\n${v}\n\n`;
        }
      }
      return block + '$$$$\n';
    }).join('');
  }

  async function getInchi(mol) {
    const rd = await initRDKit();
    if (!rd) return { inchi: '', inchiKey: '' };
    const mb = toMol(mol);
    const inchi = withRdMol(rd, mb, m => m.get_inchi()) || '';
    const inchiKey = inchi ? (rd.get_inchikey_for_inchi(inchi) || '') : '';
    return { inchi, inchiKey };
  }

  /** Clean 2D coordinates while preserving centroid and metadata (colors, highlights, map numbers). */
  function clean2D(mol, opts) {
    opts = opts || {};
    const base = normalizeMol(mol);
    if (!base.atoms.length) return base;
    let cx = 0, cy = 0;
    for (const a of base.atoms) { cx += a.x; cy += a.y; }
    cx /= base.atoms.length; cy /= base.atoms.length;

    const { ocl } = toOCL(base, { keepAliases: true });
    ocl.inventCoordinates();
    const cleaned = fromOCL(ocl, { bondLength: opts.bondLength || 40, centerX: cx, centerY: cy, title: base.title });
    // Restore original atom ids/colors/aliases where count matches
    if (cleaned.atoms.length === base.atoms.length) {
      const idRemap = new Map();
      cleaned.atoms.forEach((ca, i) => {
        const oa = base.atoms[i];
        idRemap.set(ca.id, oa.id);
        ca.id = oa.id;
        ca.color = oa.color;
        ca.highlight = oa.highlight;
        ca.alias = oa.alias;
        if (oa.alias) { ca.symbol = oa.alias; ca.Z = 0; }
        ca.mapNo = oa.mapNo;
      });
      cleaned.bonds.forEach((cb, i) => {
        cb.a1 = idRemap.get(cb.a1) || cb.a1;
        cb.a2 = idRemap.get(cb.a2) || cb.a2;
        if (base.bonds[i]) { cb.color = base.bonds[i].color; cb.highlight = base.bonds[i].highlight; }
      });
    }
    cleaned.id = base.id;
    return cleaned;
  }

  /** Generate 3D coordinates + MMFF94 minimization via OpenChemLib ConformerGenerator + ForceFieldMMFF94. */
  function generate3D(mol, opts) {
    const OCL = getOCL();
    opts = opts || {};
    const { ocl } = toOCL(mol);
    if (!ocl.getAllAtoms()) return { atoms: [], bonds: [], energy: 0, method: 'empty' };

    let conf = null;
    let energy = null;
    let method = 'OpenChemLib conformer';
    try {
      const cg = new OCL.ConformerGenerator(opts.seed || 42);
      conf = cg.getOneConformerAsMolecule(ocl);
      if (conf && opts.minimize !== false && conf.getAllAtoms() <= 400) {
        try {
          // the second argument is the parameter table; MMFF94s+ is MMFF94s with extra parameters
          const ff = new OCL.ForceFieldMMFF94(conf, OCL.ForceFieldMMFF94.MMFF94SPLUS);
          ff.minimise({ maxIts: 4000 });
          energy = +ff.getTotalEnergy().toFixed(2);
          method = 'MMFF94s+';
        } catch (e) {
          method = 'OpenChemLib conformer (MMFF94 has no parameters for this molecule)';
        }
      }
    } catch (e) {
      conf = null;
    }

    if (!conf) {
      // Fallback pseudo-3D lift (e.g. organometallic / transition metal complexes)
      method = 'flat (no 3D model could be made)';
      conf = ocl.getCompactCopy();
      for (let i = 0; i < conf.getAllAtoms(); i++) {
        conf.setAtomZ(i, ((i % 3) - 1) * 0.45);
      }
    }

    const n = conf.getAllAtoms();
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < n; i++) {
      cx += conf.getAtomX(i); cy += conf.getAtomY(i); cz += conf.getAtomZ(i);
    }
    cx /= n; cy /= n; cz /= n;

    const atoms = [];
    for (let i = 0; i < n; i++) {
      const z = conf.getAtomicNo(i);
      atoms.push({
        index: i,
        Z: z,
        symbol: BD.el.symbol(z),
        x: +(conf.getAtomX(i) - cx).toFixed(4),
        y: +(conf.getAtomY(i) - cy).toFixed(4),
        z: +(conf.getAtomZ(i) - cz).toFixed(4),
        charge: conf.getAtomCharge(i)
      });
    }
    const bonds = [];
    for (let b = 0; b < conf.getAllBonds(); b++) {
      bonds.push({
        a1: conf.getBondAtom(0, b),
        a2: conf.getBondAtom(1, b),
        order: oclBondToOrder(OCL, conf.getBondType(b))
      });
    }
    return { atoms, bonds, energy, method };
  }

  /** Perceive CIP stereochemistry (R/S atom centers and E/Z double bonds). */
  function perceiveStereo(mol) {
    const OCL = getOCL();
    const { ocl, expanded } = toOCL(mol);
    const atomStereo = {};
    const bondStereo = {};
    for (let i = 0; i < ocl.getAllAtoms(); i++) {
      const cip = ocl.getAtomCIPParity(i);
      const a = expanded.atoms[i];
      if (!a) continue;
      if (cip === OCL.Molecule.cAtomCIPParityRorM) atomStereo[a.id] = ocl.isAtomParityPseudo(i) ? 'r' : 'R';
      else if (cip === OCL.Molecule.cAtomCIPParitySorP) atomStereo[a.id] = ocl.isAtomParityPseudo(i) ? 's' : 'S';
      else if (ocl.isAtomStereoCenter(i)) atomStereo[a.id] = '?';
    }
    for (let b = 0; b < ocl.getAllBonds(); b++) {
      const cip = ocl.getBondCIPParity(b);
      const bond = expanded.bonds[b];
      if (!bond) continue;
      if (cip === OCL.Molecule.cBondCIPParityEorP) bondStereo[bond.id] = 'E';
      else if (cip === OCL.Molecule.cBondCIPParityZorM) bondStereo[bond.id] = 'Z';
    }
    return { atomStereo, bondStereo };
  }

  /** Validate valences, formal charges, radicals, and fragment status. */
  function checkChemistry(mol) {
    const OCL = getOCL();
    const issues = [];
    const base = normalizeMol(mol);
    if (!base.atoms.length) return issues;
    try {
      const { ocl, expanded } = toOCL(base);
      const frags = ocl.getFragments();
      const nFrags = Array.isArray(frags) ? frags.length : 1;
      if (nFrags > 1) {
        issues.push({ severity: 'info', atomId: null, message: `Molecule contains ${nFrags} disconnected components (salt/mixture).` });
      }
      const unknown = [...new Set(base.atoms.filter(a => a.alias && !ABBREVIATIONS[a.alias] && !/^(R|X|Y|Z|G|A|Q)\d*['′]*$/.test(a.alias)).map(a => a.alias))];
      if (unknown.length) issues.push({ severity: 'warn', atomId: null, message: `Label${unknown.length > 1 ? 's' : ''} ${unknown.map(u => '“' + u + '”').join(', ')} ${unknown.length > 1 ? 'are' : 'is'} not a known abbreviation and counted as carbon in the formula.` });
      const generic = base.atoms.filter(a => a.alias && /^(R|X|Y|Z|G|A|Q)\d*['′]*$/.test(a.alias)).length;
      if (generic) issues.push({ severity: 'info', atomId: null, message: `${generic} R-group label${generic > 1 ? 's are' : ' is'} counted as carbon in the formula and mass.` });
      for (let i = 0; i < ocl.getAllAtoms(); i++) {
        const z = ocl.getAtomicNo(i);
        const occ = ocl.getOccupiedValence(i);
        const maxV = ocl.getMaxValence(i);
        const a = expanded.atoms[i];
        if (z > 1 && maxV > 0 && occ > maxV && z !== 5 && z < 21) {
          issues.push({
            severity: 'error',
            atomId: a ? a.id : null,
            message: `${BD.el.symbol(z)} atom #${i + 1} exceeds maximum valence (${occ} > ${maxV}).`
          });
        }
        if (ocl.getAtomRadical(i)) {
          issues.push({ severity: 'warn', atomId: a ? a.id : null, message: `Radical center on ${BD.el.symbol(z)} #${i + 1}.` });
        }
        if (ocl.getStereoProblem(i)) {
          issues.push({ severity: 'warn', atomId: a ? a.id : null, message: `Ambiguous stereo bonds around ${BD.el.symbol(z)} #${i + 1}.` });
        }
      }
    } catch (e) {
      issues.push({ severity: 'error', atomId: null, message: e.message });
    }
    return issues;
  }

  /** Enumerate prototropic tautomers (keto-enol, lactam-lactim, imine-enamine, amidine, heteroaromatic NH). */
  function findTautomers(mol, opts) {
    const OCL = getOCL();
    const max = (opts && opts.max) || 12;
    const { ocl } = toOCL(mol);
    const seen = new Map();
    const record = (m, label) => {
      try {
        const key = m.getCanonizedIDCode(0);
        if (!seen.has(key)) {
          const parsed = fromOCL(m, { inventCoords: true });
          parsed.tautomerRule = label;
          parsed.smiles = m.toIsomericSmiles();
          seen.set(key, parsed);
        }
      } catch (e) { /* skip invalid */ }
    };
    record(ocl.getCompactCopy(), 'Original');

    // 1,3 shifts H–X–Y=Z → X=Y–Z–H, starting from each Kekulé structure (a shift may need the other one:
    // 2-hydroxypyridine → pyridin-2(1H)-one needs C=N next to the C–OH)
    const queue = [ocl.getCompactCopy()];
    try {
      const base = ocl.getCompactCopy();
      base.ensureHelperArrays(OCL.Molecule.cHelperRings);
      const rs = base.getRingSet();
      for (let r = 0; r < rs.getSize(); r++) {
        const bonds = rs.getRingBonds(r);
        if (bonds.length % 2) continue;
        const orders = bonds.map(b => base.getBondOrder(b));
        const alternating = orders.every((o, i) => (o === 1 || o === 2) && o !== orders[(i + 1) % orders.length]);
        if (!alternating) continue;
        const flipped = base.getCompactCopy();
        bonds.forEach((b, i) => flipped.setBondType(b, orders[i] === 1 ? OCL.Molecule.cBondTypeDouble : OCL.Molecule.cBondTypeSingle));
        queue.push(flipped);
      }
    } catch (e) { /* one Kekulé structure only */ }
    let qi = 0;
    while (qi < queue.length && seen.size < max) {
      const cur = queue[qi++];
      cur.ensureHelperArrays(OCL.Molecule.cHelperRings);
      const na = cur.getAllAtoms(), nb = cur.getAllBonds();

      // Build adjacency of bonds
      const adj = Array.from({ length: na }, () => []);
      for (let b = 0; b < nb; b++) {
        const u = cur.getBondAtom(0, b), v = cur.getBondAtom(1, b);
        adj[u].push([v, b]); adj[v].push([u, b]);
      }

      const tryShift = (donor, middle, acceptor, bDM, bMA, label) => {
        if (seen.size >= max) return;
        const next = cur.getCompactCopy();
        const o1 = next.getBondOrder(bDM), o2 = next.getBondOrder(bMA);
        if (o1 !== 1 || o2 !== 2) return;
        next.setBondType(bDM, OCL.Molecule.cBondTypeDouble);
        next.setBondType(bMA, OCL.Molecule.cBondTypeSingle);
        next.ensureHelperArrays(OCL.Molecule.cHelperRings);
        const key = next.getCanonizedIDCode(0);
        if (!seen.has(key)) {
          record(next, label);
          queue.push(next);
        }
      };

      const DONOR_Z = new Set([7, 8, 16, 6]); // N, O, S, alpha-C
      const ACC_Z = new Set([6, 7, 8, 16]);   // C only from a heteroatom (enol → keto); never C → C
      for (let y = 0; y < na; y++) {
        for (const [x, bXY] of adj[y]) {
          const oXY = cur.getBondOrder(bXY);
          if (oXY !== 1) continue;
          const zx = cur.getAtomicNo(x);
          if (!DONOR_Z.has(zx) || cur.getImplicitHydrogens(x) < 1 || cur.getAtomCharge(x) !== 0) continue;
          // the donor gets the new double bond: it must have none already (no allenes, no C=C=N in rings)
          if (adj[x].some(([, b]) => cur.getBondOrder(b) > 1)) continue;
          // Exclude non-acidic pure alkyl CH unless adjacent to carbonyl/imine (Z=8 or 7)
          for (const [z, bYZ] of adj[y]) {
            if (z === x) continue;
            const oYZ = cur.getBondOrder(bYZ);
            if (oYZ !== 2) continue;
            const zz = cur.getAtomicNo(z);
            if (!ACC_Z.has(zz)) continue;
            if (zx === 6 && zz === 6) continue;
            const pair = [zx, zz].sort((a, b) => a - b).join('-');
            const label = { '6-8': 'Keto–enol', '6-7': 'Imine–enamine', '7-8': 'Lactam–lactim', '7-7': 'Amidine',
              '6-16': 'Thione–enethiol', '7-16': 'Thioamide–iminothiol' }[pair] || 'Proton shift';
            tryShift(x, y, z, bXY, bYZ, label);
          }
        }
      }
    }
    return Array.from(seen.values());
  }

  /** Estimate ionizable acidic/basic sites and approximate aqueous pKa values. */
  function estimatePKa(mol) {
    const OCL = getOCL();
    const { ocl, expanded } = toOCL(mol);
    ocl.ensureHelperArrays(OCL.Molecule.cHelperRings);
    const sites = [];

    const hasNeighbor = (idx, pred) => {
      for (let k = 0; k < ocl.getConnAtoms(idx); k++) {
        const nb = ocl.getConnAtom(idx, k);
        const bo = ocl.getConnBondOrder(idx, k);
        if (pred(nb, bo)) return nb;
      }
      return -1;
    };

    for (let i = 0; i < ocl.getAllAtoms(); i++) {
      const z = ocl.getAtomicNo(i);
      const atom = expanded.atoms[i];
      const atomId = atom ? atom.id : null;
      const hCount = ocl.getImplicitHydrogens(i) + ocl.getExplicitHydrogens(i);

      if (z === 16 && ocl.getConnAtoms(i) >= 3) {
        // Sulfonic acid R-SO3H
        const oh = hasNeighbor(i, (nb, bo) => bo === 1 && ocl.getAtomicNo(nb) === 8 && (ocl.getImplicitHydrogens(nb) + ocl.getExplicitHydrogens(nb)) > 0);
        const oxoCount = (() => {
          let c = 0;
          for (let k = 0; k < ocl.getConnAtoms(i); k++) if (ocl.getAtomicNo(ocl.getConnAtom(i, k)) === 8 && ocl.getConnBondOrder(i, k) === 2) c++;
          return c;
        })();
        if (oh >= 0 && oxoCount >= 2) {
          sites.push({ atomId, kind: 'acidic', group: 'Sulfonic acid (-SO3H)', pKa: -1.5 });
        }
      } else if (z === 8 && hCount >= 1 && ocl.getConnAtoms(i) === 1) {
        const c = ocl.getConnAtom(i, 0);
        if (ocl.getAtomicNo(c) === 6) {
          const hasCarbonyl = hasNeighbor(c, (nb, bo) => nb !== i && ocl.getAtomicNo(nb) === 8 && bo === 2) >= 0;
          if (hasCarbonyl) {
            // Check alpha electron-withdrawing substituents
            let shift = 0;
            for (let k = 0; k < ocl.getConnAtoms(c); k++) {
              const alpha = ocl.getConnAtom(c, k);
              if (alpha === i || ocl.getAtomicNo(alpha) === 8) continue;
              for (let j = 0; j < ocl.getConnAtoms(alpha); j++) {
                const gz = ocl.getAtomicNo(ocl.getConnAtom(alpha, j));
                if (gz === 9 || gz === 17) shift -= 0.9;
                if (gz === 7) shift -= 0.6;
              }
            }
            sites.push({ atomId, kind: 'acidic', group: 'Carboxylic acid (-COOH)', pKa: +(4.2 + shift).toFixed(1) });
          } else if (ocl.isAromaticAtom(c)) {
            sites.push({ atomId, kind: 'acidic', group: 'Phenolic OH', pKa: 9.9 });
          }
        }
      } else if (z === 16 && hCount >= 1 && ocl.getConnAtoms(i) === 1) {
        sites.push({ atomId, kind: 'acidic', group: 'Thiol (-SH)', pKa: 9.8 });
      } else if (z === 7) {
        const isArom = ocl.isAromaticAtom(i);
        const carbonyl = hasNeighbor(i, (nb) => ocl.getAtomicNo(nb) === 6 && hasNeighbor(nb, (x, bo) => (ocl.getAtomicNo(x) === 8 || ocl.getAtomicNo(x) === 16) && bo === 2) >= 0) >= 0;
        const sulfonyl = hasNeighbor(i, (nb) => ocl.getAtomicNo(nb) === 16) >= 0;
        if (carbonyl || sulfonyl) continue; // amide/sulfonamide very weakly basic
        if (isArom && hCount === 0) {
          sites.push({ atomId, kind: 'basic', group: 'Aromatic N (pyridine/imidazole)', pKa: 5.3 });
        } else if (!isArom && ocl.getConnAtoms(i) <= 3 && ocl.getAtomCharge(i) === 0) {
          const aryl = hasNeighbor(i, (nb) => ocl.isAromaticAtom(nb)) >= 0;
          if (aryl) sites.push({ atomId, kind: 'basic', group: 'Aniline-like N', pKa: 4.6 });
          else {
            const deg = ocl.getConnAtoms(i);
            const base = deg === 1 ? 10.6 : deg === 2 ? 10.8 : 9.9;
            sites.push({ atomId, kind: 'basic', group: `Aliphatic amine (${deg}°)`, pKa: base });
          }
        }
      }
    }
    return sites;
  }

  // OpenChemLib's drug-likeness and toxicity predictors take 0.2–0.8 s per molecule, so they are worked out only when
  // asked for (the Properties panel, the command line) and kept per structure; everything else here takes about 1 ms.
  let druglikePredictor = null, toxPredictor = null;
  const drugCache = new Map();
  function drugProperties(ocl, key, logP, logS, mw) {
    if (drugCache.has(key)) return drugCache.get(key);
    const OCL = getOCL();
    druglikePredictor = druglikePredictor || new OCL.DruglikenessPredictor();
    toxPredictor = toxPredictor || new OCL.ToxicityPredictor();
    const dl = druglikePredictor.assessDruglikeness(ocl);
    const toxRisks = [0, 1, 2, 3].map(k => toxPredictor.assessRisk(ocl, k));
    const out = { druglikeness: +dl.toFixed(2), drugScore: +OCL.DrugScoreCalculator.calculate(logP, logS, mw, dl, toxRisks).toFixed(2), toxRisks };
    if (drugCache.size > 300) drugCache.delete(drugCache.keys().next().value);
    drugCache.set(key, out);
    return out;
  }

  function coreProperties(OCL, ocl) {
    const mf = ocl.getMolecularFormula();
    const props = new OCL.MoleculeProperties(ocl);

    // Elemental % composition
    const atomCounts = {};
    let totalH = 0;
    for (let i = 0; i < ocl.getAllAtoms(); i++) {
      const z = ocl.getAtomicNo(i);
      const sym = BD.el.symbol(z);
      atomCounts[sym] = (atomCounts[sym] || 0) + 1;
      totalH += ocl.getImplicitHydrogens(i);
    }
    if (totalH > 0) atomCounts.H = (atomCounts.H || 0) + totalH;
    const hasCarbon = (atomCounts.C || 0) > 0;
    const hillEntries = Object.entries(atomCounts).sort(([a], [b]) => {
      if (hasCarbon) {
        if (a === 'C') return -2;
        if (b === 'C') return 2;
        if (a === 'H') return -1;
        if (b === 'H') return 1;
      }
      return a.localeCompare(b);
    });
    const hillFormula = hillEntries.map(([sym, count]) => (count > 1 ? `${sym}${count}` : sym)).join('') || mf.formula || '—';
    const avgMW = mf.relativeWeight;
    const composition = hillEntries
      .map(([sym, count]) => {
        const z = BD.el.toZ(sym);
        const pct = avgMW > 0 ? ((count * BD.el.mass[z]) / avgMW) * 100 : 0;
        return { symbol: sym, count, percent: +pct.toFixed(2) };
      });

    const ringSet = ocl.getRingSet();
    const ringCount = ringSet ? ringSet.getSize() : 0;
    const aromRings = ocl.getAromaticRingCount();
    const lipinskiViolations =
      (avgMW > 500 ? 1 : 0) +
      (props.logP > 5 ? 1 : 0) +
      (props.donorCount > 5 ? 1 : 0) +
      (props.acceptorCount > 10 ? 1 : 0);

    return { values: {
      formula: hillFormula,
      exactMass: +mf.absoluteWeight.toFixed(5),
      molecularWeight: +avgMW.toFixed(3),
      logP: +props.logP.toFixed(2),
      logS: +props.logS.toFixed(2),
      tpsa: +props.polarSurfaceArea.toFixed(2),
      hbd: props.donorCount,
      hba: props.acceptorCount,
      rotatableBonds: props.rotatableBondCount,
      stereoCenters: props.stereoCenterCount,
      ringCount,
      aromaticRingCount: aromRings,
      heavyAtoms: ocl.getAllAtoms(),
      lipinskiViolations,
      composition
    } };
  }

  const coreCache = new Map();
  function calcProperties(mol) {
    const OCL = getOCL();
    const { ocl, expanded } = toOCL(mol);
    const canonicalId = ocl.getCanonizedIDCode(0);
    let smiles;
    try { smiles = toSmiles(mol); } catch (e) { smiles = ocl.toIsomericSmiles(); }
    // the numbers depend on the structure only: kept per structure, so unchanged molecules cost nothing on the next
    // edit (atom ids, in the pKa sites, are worked out each time)
    let core = coreCache.get(canonicalId);
    if (!core) {
      core = coreProperties(OCL, ocl);
      if (coreCache.size > 500) coreCache.delete(coreCache.keys().next().value);
      coreCache.set(canonicalId, core);
    }
    const out = Object.assign({}, core.values, { smiles, canonicalId, composition: core.values.composition.map(c => Object.assign({}, c)), pKaSites: estimatePKa(expanded) });
    const order = ['formula', 'exactMass', 'molecularWeight', 'smiles', 'canonicalId', 'logP', 'logS', 'tpsa', 'hbd', 'hba', 'rotatableBonds',
      'stereoCenters', 'ringCount', 'aromaticRingCount', 'heavyAtoms', 'lipinskiViolations', 'composition', 'pKaSites'];
    const sorted = {};
    for (const k of order) sorted[k] = out[k];
    const drug = () => drugProperties(ocl, canonicalId, core.values.logP, core.values.logS, core.values.molecularWeight);
    // worked out on first use, then kept: reading them costs nothing for the formula, the mass or the HUD
    Object.defineProperty(sorted, 'druglikeness', { enumerable: true, configurable: true, get: () => drug().druglikeness });
    Object.defineProperty(sorted, 'drugScore', { enumerable: true, configurable: true, get: () => drug().drugScore });
    return sorted;
  }

  function substructMatch(mol, query) {
    const OCL = getOCL();
    const { ocl, expanded } = toOCL(mol);
    let qOcl = null;
    try {
      qOcl = OCL.Molecule.fromSmiles(String(query || '').trim());
      qOcl.setFragment(true);
    } catch (e) {
      return [];
    }
    const sss = new OCL.SSSearcher();
    sss.setFragment(qOcl);
    sss.setMolecule(ocl);
    const count = sss.findFragmentInMolecule(OCL.SSSearcher.cCountModeOverlapping, OCL.SSSearcher.cDefaultMatchMode);
    if (!count) return [];
    const matches = sss.getMatchList();
    return matches.map(arr => Array.from(arr).map(idx => expanded.atoms[idx]?.id).filter(Boolean));
  }

  // ---------------------------------------------------------------- names to structures (offline, simple names)
  // Systematic names of the simplest kind are read here: unbranched or substituted chains and rings with one kind of
  // suffix (propan-2-ol, but-2-ene, but-3-en-2-ol, 2-methylpentan-3-one, hexanedioic acid, cyclohexanol,
  // 1,2-dichloroethane) and substituted benzenes (4-chlorobenzoic acid, 2,4,6-trinitrotoluene). A name this reader
  // cannot place exactly gives null (then PubChem, when allowed), never a guess.
  const ROOTS = { meth: 1, eth: 2, prop: 3, but: 4, pent: 5, hex: 6, hept: 7, oct: 8, non: 9, dec: 10, undec: 11, dodec: 12 };
  const ROOT_RE = /(cyclo)?(dodec|undec|meth|eth|prop|but|pent|hex|hept|oct|non|dec)/g;
  const MULT_PREFIX = { di: 2, tri: 3, tetra: 4, penta: 5, hexa: 6 };
  const SUB_MAP = {
    methyl: 'C', ethyl: 'CC', propyl: 'CCC', isopropyl: 'C(C)C', butyl: 'CCCC', 'tert-butyl': 'C(C)(C)C', isobutyl: 'CC(C)C',
    fluoro: 'F', chloro: 'Cl', bromo: 'Br', iodo: 'I', hydroxy: 'O', amino: 'N', nitro: '[N+](=O)[O-]',
    cyano: 'C#N', methoxy: 'OC', ethoxy: 'OCC', phenyl: 'c1ccccc1', oxo: '=O', mercapto: 'S', vinyl: 'C=C', formyl: 'C=O',
    acetyl: 'C(C)=O', carboxy: 'C(=O)O', trifluoromethyl: 'C(F)(F)F', benzyl: 'Cc1ccccc1'
  };

  function parseSystematicIupac(rawName) {
    const s = String(rawName || '').trim().toLowerCase()
      .replace(/^\((?:\d*[rsez])(?:,\s*\d*[rsez])*\)-/, '')
      .replace(/\s+/g, ' ');
    if (!s) return null;
    // substituted benzenes
    const aromRoots = [
      { pat: /^(.+?)-?benzoic acid$/, rootSub: 'C(=O)O' }, { pat: /^(.+?)-?benzaldehyde$/, rootSub: 'C=O' },
      { pat: /^(.+?)-?phenol$/, rootSub: 'O' }, { pat: /^(.+?)-?aniline$/, rootSub: 'N' },
      { pat: /^(.+?)-?toluene$/, rootSub: 'C' }, { pat: /^(.+?)-?benzonitrile$/, rootSub: 'C#N' },
      { pat: /^(.+?)-?benzene$/, rootSub: null }
    ];
    for (const ar of aromRoots) {
      const m = s.match(ar.pat);
      if (!m) continue;
      const parsed = parseLocantSubstituents(m[1].replace(/^-+|-+$/g, ''), 6, !ar.rootSub);
      if (!parsed) return null;
      const ring = new Array(6).fill(null);
      if (ar.rootSub) ring[0] = [ar.rootSub];
      for (const [loc, frag] of parsed) {
        if (loc < 1 || loc > 6 || (ar.rootSub && loc === 1)) return null;
        (ring[loc - 1] = ring[loc - 1] || []).push(frag);
      }
      if (ring.some(x => x && x.length > 1)) return null;
      return 'c1' + ring.map((x, i) => (i ? 'c' : '') + (x ? '(' + x[0] + ')' : '')).join('') + '1';
    }
    // chains and rings: the rightmost root that leaves a valid ending (prefixes such as "methyl" contain roots too)
    const cands = [];
    let m;
    ROOT_RE.lastIndex = 0;
    while ((m = ROOT_RE.exec(s)) !== null) cands.push({ i: m.index, cyclo: !!m[1], n: ROOTS[m[2]], end: m.index + m[0].length });
    for (let c = cands.length - 1; c >= 0; c--) {
      const k = cands[c];
      const suf = parseSuffix(s.slice(k.end));
      if (!suf) continue;
      const smi = buildChainSmiles(s.slice(0, k.i).replace(/-$/, ''), k.cyclo, k.n, suf);
      if (smi) return smi;
    }
    return null;
  }

  const locList = t => (t ? t.split(',').map(x => parseInt(x, 10)) : null);
  /** The ending after the root: {unsat: [{locs, order}], group: {locs, mult, type} | null} or null. */
  function parseSuffix(rest) {
    let s = rest;
    const out = { unsat: [], group: null };
    let m;
    if (s.startsWith('an')) s = s.slice(2);
    else {
      let first = true;
      while ((m = s.match(first ? /^a?(?:-(\d+(?:,\d+)*)-)?(di|tri)?(en|yn)/ : /^(?:-(\d+(?:,\d+)*)-)?(di|tri)?(en|yn)/))) {
        const locs = locList(m[1]), mult = m[2] ? MULT_PREFIX[m[2]] : 1;
        if ((locs && locs.length !== mult) || (!locs && mult > 1)) return null;
        out.unsat.push({ locs: locs || [1], order: m[3] === 'en' ? 2 : 3 });
        s = s.slice(m[0].length);
        first = false;
        if (!/^(-\d|di|tri|yn)/.test(s)) break;
      }
      if (!out.unsat.length) return null;
    }
    if (s === 'e') return out;
    if (/^e(-|di|tri|nitrile)/.test(s)) s = s.slice(1);
    m = s.match(/^(?:-(\d+(?:,\d+)*)-)?(di|tri)?(ol|one|amine|al|oic acid|nitrile)$/);
    if (!m) return null;
    const locs = locList(m[1]), mult = m[2] ? MULT_PREFIX[m[2]] : 1;
    if (locs && locs.length !== mult) return null;
    out.group = { locs, mult, type: m[3] };
    return out;
  }

  /** Substituent prefixes ("2,4-dichloro-3-methyl") to [[locant, SMILES branch]]; null if any part is unknown.
   *  Without locants a single substituent goes to position 1 when that is unambiguous (chloroethane, ethylbenzene). */
  function parseLocantSubstituents(prefix, n, ringNoRoot) {
    if (!prefix) return [];
    const p = prefix.replace(/^(ortho|o)-/, '2-').replace(/^(meta|m)-/, '3-').replace(/^(para|p)-/, '4-');
    const tokens = p.split(/-(?=\d)/).map(t => t.replace(/^-+|-+$/g, '')).filter(Boolean);
    const out = [];
    for (const tok of tokens) {
      let m = tok.match(/^([\d,]+)-(?:(di|tri|tetra|penta|hexa))?([a-z-]+?)(?:-|$)/);
      if (m && m[0].length === tok.length) {
        const locs = m[1].split(',').map(x => parseInt(x, 10));
        const mult = m[2] ? MULT_PREFIX[m[2]] : 1;
        const frag = SUB_MAP[m[3]];
        if (!frag || locs.length !== mult) return null;
        for (const l of locs) out.push([l, frag]);
        continue;
      }
      m = tok.match(/^(di|tri|tetra|penta|hexa)?([a-z-]+)$/);
      if (m && SUB_MAP[m[2]] && !m[1] && tokens.length === 1) {
        if (!(n <= 2 || ringNoRoot)) return null;   // "methylpentane" is ambiguous
        out.push([1, SUB_MAP[m[2]]]);
        continue;
      }
      return null;
    }
    return out;
  }

  function buildChainSmiles(subPrefix, isCyclo, n, suf) {
    if (!n || (isCyclo && n < 3)) return null;
    const subs = Array.from({ length: n }, () => []);
    const bond = new Array(n).fill('');   // bond[i]: between carbon i+1 and i+2 (the last one closes a ring)
    const parsed = parseLocantSubstituents(subPrefix, n, isCyclo);
    if (!parsed) return null;
    for (const [loc, frag] of parsed) { if (loc < 1 || loc > n) return null; subs[loc - 1].push(frag); }
    for (const u of suf.unsat) for (const L of u.locs) {
      if (L < 1 || L > (isCyclo ? n : n - 1) || bond[L - 1]) return null;
      bond[L - 1] = u.order === 2 ? '=' : '#';
    }
    const g = suf.group;
    if (g) {
      const terminal = g.type === 'al' || g.type === 'oic acid' || g.type === 'nitrile';
      let locs = g.locs;
      if (terminal) {
        if (isCyclo || (locs && locs.some(l => l !== 1 && l !== n))) return null;
        locs = g.mult === 1 ? [1] : g.mult === 2 ? [1, n] : null;
        if (!locs || (g.mult === 2 && n < 2)) return null;
      } else if (!locs) {
        if (g.mult !== 1) return null;
        if (g.type === 'one') locs = isCyclo ? [1] : n === 3 || n === 4 ? [2] : null;
        else locs = isCyclo || n <= 2 ? [1] : null;
        if (!locs) return null;
      }
      const frag = { ol: 'O', amine: 'N', one: '=O', al: '=O', 'oic acid': ['=O', 'O'], nitrile: '#N' }[g.type];
      for (const L of locs) {
        if (L < 1 || L > n) return null;
        if (Array.isArray(frag)) subs[L - 1].push(...frag); else subs[L - 1].push(frag);
      }
    }
    let smi = '';
    for (let i = 0; i < n; i++) {
      smi += 'C' + (isCyclo && i === 0 ? '1' : '');
      for (const b of subs[i]) smi += '(' + b + ')';
      if (i < n - 1) smi += bond[i];
    }
    if (isCyclo) smi += bond[n - 1] + '1';
    // a structure the valences forbid (methanone, but-1-yn-2-ol…) is not a reading of the name
    try {
      const OCL = getOCL();
      const m = OCL.Molecule.fromSmiles(smi);
      m.ensureHelperArrays(OCL.Molecule.cHelperNeighbours);
      for (let i = 0; i < m.getAllAtoms(); i++) if (m.getOccupiedValence(i) > m.getMaxValence(i)) return null;
    } catch (e) { return null; }
    return smi;
  }

  function nameToStructure(query, opts) {
    const q = String(query || '').trim();
    if (!q) throw new Error('Empty chemical name');
    if (!Object.keys(NAME_TO_SMILES).length) buildNameMaps();
    const hit = NAME_TO_SMILES[q.toLowerCase()];
    if (hit) {
      const mol = parseSmiles(hit.smiles, opts);
      mol.title = hit.name;
      return { mol, source: 'dictionary', resolvedName: hit.name };
    }
    const sysSmi = parseSystematicIupac(q);
    if (sysSmi) {
      try {
        const mol = parseSmiles(sysSmi, opts);
        mol.title = q;
        return { mol, source: 'iupac-js', resolvedName: q };
      } catch (e) { /* fall through */ }
    }
    return null;
  }

  async function nameToStructureAsync(query, opts) {
    const local = nameToStructure(query, opts);
    if (local) return local;
    const q = String(query || '').trim();
    // Try local OPSIN bridge via launcher / native host or Node child_process
    if (BD.native && typeof BD.native.opsin === 'function') {
      try {
        const res = await BD.native.opsin(q);
        if (res && res.ok && res.smiles) {
          const mol = parseSmiles(res.smiles, opts);
          mol.title = q;
          return { mol, source: 'opsin', resolvedName: q };
        }
      } catch (e) { /* ignore */ }
    }
    // the command line and the MCP server: OPSIN (Java) when BLUEMOLDRAFT_OPSIN_JAR names its jar file
    if (typeof require === 'function' && typeof process !== 'undefined' && process.env && process.env.BLUEMOLDRAFT_OPSIN_JAR) {
      try {
        const { execFileSync } = require('child_process');
        const smi = execFileSync('java', ['-jar', process.env.BLUEMOLDRAFT_OPSIN_JAR, '-osmi'], { input: q + '\n', encoding: 'utf8', timeout: 20000 }).trim().split(/\r?\n/)[0];
        if (smi) {
          const mol = parseSmiles(smi, opts);
          mol.title = q;
          return { mol, source: 'opsin', resolvedName: q };
        }
      } catch (e) { /* OPSIN could not read the name */ }
    }
    if (BD.fetchdb && typeof BD.fetchdb.fetchPubChemByName === 'function' && BD.fetchdb.isAllowed()) {
      const res = await BD.fetchdb.fetchPubChemByName(q);
      if (res && res.mol) return { mol: res.mol, source: 'pubchem', resolvedName: q };
    }
    const hint = (typeof window === 'undefined')
      ? 'Try SMILES, or set BLUEMOLDRAFT_OPSIN_JAR to the jar file of OPSIN (needs Java).'
      : 'Try SMILES, or allow PubChem in the Build panel.';
    throw new Error(`“${q}” is not in BlueMolDraft's list of names and is not a systematic name it can read. ${hint}`);
  }

  /** A name for a drawn molecule: its common name when it is in BlueMolDraft's list, else a systematic name for the
   *  simple cases this function names exactly — unbranched acyclic chains with at most one C=C or C≡C and at most one
   *  of -OH, -NH2, C=O (aldehyde or ketone), -COOH, -C≡N or one halogen (propan-2-ol, (E)-but-2-ene, butan-2-one,
   *  1-chloropropane). Anything else gives '' (no name) rather than a wrong one. */
  function structureToName(mol) {
    const OCL = getOCL();
    if (!Object.keys(CANON_TO_NAME).length) buildNameMaps();
    const { ocl } = toOCL(mol);
    if (!ocl.getAllAtoms()) return '';
    const canon = ocl.getCanonizedIDCode(0);
    if (CANON_TO_NAME[canon]) return CANON_TO_NAME[canon];
    ocl.ensureHelperArrays(OCL.Molecule.cHelperRings);
    const na = ocl.getAllAtoms();
    if (ocl.getRingSet().getSize() > 0 || na > 16) return '';
    const frags = ocl.getFragments();
    if (Array.isArray(frags) && frags.length > 1) return '';
    const C = [], hetero = [];
    for (let i = 0; i < na; i++) {
      if (ocl.getAtomCharge(i) || ocl.getAtomRadical(i) || ocl.getAtomMass(i)) return '';
      (ocl.getAtomicNo(i) === 6 ? C : hetero).push(i);
    }
    if (!C.length || C.length > 12) return '';
    const isC = i => ocl.getAtomicNo(i) === 6;
    const cNbrs = i => { const o = []; for (let k = 0; k < ocl.getConnAtoms(i); k++) if (isC(ocl.getConnAtom(i, k))) o.push(ocl.getConnAtom(i, k)); return o; };
    // the carbons must form one unbranched chain
    if (C.some(i => cNbrs(i).length > 2)) return '';
    const ends = C.filter(i => cNbrs(i).length <= 1);
    if (C.length > 1 && ends.length !== 2) return '';
    const chain = [ends[0] !== undefined ? ends[0] : C[0]];
    while (chain.length < C.length) {
      const next = cNbrs(chain[chain.length - 1]).find(j => !chain.includes(j));
      if (next === undefined) return '';
      chain.push(next);
    }
    // one functional group, on carbons of the chain
    let group = null, unsat = null;
    const setGroup = g => { if (group) return false; group = g; return true; };
    for (const h of hetero) {
      const z = ocl.getAtomicNo(h);
      if (ocl.getConnAtoms(h) !== 1) {
        if (z === 8 && ocl.getConnAtoms(h) === 0) return '';
        return '';
      }
      const c = ocl.getConnAtom(h, 0), bo = ocl.getConnBondOrder(h, 0), pos = chain.indexOf(c);
      if (pos < 0) return '';
      if (z === 8 && bo === 2) {
        const otherO = hetero.find(o => o !== h && ocl.getAtomicNo(o) === 8 && ocl.getConnAtom(o, 0) === c && ocl.getConnBondOrder(o, 0) === 1);
        if (otherO !== undefined) { if (!setGroup({ type: 'acid', pos })) return ''; }
        else if (!hetero.some(o => o !== h && ocl.getConnAtom(o, 0) === c)) { if (!setGroup({ type: cNbrs(c).length <= 1 ? 'al' : 'one', pos })) return ''; }
        else return '';
      } else if (z === 8 && bo === 1) {
        if (hetero.some(o => o !== h && ocl.getAtomicNo(o) === 8 && ocl.getConnAtom(o, 0) === c && ocl.getConnBondOrder(o, 0) === 2)) continue;   // the OH of an acid
        if (!setGroup({ type: 'ol', pos })) return '';
      } else if (z === 7 && bo === 1) { if (!setGroup({ type: 'amine', pos })) return ''; }
      else if (z === 7 && bo === 3) { if (!setGroup({ type: 'nitrile', pos })) return ''; }
      else if ([9, 17, 35, 53].includes(z) && bo === 1) { if (!setGroup({ type: 'halo', pos, z })) return ''; }
      else return '';
    }
    for (let k = 0; k + 1 < chain.length; k++) {
      const b = ocl.getBond(chain[k], chain[k + 1]), o = ocl.getBondOrder(b);
      if (o > 1) { if (unsat) return ''; unsat = { pos: k, order: o, bond: b }; }
    }
    if (group && group.type === 'al' && group.pos !== 0 && group.pos !== chain.length - 1) return '';
    const n = chain.length;
    // numbering: the principal group first, then the multiple bond, then a halogen, as low as possible
    const flip = p => n - 1 - p;
    let rev = false;
    if (group && group.type !== 'halo') {
      if (flip(group.pos) < group.pos) rev = true;
      else if (flip(group.pos) === group.pos && unsat && (n - 2 - unsat.pos) < unsat.pos) rev = true;
    } else if (unsat) {
      if ((n - 2 - unsat.pos) < unsat.pos) rev = true;
      else if ((n - 2 - unsat.pos) === unsat.pos && group && flip(group.pos) < group.pos) rev = true;
    } else if (group && flip(group.pos) < group.pos) rev = true;
    const gLoc = group ? (rev ? flip(group.pos) : group.pos) + 1 : 0;
    const uLoc = unsat ? (rev ? n - 2 - unsat.pos : unsat.pos) + 1 : 0;
    const ROOTN = ['', 'meth', 'eth', 'prop', 'but', 'pent', 'hex', 'hept', 'oct', 'non', 'dec', 'undec', 'dodec'];
    const root = ROOTN[n];
    const showU = n > 3 || (n === 3 && unsat && unsat.order === 3 && false);
    let stem = root + (unsat ? (showU ? '-' + uLoc + '-' : '') + (unsat.order === 2 ? 'en' : 'yn') : 'an');
    // stereo descriptors
    const st = perceiveStereo(mol);
    const rs = Object.values(st.atomStereo).filter(v => v === 'R' || v === 'S');
    const ez = Object.values(st.bondStereo).filter(v => v === 'E' || v === 'Z');
    const desc = [];
    if (rs.length > 1) return '';
    if (rs.length === 1 && gLoc) desc.push(gLoc + rs[0]); else if (rs.length === 1) return '';
    if (ez.length === 1) desc.push((n > 3 ? uLoc : '') + ez[0]);
    const pre = desc.length ? '(' + desc.join(',') + ')-' : '';
    const needLoc = n > 2;
    if (!group) return pre + stem + 'e';
    switch (group.type) {
      case 'halo': return pre + (needLoc ? gLoc + '-' : '') + BD.el.name(group.z).toLowerCase().replace(/ine$/, 'o') + stem + 'e';
      case 'acid': return pre + stem + 'oic acid';
      case 'al': return pre + stem + 'al';
      case 'nitrile': return pre + stem + 'enitrile';
      case 'one': return n < 3 ? '' : pre + stem + (n > 4 || (unsat && n > 3) ? '-' + gLoc + '-' : n === 4 ? '-2-' : '') + 'one';
      case 'ol': return pre + stem + (needLoc ? '-' + gLoc + '-' : '') + 'ol';
      case 'amine': return pre + stem + (needLoc ? '-' + gLoc + '-' : '') + 'amine';
    }
    return '';
  }

  // Results that depend only on a molecule's structure are kept on the molecule until it changes: an edit then costs
  // the work for the molecule edited, not for every molecule in the drawing. Moving a whole molecule keeps them
  // (positions are taken relative to its first atom); undo makes new molecule objects, which are worked out again.
  const memo = new WeakMap();
  function graphSignature(mol) {
    const atoms = mol.atoms || [], bonds = mol.bonds || [];
    const ox = atoms.length ? atoms[0].x : 0, oy = atoms.length ? atoms[0].y : 0;
    let k = '';
    for (const a of atoms) {
      k += a.id + ',' + a.Z + ',' + (a.alias || '') + ',' + (a.symbol || '') + ',' + (a.charge || 0) + ',' + (a.isotope || 0) + ',' + (a.radical || 0) + ',' +
        (a.explicitH === null || a.explicitH === undefined ? '' : a.explicitH) + ',' + (a.esrType || 0) + '.' + (a.esrGroup || 0) + ',' +
        Math.round((a.x - ox) * 100) + ',' + Math.round((a.y - oy) * 100) + ';';
    }
    k += '|';
    for (const b of bonds) k += b.a1 + '-' + b.a2 + ':' + b.order + ':' + (b.stereo || '') + ';';
    return k;
  }
  function memoized(name, fn) {
    return function (mol, ...rest) {
      if (rest.some(r => r !== undefined) || !mol || typeof mol !== 'object' || !Array.isArray(mol.atoms)) return fn(mol, ...rest);
      const key = graphSignature(mol);
      let m = memo.get(mol);
      if (!m) { m = new Map(); memo.set(mol, m); }
      const hit = m.get(name);
      if (hit && hit.key === key) return hit.value;
      const value = fn(mol);
      m.set(name, { key, value });
      return value;
    };
  }

  /** The table of names (about 150 ms to build): built in idle time after start-up rather than at the first edit. */
  function warmUp() {
    try { if (!Object.keys(CANON_TO_NAME).length) buildNameMaps(); } catch (e) { /* built on first use */ }
  }

  BD.engine = {
    ABBREVIATIONS,
    graphSignature,
    warmUp,
    initRDKit,
    getOCL,
    uid,
    createEmptyMol,
    cloneMol,
    normalizeMol,
    expandAbbreviations,
    toOCL,
    fromOCL,
    parseSmiles,
    toSmiles,
    parseMol,
    toMol,
    parseSdf,
    toSdf,
    getInchi,
    clean2D,
    generate3D,
    perceiveStereo: memoized('perceiveStereo', perceiveStereo),
    checkChemistry: memoized('checkChemistry', checkChemistry),
    findTautomers,
    estimatePKa,
    calcProperties: memoized('calcProperties', calcProperties),
    substructMatch,
    nameToStructure,
    nameToStructureAsync,
    structureToName: memoized('structureToName', structureToName)
  };
})(typeof window !== 'undefined' ? window : globalThis);
