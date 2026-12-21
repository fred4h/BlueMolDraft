/* The drawing (BD.render): labels with their hydrogens, charges and abbreviations, where double bonds go, bonds
 * stopping at labels, figure sizes from the style, and the SVG, PDF and EPS files. */
'use strict';
const { load, check, near, done, recorder } = require('./harness');
const BD = load();
const { engine, render, styles } = BD;

const S = styles.get('acs-1996');
const mol = (atoms, bonds) => ({ id: 'm', title: '', atoms: atoms.map(([id, sym, x, y, extra]) => Object.assign({ id, Z: BD.el.toZ(sym) > 0 ? BD.el.toZ(sym) : 0, symbol: sym, alias: BD.el.toZ(sym) > 0 ? null : sym, x, y, charge: 0, isotope: 0, radical: 0 }, extra || {})), bonds: bonds.map(([a1, a2, order], i) => ({ id: 'b' + i, a1, a2, order: order || 1, stereo: 'none' })) });
const labelOf = (m, id) => render.layoutLabels(m, S, {}).get(id);
const srcOf = (m, id) => (labelOf(m, id) || { texts: [] }).texts.map(t => t.src).join(' | ');

// hydrogens on heteroatoms, and on which side
check('OH with the bond from the left', srcOf(mol([['c', 'C', 0, 0], ['o', 'O', 40, 0]], [['c', 'o']]), 'o') === 'OH');
check('HO with the bond from the right', srcOf(mol([['c', 'C', 40, 0], ['o', 'O', 0, 0]], [['c', 'o']]), 'o') === 'HO');
check('NH2 / H2N', srcOf(mol([['c', 'C', 0, 0], ['n', 'N', 40, 0]], [['c', 'n']]), 'n') === 'NH_{2}' && srcOf(mol([['c', 'C', 40, 0], ['n', 'N', 0, 0]], [['c', 'n']]), 'n') === 'H_{2}N');
check('OH with a vertical bond stays horizontal', srcOf(mol([['c', 'C', 0, 40], ['o', 'O', 0, 0]], [['c', 'o']]), 'o') === 'OH');
const pyrrole = engine.parseSmiles('c1cc[nH]c1');
const nId = pyrrole.atoms.find(a => a.Z === 7).id;
// turn the ring so that the N is at the bottom: both sides are taken by ring bonds, the H goes below
const nA = pyrrole.atoms.find(a => a.id === nId);
const cx = pyrrole.atoms.reduce((s, a) => s + a.x, 0) / 5, cy = pyrrole.atoms.reduce((s, a) => s + a.y, 0) / 5;
const ang = Math.PI / 2 - Math.atan2(nA.y - cy, nA.x - cx);
for (const a of pyrrole.atoms) { const dx = a.x - cx, dy = a.y - cy; a.x = cx + dx * Math.cos(ang) - dy * Math.sin(ang); a.y = cy + dx * Math.sin(ang) + dy * Math.cos(ang); }
const nl = labelOf(pyrrole, nId);
check('pyrrole NH: the H goes below the N', nl.texts.length === 2 && nl.texts[1].y > nl.texts[0].y && nl.texts[0].src === 'N' && nl.texts[1].src === 'H', nl.texts.map(t => [t.src, Math.round(t.y)]));
check('water is H2O', srcOf(mol([['o', 'O', 0, 0]], []), 'o') === 'H_{2}O');
check('ammonia is NH3', srcOf(mol([['n', 'N', 0, 0]], []), 'n') === 'NH_{3}');
check('methane is CH4', srcOf(mol([['c', 'C', 0, 0]], []), 'c') === 'CH_{4}');
check('carbons in a chain have no label', !labelOf(mol([['a', 'C', 0, 0], ['b', 'C', 40, 0], ['c', 'C', 80, 0]], [['a', 'b'], ['b', 'c']]), 'b'));
const amm = engine.parseSmiles('C[N+](C)(C)C');
check('a quaternary ammonium is N+ without hydrogens', srcOf(amm, amm.atoms.find(a => a.Z === 7).id) === 'N^{+}');
const alk = engine.parseSmiles('CC[O-]');
check('an alkoxide is O−', /^O\^\{−\}$|^\^?O\^\{−\}$/.test(srcOf(alk, alk.atoms.find(a => a.Z === 8).id)), srcOf(alk, alk.atoms.find(a => a.Z === 8).id));
const carbocation = mol([['a', 'C', 0, 0], ['b', 'C', 40, 0, { charge: 1 }], ['c', 'C', 80, 0]], [['a', 'b'], ['b', 'c']]);
check('a carbocation in a chain shows only its charge', labelOf(carbocation, 'b').kind === 'mark' && labelOf(carbocation, 'b').charge === 1);
check('an isotope goes before the element', srcOf(mol([['c', 'C', 40, 0, { isotope: 13 }], ['o', 'O', 0, 0]], [['c', 'o']]), 'c') === '^{13}CH_{3}' && srcOf(mol([['c', 'C', 0, 0, { isotope: 13 }], ['o', 'O', 40, 0]], [['c', 'o']]), 'c') === 'H_{3}^{13}C');

// abbreviations: subscripts, and turned round when the bond comes from the right
check('CO2Me read away from its bond', srcOf(mol([['c', 'C', 0, 0], ['e', 'CO2Me', 40, 0]], [['c', 'e']]), 'e') === 'CO_{2}Me');
check('MeO2C when the bond comes from the right', srcOf(mol([['c', 'C', 40, 0], ['e', 'CO2Me', 0, 0]], [['c', 'e']]), 'e') === 'MeO_{2}C');
check('R1 keeps its digit', srcOf(mol([['c', 'C', 0, 0], ['r', 'R1', 40, 0]], [['c', 'r']]), 'r') === 'R1');
const co2 = labelOf(mol([['c', 'C', 0, 0], ['e', 'CO2Me', 40, 0]], [['c', 'e']]), 'e');
const cw = BD.draw.charW('C', 'sans', false) * S.fontSize / 1000;
check('the first letter of an abbreviation is centred on its atom', near(co2.texts[0].x + cw / 2, 40, 1e-6), co2.texts[0].x);

// double bonds: inside rings, centred at terminal atoms, beside the substituents otherwise
const benzene = engine.parseSmiles('c1ccccc1');
const P = recorder();
render.drawDocument(P, { styleId: 'acs-1996', molecules: [benzene], arrows: [], curvedArrows: [], annotations: [] }, {});
const lines = P.ops.filter(o => o.kind === 'line').map(o => o.args);
const bcx = benzene.atoms.reduce((s, a) => s + a.x, 0) / 6, bcy = benzene.atoms.reduce((s, a) => s + a.y, 0) / 6;
const dist = l => Math.hypot((l[0] + l[2]) / 2 - bcx, (l[1] + l[3]) / 2 - bcy);
const ringRadius = 40 * Math.cos(Math.PI / 6);
check('benzene: 6 bond lines and 3 inner lines', lines.length === 9, lines.length);
check('the second lines of benzene lie inside the ring', lines.filter(l => dist(l) < ringRadius - 3).length === 3 && lines.filter(l => near(dist(l), ringRadius, 0.02)).length === 6);
check('inner lines are shorter than the bonds', lines.filter(l => dist(l) < ringRadius - 3).every(l => Math.hypot(l[2] - l[0], l[3] - l[1]) < 36));
const acetone = mol([['a', 'C', 0, 0], ['b', 'C', 40, 0], ['c', 'C', 80, 0], ['o', 'O', 40, -40]], [['a', 'b'], ['b', 'c'], ['b', 'o', 2]]);
const P2 = recorder();
render.drawDocument(P2, { styleId: 'acs-1996', molecules: [acetone], arrows: [], curvedArrows: [], annotations: [] }, {});
const vert = P2.ops.filter(o => o.kind === 'line' && Math.abs(o.args[0] - o.args[2]) < 1e-6).map(o => o.args[0]);
check('C=O of a ketone is centred', vert.length === 2 && near(vert[0] + vert[1], 80, 1e-6), vert);
check('the C=O lines stop short of the O label', P2.ops.filter(o => o.kind === 'line' && Math.abs(o.args[0] - o.args[2]) < 1e-6).every(o => Math.min(o.args[1], o.args[3]) > -40 + S.fontSize * 0.3));

// two labels close together keep a short bond between them
const meoh = mol([['o', 'O', 0, 0], ['c', 'C', 40, 0, { isotope: 13 }]], [['o', 'c']]);
const P3 = recorder();
render.drawDocument(P3, { styleId: 'acs-1996', molecules: [meoh], arrows: [], curvedArrows: [], annotations: [] }, {});
check('a bond between two labels is still drawn', P3.ops.some(o => o.kind === 'line'));

// figures: sizes in points from the style
const doc = { title: 'Aspirin', styleId: 'acs-1996', molecules: [engine.parseSmiles('CC(=O)Oc1ccccc1C(=O)O')], arrows: [{ id: 'r', kind: 'forward', x1: 200, y1: 0, x2: 320, y2: 0, above: 'Ac_{2}O, H_{2}SO_{4}', below: '90 °C' }], curvedArrows: [], annotations: [{ id: 't', kind: 'text', x: 0, y: 160, text: 'ΔG‡ = 18 kcal mol^{−1}' }] };
const f = render.figure(doc, {});
check('ACS figures have 14.4 pt bonds', near(f.k * 40, 14.4, 1e-12), f.k);
const b = render.bounds(doc, {});
check('the bounds include the arrow conditions and the text', b.maxX > 320 && b.maxY > 160 && b.minY < -40, b);
const svg = render.exportSVG(doc);
check('SVG export', svg.startsWith('<?xml') && /<svg [^>]*width="[\d.]+pt"/.test(svg) && svg.includes('</svg>') && svg.includes('<tspan'));
check('SVG text stays text', /<text[^>]*>[\s\S]*?Ac/.test(svg));
const pdf = Buffer.from(render.exportPDF(doc)).toString('latin1');
check('PDF export', pdf.startsWith('%PDF-1.4') && pdf.includes('%%EOF') && pdf.includes('/Helvetica') && pdf.includes('/Symbol'));
const eps = render.exportEPS(doc);
check('EPS export', eps.startsWith('%!PS-Adobe-3.0 EPSF-3.0') && /%%BoundingBox: 0 0 \d+ \d+/.test(eps) && eps.includes('showpage'));
const tr = render.exportSVG(doc, { transparent: true });
check('a transparent SVG has no background', !/<rect x="0" y="0"[^>]*fill="#ffffff"/.test(tr) && /<rect x="0" y="0"[^>]*fill="#ffffff"/.test(svg));
const screen = render.screenMarkup(doc, { editor: { selAtoms: new Set([doc.molecules[0].atoms[0].id]), selBonds: new Set(), highlightAtoms: new Set(), issues: [] } });
check('the screen drawing is SVG markup without a document wrapper', !screen.includes('<?xml') && screen.includes('<line') && screen.includes('<circle'));
check('every style resolves', styles.list().every(s => styles.get(s.id).bondLength === 40) && styles.get('nature').id === 'acs-1996' && styles.get('rsc').id === 'compact');
done('render');
