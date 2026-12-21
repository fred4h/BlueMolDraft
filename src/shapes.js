/* BlueMolDraft — free drawing (BD.shapes): curves and lines of the pen tool, as ChemDraw's pen tool makes them.
 *
 * A shape: { id, kind: 'curve', points: [{ x, y, cin, cout }], closed, dashed, bold, arrow, color }
 *   cin and cout are the point's handles ([x, y], or null): a point without handles is a corner, a point with them a
 *   smooth point (the curve leaves it along the handle). Consecutive points are joined by cubic Bézier segments
 *   (point, its cout, the next point's cin, the next point). arrow: 'none' | 'end' | 'start' | 'both'.
 * In ChemDraw XML a curve is a <curve> whose CurvePoints are three per point (cin, point, cout; the ends' outer handles
 * on the ends themselves) and whose CurveType bits say closed 1, dashed 2, bold 4, arrow at the end 8, at the start 16,
 * half arrows 32 and 64, filled 128. */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};
  const isNum = v => typeof v === 'number' && isFinite(v);
  const uid = p => (BD.engine && BD.engine.uid ? BD.engine.uid(p) : p + '_' + Math.random().toString(36).slice(2, 9));

  function create(points, opts) {
    return Object.assign({ id: uid('shp'), kind: 'curve', points: points || [], closed: false, dashed: false, bold: false, arrow: 'none', color: null }, opts || {});
  }
  const pt2 = v => (Array.isArray(v) && isNum(v[0]) && isNum(v[1]) ? [v[0], v[1]] : null);
  function normalize(sh) {
    const out = create([], {});
    Object.assign(out, sh, { kind: 'curve' });
    out.id = out.id || uid('shp');
    out.points = (sh.points || []).filter(p => p && isNum(p.x) && isNum(p.y)).map(p => ({ x: p.x, y: p.y, cin: pt2(p.cin), cout: pt2(p.cout) }));
    out.arrow = ['none', 'end', 'start', 'both'].includes(sh.arrow) ? sh.arrow : 'none';
    out.closed = !!sh.closed && out.points.length > 2;
    return out;
  }
  const hIn = p => p.cin || [p.x, p.y];
  const hOut = p => p.cout || [p.x, p.y];

  /** Painter commands (M, C, Z). */
  function cmds(sh) {
    const P = sh.points;
    if (!P.length) return [];
    const out = [['M', P[0].x, P[0].y]];
    for (let i = 1; i < P.length; i++) { const a = hOut(P[i - 1]), b = hIn(P[i]); out.push(['C', a[0], a[1], b[0], b[1], P[i].x, P[i].y]); }
    if (sh.closed && P.length > 2) { const a = hOut(P[P.length - 1]), b = hIn(P[0]); out.push(['C', a[0], a[1], b[0], b[1], P[0].x, P[0].y], ['Z']); }
    return out;
  }
  /** The direction a curve arrives at its last point (or leaves its first one, reversed). */
  function endDir(sh, atStart) {
    const P = sh.points, n = P.length;
    if (n < 2) return null;
    const end = atStart ? P[0] : P[n - 1], prevAnchor = atStart ? P[1] : P[n - 2];
    const cands = atStart ? [hOut(P[0]), hIn(P[1]), [P[1].x, P[1].y]] : [hIn(P[n - 1]), hOut(P[n - 2]), [prevAnchor.x, prevAnchor.y]];
    for (const c of cands) {
      const dx = end.x - c[0], dy = end.y - c[1], L = Math.hypot(dx, dy);
      if (L > 1e-6) return [dx / L, dy / L];
    }
    return null;
  }

  function sample(sh, n) {
    return BD.profiles ? BD.profiles.sample(cmds(sh).filter(c => c[0] !== 'Z'), n || 16) : sh.points.map(p => [p.x, p.y]);
  }

  /** Draw a shape. helpers.arrowHead(hx, hy, ux, uy, color, half) draws a head and returns how far it reaches back.
   *  helpers.editing ({id}) shows the points and handles of the shape being edited. */
  function draw(P, sh, S, helpers) {
    if (!sh.points || sh.points.length < 2) {
      if (sh.points && sh.points.length === 1 && helpers && helpers.editing && helpers.editing.id === sh.id) P.circle(sh.points[0].x, sh.points[0].y, S.lineWidth * 2, { fill: '#2563eb' });
      return;
    }
    const color = sh.color || S.ink, lw = sh.bold ? S.boldWidth : S.lineWidth;
    const c = cmds(sh).map(x => x.slice());
    const heads = [];
    if (!sh.closed && helpers && helpers.arrowHead) {
      if (sh.arrow === 'end' || sh.arrow === 'both') { const d = endDir(sh, false); if (d) heads.push({ at: sh.points[sh.points.length - 1], d, end: true }); }
      if (sh.arrow === 'start' || sh.arrow === 'both') { const d = endDir(sh, true); if (d) heads.push({ at: sh.points[0], d, end: false }); }
    }
    for (const h of heads) {
      // heads are as large as a reaction arrow's (sized by the style's line, not by a bold curve's)
      const back = helpers.arrowHead(h.at.x, h.at.y, h.d[0], h.d[1], color, 0);
      if (h.end) { const last = c[c.length - 1]; last[5] -= h.d[0] * back; last[6] -= h.d[1] * back; }
      else { c[0][1] -= h.d[0] * back; c[0][2] -= h.d[1] * back; }
    }
    P.path(c, { stroke: color, width: lw, fill: sh.fill ? color : 'none', cap: sh.dashed ? 'butt' : 'round', join: 'round', dash: sh.dashed ? [S.lineWidth * 3.2, S.lineWidth * 2.4] : null });
    if (helpers && helpers.editing && helpers.editing.id === sh.id) {
      const r = S.lineWidth * 2.2, blue = '#2563eb';
      for (const p of sh.points) {
        for (const hnd of [p.cin, p.cout]) if (hnd) { P.line(p.x, p.y, hnd[0], hnd[1], { stroke: blue, width: S.lineWidth * 0.6 }); P.circle(hnd[0], hnd[1], r * 0.8, { fill: '#ffffff', stroke: blue, width: S.lineWidth * 0.6 }); }
        P.rect(p.x - r, p.y - r, 2 * r, 2 * r, { fill: blue, stroke: blue, width: 0.5 });
      }
    }
  }

  function boundsOf(sh, S) {
    const pts = sample(sh, 10);
    const pad = (sh.bold ? S.boldWidth : S.lineWidth) / 2 + (sh.arrow && sh.arrow !== 'none' ? S.lineWidth * 3 : 0);
    const out = [];
    for (const [x, y] of pts) out.push([x - pad, y - pad], [x + pad, y + pad]);
    return out;
  }
  /** What of a shape is at (x, y): {part: 'anchor', index} | {part: 'handle', index, which: 'cin' | 'cout'} |
   *  {part: 'curve'} or null; handles count only when withHandles (the shape being edited). */
  function hit(sh, x, y, tol, withHandles) {
    const t = tol || 5;
    for (let i = 0; i < sh.points.length; i++) { const p = sh.points[i]; if (Math.hypot(x - p.x, y - p.y) <= t * 1.3) return { part: 'anchor', index: i }; }
    if (withHandles) for (let i = 0; i < sh.points.length; i++) for (const which of ['cin', 'cout']) {
      const h = sh.points[i][which];
      if (h && Math.hypot(x - h[0], y - h[1]) <= t * 1.3) return { part: 'handle', index: i, which };
    }
    if (sh.points.length > 1 && BD.profiles && BD.profiles.distToPolyline(sample(sh, 20), x, y) <= t + (sh.bold ? 2 : 0)) return { part: 'curve' };
    return null;
  }
  function translate(sh, dx, dy) {
    for (const p of sh.points) { p.x += dx; p.y += dy; if (p.cin) { p.cin[0] += dx; p.cin[1] += dy; } if (p.cout) { p.cout[0] += dx; p.cout[1] += dy; } }
  }

  // ---------------------------------------------------------------- ChemDraw XML
  const BITS = { closed: 1, dashed: 2, bold: 4, end: 8, start: 16, halfEnd: 32, halfStart: 64, filled: 128 };
  function curveType(sh) {
    let t = 0;
    if (sh.closed) t |= BITS.closed;
    if (sh.dashed) t |= BITS.dashed;
    if (sh.bold) t |= BITS.bold;
    if (!sh.closed && (sh.arrow === 'end' || sh.arrow === 'both')) t |= BITS.end;
    if (!sh.closed && (sh.arrow === 'start' || sh.arrow === 'both')) t |= BITS.start;
    if (sh.fill && !sh.dashed && (!sh.arrow || sh.arrow === 'none')) t |= BITS.filled;
    return t;
  }
  /** Flat list of point coordinates, three per point, through f (world → page). */
  function curvePoints(sh, f) {
    const out = [];
    for (const p of sh.points) {
      const a = hIn(p), b = hOut(p);
      out.push(...f(a[0], a[1]), ...f(p.x, p.y), ...f(b[0], b[1]));
    }
    return out;
  }
  /** A shape from CDXML CurvePoints (numbers, page coordinates) and CurveType, through f (page → world). */
  function fromCurvePoints(nums, type, f) {
    const pts = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push(f(nums[i], nums[i + 1]));
    const t = type | 0, points = [];
    if (pts.length >= 3 && pts.length % 3 === 0) {
      for (let i = 0; i < pts.length; i += 3) {
        const [cin, p, cout] = [pts[i], pts[i + 1], pts[i + 2]];
        const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-3;
        points.push({ x: p[0], y: p[1], cin: same(cin, p) ? null : cin, cout: same(cout, p) ? null : cout });
      }
    } else for (const p of pts) points.push({ x: p[0], y: p[1], cin: null, cout: null });
    return normalize({ points, closed: !!(t & BITS.closed), dashed: !!(t & BITS.dashed), bold: !!(t & BITS.bold), fill: !!(t & BITS.filled),
      arrow: (t & (BITS.end | BITS.halfEnd)) && (t & (BITS.start | BITS.halfStart)) ? 'both' : (t & (BITS.end | BITS.halfEnd)) ? 'end' : (t & (BITS.start | BITS.halfStart)) ? 'start' : 'none' });
  }

  BD.shapes = { create, normalize, cmds, draw, boundsOf, hit, translate, sample, endDir, curveType, curvePoints, fromCurvePoints, BITS };
})(typeof window !== 'undefined' ? window : globalThis);
