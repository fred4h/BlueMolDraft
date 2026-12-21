/* BlueMolDraft — energy profiles (BD.profiles): free-energy and potential-energy diagrams, drawn to scale.
 *
 * A profile is one object of the drawing:
 *   { id, kind: 'profile', x, y          where energy 0 sits (x is the origin of the points' x offsets)
 *     scale                              world units per energy unit (y goes down: a point sits at y − e·scale)
 *     quantity, unit, xLabel             axis titles ('ΔG', 'kcal mol^{−1}', '')
 *     decimals, levelWidth, axes, axisBox ({x0, y0, x1, y1} relative to x, y; null = around the points), color
 *     points: [{ id, x, e, kind: 'min' | 'ts', name, valuePos, namePos }]
 *     links:  [{ id, a, b, style: 'auto' | 'curve' | 'smooth' | 'dashed' | 'line' }] }
 *
 * A minimum is a short flat level; a transition state is the top of the parabolas that join the levels on either side
 * (each side is a parabola with its vertex on the transition state, so the top is smooth); minima joined without a
 * transition state get a dashed line. Values are written above a level and below a top, names (bold) the other way.
 * Everything here is in world units (BD.styles: a bond is 40), so a profile prints at the style's sizes. */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};
  const BOND = 40;
  const isNum = v => typeof v === 'number' && isFinite(v);
  const uid = p => (BD.engine && BD.engine.uid ? BD.engine.uid(p) : p + '_' + Math.random().toString(36).slice(2, 9));

  const DEFAULTS = { scale: 25 / 3, quantity: 'ΔG', unit: 'kcal mol^{−1}', xLabel: '', decimals: 1, levelWidth: 1.2 * BOND, axes: true };
  const LINK_STYLES = ['curve', 'smooth', 'dashed', 'line'];

  function create(x, y, opts) {
    return Object.assign({ id: uid('prof'), kind: 'profile', x, y, axisBox: null, color: null, points: [], links: [] }, DEFAULTS, opts || {});
  }
  /** Fill in what older or hand-written profiles leave out; drop links to missing points. */
  function normalize(p) {
    const out = Object.assign({}, DEFAULTS, p, { kind: 'profile' });
    out.id = out.id || uid('prof');
    out.x = isNum(out.x) ? out.x : 0; out.y = isNum(out.y) ? out.y : 0;
    out.scale = isNum(out.scale) && out.scale > 0 ? out.scale : DEFAULTS.scale;
    out.points = (p.points || []).filter(q => q && isNum(q.e)).map(q => ({
      id: q.id || uid('pt'), x: isNum(q.x) ? q.x : 0, e: q.e, kind: q.kind === 'ts' ? 'ts' : 'min', name: q.name || '',
      valuePos: q.valuePos || null, namePos: q.namePos || null }));
    const ids = new Set(out.points.map(q => q.id));
    out.links = (p.links || []).filter(l => l && ids.has(l.a) && ids.has(l.b) && l.a !== l.b)
      .map(l => ({ id: l.id || uid('pl'), a: l.a, b: l.b, style: LINK_STYLES.includes(l.style) ? l.style : 'auto' }));
    return out;
  }

  // ---------------------------------------------------------------- geometry
  const pointById = (prof, id) => prof.points.find(q => q.id === id);
  const pos = (prof, q) => ({ x: prof.x + q.x, y: prof.y - q.e * prof.scale });
  const W = prof => (isNum(prof.levelWidth) && prof.levelWidth > 0 ? prof.levelWidth : DEFAULTS.levelWidth);
  /** Where a link leaves a point towards another: the end of a level that faces it, or the top of a transition state. */
  function endOf(prof, q, other) {
    const P = pos(prof, q);
    if (q.kind === 'ts') return P;
    const side = (other.x > q.x || (other.x === q.x && other.e > q.e)) ? 1 : -1;
    return { x: P.x + side * W(prof) / 2, y: P.y };
  }
  function resolvedStyle(prof, link) {
    if (link.style && link.style !== 'auto') return link.style;
    const a = pointById(prof, link.a), b = pointById(prof, link.b);
    return a && b && (a.kind === 'ts' || b.kind === 'ts') ? 'curve' : 'dashed';
  }
  /** Painter commands of a link (M, L, C), from its left point to its right one. */
  function linkPath(prof, link) {
    let a = pointById(prof, link.a), b = pointById(prof, link.b);
    if (!a || !b) return null;
    if (b.x < a.x) { const t = a; a = b; b = t; }
    const A = endOf(prof, a, b), B = endOf(prof, b, a), style = resolvedStyle(prof, link);
    if (style === 'dashed' || style === 'line') return { style, cmds: [['M', A.x, A.y], ['L', B.x, B.y]] };
    const quad = (E, C, V) => [['C', E.x + (2 / 3) * (C.x - E.x), E.y + (2 / 3) * (C.y - E.y), V.x + (2 / 3) * (C.x - V.x), V.y + (2 / 3) * (C.y - V.y), V.x, V.y]];
    if (style === 'curve' && (a.kind === 'ts') !== (b.kind === 'ts')) {
      // one side of a parabola whose vertex is the transition state: y − yV ∝ (x − xV)²
      const V = a.kind === 'ts' ? A : B, E = a.kind === 'ts' ? B : A, C = { x: (E.x + V.x) / 2, y: V.y };
      return a.kind === 'ts' ? { style, cmds: [['M', V.x, V.y], ...quad(V, C, E)] } : { style, cmds: [['M', E.x, E.y], ...quad(E, C, V)] };
    }
    // flat at both ends (two tops, two levels, or the smooth style)
    const dx = (B.x - A.x) / 2;
    return { style, cmds: [['M', A.x, A.y], ['C', A.x + dx, A.y, B.x - dx, B.y, B.x, B.y]] };
  }
  /** Points along painter commands (for hit testing and bounds). */
  function sample(cmds, n) {
    const out = [];
    let cx = 0, cy = 0;
    for (const c of cmds) {
      if (c[0] === 'M') { cx = c[1]; cy = c[2]; out.push([cx, cy]); }
      else if (c[0] === 'L') {
        // straight segments are sampled along their length too (texts are kept off them)
        const k = n || 24;
        for (let i = 1; i <= k; i++) out.push([cx + (c[1] - cx) * i / k, cy + (c[2] - cy) * i / k]);
        cx = c[1]; cy = c[2];
      }
      else if (c[0] === 'C') {
        const k = n || 24;
        for (let i = 1; i <= k; i++) {
          const t = i / k, u = 1 - t;
          out.push([u * u * u * cx + 3 * u * u * t * c[1] + 3 * u * t * t * c[3] + t * t * t * c[5], u * u * u * cy + 3 * u * u * t * c[2] + 3 * u * t * t * c[4] + t * t * t * c[6]]);
        }
        cx = c[5]; cy = c[6];
      }
    }
    return out;
  }
  function distToPolyline(pts, x, y) {
    let best = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const [x1, y1] = pts[i - 1], [x2, y2] = pts[i];
      const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy;
      const t = L2 ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / L2)) : 0;
      best = Math.min(best, Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)));
    }
    return best;
  }

  // ---------------------------------------------------------------- text
  /** A value as printed: 16.5, −3.3 (a true minus), 0.0. */
  function formatValue(e, decimals) {
    const d = isNum(decimals) ? Math.max(0, Math.min(4, decimals)) : 1;
    const s = Math.abs(e) < Math.pow(10, -d) / 2 ? (0).toFixed(d) : Math.abs(e).toFixed(d);
    return (e < 0 && +s !== 0 ? '−' : '') + s;
  }
  const measure = (text, size, fam, bold) => (BD.draw ? BD.draw.measure(text, size, fam || 'sans', bold) : String(text).length * size * 0.55);
  /** The texts of a point: [{role: 'value' | 'name', text, lines, x, ys (baselines), bold, box}]. A text that would
   *  touch one of the point's own lines (a value under a narrow top, say) is moved away from it. */
  function labelsOf(prof, q, S) {
    const fs = S.captionFontSize, fam = S.family || 'sans', P = pos(prof, q), gap = fs * 0.32, line = fs * 1.15;
    const near = [];
    for (const l of prof.links) {
      if (l.a !== q.id && l.b !== q.id) continue;
      const lp = linkPath(prof, l);
      if (lp) near.push(...sample(lp.cmds, 24));
    }
    const touches = b => near.some(([x, y]) => x >= b[0] - 1.5 && x <= b[2] + 1.5 && y >= b[1] - 1.5 && y <= b[3] + 1.5);
    const valuePos = q.valuePos || (q.kind === 'ts' ? 'below' : 'above');
    const namePos = q.namePos || (q.kind === 'ts' ? 'above' : 'below');
    const items = [];
    if (valuePos !== 'none') items.push({ role: 'value', text: formatValue(q.e, prof.decimals), side: valuePos, bold: false });
    if (q.name && namePos !== 'none') items.push({ role: 'name', text: String(q.name), side: namePos, bold: true });
    const out = [];
    for (const side of ['above', 'below']) {
      const mine = items.filter(it => it.side === side);   // the value stays nearest the line, the name beyond it
      let y = side === 'above' ? P.y - gap : P.y + gap + fs * 0.74;
      for (const it of mine) {
        const lines = it.text.split(/\n/);
        // several lines grow away from the line
        const ys = lines.map((_, i) => side === 'above' ? y - (lines.length - 1 - i) * line : y + i * line);
        const w = Math.max(...lines.map(ln => measure(ln, fs, fam, it.bold)));
        let top = Math.min(...ys) - fs * 0.78, bottom = Math.max(...ys) + fs * 0.24;
        // away from the line first; if a line still runs through the text, sideways, away from it
        const sign = side === 'above' ? -1 : 1, clear = (dx, dy) => !touches([P.x - w / 2 + dx, top + dy, P.x + w / 2 + dx, bottom + dy]);
        let off = null;
        for (let k = 0; k <= 8 && !off; k++) if (clear(0, sign * k * fs * 0.25)) off = [0, sign * k * fs * 0.25];
        if (!off) {
          const hits = near.filter(([x, y]) => x >= P.x - w / 2 && x <= P.x + w / 2 && y >= top - fs && y <= bottom + fs);
          const dir = hits.reduce((a, [x]) => a + (x - P.x), 0) > 0 ? -1 : 1;
          for (let k = 1; k <= 16 && !off; k++) for (const kv of [0, 1, 2]) if (clear(dir * k * fs * 0.3, sign * kv * fs * 0.25)) { off = [dir * k * fs * 0.3, sign * kv * fs * 0.25]; break; }
        }
        if (!off) off = [0, 0];
        for (let i = 0; i < ys.length; i++) ys[i] += off[1];
        top += off[1]; bottom += off[1];
        const cx = P.x + off[0];
        out.push({ role: it.role, text: it.text, lines, x: cx, ys, bold: it.bold, box: [cx - w / 2, top, cx + w / 2, bottom] });
        y = side === 'above' ? top - gap * 0.6 : bottom + gap * 0.6 + fs * 0.74;
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- axes
  /** The axes' box in world units {x0 (left), y0 (top), x1 (right), y1 (bottom)}: around the points, or the box set by
   *  the user, never smaller than what the points and their texts need. */
  function axesBox(prof, S) {
    const fs = S.captionFontSize, w = W(prof);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of prof.points) {
      const P = pos(prof, q);
      x0 = Math.min(x0, P.x - w / 2); x1 = Math.max(x1, P.x + w / 2);
      y0 = Math.min(y0, P.y); y1 = Math.max(y1, P.y);
      for (const l of labelsOf(prof, q, S)) { x0 = Math.min(x0, l.box[0]); x1 = Math.max(x1, l.box[2]); y0 = Math.min(y0, l.box[1]); y1 = Math.max(y1, l.box[3]); }
    }
    if (!(x0 <= x1)) { x0 = prof.x - w; x1 = prof.x + 3 * w; y0 = prof.y - 4 * fs; y1 = prof.y; }
    const auto = { x0: x0 - fs * 1.6, x1: x1 + fs * 1.6, y0: y0 - fs * 2.2, y1: y1 + fs * 1.2 };
    const b = prof.axisBox;
    if (!b) return auto;
    return { x0: Math.min(auto.x0, prof.x + b.x0), x1: Math.max(auto.x1, prof.x + b.x1), y0: Math.min(auto.y0, prof.y + b.y0), y1: Math.max(auto.y1, prof.y + b.y1) };
  }
  function axisTitle(prof) {
    const q = String(prof.quantity || '').trim(), u = String(prof.unit || '').trim();
    return q && u ? `${q} (${u})` : q || u;
  }

  // ---------------------------------------------------------------- hits and bounds
  /** What of a profile is at (x, y): {part: 'point' | 'label' | 'link' | 'axis-top' | 'axis-right' | 'axis-corner' |
   *  'axis' | 'title', point, link} or null. tol in world units. */
  function hit(prof, x, y, S, tol) {
    const t = tol || 5, w = W(prof);
    for (const q of prof.points) {
      const P = pos(prof, q);
      if (q.kind === 'min' ? Math.abs(y - P.y) <= t && Math.abs(x - P.x) <= w / 2 + t : Math.hypot(x - P.x, y - P.y) <= t * 2.2) return { part: 'point', point: q };
    }
    for (const q of prof.points) for (const l of labelsOf(prof, q, S)) {
      const b = l.box;
      if (x >= b[0] - 2 && x <= b[2] + 2 && y >= b[1] - 2 && y <= b[3] + 2) return { part: 'label', point: q, role: l.role };
    }
    for (const link of prof.links) {
      const lp = linkPath(prof, link);
      if (lp && distToPolyline(sample(lp.cmds, 20), x, y) <= t) return { part: 'link', link };
    }
    if (prof.axes !== false) {
      const B = axesBox(prof, S), h = t * 1.6;
      if (Math.hypot(x - B.x0, y - B.y0) <= h) return { part: 'axis-top' };
      if (Math.hypot(x - B.x1, y - B.y1) <= h) return { part: 'axis-right' };
      if (Math.hypot(x - B.x0, y - B.y1) <= h) return { part: 'axis-corner' };
      if ((Math.abs(x - B.x0) <= t && y >= B.y0 && y <= B.y1) || (Math.abs(y - B.y1) <= t && x >= B.x0 && x <= B.x1)) return { part: 'axis' };
      const title = axisTitle(prof);
      if (title) {
        const fs = S.captionFontSize, tw = measure(BD.draw ? BD.draw.plain(title) : title, fs, S.family, false);
        if (x >= B.x0 + fs * 0.5 && x <= B.x0 + fs * 0.5 + tw && y >= B.y0 && y <= B.y0 + fs * 1.3) return { part: 'title' };
      }
      if (prof.xLabel) {
        const fs = S.captionFontSize, tw = measure(prof.xLabel, fs, S.family, false), mx = (B.x0 + B.x1) / 2;
        if (Math.abs(x - mx) <= tw / 2 + 2 && y >= B.y1 && y <= B.y1 + fs * 1.6) return { part: 'title' };
      }
    }
    return null;
  }
  /** Everything a profile draws, for the drawing's bounds. */
  function boundsOf(prof, S) {
    const pts = [];
    if (prof.axes !== false) {
      const B = axesBox(prof, S), fs = S.captionFontSize;
      pts.push([B.x0 - S.lineWidth * 4, B.y0 - S.lineWidth * 2], [B.x1 + S.lineWidth * 2, B.y1 + S.lineWidth * 4]);
      const title = axisTitle(prof);
      if (title) pts.push([B.x0 + fs * 0.5 + measure(BD.draw ? BD.draw.plain(title) : title, fs, S.family, false), B.y0]);
      if (prof.xLabel) pts.push([(B.x0 + B.x1) / 2, B.y1 + fs * 1.7]);
    }
    for (const q of prof.points) {
      const P = pos(prof, q);
      pts.push([P.x - W(prof) / 2, P.y], [P.x + W(prof) / 2, P.y]);
      for (const l of labelsOf(prof, q, S)) pts.push([l.box[0], l.box[1]], [l.box[2], l.box[3]]);
    }
    for (const link of prof.links) { const lp = linkPath(prof, link); if (lp) pts.push(...sample(lp.cmds, 8)); }
    return pts;
  }

  // ---------------------------------------------------------------- editing
  function addPoint(prof, q, fromId) {
    const point = { id: uid('pt'), x: q.x, e: q.e, kind: q.kind === 'ts' ? 'ts' : 'min', name: q.name || '', valuePos: q.valuePos || null, namePos: q.namePos || null };
    prof.points.push(point);
    if (fromId && pointById(prof, fromId)) prof.links.push({ id: uid('pl'), a: fromId, b: point.id, style: 'auto' });
    return point;
  }
  function removePoint(prof, id) {
    prof.points = prof.points.filter(q => q.id !== id);
    prof.links = prof.links.filter(l => l.a !== id && l.b !== id);
  }
  /** The next style for a click on a link: the drawn style changes every time. */
  function nextStyle(prof, link) {
    const cur = resolvedStyle(prof, link), i = LINK_STYLES.indexOf(cur);
    return LINK_STYLES[(i + 1) % LINK_STYLES.length];
  }
  const snapE = (e, decimals) => { const f = Math.pow(10, isNum(decimals) ? decimals : 1); return Math.round(e * f) / f; };

  // ---------------------------------------------------------------- values as a table
  /** Lines of "name  energy  [TS]" (tabs, semicolons, commas or spaces; decimal commas too) → rows. A row's kind is
   *  TS when its third column says so or its name starts with TS; "#" starts a comment. */
  function parseTable(text) {
    const rows = [], errors = [];
    String(text || '').split(/\r?\n/).forEach((raw, i) => {
      const line = raw.replace(/\u2212/g, '-').trim();
      if (!line || line.startsWith('#')) return;
      let name, e, kind;
      let cols = line.includes('\t') ? line.split('\t') : line.includes(';') ? line.split(';') : null;
      if (cols) {
        cols = cols.map(c => c.trim());
        name = cols[0]; e = cols[1]; kind = cols[2];
      } else {
        const m = /^(.*?)[\s,]+(-?\d+(?:[.,]\d+)?)(?:[\s,]+([A-Za-z]+))?$/.exec(line) || /^(-?\d+(?:[.,]\d+)?)$/.exec(line);
        if (!m) { errors.push(`line ${i + 1}: “${raw.trim()}” has no energy`); return; }
        if (m.length === 2) { name = ''; e = m[1]; } else { name = m[1].trim(); e = m[2]; kind = m[3]; }
      }
      const v = parseFloat(String(e || '').replace(',', '.'));
      if (!isNum(v)) { errors.push(`line ${i + 1}: “${raw.trim()}” has no energy`); return; }
      const ts = /^ts$|^t$|transition/i.test(kind || '') || (!kind && /^TS/i.test(name || ''));
      rows.push({ name: name || '', e: v, kind: ts ? 'ts' : 'min' });
    });
    return { rows, errors };
  }
  function toTable(prof) {
    const order = prof.points.slice().sort((a, b) => a.x - b.x);
    return order.map(q => [q.name || '', formatValue(q.e, prof.decimals).replace('−', '-'), q.kind === 'ts' ? 'TS' : ''].join('\t').replace(/\t$/, '')).join('\n');
  }
  /** A profile from rows, left to right, each point linked to the one before it. */
  function fromRows(rows, x, y, opts) {
    const prof = create(x, y, opts);
    const step = W(prof) * 2.8;
    let prev = null;
    rows.forEach((r, i) => { prev = addPoint(prof, { x: i * step, e: r.e, kind: r.kind, name: r.name }, prev && prev.id); });
    return prof;
  }
  /** Rows into an existing profile: points keep their places (in left-to-right order); new rows are added on the right
   *  and linked to the last point; points beyond the rows are removed. */
  function applyRows(prof, rows) {
    const order = prof.points.slice().sort((a, b) => a.x - b.x);
    const step = W(prof) * 2.8;
    rows.forEach((r, i) => {
      if (order[i]) Object.assign(order[i], { name: r.name, e: r.e, kind: r.kind });
      else {
        const last = order[order.length - 1];
        order.push(addPoint(prof, { x: last ? last.x + step : 0, e: r.e, kind: r.kind, name: r.name }, last && last.id));
      }
    });
    for (const q of order.slice(rows.length)) removePoint(prof, q.id);
    return prof;
  }

  BD.profiles = {
    DEFAULTS, LINK_STYLES, create, normalize, pos, endOf, linkPath, resolvedStyle, sample, distToPolyline, formatValue, labelsOf,
    axesBox, axisTitle, hit, boundsOf, addPoint, removePoint, nextStyle, snapE, parseTable, toTable, fromRows, applyRows,
    pointById, levelWidth: W
  };
})(typeof window !== 'undefined' ? window : globalThis);
