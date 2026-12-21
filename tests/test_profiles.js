/* Energy profiles (BD.profiles) and pen curves (BD.shapes): values, geometry, texts, axes, hits, files. */
'use strict';
const { load, check, near, done, recorder } = require('./harness');
const BD = load();
const PR = BD.profiles, SH = BD.shapes;
const S = BD.styles.get('acs-1996');

// ---------------------------------------------------------------- tables of values
let t = PR.parseTable('Da3-cf3\t0.0\nDa3-cf1\t2.9\nTS1-Da3-nitro\t16.5\nMS-Da3-nitro\t3.8\n# a comment\n\nTS2\t22.8\nP\t−3.3');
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

// ---------------------------------------------------------------- ChemDraw XML
const sh = SH.create([{ x: 0, y: 0, cin: null, cout: [40, -60] }, { x: 120, y: 0, cin: [80, -60], cout: null }], { dashed: true, arrow: 'end' });
const x = BD.cdxml.toCDXML(Object.assign({}, doc, { molecules: [BD.engine.parseSmiles('CCO')], shapes: [sh] }));
check('ChemDraw XML: a profile as lines, dashed lines, curves, arrows and bold names', /<curve /.test(x) && /LineType="Dashed"/.test(x) && /<arrow /.test(x) && /face="1">TS1</.test(x));
const rt = BD.cdxml.parseCDXML(x);
check('…and back: the profile from its tag, nothing else from its picture', rt.profiles.length === 1 && rt.arrows.length === 0 && rt.annotations.length === 0 && rt.shapes.length === 1);
check('…with its values, kinds and places', rt.profiles[0].points.map(p => p.e).join() === prof.points.map(p => p.e).join() &&
  rt.profiles[0].points.map(p => p.kind).join() === prof.points.map(p => p.kind).join() && near(rt.profiles[0].points[2].x, prof.points[2].x, 0.05));
check('…and the pen curve', rt.shapes[0].dashed && rt.shapes[0].arrow === 'end' && near(rt.shapes[0].points[0].cout[0], 40, 0.05));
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
