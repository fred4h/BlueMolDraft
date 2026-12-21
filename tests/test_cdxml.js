/* ChemDraw XML (.cdxml) reading and writing, MDL RXN, .bdraft documents and HELM (BD.cdxml). */
'use strict';
const { load, check, done, fixture } = require('./harness');
const BD = load();
const { engine, cdxml } = BD;

// a file in the layout ChemDraw writes (labels with their own positions, a nickname holding its structure, a reversed
// wedge, an arrow with an old-style copy, conditions as text near the arrow, a rectangle BlueMolDraft does not read)
const d = cdxml.parseCDXML(fixture('chemdraw-sample.cdxml').toString('utf8'));
const m = d.molecules[0];
check('one molecule, the nickname not read as a second one', d.molecules.length === 1 && m.atoms.length === 5, d.molecules.map(x => x.atoms.length));
check('atom labels are not read as free text', !d.annotations.some(a => a.text === 'OH' || a.text === 'CO2Me'), d.annotations.map(a => a.text));
check('the OH oxygen', m.atoms.some(a => a.Z === 8 && !a.alias));
check('the nickname becomes an abbreviation', m.atoms.some(a => a.alias === 'CO2Me'));
const wedge = m.bonds.find(b => b.stereo === 'up');
check('WedgeEnd turns the wedge round', wedge && m.atoms.find(a => a.id === wedge.a1).Z === 6 && m.atoms.find(a => a.id === wedge.a2).alias === 'CO2Me');
check('formula with the abbreviation expanded', engine.calcProperties(m).formula === 'C5H8O3', engine.calcProperties(m).formula);
check('one arrow (the old-style copy skipped)', d.arrows.length === 1 && d.arrows[0].kind === 'forward');
check('conditions above and below the arrow', d.arrows[0].above === 'Et_{3}N' && d.arrows[0].below === '0 °C', [d.arrows[0].above, d.arrows[0].below]);
check('free text with an entity', d.annotations.length === 1 && d.annotations[0].text === 'Scheme 1 & notes');
check('what was skipped is reported', d.warnings.length === 1 && /Rectangle/.test(d.warnings[0]), d.warnings);
const bl = m.bonds.map(b => { const p = m.atoms.find(a => a.id === b.a1), q = m.atoms.find(a => a.id === b.a2); return Math.hypot(p.x - q.x, p.y - q.y); }).sort((a, b) => a - b);
check('scaled to 40-unit bonds', Math.abs(bl[2] - 40) < 0.1, bl);

// a round trip through BlueMolDraft's writer
const r1 = engine.parseSmiles('C[C@@H](O)C(=O)O');
r1.atoms.forEach(a => { a.x -= 150; });
const p1 = engine.parseSmiles('CC(=O)C(=O)O');
p1.atoms.forEach(a => { a.x += 150; });
const doc = { title: 'Oxidation', styleId: 'acs-1996', molecules: [r1, p1],
  arrows: [{ id: 'arr1', kind: 'forward', x1: -40, y1: 0, x2: 40, y2: 0, above: 'DMP', below: 'CH_{2}Cl_{2}, rt' }],
  annotations: [{ id: 't1', kind: 'text', x: -60, y: -120, text: 'Scheme 1' }] };
const xml = cdxml.toCDXML(doc);
check('CDXML written', xml.includes('<CDXML') && xml.includes('Order="2"') && /Display="Wedge(dHash)?Begin"/.test(xml));
check('OH labels carry their hydrogen', /NumHydrogens="1"/.test(xml) && />OH<|>HO</.test(xml));
check('subscripts written as ChemDraw subscripts', /face="32">2</.test(xml));
const back = cdxml.parseCDXML(xml);
check('molecules survive', back.molecules.length === 2 && back.molecules[0].atoms.length === r1.atoms.length && back.molecules[0].bonds.length === r1.bonds.length);
check('stereo survives', Object.values(engine.perceiveStereo(back.molecules[0]).atomStereo).includes('R'));
check('the arrow and its conditions survive', back.arrows.length === 1 && back.arrows[0].above === 'DMP' && back.arrows[0].below === 'CH_{2}Cl_{2}, rt', back.arrows[0]);
check('free text survives', back.annotations.some(a => a.text === 'Scheme 1'));
check('not ChemDraw XML', (() => { try { cdxml.parseCDXML('<svg/>'); return false; } catch (e) { return /CDXML/.test(e.message); } })());

// .bdraft
const ring = engine.parseSmiles('c1ccccc1');
ring.ringFills = [{ atomIds: ring.atoms.map(a => a.id), color: '#ffeeaa' }];
ring.title = 'benzene'; ring.titleKey = 'abc';
const bj = cdxml.toBDraftJSON({ title: 'T', styleId: 'rsc', molecules: [ring], arrows: [], curvedArrows: [], annotations: [] });
const bp = cdxml.parseBDraftJSON(bj);
check('.bdraft keeps the title, ring fills and name key', bp.title === 'T' && bp.molecules[0].ringFills.length === 1 && bp.molecules[0].titleKey === 'abc' && bp.molecules[0].title === 'benzene');
check('.bdraft of an old style opens with the nearest one', bp.styleId === 'compact');
check('.bdraft records the version', JSON.parse(bj).version === BD.version && JSON.parse(bj).fileFormat === 1);

// R groups go to ChemDraw as generic nicknames and come back as labels
const rg = engine.parseSmiles('[*:1]c1ccccc1');
const rgx = cdxml.toCDXML({ title: 'R', styleId: 'acs-1996', molecules: [rg], arrows: [], curvedArrows: [], annotations: [] });
check('R1 is written as a generic nickname', /NodeType="GenericNickname" GenericNickname="R1"/.test(rgx));
check('a generic nickname reads back as R1', cdxml.parseCDXML(rgx).molecules[0].atoms.some(a => a.alias === 'R1' && !(a.Z > 0)));

// drawings saved before the program was renamed (BlueDraft) still open
const oldFile = JSON.stringify({ app: 'BlueDraft', version: '0.1.0', fileFormat: 1, title: 'old', styleId: 'bluedraft-dark', molecules: [engine.parseSmiles('CCO')], arrows: [], curvedArrows: [], annotations: [] });
const oldDoc = cdxml.parseBDraftJSON(oldFile);
check('a .bdraft saved as BlueDraft opens, with its style under the new name', oldDoc.molecules.length === 1 && oldDoc.styleId === 'bluemoldraft-dark');
check('new files are written as BlueMolDraft', JSON.parse(cdxml.toBDraftJSON(oldDoc)).app === 'BlueMolDraft');
const oldTag = cdxml.toCDXML({ title: 'p', styleId: 'acs-1996', molecules: [], arrows: [], curvedArrows: [], annotations: [], profiles: [BD.profiles.fromRows([{ name: 'A', e: 0, kind: 'min' }, { name: 'B', e: 5, kind: 'min' }], 0, 0)] })
  .replace('BlueMolDraft energy profile', 'BlueDraft energy profile');
check('a ChemDraw file with the earlier profile tag gives its profile back', cdxml.parseCDXML(oldTag).profiles.length === 1);

// RXN and HELM
const rxnTxt = cdxml.toRXN([r1], [p1]);
check('RXN written', rxnTxt.startsWith('$RXN') && rxnTxt.includes('BlueMolDraft ' + BD.version));
const rxn = cdxml.parseRXN(rxnTxt);
check('RXN read', rxn.reactants.length === 1 && rxn.products.length === 1);
const helm = cdxml.parseHELM('PEPTIDE1{A.G.S.K}$$$$');
check('HELM peptide', helm.polymers[0].monomers.length === 4 && engine.parseSmiles(helm.peptideSmiles).atoms.length > 15);
// the XML reader on its own
const x = cdxml.parseXML('<a q="1 &amp; 2"><!-- c --><b>t&lt;</b><![CDATA[<raw>]]></a>');
check('XML reader', x.children[0].attrs.q === '1 & 2' && x.children[0].children[0].text === 't<' && x.children[0].text === '<raw>');
done('cdxml');
