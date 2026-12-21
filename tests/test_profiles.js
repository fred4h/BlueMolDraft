/* Energy profiles (BD.profiles) and pen curves (BD.shapes): values, geometry, texts, axes, hits, files. */
'use strict';
const { load, check, near, done, recorder } = require('./harness');
const BD = load();
const PR = BD.profiles, SH = BD.shapes;
const S = BD.styles.get('acs-1996');

// ---------------------------------------------------------------- tables of values
let t = PR.parseTable('R\t0.0\nRC\t-1.2\nTS1-ox\t17.4\nINT1-ox\t5.1\n# a comment\n\nTS2\t21.6\nP\t−3.3');
check('a table with tabs', t.rows.length === 6 && !t.errors.length, t);
check('names starting with TS are transition states', t.rows.map(r => r.kind).join() === 'min,min,ts,min,ts,min');
check('a true minus sign is read', t.rows[5].e === -3.3);
t = PR.parseTable('A; 0,0\nB; 12,6; TS\nC 8,9\nenol 8.9 ts\n5.5\nnothing here');
check('semicolons, decimal commas, spaces and a TS column', t.rows.length === 5 && t.rows[1].e === 12.6 && t.rows[1].kind === 'ts' && t.rows[2].e === 8.9 && t.rows[3].kind === 'ts', t.rows);
check('a value alone is a point without a name', t.rows[4].name === '' && t.rows[4].e === 5.5);
check('a line without a value is reported', t.errors.length === 1 && /nothing here/.test(t.errors[0]), t.errors);

// ---------------------------------------------------------------- building
const rows = PR.parseTable('R\t0\nTS1\t16.5\nI\t3.8\nTS2\t22.8\nP\t15.8\nQ\t-3.3').rows;
const prof = PR.fromRows(rows, 0, 0);
check('one point per row, each joined to the one before', prof.points.length === 6 && prof.links.length === 5 && prof.links.every((l, i) => l.a === prof.points[i].id && l.b === prof.points[i + 1].id));
check('points from left to right', prof.points.every((q, i) => i === 0 || q.x > prof.points[i - 1].x));
check('to scale: a point sits at y − e·scale', near(PR.pos(prof, prof.points[1]).y, -16.5 * prof.scale, 1e-9));
check('the default height: 3 pt per kcal/mol in the ACS style', near(prof.scale * S.ptPerUnit, 3, 1e-9));
check('values: one decimal, a true minus, no negative zero', PR.formatValue(16.5, 1) === '16.5' && PR.formatValue(-3.3, 1) === '−3.3' && PR.formatValue(-0.04, 1) === '0.0' && PR.formatValue(0, 2) === '0.00');

// ---------------------------------------------------------------- lines
const [R, TS1, I] = prof.points;
const up = PR.linkPath(prof, prof.links[0]), down = PR.linkPath(prof, prof.links[1]);
check('a minimum and a transition state are joined by a curve', up.style === 'curve' && up.cmds[1][0] === 'C');
check('the curve leaves the level from its end', near(up.cmds[0][1], PR.pos(prof, R).x + PR.levelWidth(prof) / 2, 1e-9) && near(up.cmds[0][2], PR.pos(prof, R).y, 1e-9));
// one side of a parabola with its vertex on the transition state: halfway in x, a quarter of the drop
const E = PR.endOf(prof, R, TS1), V = PR.pos(prof, TS1), pts = PR.sample(up.cmds, 200);
const mid = pts.reduce((b, p) => Math.abs(p[0] - (E.x + V.x) / 2) < Math.abs(b[0] - (E.x + V.x) / 2) ? p : b);
check('the curve is a parabola with its vertex on the transition state', near(mid[1], V.y + (E.y - V.y) / 4, 0.01), [mid, V, E]);
check('the top is flat (smooth across the transition state)', near(up.cmds[1][4], V.y, 1e-9) && near(down.cmds[1][2], V.y, 1e-9));
const last = PR.linkPath(prof, prof.links[4]);
check('two minima are joined by a dashed line, level end to level end', last.style === 'dashed' && last.cmds[1][0] === 'L' &&
  near(last.cmds[0][1], PR.pos(prof, prof.points[4]).x + PR.levelWidth(prof) / 2, 1e-9) && near(last.cmds[1][1], PR.pos(prof, prof.points[5]).x - PR.levelWidth(prof) / 2, 1e-9));
prof.links[4].style = 'line';
check('a link can be a solid line', PR.linkPath(prof, prof.links[4]).style === 'line');
check('a click on a link changes how it is drawn', PR.nextStyle(prof, prof.links[0]) !== PR.resolvedStyle(prof, prof.links[0]));
prof.links[4].style = 'auto';

// ---------------------------------------------------------------- texts and axes
const labMin = PR.labelsOf(prof, R, S), labTS = PR.labelsOf(prof, TS1, S);
const lv = labMin.find(l => l.role === 'value'), ln = labMin.find(l => l.role === 'name');
check('a minimum: its value above the level, its name (bold) below', lv.box[3] < PR.pos(prof, R).y && ln.box[1] > PR.pos(prof, R).y && ln.bold && !lv.bold);
const tv = labTS.find(l => l.role === 'value'), tn = labTS.find(l => l.role === 'name');
check('a transition state: its name above the top, its value below it', tn.box[3] < V.y && tv.box[1] > V.y);
const near2 = [...PR.sample(up.cmds, 40), ...PR.sample(down.cmds, 40)];
check('the value under a top does not touch the curve', !near2.some(([x, y]) => x >= tv.box[0] && x <= tv.box[2] && y >= tv.box[1] && y <= tv.box[3]));
TS1.valuePos = 'above'; TS1.namePos = 'none';
const moved = PR.labelsOf(prof, TS1, S);
check('texts can be moved above or hidden', moved.length === 1 && moved[0].role === 'value' && moved[0].box[3] < V.y);
TS1.valuePos = TS1.namePos = null;
const B = PR.axesBox(prof, S);
check('the axes enclose the points and their texts', prof.points.every(q => { const p = PR.pos(prof, q); return p.x > B.x0 && p.x < B.x1 && p.y > B.y0 && p.y < B.y1; }) &&
  prof.points.every(q => PR.labelsOf(prof, q, S).every(l => l.box[0] >= B.x0 && l.box[2] <= B.x1 && l.box[1] >= B.y0)));
prof.axisBox = { x0: B.x0 - prof.x - 200, y0: B.y0 - prof.y, x1: 10, y1: B.y1 - prof.y };
const B2 = PR.axesBox(prof, S);
check('the axes can be made larger, never smaller than the points need', near(B2.x0, B.x0 - 200, 1e-9) && near(B2.x1, B.x1, 1e-9));
prof.axisBox = null;
check('the axis title', PR.axisTitle(prof) === 'ΔG (kcal mol^{−1})');

// ---------------------------------------------------------------- hits
const pR = PR.pos(prof, R);
check('a click on a level is its point', (PR.hit(prof, pR.x + 10, pR.y + 1, S, 5) || {}).point === R);
check('a click near a top is its point', (PR.hit(prof, V.x + 2, V.y + 3, S, 5) || {}).point === TS1);
const onCurve = PR.sample(up.cmds, 10)[5];
check('a click on a curve is its link', (PR.hit(prof, onCurve[0], onCurve[1], S, 5) || {}).link === prof.links[0]);
check('the axes have handles (top, right, corner)', PR.hit(prof, B.x0, B.y0, S, 5).part === 'axis-top' && PR.hit(prof, B.x1, B.y1, S, 5).part === 'axis-right' && PR.hit(prof, B.x0, B.y1, S, 5).part === 'axis-corner');
check('empty space is not the profile', PR.hit(prof, B.x1 + 300, B.y1 + 300, S, 5) === null);

// ---------------------------------------------------------------- editing
const p2 = PR.fromRows(PR.parseTable('A 0\nTS 10\nB 2').rows, 0, 0);
const keepX = p2.points[1].x;
PR.applyRows(p2, PR.parseTable('A 0\nTS1 12.5\nB 1\nTS2 20\nC -4').rows);
check('values typed again: points keep their places, new ones are added and joined', p2.points.length === 5 && p2.points[1].x === keepX && p2.points[1].e === 12.5 && p2.points[1].name === 'TS1' && p2.links.length === 4);
PR.applyRows(p2, PR.parseTable('A 0\nTS1 12.5').rows);
check('…and points beyond the table are removed with their links', p2.points.length === 2 && p2.links.length === 1);
const q = PR.addPoint(p2, { x: 300, e: 5, kind: 'min' }, p2.points[0].id);
check('a new point joins the point it starts from (a branch)', p2.links.some(l => l.a === p2.points[0].id && l.b === q.id));
PR.removePoint(p2, q.id);
check('removing a point removes its links', !p2.links.some(l => l.a === q.id || l.b === q.id));
const norm = PR.normalize({ points: [{ id: 'a', x: 0, e: 1 }, { id: 'b', x: 50, e: 'x' }], links: [{ a: 'a', b: 'b' }] });
check('normalize drops points without an energy and links to them', norm.points.length === 1 && norm.links.length === 0 && norm.scale > 0);

// ---------------------------------------------------------------- drawing and files
const doc = { title: 'profile', styleId: 'acs-1996', molecules: [], arrows: [], curvedArrows: [], annotations: [], profiles: [prof], shapes: [] };
const rec = recorder();
BD.render.drawDocument(rec, doc);
const texts = rec.ops.filter(o => o.kind === 'text').map(o => o.args[2]);
check('drawn: values, bold names and the axis title', texts.includes('16.5') && texts.includes('−3.3') && texts.includes('TS1') && texts.includes('ΔG (kcal mol^{−1})') &&
  rec.ops.some(o => o.kind === 'text' && o.args[2] === 'TS1' && o.args[3].bold));
check('drawn: dashed lines and curves', rec.ops.some(o => o.kind === 'path' && o.args[1].dash) && rec.ops.some(o => o.kind === 'path' && o.args[0].some(c => c[0] === 'C')));
const svg = BD.render.exportSVG(doc), pdf = BD.render.exportPDF(doc);
check('exported to SVG and PDF', /<path d="M[^"]*C/.test(svg) && svg.includes('TS1') && Buffer.from(pdf).toString('latin1').startsWith('%PDF'));
const b = BD.render.bounds(doc);
check('the figure includes the axes', b && b.minX <= B.x0 && b.maxX >= B.x1);
const bj = BD.cdxml.parseBDraftJSON(BD.cdxml.toBDraftJSON(doc));
check('.bdraft keeps profiles', bj.profiles.length === 1 && bj.profiles[0].points.length === 6 && bj.profiles[0].links.length === 5);

// ---------------------------------------------------------------- pen curves
const curve = SH.create([{ x: 0, y: 0, cin: null, cout: [30, -40] }, { x: 100, y: 0, cin: [70, -40], cout: null }, { x: 150, y: 50, cin: null, cout: null }]);
const cm = SH.cmds(curve);
check('a curve: one Bézier segment per pair of points', cm.length === 3 && cm[1][0] === 'C' && cm[1][1] === 30 && cm[1][4] === -40);
check('a corner point has no handles: a straight segment', cm[2][1] === 100 && cm[2][3] === 150);
curve.closed = true;
check('a closed curve returns to its first point', SH.cmds(curve).slice(-1)[0][0] === 'Z');
curve.closed = false;
check('CurveType bits: dashed 2, bold 4, arrow at the end 8', SH.curveType(Object.assign({}, curve, { dashed: true, bold: true, arrow: 'end' })) === 14);
const flat = SH.curvePoints(curve, (x, y) => [x, y]);
check('CurvePoints: three per point, the ends\' outer handles on the ends', flat.length === 18 && flat[0] === 0 && flat[2] === 0 && flat[4] === 30 && flat[16] === 150 && flat[17] === 50);
const back = SH.fromCurvePoints(flat, 2 | 8, (x, y) => [x, y]);
check('CurvePoints read back: points, handles, dashes, arrowhead', back.points.length === 3 && back.points[0].cin === null && back.points[0].cout[0] === 30 && back.dashed && back.arrow === 'end');
check('a click on a point, a handle and the curve', SH.hit(curve, 1, 1, 5).part === 'anchor' && SH.hit(curve, 30, -40, 5, true).part === 'handle' && SH.hit(curve, 50, -30, 5).part === 'curve' && SH.hit(curve, 50, 80, 5) === null);
const heads = [];
SH.draw(recorder(), Object.assign({}, curve, { arrow: 'both' }), S, { arrowHead: (...a) => { heads.push(a); return 5; } });
check('arrowheads point along the curve at both ends', heads.length === 2 && heads[0][2] > 0.5 && heads[1][2] < 0);

// ---------------------------------------------------------------- tables with branches (docs/energy-profiles.md)
const names = g => g.points.map(q => q.name).join(' ');
const linkNames = g => g.links.map(l => l.a.name + '>' + l.b.name).join(' ');
let g = PR.graphFromTable('Name\tEnergy\nR\t0\nTS1\t18\nP\t-5');
check('table: a header, each row joined to the row above', names(g) === 'R TS1 P' && linkNames(g) === 'R>TS1 TS1>P' && !g.errors.length && !g.warnings.length, [linkNames(g), g.errors]);
g = PR.graphFromTable('Name\tEnergy\tFrom\nR\t0\nTS1\t18\nP\t-5\nTS2\t25\tR\nQ\t-2');
check('table: From starts a branch; the rows under it follow the branch', linkNames(g) === 'R>TS1 TS1>P R>TS2 TS2>Q', linkNames(g));
g = PR.graphFromTable('Name\tEnergy\tFrom\nR\t0\nTS1\t18\nP\t-5\nTS2\t25\tR\nP\t\tTS2');
check('table: the same name is the same point (a merge, no energy needed)', g.points.length === 4 && linkNames(g) === 'R>TS1 TS1>P R>TS2 TS2>P', linkNames(g));
g = PR.graphFromTable('Name\tEnergy\tFrom\nA\t0\nB\t5\tstart\nTS\t20\tA, B\nC\t1');
check('table: start, and From with two names (a merge into one point)', linkNames(g) === 'A>TS B>TS TS>C' && g.cols.get(g.points[2]) === 1, linkNames(g));
g = PR.graphFromTable('R 0\n12.5\nP -3 TS\nreactant complex 2,5');
check('table: a row without a name, and the short form "name energy TS"', g.points.length === 4 && g.points[1].name === '' && g.points[1].e === 12.5 && g.points[2].kind === 'ts' && g.points[3].name === 'reactant complex' && g.points[3].e === 2.5, names(g));
g = PR.graphFromTable('Name\tEnergy\tFrom\n\t0\n\t15\n\t2\nTSx\t22\t#2');
check('table: #n names the point of row n', linkNames(g).endsWith('>TSx') && g.links[g.links.length - 1].a === g.points[1], linkNames(g));
g = PR.graphFromTable('# a comment\nnome;energia;tipo;origem;caminho\nR;0,0;;;\nTS1;12,5;;;\nP;−3,4;;;\nTS2;20;TS;R;via B\nP;;;TS2;via B');
check('table: Portuguese headers, semicolons, decimal commas, a true minus', names(g) === 'R TS1 P TS2' && g.points[1].e === 12.5 && g.points[2].e === -3.4 && g.points[3].path === 'via B', g.errors);
g = PR.graphFromTable('Name,Energy,From,Path\nR,0,,\nTS1,18.5,,\nP,-5,,\nTS2,22,R,B\n"P",,TS2,B');
check('table: CSV with dots and quotes', g.points.length === 4 && g.links.length === 4 && !g.errors.length, g.errors);
g = PR.graphFromTable('Name    Energy  From    Path\nR       0.0             A\nreactant complex  -1.0\nTS1     18.2\nP       -6.3\nTS2b    24.5    R       B\nP               TS2b    B');
check('table: aligned with spaces under its header (empty cells, names with spaces)', !g.errors.length && names(g) === 'R reactant complex TS1 P TS2b' && linkNames(g) === 'R>reactant complex reactant complex>TS1 TS1>P R>TS2b TS2b>P' && g.points[4].path === 'B', [g.errors, linkNames(g)]);
g = PR.graphFromTable('Name\tEnergy\tFrom\nR\t0\nTS-a\t10\t"R, Q"');
check('table: an unknown name in From is an error', g.errors.length === 1 && /“Q” is not a name in the table/.test(g.errors[0]), g.errors);
g = PR.graphFromTable('Name\tEnergy\tFrom\nR\t0\nTS1\t10\tP\nP\t-2');
check('table: From a name further down says so', /comes further down the table/.test(g.errors[0] || ''), g.errors);
g = PR.graphFromTable('R\t0\nTS1\t10\nR\t3');
check('table: one name with two energies is an error', /“R” is given two energies/.test(g.errors.join()), g.errors);
g = PR.graphFromTable('R\t0\nTS1\tabc\nQ');
check('table: an energy that is not a number, a new name without one', g.errors.length === 2 && /not a number/.test(g.errors[0]) && /has no energy/.test(g.errors[1]), g.errors);
check('table: the line of each mistake', /^line 2:/.test(g.errors[0]) && /^line 3:/.test(g.errors[1]));
g = PR.graphFromTable('TS0\t10\nA\t0\nTS1\t15\nTS2\t16\nB\t1\nC\t2\tstart');
check('table: transition states with nothing before or after, two joined, a point alone', g.warnings.some(w => /nothing before it/.test(w)) &&
  g.warnings.some(w => /two transition states joined/.test(w)) && !g.warnings.some(w => /“C” is not joined/.test(w)), g.warnings);
g = PR.graphFromTable('Name\tEnergy\tFrom\nA\t0\nB\t1\tstart\nC\t2\tstart');
check('table: a point joined to nothing is noted', g.warnings.filter(w => /not joined to any other point/.test(w)).length === 3, g.warnings);
check('names: a capital TS at the start is a transition state (TSP-x, TS-2), Ts-amide is not', PR.nameIsTS('TSP-x') && PR.nameIsTS('TS-2') && !PR.nameIsTS('Ts-amide') && !PR.nameIsTS('ts1'));
g = PR.graphFromTable('Name\tEnergy\tType\nTSv\t5\tmin\nX\t9\ttransition\nY\t1\tfoo');
check('table: Type overrides the name; an unknown type is noted', g.points[0].kind === 'min' && g.points[1].kind === 'ts' && g.warnings.some(w => /“foo” is not TS or min/.test(w)), g.warnings);
// columns: the longest route; parallel steps line up; Step fixes a column
g = PR.graphFromTable('Name\tEnergy\tFrom\tStep\nR\t0\nTS1\t18\nI\t4\nTS2\t21\nP\t-6\nTS2b\t24\tI\nI2\t2\nTS3\t15\nP\t\tTS3\nQ\t1\tR\t3');
const col = n => g.cols.get(g.points.find(q => q.name === n));
check('columns: parallel steps of two pathways line up', col('TS2') === col('TS2b') && col('TS2') === 3);
check('columns: a merge goes one column after its furthest predecessor', col('P') === 6, col('P'));
check('columns: Step sets the column (from 1)', col('Q') === 2, col('Q'));
// pathways
g = PR.graphFromTable('Name\tEnergy\tFrom\tPath\nR\t0\t\tA\nTS1\t18\nP\t-6\nTS2\t22\tR\tB\nI\t3\nTS3\t12\nP\t\tTS3\nQ\t-9\tP');
check('pathways: a point takes the pathway of the row it comes from', g.points.filter(q => q.path === 'A').map(q => q.name).join() === 'R,TS1,P,Q' && g.points.filter(q => q.path === 'B').map(q => q.name).join() === 'TS2,I,TS3', names(g));
check('pathways: the lines of a branch belong to it, also the line that joins back', g.links.filter(l => l.path === 'B').map(l => l.a.name + '>' + l.b.name).join() === 'R>TS2,TS2>I,I>TS3,TS3>P');
check('pathways: a point after a merge stays on its first pathway', g.points.find(q => q.name === 'Q').path === 'A');
// energies in hartree
g = PR.graphFromTable('R\t-1000.0\nTS\t-999.97\nP\t-1000.01', { energies: 'absolute', unit: 'kcal' });
check('hartree: relative to the first row, in kcal/mol', near(g.points[1].e, 0.03 * 627.509474, 1e-6) && near(g.points[2].e, -0.01 * 627.509474, 1e-6), g.points.map(q => q.e));
g = PR.graphFromTable('R\t-1000.0\nTS\t-999.97\nP\t-1000.01', { energies: 'absolute', unit: 'kj', reference: 'P' });
check('hartree: relative to a chosen point, in kJ/mol', near(g.points[2].e, 0, 1e-9) && near(g.points[0].e, 0.01 * 2625.499639, 1e-6));
check('hartree: an unknown reference is an error', /reference “Z”/.test(PR.graphFromTable('R\t-1\nP\t-2', { energies: 'absolute', reference: 'Z' }).errors.join()));
// a profile from a table, and the table of a profile
const BR = 'Name\tEnergy\tType\tFrom\tPath\nR\t0\t\t\tA\nTS1\t18.2\nINT1\t4.5\nTS2\t21\nP\t-6.3\nTS2b\t24.5\t\tINT1\tB\nINT2b\t2\nTS3b\t15.1\nP\t\t\tTS3b\tB';
const made = PR.fromTable(BR, 10, 20);
const bp = made.profile;
check('fromTable: a profile with its points, lines and pathways', bp && bp.points.length === 8 && bp.links.length === 8 && PR.pathsOf(bp).join() === 'A,B' && !made.warnings.length);
check('fromTable: points in their columns, one step apart', near(bp.points[1].x - bp.points[0].x, PR.stepOf(bp), 1e-9) && near(PR.pointById(bp, made.lineIds[7]).x, PR.pointById(bp, made.lineIds[4]).x + PR.stepOf(bp), 1e-9));
check('fromTable: the point of each line of the table', PR.pointById(bp, made.lineIds[10]).name === 'P' && made.lineIds[10] === made.lineIds[6]);
check('fromTable: errors give no profile', PR.fromTable('R\t0\nTS\tx', 0, 0).profile === null);
const g1 = PR.graphFromTable(BR), g2 = PR.graphFromTable(PR.tableOf(bp));
const shape = gg => gg.points.map(q => [q.name, q.e, q.kind, q.path].join('/')).sort().join() + '|' + gg.links.map(l => l.a.name + '>' + l.b.name + '/' + l.path).sort().join();
check('tableOf: the table of a profile gives the same profile again', shape(g1) === shape(g2), PR.tableOf(bp));
check('tableOf: From only where a row does not follow the row above', PR.tableOf(bp).split('\n').slice(1).filter(l => l.split('\t')[3]).length === 2, PR.tableOf(bp));
check('tableOf: Path only where it is needed', PR.tableOf(bp).split('\n').slice(1).filter(l => l.split('\t')[4]).length === 2);
const T2 = 'Name\tEnergy\tFrom\tPath\tLine\nR\t0\nTS1\t10\nP\t-2\nTS2\t14\tR\tB\nP\t\tTS2\tC\tdashed\n\t5\tP';
const shape2 = gg => gg.points.map(q => [q.name, q.e, q.kind, q.path].join('/')).sort().join() + '|' + gg.links.map(l => (l.a.name || '#') + '>' + (l.b.name || '#') + '/' + l.path + '/' + l.style).sort().join();
check('tableOf: a line with its own pathway and style into a merge gets a row of its own', shape2(PR.graphFromTable(T2)) === shape2(PR.graphFromTable(PR.tableOf(PR.fromTable(T2, 0, 0).profile))), PR.tableOf(PR.fromTable(T2, 0, 0).profile));
// the table again, keeping what was done by hand
const ap = JSON.parse(JSON.stringify(bp));
const tsb = ap.points.find(q => q.name === 'TS2b'), ll = ap.links.find(l => l.b === tsb.id);
tsb.x += 33; tsb.labels = { name: [5, -7] }; tsb.color = '#ff0000'; ll.style = 'smooth';
let res = PR.applyTable(ap, BR.replace('TS2b\t24.5', 'TS2b\t26.0') + '\nP2\t-9\t\tP', {});
check('applyTable: new energies, moved points stay where they were put', !res.errors.length && tsb.e === 26 && near(tsb.x, bp.points.find(q => q.name === 'TS2b').x + 33, 1e-9));
check('applyTable: texts moved by hand, colours and line styles are kept', tsb.labels.name[0] === 5 && tsb.color === '#ff0000' && ap.links.find(l => l.b === tsb.id).style === 'smooth');
check('applyTable: a new point goes in its column', ap.points.length === 9 && near(ap.points.find(q => q.name === 'P2').x, ap.points.find(q => q.name === 'P').x + PR.stepOf(ap), 1e-9));
res = PR.applyTable(ap, BR.split('\n').slice(0, 6).join('\n'), {});
check('applyTable: points no longer in the table go, with their lines', ap.points.length === 5 && ap.links.length === 4);
res = PR.applyTable(ap, 'R\t0\nTS1\tx', {});
check('applyTable: nothing changes when the table has mistakes', res.errors.length === 1 && ap.points.length === 5);
const x0 = ap.points.map(q => q.x);
PR.applyTable(ap, PR.tableOf(ap), { settings: { step: PR.stepOf(ap) * 1.5 } });
check('applyTable: a new step spaces the points out where they are', ap.points.every((q, i) => near(q.x, x0[i] * 1.5, 1e-9)));
// colours of pathways and the legend
check('colours: the first pathway in the ink, the others from the palette', PR.pathColor(bp, 'A') === null && PR.pathColor(bp, 'B') === PR.PATH_COLORS[0]);
bp.paths = { A: { color: '#112233' } };
check('colours: a colour chosen for a pathway', PR.pathColor(bp, 'A') === '#112233' && PR.colorOfPoint(bp, bp.points[0]) === '#112233' && PR.colorOfLink(bp, bp.links[0]) === '#112233');
check('legend: one entry per named pathway', PR.legendEntries(bp).map(e => e.name + ':' + e.color).join() === 'A:#112233,B:' + PR.PATH_COLORS[0]);
check('legend: none with one pathway, or when turned off', PR.legendEntries(prof).length === 0 && PR.legendEntries(Object.assign({}, bp, { legend: false })).length === 0);
const rec2 = recorder();
BD.render.drawDocument(rec2, { styleId: 'acs-1996', molecules: [], profiles: [bp] });
check('drawn: pathways in their colours, with a legend', rec2.ops.some(o => o.kind === 'path' && o.args[1].stroke === PR.PATH_COLORS[0]) && rec2.ops.some(o => o.kind === 'text' && o.args[2] === 'B' && o.args[3].color === PR.PATH_COLORS[0]));
// texts: placed together, moved by hand
const boxesOverlap = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const all = bp.points.flatMap(q => PR.labelsOf(bp, q, S));
check('texts of a profile with two pathways do not overlap', all.every((a, i) => all.every((b, j) => j <= i || !boxesOverlap(a.box, b.box))), all.map(a => a.text));
const ts2 = bp.points.find(q => q.name === 'TS2'), nm = PR.labelsOf(bp, ts2, S).find(l => l.role === 'name');
ts2.labels = { name: [nm.off[0] + 40, nm.off[1] - 10] };
const nm2 = PR.labelsOf(bp, ts2, S).find(l => l.role === 'name');
check('a text moved by hand goes where it was put', nm2.byHand && near(nm2.x, nm.x + 40, 1e-6) && near(nm2.ys[0], nm.ys[0] - 10, 1e-6));
ts2.note = 'via the enol';
const note = PR.labelsOf(bp, ts2, S).find(l => l.role === 'note');
check('the note goes with its name', note && near(note.x, nm2.x, 1e-6) && note.ys[0] < nm2.ys[0]);
ts2.name = ''; ts2.labels = { name: [30, 0] };
const lone = PR.labelsOf(bp, ts2, S).find(l => l.role === 'note');
check('a note without a name is moved as the name', lone.byHand && lone.off[0] === 30);
// resizing with the handle
const rp = PR.fromTable(BR, 0, 0).profile, B0 = PR.axesBox(rp, S), saved = PR.saveShape(rp, S);
PR.resizeTo(rp, saved, S, B0.x1 + 150, B0.y0 - 90, false);
const B1 = PR.axesBox(rp, S);
check('resize: the corner of the axes follows the handle', near(B1.x1, B0.x1 + 150, 0.01) && near(B1.y0, B0.y0 - 90, 0.01), [B1, B0]);
check('resize: the bottom-left corner stays', near(B1.x0, B0.x0, 1e-6) && near(B1.y1, B0.y1, 1e-6));
check('resize: taller energy units and wider steps, texts as they were', rp.scale > saved.scale && PR.stepOf(rp) > saved.step && PR.levelWidth(rp) === PR.levelWidth(bp));
PR.resizeTo(rp, saved, S, B0.x1 + 150, B0.y0 - 20, true);
check('resize with Shift keeps the proportions', near(rp.scale / saved.scale, PR.stepOf(rp) / saved.step, 1e-9));
// the grid of the table editor, without a page
require('../src/profile-editor.js');
const PE = BD.profileEditor;
const gridRows = PE.rowsFromText(BR);
check('editor: a table into rows of the grid', gridRows.length === 9 && gridRows[5].from === 'INT1' && gridRows[5].path === 'B');
const back2 = PE.serialize(gridRows.concat([{ name: '' }]));
check('editor: the grid back to a table (a header, one line per row)', back2.split('\n').length === 11 && shape(PR.graphFromTable(back2)) === shape(g1));
check('editor: messages name rows of the grid', PE.toRows('line 3: “R” is given two energies, 0 (line 2) and 3') === 'row 2: “R” is given two energies, 0 (row 1) and 3');
let pc = PE.cellsFromPaste('Name\tΔG (kcal/mol)\tFrom\nR\t0\t\nTS\t12\tR\n', 'name');
check('editor: a pasted block with a header row', pc.header.join() === 'name,energy,from' && pc.cells.length === 2 && pc.cells[1][2] === 'R');
pc = PE.cellsFromPaste('Name    Energy  From\nR       0.0\nTS      12.0    R\n', 'name');
check('editor: a pasted table aligned with spaces', pc.header.join() === 'name,energy,from' && pc.cells[0].join('|') === 'R|0.0|' && pc.cells[1].join('|') === 'TS|12.0|R');
pc = PE.cellsFromPaste('1.5\n2.5\n3,5', 'energy');
check('editor: a pasted column of numbers stays one column', !pc.header && pc.cells.every(c => c.length === 1) && pc.cells[2][0] === '3,5');
pc = PE.cellsFromPaste('R 0\nTS1 12.5 TS', 'name');
check('editor: pasted into Name, lines are read as a table', pc.cells[1].join('|') === 'TS1|12.5|TS');
const before = [{ name: 'A', from: '' }, { name: 'B', from: '' }, { name: '', energy: '3', from: '' }, { name: 'C', from: '#3' }].map(r => Object.assign({ energy: '1', type: '', path: '', note: '', line: '', step: '' }, r));
const after = [before[2], before[0], before[1], before[3]];
PE.renumber(before, after);
check('editor: references to rows follow their rows', after[3].from === '#1');

// ---------------------------------------------------------------- ChemDraw XML
const sh = SH.create([{ x: 0, y: 0, cin: null, cout: [40, -60] }, { x: 120, y: 0, cin: [80, -60], cout: null }], { dashed: true, arrow: 'end' });
const x = BD.cdxml.toCDXML(Object.assign({}, doc, { molecules: [BD.engine.parseSmiles('CCO')], shapes: [sh] }));
check('ChemDraw XML: a profile as lines, dashed lines, curves, arrows and bold names', /<curve /.test(x) && /LineType="Dashed"/.test(x) && /<arrow /.test(x) && /face="1">TS1</.test(x));
const rt = BD.cdxml.parseCDXML(x);
check('…and back: the profile from its tag, nothing else from its picture', rt.profiles.length === 1 && rt.arrows.length === 0 && rt.annotations.length === 0 && rt.shapes.length === 1);
check('…with its values, kinds and places', rt.profiles[0].points.map(p => p.e).join() === prof.points.map(p => p.e).join() &&
  rt.profiles[0].points.map(p => p.kind).join() === prof.points.map(p => p.kind).join() && near(rt.profiles[0].points[2].x, prof.points[2].x, 0.05));
check('…and the pen curve', rt.shapes[0].dashed && rt.shapes[0].arrow === 'end' && near(rt.shapes[0].points[0].cout[0], 40, 0.05));
const cp = PR.fromTable(BR, 0, 0).profile;
cp.points[1].labels = { value: [12, -8] };
cp.paths = { B: { color: '#00aa55' } };
const cx = BD.cdxml.toCDXML({ styleId: 'acs-1996', molecules: [], profiles: [cp] });
check('ChemDraw XML: the colours of the pathways in the colour table', /<colortable><color r="1" g="1" b="1"\/><color r="0" g="0" b="0"\/><color r="0\.0000" g="0\.6667" b="0\.3333"\/><\/colortable>/.test(cx) && / color="4"/.test(cx));
check('ChemDraw XML: the legend', />B<\/s>/.test(cx));
const cb = BD.cdxml.parseCDXML(cx).profiles[0];
check('…and back: pathways, colours, texts moved by hand and the step', cb.paths.B.color === '#00aa55' && cb.points[1].path === 'A' && near(cb.points[1].labels.value[0], 12, 1e-6) && near(cb.points[1].labels.value[1], -8, 1e-6) && near(cb.step, PR.stepOf(cp), 1e-6));
// an energy diagram drawn with ChemDraw's own tools: a pen curve and lines
const cd = `<?xml version="1.0"?><CDXML BondLength="14.4"><page id="1">
<curve id="5" CurvePoints="10 50 10 50 20 50 30 10 40 10 50 10" CurveType="0"/>
<graphic id="6" BoundingBox="0 50 10 50" GraphicType="Line"/>
<graphic id="7" BoundingBox="40 10 60 30" GraphicType="Line" LineType="Dashed"/>
<curve id="8" CurvePoints="0 0 0 0 5 5 10 0 10 0 15 0" CurveType="16" ArrowheadTail="Full"/></page></CDXML>`;
const cdr = BD.cdxml.parseCDXML(cd);
check('ChemDraw curves and lines open as pen curves', cdr.shapes.length === 4 && cdr.shapes.filter(s2 => s2.points.length === 2 && !s2.points[0].cout).length === 2 && cdr.shapes.some(s2 => s2.dashed) && !cdr.warnings.length, cdr.warnings);
check('…drawn at ChemDraw\'s scale (14.4 pt per bond)', near(cdr.shapes[0].points[1].x, 40 * 40 / 14.4, 0.01) && near(cdr.shapes[0].points[0].cout[0], 20 * 40 / 14.4, 0.01));
check('…with their arrowheads', cdr.shapes[3].arrow === 'start');

done('profiles');
