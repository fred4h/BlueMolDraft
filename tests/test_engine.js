/* The chemistry kernel (BD.engine, OpenChemLib and RDKit): properties, files, stereo, valences, tautomers, 2D and 3D,
 * substructures, names to structures and structures to names, and the element tables (BD.el). */
'use strict';
const { load, check, near, done, rejects } = require('./harness');
const BD = load();
const { engine, el } = BD;

(async () => {
  // properties and molfiles
  const aspirin = engine.parseSmiles('CC(=O)Oc1ccccc1C(=O)O');
  const p = engine.calcProperties(aspirin);
  check('aspirin formula', p.formula === 'C9H8O4', p.formula);
  check('aspirin molecular weight', near(p.molecularWeight, 180.159, 3e-4), p.molecularWeight);
  check('aspirin exact mass', near(p.exactMass, 180.04226, 1e-6), p.exactMass);
  check('aspirin TPSA', p.tpsa > 60 && p.tpsa < 66, p.tpsa);
  check('aspirin Lipinski', p.lipinskiViolations === 0);
  check('aspirin acid pKa site', p.pKaSites.some(s => s.kind === 'acidic' && s.pKa < 5));
  const mb = engine.toMol(aspirin);
  check('molfile written', mb.includes('M  END'));
  check('molfile read back', engine.calcProperties(engine.parseMol(mb)).formula === 'C9H8O4');
  const sdf = engine.toSdf([aspirin, engine.parseSmiles('CCO')]);
  check('SD file of two molecules', engine.parseSdf(sdf).length === 2);

  // InChI through RDKit's WebAssembly
  const inchi = await engine.getInchi(aspirin);
  check('aspirin InChIKey', inchi.inchiKey === 'BSYNRYMUTXBXSQ-UHFFFAOYSA-N', inchi.inchiKey);
  check('aspirin InChI', inchi.inchi.startsWith('InChI=1S/C9H8O4/'), inchi.inchi);

  // abbreviations count in the formula
  const boc = engine.parseSmiles('CN');
  Object.assign(boc.atoms[0], { alias: 'Boc', symbol: 'Boc', Z: 0 });
  check('N-Boc methylamine formula', engine.calcProperties(boc).formula === 'C5H11NO2', engine.calcProperties(boc).formula);

  // stereo
  check('(R)-lactic acid', Object.values(engine.perceiveStereo(engine.parseSmiles('C[C@@H](O)C(=O)O')).atomStereo).includes('R'));
  check('(S)-alanine', Object.values(engine.perceiveStereo(engine.parseSmiles('C[C@H](N)C(=O)O')).atomStereo).includes('S'));
  check('(E)-but-2-ene', Object.values(engine.perceiveStereo(engine.parseSmiles('C/C=C/C')).bondStereo).includes('E'));
  check('(Z)-but-2-ene', Object.values(engine.perceiveStereo(engine.parseSmiles('C/C=C\\C')).bondStereo).includes('Z'));

  // valences and labels
  const bad = engine.createEmptyMol('');
  for (let i = 0; i < 6; i++) bad.atoms.push({ id: `a${i}`, Z: 6, symbol: 'C', x: i * 30, y: 0 });
  for (let i = 1; i < 6; i++) bad.bonds.push({ id: `b${i}`, a1: 'a0', a2: `a${i}`, order: 1, stereo: 'none' });
  check('five bonds to a carbon are an error', engine.checkChemistry(bad).some(x => x.severity === 'error' && /exceeds maximum valence/.test(x.message)));
  const odd = engine.parseSmiles('CCC');
  Object.assign(odd.atoms[0], { alias: 'Xyz', symbol: 'Xyz', Z: 0 });
  check('an unknown label is reported', engine.checkChemistry(odd).some(x => /“Xyz” is not a known abbreviation/.test(x.message)));
  check('valid molecules have no errors', !engine.checkChemistry(aspirin).some(x => x.severity === 'error'));

  // tautomers, 2D and 3D
  check('acetylacetone tautomers', engine.findTautomers(engine.parseSmiles('CC(=O)CC(=O)C'), { max: 8 }).length >= 3);
  const cid = m => engine.calcProperties(m).canonicalId;
  const hasForm = (smi, form) => engine.findTautomers(engine.parseSmiles(smi)).some(t => cid(t) === cid(engine.parseSmiles(form)));
  check('2-hydroxypyridine ⇌ pyridin-2(1H)-one (needs the other Kekulé structure)', hasForm('Oc1ccccn1', 'O=C1NC=CC=C1'));
  check('an enol gives its ketone', hasForm('CC(O)=C', 'CC(C)=O'));
  const cumulated = t => t.atoms.some(a => t.bonds.filter(b => (b.a1 === a.id || b.a2 === a.id) && b.order >= 2).length >= 2);
  check('no tautomers with cumulated double bonds (the prototype made OC1=CC=C=CN1)',
    ['Oc1ccccn1', 'Nc1ccccn1', 'O=C1NC(=O)C=CN1', 'Oc1ccccc1', 'CC(=O)CC(=O)C'].every(s => !engine.findTautomers(engine.parseSmiles(s)).some(cumulated)));

  // R groups and attachment points (* in SMILES, R# and A in molfiles) — the prototype read them as carbon
  const r1 = engine.parseSmiles('c1ccc([*:1])cc1');
  check('[*:1] is read as the label R1', r1.atoms.some(a => a.alias === 'R1' && a.Z === 0) && r1.atoms.filter(a => a.Z === 6).length === 6);
  check('R1 is written back as [*:1]', engine.toSmiles(r1) === '[*:1]c1ccccc1', engine.toSmiles(r1));
  const r1mol = engine.toMol(r1);
  check('R1 is written to molfiles as R# with M  RGP', /\d R# /.test(r1mol) && /M {2}RGP {2}1 /.test(r1mol));
  check('R# in a molfile is read as R1', engine.parseMol(r1mol).atoms.some(a => a.alias === 'R1'));
  const star = engine.parseSmiles('*CC[NH3+]');
  check('* is read as R and written back as *', star.atoms[0].alias === 'R' && engine.toSmiles(star).includes('*') && engine.toSmiles(star).includes('[NH3+]'), engine.toSmiles(star));
  check('R is written to molfiles as A (any atom)', / A {3}0/.test(engine.toMol(star)) && engine.parseMol(engine.toMol(star)).atoms.some(a => a.alias === 'R'));
  check('R groups count as carbon in the formula, as the check says', engine.calcProperties(r1).formula === 'C7H8' &&
    engine.checkChemistry(r1).some(x => /R-group label/.test(x.message)));
  const cleaned = engine.clean2D(aspirin, { bondLength: 40 });
  check('clean-up keeps the atoms', cleaned.atoms.length === aspirin.atoms.length && cleaned.atoms.every((a, i) => a.id === aspirin.atoms[i].id));
  const m3d = engine.generate3D(aspirin, { minimize: true });
  check('3D model has its hydrogens', m3d.atoms.length === 21, m3d.atoms.length);
  check('3D model is not flat', m3d.atoms.some(a => Math.abs(a.z) > 0.05));
  check('MMFF94 minimisation runs (it never did before 0.1.0)', m3d.method === 'MMFF94s+' && Number.isFinite(m3d.energy), m3d.method);
  check('MMFF94 lowers the energy below the raw conformer', m3d.energy < 60, m3d.energy);

  // substructures
  const hits = engine.substructMatch(aspirin, 'c1ccccc1');
  check('benzene ring found in aspirin', hits.length >= 1 && hits[0].length === 6);

  // names to structures: dictionary, CAS, systematic names read exactly, others refused
  const smi = s => engine.toSmiles(engine.parseSmiles(s));
  const byCas = await engine.nameToStructureAsync('58-08-2');
  check('caffeine by CAS number', engine.calcProperties(byCas.mol).formula === 'C8H10N4O2');
  const NAMES = {
    'but-2-ene': 'CC=CC', '2-methylbut-2-ene': 'CC=C(C)C', 'pent-2-yne': 'CC#CCC', 'propan-2-ol': 'CC(C)O', 'hexan-3-one': 'CCCC(=O)CC',
    cyclohexanol: 'OC1CCCCC1', '3-methylpentane': 'CCC(C)CC', ethylbenzene: 'CCc1ccccc1', '1,3-dichlorobenzene': 'Clc1cccc(Cl)c1',
    'octan-1-amine': 'CCCCCCCCN', 'but-3-en-2-ol': 'C=CC(C)O', 'buta-1,3-diene': 'C=CC=C', 'hexanedioic acid': 'OC(=O)CCCCC(=O)O',
    propanenitrile: 'CCC#N', '2-methylpropan-1-ol': 'CC(C)CO', cyclohexene: 'C1=CCCCC1', '4-chlorobenzoic acid': 'OC(=O)c1ccc(Cl)cc1',
    chloroethane: 'CCCl', butanal: 'CCCC=O', 'but-2-enoic acid': 'CC=CC(=O)O', 'pent-1-en-4-yne': 'C=CCC#C', '1,2-dichloroethane': 'ClCCCl',
    '2-phenylpropanoic acid': 'CC(C(=O)O)c1ccccc1', '2,4,6-trinitrotoluene': 'Cc1c([N+](=O)[O-])cc([N+](=O)[O-])cc1[N+](=O)[O-]'
  };
  for (const [n, want] of Object.entries(NAMES)) {
    const r = engine.nameToStructure(n);
    check('name ' + n, r && engine.toSmiles(r.mol) === smi(want), r ? engine.toSmiles(r.mol) : null);
  }
  for (const n of ['propanol', 'methylpentane', 'methanone', 'but-1-yn-2-ol', 'xylol', '2-methyl']) {
    const r = engine.nameToStructure(n);
    check('no guess for ' + n, !r, r && engine.toSmiles(r.mol));
  }
  await rejects('an unknown name says what to try', () => engine.nameToStructureAsync('frobnicate'), /not in BlueMolDraft's list/);

  // structures to names: the list, simple chains, and no name rather than a wrong one
  check('aspirin is named', engine.structureToName(aspirin) === 'aspirin');
  const S2N = {
    CCO: 'ethanol', 'CCCC(C)=O': 'pentan-2-one', 'CC(=O)CC': 'butan-2-one', 'C/C=C/C': '(2E)-but-2-ene', CCCCl: '1-chloropropane',
    'CC(Cl)C': '2-chloropropane', 'CCCC=O': 'butanal', 'CCCCC(=O)O': 'pentanoic acid', 'C=CC(C)O': 'but-3-en-2-ol', 'CCC#N': 'propanenitrile',
    CCCCCN: 'pentan-1-amine', CCCC: 'butane', 'C=CC': 'propene', 'C#CCC': 'but-1-yne', 'C[C@@H](O)CC': '(2R)-butan-2-ol',
    'CC(=O)CC(C)C': '', 'c1ccc2ccccc2c1O': '', 'CC(C)(C)O': ''
  };
  for (const [s, want] of Object.entries(S2N)) {
    const got = engine.structureToName(engine.parseSmiles(s));
    check('name of ' + s, got === want, got);
  }

  // element tables
  for (const [s, z] of [['C', 6], ['Cl', 17], ['cl', 17], ['CO', -1], ['OH', -1], ['Boc', -1], ['Ph', -1], ['8', 8]]) check('toZ ' + s, el.toZ(s) === z, el.toZ(s));
  for (const [z, u, q, r, h] of [[6, 1, 0, 0, 3], [7, 1, 0, 0, 2], [7, 4, 1, 0, 0], [8, 1, 0, 0, 1], [8, 1, -1, 0, 0], [8, 2, 1, 0, 1], [16, 4, 0, 0, 0], [15, 5, 0, 0, 0], [5, 4, -1, 0, 0], [6, 3, 1, 0, 0], [6, 2, 0, 2, 1], [26, 2, 0, 0, 0]]) {
    check(`implicit H of Z=${z} with ${u} bonds, charge ${q}, radical ${r}`, el.implicitH(z, u, q, r) === h, el.implicitH(z, u, q, r));
  }
  done('engine');
})();
