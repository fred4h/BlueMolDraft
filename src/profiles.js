/* BlueMolDraft — energy profiles (BD.profiles): free-energy and potential-energy diagrams, drawn to scale.
 *
 * A profile is one object of the drawing:
 *   { id, kind: 'profile', x, y          where energy 0 sits (x is the origin of the points' x offsets)
 *     scale                              world units per energy unit (y goes down: a point sits at y − e·scale)
 *     step                               the distance between two columns of points (for points added from a table)
 *     quantity, unit, xLabel             axis titles ('ΔG', 'kcal mol^{−1}', '')
 *     decimals, levelWidth, axes, legend, axisBox ({x0, y0, x1, y1} relative to x, y; null = around the points)
 *     color                              the ink of the profile (null: the style's), paths: { name: { color } }
 *     points: [{ id, x, e, kind: 'min' | 'ts', name, note, path, color, valuePos, namePos, labels: { value, name: [dx, dy] } }]
 *     links:  [{ id, a, b, style: 'auto' | 'curve' | 'smooth' | 'dashed' | 'line', path }] }
 *
 * A minimum is a short flat level; a transition state is the top of the parabolas that join the levels on either side
 * (each side is a parabola with its vertex on the transition state, so the top is smooth); minima joined without a
 * transition state get a dashed line. Values are written above a level and below a top, names (bold) the other way.
 *
 * Profiles are made from a table (one row per point: Name, Energy, Type, From, Path, Note, Line, Step — see
 * docs/energy-profiles.md): a row is joined to the row above unless From names other points; the same name is the same
 * point, so branches and merges are written by naming points. The table is kept in step with the drawing: tableOf()
 * writes it back, applyTable() takes it again while keeping what was moved or restyled by hand.
 * Everything here is in world units (BD.styles: a bond is 40), so a profile prints at the style's sizes. */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};
  const BOND = 40;
  const isNum = v => typeof v === 'number' && isFinite(v);
  const uid = p => (BD.engine && BD.engine.uid ? BD.engine.uid(p) : p + '_' + Math.random().toString(36).slice(2, 9));

  const DEFAULTS = { scale: 25 / 3, step: 1.2 * BOND * 2.8, quantity: 'ΔG', unit: 'kcal mol^{−1}', xLabel: '', decimals: 1, levelWidth: 1.2 * BOND, axes: true, legend: true };
  const LINK_STYLES = ['curve', 'smooth', 'dashed', 'line'];
  /** Colours of the second, third… pathways (the first is drawn in the profile's ink). */
  const PATH_COLORS = ['#1d4ed8', '#dc2626', '#15803d', '#9333ea', '#ea580c', '#0e7490', '#be185d', '#4d7c0f'];
  /** Hartree to the units an energy axis can have. */
  const HARTREE = { kcal: 627.509474, kj: 2625.499639, ev: 27.211386 };
  const UNIT_LABEL = { kcal: 'kcal mol^{−1}', kj: 'kJ mol^{−1}', ev: 'eV' };

  function create(x, y, opts) {
    return Object.assign({ id: uid('prof'), kind: 'profile', x, y, axisBox: null, color: null, paths: {}, points: [], links: [] }, DEFAULTS, opts || {});
  }
  const off2 = v => (Array.isArray(v) && isNum(v[0]) && isNum(v[1]) ? [v[0], v[1]] : null);
  /** Fill in what older or hand-written profiles leave out; drop links to missing points. */
  function normalize(p) {
    const out = Object.assign({}, DEFAULTS, p, { kind: 'profile' });
    out.id = out.id || uid('prof');
    out.x = isNum(out.x) ? out.x : 0; out.y = isNum(out.y) ? out.y : 0;
    out.scale = isNum(out.scale) && out.scale > 0 ? out.scale : DEFAULTS.scale;
    out.step = isNum(out.step) && out.step > 0 ? out.step : DEFAULTS.step;
    out.paths = Object.assign({}, p.paths || {});
    out.points = (p.points || []).filter(q => q && isNum(q.e)).map(q => {
      const labels = {};
      for (const role of ['value', 'name']) { const o = off2(q.labels && q.labels[role]); if (o) labels[role] = o; }
      return { id: q.id || uid('pt'), x: isNum(q.x) ? q.x : 0, e: q.e, kind: q.kind === 'ts' ? 'ts' : 'min', name: q.name || '', note: q.note || '',
        path: q.path || '', color: q.color || null, valuePos: q.valuePos || null, namePos: q.namePos || null, labels };
    });
    const ids = new Set(out.points.map(q => q.id));
    out.links = (p.links || []).filter(l => l && ids.has(l.a) && ids.has(l.b) && l.a !== l.b)
      .map(l => ({ id: l.id || uid('pl'), a: l.a, b: l.b, style: LINK_STYLES.includes(l.style) ? l.style : 'auto', path: l.path || '' }));
    return out;
  }

  // ---------------------------------------------------------------- geometry
  const pointById = (prof, id) => prof.points.find(q => q.id === id);
  const pos = (prof, q) => ({ x: prof.x + q.x, y: prof.y - q.e * prof.scale });
  const W = prof => (isNum(prof.levelWidth) && prof.levelWidth > 0 ? prof.levelWidth : DEFAULTS.levelWidth);
  const STEP = prof => (isNum(prof.step) && prof.step > 0 ? prof.step : W(prof) * 2.8);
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

  // ---------------------------------------------------------------- colours of pathways
  /** The names of the pathways in the order they first appear (the unnamed pathway is ''). */
  function pathsOf(prof) {
    const seen = [];
    for (const q of prof.points) if (!seen.includes(q.path || '')) seen.push(q.path || '');
    for (const l of prof.links) if (!seen.includes(l.path || '')) seen.push(l.path || '');
    return seen;
  }
  /** A pathway's colour: the one chosen for it, else the ink for the first pathway and the palette for the others. */
  function pathColor(prof, name) {
    const p = prof.paths && prof.paths[name || ''];
    if (p && p.color) return p.color;
    const i = pathsOf(prof).indexOf(name || '');
    return i <= 0 ? null : PATH_COLORS[(i - 1) % PATH_COLORS.length];
  }
  const colorOfPoint = (prof, q) => q.color || pathColor(prof, q.path) || prof.color || null;
  const colorOfLink = (prof, l) => pathColor(prof, l.path) || prof.color || null;

  // ---------------------------------------------------------------- text
  /** A value as printed: 16.5, −3.3 (a true minus), 0.0. */
  function formatValue(e, decimals) {
    const d = isNum(decimals) ? Math.max(0, Math.min(4, decimals)) : 1;
    const s = Math.abs(e) < Math.pow(10, -d) / 2 ? (0).toFixed(d) : Math.abs(e).toFixed(d);
    return (e < 0 && +s !== 0 ? '−' : '') + s;
  }
  const measure = (text, size, fam, bold) => (BD.draw ? BD.draw.measure(text, size, fam || 'sans', bold) : String(text).length * size * 0.55);
  /** The texts of a point: [{role: 'value' | 'name' | 'note', text, lines, x, ys (baselines), bold, box, off, byHand}].
   *  All the texts of a profile are placed together (layoutAll): a text keeps off the lines and levels of the profile
   *  and off the texts placed before it; a text the user dragged (q.labels.value, q.labels.name, as an offset [dx, dy]
   *  from its own place) goes where it was put, and the others keep off it. The note is a second line beyond the name
   *  and goes with it. */
  function labelsOf(prof, q, S) {
    return layoutAll(prof, S).get(q.id) || placeTexts(prof, q, S, ownLines(prof, q), []);
  }
  function ownLines(prof, q) {
    const pts = [];
    for (const l of prof.links) {
      if (l.a !== q.id && l.b !== q.id) continue;
      const lp = linkPath(prof, l);
      if (lp) pts.push(...sample(lp.cmds, 24));
    }
    return pts;
  }
  const layoutCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  /** {point id: texts} for a whole profile: texts dragged by hand first, then the first pathway, then the others, from
   *  left to right. Kept until the profile (or the style's text size) changes. */
  function layoutAll(prof, S) {
    const sig = JSON.stringify([prof.x, prof.y, prof.scale, prof.levelWidth, prof.decimals, S.captionFontSize, S.family || '',
      prof.points.map(q => [q.id, q.x, q.e, q.kind, q.name, q.note, q.path, q.valuePos, q.namePos, q.labels]), prof.links.map(l => [l.a, l.b, l.style])]);
    const cached = layoutCache && layoutCache.get(prof);
    if (cached && cached.sig === sig) return cached.map;
    // what texts keep off: every line (sampled along its length) and every level
    const lines = [], w = W(prof);
    for (const l of prof.links) { const lp = linkPath(prof, l); if (lp) lines.push(...sample(lp.cmds, 24)); }
    for (const q of prof.points) if (q.kind === 'min') { const P = pos(prof, q); for (let i = 0; i <= 8; i++) lines.push([P.x - w / 2 + w * i / 8, P.y]); }
    const placed = [];
    for (const q of prof.points) if (q.labels && Object.keys(q.labels).length) for (const l of placeTexts(prof, q, S, lines, [])) if (l.byHand) placed.push(l.box);
    const rank = new Map(pathsOf(prof).map((n, i) => [n, i]));
    const order = prof.points.slice().sort((a, b) => (rank.get(a.path || '') || 0) - (rank.get(b.path || '') || 0) || a.x - b.x);
    const map = new Map();
    for (const q of order) {
      const texts = placeTexts(prof, q, S, lines, placed);
      map.set(q.id, texts);
      for (const t of texts) placed.push(t.box);
    }
    if (layoutCache) layoutCache.set(prof, { sig, map });
    return map;
  }
  /** The texts of one point, keeping off the points of `lines` and the boxes of `placed`. */
  function placeTexts(prof, q, S, lines, placed) {
    const fs = S.captionFontSize, fam = S.family || 'sans', P = pos(prof, q), gap = fs * 0.32, line = fs * 1.15, pad = fs * 0.08;
    // only what is near the point matters
    const near = lines.filter(([x, y]) => Math.abs(x - P.x) < fs * 10 && Math.abs(y - P.y) < fs * 7);
    const boxes = placed.filter(b => b[2] > P.x - fs * 12 && b[0] < P.x + fs * 12 && b[3] > P.y - fs * 9 && b[1] < P.y + fs * 9);
    const touches = b => near.some(([x, y]) => x >= b[0] - 1.5 && x <= b[2] + 1.5 && y >= b[1] - 1.5 && y <= b[3] + 1.5) ||
      boxes.some(o => b[0] < o[2] + pad && b[2] > o[0] - pad && b[1] < o[3] + pad && b[3] > o[1] - pad);
    const valuePos = q.valuePos || (q.kind === 'ts' ? 'below' : 'above');
    const namePos = q.namePos || (q.kind === 'ts' ? 'above' : 'below');
    const items = [];
    if (valuePos !== 'none') items.push({ role: 'value', text: formatValue(q.e, prof.decimals), side: valuePos, bold: false });
    if (q.name && namePos !== 'none') items.push({ role: 'name', text: String(q.name), side: namePos, bold: true });
    if (q.note && namePos !== 'none') items.push({ role: 'note', text: String(q.note), side: namePos, bold: false });
    const dragged = role => (q.labels && q.labels[role]) || null;
    const hasName = items.some(it => it.role === 'name');
    const out = [];
    for (const side of ['above', 'below']) {
      // the value nearest the line, then the name, then its note
      const mine = items.filter(it => it.side === side);
      const sign = side === 'above' ? -1 : 1;
      let y = side === 'above' ? P.y - gap : P.y + gap + fs * 0.74, nameOff = null, nameDragged = false;
      for (const it of mine) {
        const lns = it.text.split(/\n/);
        // several lines grow away from the line
        const ys = lns.map((_, i) => side === 'above' ? y - (lns.length - 1 - i) * line : y + i * line);
        const w = Math.max(...lns.map(ln => measure(ln, fs, fam, it.bold)));
        let top = Math.min(...ys) - fs * 0.78, bottom = Math.max(...ys) + fs * 0.24;
        let off = null, byHand = false;
        // the note goes with the name (or is moved as the name when there is no name)
        if (it.role === 'note' && hasName) { if (nameDragged) { off = nameOff.slice(); byHand = true; } }
        else if (dragged(it.role === 'note' ? 'name' : it.role)) { off = dragged(it.role === 'note' ? 'name' : it.role).slice(); byHand = true; }
        if (!off) {
          // away from the line first; if something is still in the way, sideways, away from it
          const clear = (dx, dy) => !touches([P.x - w / 2 + dx, top + dy, P.x + w / 2 + dx, bottom + dy]);
          for (let k = 0; k <= 8 && !off; k++) if (clear(0, sign * k * fs * 0.25)) off = [0, sign * k * fs * 0.25];
          if (!off) {
            const inWay = near.filter(([x, yy]) => x >= P.x - w / 2 && x <= P.x + w / 2 && yy >= top - fs && yy <= bottom + fs).map(([x]) => x - P.x)
              .concat(boxes.filter(o => o[2] > P.x - w / 2 && o[0] < P.x + w / 2 && o[3] > top - fs && o[1] < bottom + fs).map(o => (o[0] + o[2]) / 2 - P.x));
            const dir = inWay.reduce((a, v) => a + v, 0) > 0 ? -1 : 1;
            for (let k = 1; k <= 16 && !off; k++) {
              for (const d of [dir, -dir]) {
                for (const kv of [0, 1, 2, 3]) if (clear(d * k * fs * 0.3, sign * kv * fs * 0.25)) { off = [d * k * fs * 0.3, sign * kv * fs * 0.25]; break; }
                if (off) break;
              }
            }
          }
          if (!off) off = [0, 0];
        }
        if (it.role === 'name') { nameOff = off; nameDragged = byHand; }
        const cx = P.x + off[0];
        const box = [cx - w / 2, top + off[1], cx + w / 2, bottom + off[1]];
        out.push({ role: it.role, text: it.text, lines: lns, x: cx, ys: ys.map(v => v + off[1]), bold: it.bold, box, off: off.slice(), byHand });
        boxes.push(box);
        // the next text of this side starts beyond this one; a text dragged by hand takes no room where it was
        if (!byHand) { top += off[1]; bottom += off[1]; }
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
    const L = layoutAll(prof, S);
    for (const q of prof.points) {
      const P = pos(prof, q);
      x0 = Math.min(x0, P.x - w / 2); x1 = Math.max(x1, P.x + w / 2);
      y0 = Math.min(y0, P.y); y1 = Math.max(y1, P.y);
      for (const l of L.get(q.id) || []) { x0 = Math.min(x0, l.box[0]); x1 = Math.max(x1, l.box[2]); y0 = Math.min(y0, l.box[1]); y1 = Math.max(y1, l.box[3]); }
    }
    if (!(x0 <= x1)) { x0 = prof.x - w; x1 = prof.x + 3 * w; y0 = prof.y - 4 * fs; y1 = prof.y; }
    const lg = legendSize(prof, S);
    const auto = { x0: x0 - fs * 1.6, x1: Math.max(x1 + fs * 1.6, x0 + lg.w + fs * 3), y0: y0 - fs * 2.2 - (lg.h ? lg.h + fs * 0.4 : 0), y1: y1 + fs * 1.2 };
    const b = prof.axisBox;
    if (!b) return auto;
    return { x0: Math.min(auto.x0, prof.x + b.x0), x1: Math.max(auto.x1, prof.x + b.x1), y0: Math.min(auto.y0, prof.y + b.y0), y1: Math.max(auto.y1, prof.y + b.y1) };
  }
  function axisTitle(prof) {
    const q = String(prof.quantity || '').trim(), u = String(prof.unit || '').trim();
    return q && u ? `${q} (${u})` : q || u;
  }
  /** The legend: one entry per named pathway, when there are two pathways or more and the legend is on. */
  function legendEntries(prof) {
    if (prof.legend === false) return [];
    const names = pathsOf(prof);
    if (names.length < 2) return [];
    return names.filter(n => n).map(n => ({ name: n, color: pathColor(prof, n) || prof.color || null }));
  }
  function legendSize(prof, S) {
    const e = legendEntries(prof), fs = S.captionFontSize;
    if (!e.length) return { w: 0, h: 0 };
    return { w: Math.max(...e.map(x => measure(x.name, fs, S.family, false))) + fs * 2.2, h: e.length * fs * 1.25 };
  }

  // ---------------------------------------------------------------- hits and bounds
  /** What of a profile is at (x, y): {part: 'point' | 'label' | 'link' | 'axis-scale' | 'axis-top' | 'axis-right' |
   *  'axis-corner' | 'axis' | 'title', point, role, link} or null. tol in world units. */
  function hit(prof, x, y, S, tol, opts) {
    const t = tol || 5, w = W(prof);
    if (prof.axes !== false || (opts && opts.handles)) {
      const B = axesBox(prof, S), h = t * 1.6;
      if (opts && opts.handles && Math.hypot(x - B.x1, y - B.y0) <= h) return { part: 'axis-scale' };
    }
    for (const q of prof.points) {
      const P = pos(prof, q);
      if (q.kind === 'min' ? Math.abs(y - P.y) <= t && Math.abs(x - P.x) <= w / 2 + t : Math.hypot(x - P.x, y - P.y) <= t * 2.2) return { part: 'point', point: q };
    }
    const L = layoutAll(prof, S);
    for (const q of prof.points) for (const l of L.get(q.id) || []) {
      const b = l.box;
      if (x >= b[0] - 2 && x <= b[2] + 2 && y >= b[1] - 2 && y <= b[3] + 2) return { part: 'label', point: q, role: l.role === 'note' ? 'name' : l.role };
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
      const lg = legendSize(prof, S);
      if (lg.h && x >= B.x1 - lg.w - S.captionFontSize && x <= B.x1 && y >= B.y0 && y <= B.y0 + lg.h + S.captionFontSize) return { part: 'title' };
    }
    return null;
  }
  /** Everything a profile draws, for the drawing's bounds. */
  function boundsOf(prof, S) {
    const pts = [], L = layoutAll(prof, S);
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
      for (const l of L.get(q.id) || []) pts.push([l.box[0], l.box[1]], [l.box[2], l.box[3]]);
    }
    for (const link of prof.links) { const lp = linkPath(prof, link); if (lp) pts.push(...sample(lp.cmds, 8)); }
    return pts;
  }

  // ---------------------------------------------------------------- editing
  function addPoint(prof, q, fromId) {
    const point = { id: uid('pt'), x: q.x, e: q.e, kind: q.kind === 'ts' ? 'ts' : 'min', name: q.name || '', note: q.note || '', path: q.path || '',
      color: null, valuePos: q.valuePos || null, namePos: q.namePos || null, labels: {} };
    const from = fromId && pointById(prof, fromId);
    if (from && !q.path) point.path = from.path || '';
    prof.points.push(point);
    if (from) prof.links.push({ id: uid('pl'), a: fromId, b: point.id, style: 'auto', path: point.path });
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
  /** Resize a profile from a saved state (see saveShape): fx stretches it along the reaction coordinate, fy changes the
   *  height of an energy unit. The leftmost and the lowest points stay where they are, so the bottom-left corner of the
   *  axes stays too; texts and levels keep their sizes. */
  function saveShape(prof, S) {
    const ys = prof.points.map(q => prof.y - q.e * prof.scale);
    return { B: axesBox(prof, S), x: prof.x, y: prof.y, scale: prof.scale, step: STEP(prof), xs: prof.points.map(q => [q.id, q.x]),
      ax: prof.points.length ? Math.min(...prof.points.map(q => prof.x + q.x)) : prof.x, ay: ys.length ? Math.max(...ys) : prof.y,
      axisBox: prof.axisBox ? Object.assign({}, prof.axisBox) : null };
  }
  function resize(prof, saved, fx, fy) {
    const { ax, ay } = saved;
    fx = Math.max(0.1, fx); fy = Math.max(0.1, fy);
    for (const [id, x] of saved.xs) { const q = pointById(prof, id); if (q) q.x = ax + (saved.x + x - ax) * fx - saved.x; }
    prof.scale = saved.scale * fy;
    prof.y = ay + (saved.y - ay) * fy;
    prof.step = saved.step * fx;
    if (saved.axisBox) {
      // a box set by hand: its left and bottom edges stay, its right and top edges follow the points
      const a = saved.axisBox;
      prof.axisBox = { x0: a.x0, y1: saved.y + a.y1 - prof.y, x1: ax + (saved.x + a.x1 - ax) * fx - prof.x, y0: ay + (saved.y + a.y0 - ay) * fy - prof.y };
    }
  }
  /** Resize so that the top-right corner of the axes comes to (x1, y0), the handle under the pointer: the corner moves
   *  with the points but not with the texts and margins, so the factors are found by a few secant steps. proportional
   *  keeps the shape (one factor for both directions). Returns {fx, fy}. */
  function resizeTo(prof, saved, S, x1, y0, proportional) {
    const B = saved.B, clamp = f => Math.max(0.1, Math.min(50, f));
    const spanX = Math.max(1, ...saved.xs.map(([, x]) => saved.x + x - saved.ax));
    const spanY = Math.max(1, ...prof.points.map(q => saved.ay - (saved.y - q.e * saved.scale)));
    let fx = clamp((x1 - B.x0) / Math.max(1, B.x1 - B.x0)), fy = clamp((B.y1 - y0) / Math.max(1, B.y1 - B.y0)), px = null, py = null;
    for (let k = 0; k < 8; k++) {
      resize(prof, saved, fx, fy);
      const nb = axesBox(prof, S), ex = x1 - nb.x1, ey = nb.y0 - y0;
      if (Math.abs(ex) < 0.2 && Math.abs(ey) < 0.2) break;
      const sx = px && Math.abs(fx - px[0]) > 1e-9 ? (nb.x1 - px[1]) / (fx - px[0]) : spanX;
      const sy = py && Math.abs(fy - py[0]) > 1e-9 ? (py[1] - nb.y0) / (fy - py[0]) : spanY;
      px = [fx, nb.x1]; py = [fy, nb.y0];
      // where the corner does not move with the factor (a text or the legend sets it), the factor stays
      if (sx > 1e-6) fx = clamp(fx + ex / sx);
      if (sy > 1e-6) fy = clamp(fy + ey / sy);
    }
    if (proportional) fx = fy = clamp(Math.sqrt(fx * fy));
    resize(prof, saved, fx, fy);
    return { fx, fy };
  }

  // ---------------------------------------------------------------- the table
  const COLUMNS = ['name', 'energy', 'type', 'from', 'path', 'note', 'line', 'step'];
  const COLUMN_TITLES = { name: 'Name', energy: 'Energy', type: 'Type', from: 'From', path: 'Path', note: 'Note', line: 'Line', step: 'Step' };
  // header words, lower case without accents and spaces (what a spreadsheet's first row may say)
  const HEADERS = {
    name: ['name', 'names', 'species', 'structure', 'structures', 'label', 'point', 'state', 'nome', 'nomes', 'estrutura', 'especie', 'rotulo'],
    energy: ['energy', 'energies', 'e', 'g', 'dg', 'δg', 'deltag', 'δe', 'de', 'deltae', 'freeenergy', 'gibbs', 'value', 'kcal/mol', 'kj/mol', 'ev', 'energia', 'valor'],
    type: ['type', 'kind', 'tipo', 'min/ts', 'ts'],
    from: ['from', 'after', 'parent', 'parents', 'previous', 'connectedto', 'origem', 'apartirde', 'depois', 'anterior'],
    path: ['path', 'pathway', 'route', 'branch', 'mechanism', 'caminho', 'via', 'rota', 'ramo'],
    note: ['note', 'notes', 'secondline', 'extra', 'subtitle', 'nota', 'obs', 'legenda'],
    line: ['line', 'link', 'style', 'linestyle', 'linha', 'estilo'],
    step: ['step', 'column', 'position', 'x', 'order', 'passo', 'coluna', 'posicao']
  };
  const plainWord = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)|\[.*?\]/g, '').replace(/[\s_.:]+/g, '').replace(/^Δ/, 'δ');
  function headerKey(cell) {
    const w = plainWord(cell);
    if (!w) return null;
    for (const k of COLUMNS) if (HEADERS[k].includes(w)) return k;
    if (/^(δ|delta)?(g|e)(sol|gas|rel|aq|\d)*$/.test(w) || /energ/.test(w)) return 'energy';
    return null;
  }
  /** Split one line of a pasted or saved table into cells: tabs, else semicolons, else commas (not those between two
   *  digits, which are decimal commas), else spaces in the short form "name energy [TS]". Quotes as in CSV files. */
  function splitLine(line) {
    const quoted = sep => {
      const out = []; let cur = '', q = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
        else if (ch === '"' && !cur.trim()) { q = true; cur = ''; }
        else if (ch === sep) { out.push(cur); cur = ''; }
        else cur += ch;
      }
      out.push(cur);
      return out.map(c => c.trim());
    };
    if (line.includes('\t')) return { cells: line.split('\t').map(c => c.trim().replace(/^"(.*)"$/, '$1')), form: 'table' };
    if (line.includes(';')) return { cells: quoted(';'), form: 'table' };
    if (/[^\d\s],|,[^\d\s]|,\s*,|^,|,$|"/.test(line) && line.includes(',')) return { cells: quoted(','), form: 'table' };
    // the short form: everything before the last number is the name, a word after it the type
    const m = /^(.*?)\s+([-+−]?\d+(?:[.,]\d+)?(?:[eE][-+]?\d+)?)(?:\s+([A-Za-z]+))?\s*$/.exec(line.trim());
    if (m) return { cells: [m[1].trim(), m[2], m[3] || ''], form: 'short' };
    if (/^[-+−]?\d+(?:[.,]\d+)?$/.test(line.trim())) return { cells: ['', line.trim()], form: 'short' };
    return { cells: [line.trim()], form: 'short' };
  }
  /** A number as people type it: 16.5, 16,5, −3.3, +2, 1.5e-3. null when it is not one. */
  function readNumber(s) {
    const t = String(s === undefined || s === null ? '' : s).trim().replace(/\u2212/g, '-').replace(/^\+/, '');
    if (!t) return null;
    const v = /^-?\d+(,\d+)?$/.test(t) ? parseFloat(t.replace(',', '.')) : /^-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t) ? parseFloat(t) : NaN;
    return isNum(v) ? v : NaN;
  }
  const TYPE_TS = /^(ts|t|tst|transition|transitionstate|estadodetransicao|et)$/;
  const TYPE_MIN = /^(min|m|minimum|int|intermediate|i|ms|minimo|intermediario|s)$/;
  const STYLE_WORDS = { auto: 'auto', automatic: 'auto', curve: 'curve', parabola: 'curve', curva: 'curve', smooth: 'smooth', suave: 'smooth', dashed: 'dashed', dash: 'dashed', tracejada: 'dashed', solid: 'line', line: 'line', straight: 'line', continua: 'line', reta: 'line' };
  /** Transition states by name: a capital "TS" at the start (TS1, TS-2, TSP-ox…), never "Ts" (tosyl). */
  const nameIsTS = name => /^TS/.test(String(name || '').trim());

  /** A table aligned with spaces (as programs print tables, and as they are written in documentation): when its header
   *  row has its titles two spaces apart or more, the columns start where the titles start, so empty cells are read
   *  as empty. → {header: keys, at: column starts} or null. */
  function alignedHeader(line) {
    if (!line || /[\t;]/.test(line) || !/\S {2,}\S/.test(line)) return null;
    const words = [...line.matchAll(/\S+(?: \S+)*/g)];
    const keys = words.map(m => headerKey(m[0]));
    return keys.includes('name') && keys.includes('energy') ? { header: keys, at: words.map(m => m.index) } : null;
  }
  /** The cells of a line under an aligned header: each piece of text (single spaces inside it) goes to the column
   *  that starts at or before it (one space of slack), never back into a column already used; a text longer than its
   *  column pushes the rest of its line to the right, so what follows it is read shifted back. */
  function alignedCells(line, at) {
    const cells = at.map(() => '');
    let shift = 0, last = -1;
    for (const m of line.matchAll(/\S+(?: \S+)*/g)) {
      const pos = m.index - shift;
      let k = 0;
      while (k + 1 < at.length && at[k + 1] <= pos + 1) k++;
      if (k <= last) k = last + 1;
      if (k >= at.length) { cells[at.length - 1] += ' ' + m[0]; continue; }
      cells[k] = m[0]; last = k;
      const end = Math.max(pos, at[k]) + m[0].length;
      if (k + 1 < at.length && end + 2 > at[k + 1]) shift += end + 2 - at[k + 1];
    }
    return cells;
  }
  /** Read a table (text) into rows: [{line, name, energy, type, from, path, note, lineStyle, step}] with the raw cell
   *  texts, and whether a header row was found. Lines starting with # are comments. */
  function readTable(text) {
    const rows = [];
    let header = null, aligned = null, n = 0;
    String(text || '').split(/\r?\n/).forEach((raw, i) => {
      if (!raw.trim() || /^\s*#/.test(raw)) return;
      if (!header && n === 0 && (aligned = alignedHeader(raw.replace(/\s+$/, '')))) { header = aligned.header; return; }
      const { cells, form } = aligned && !/[\t;]/.test(raw) ? { cells: alignedCells(raw, aligned.at), form: 'table' } : splitLine(raw);
      if (!header && n === 0 && form === 'table') {
        const keys = cells.map(headerKey);
        if (keys.includes('name') && keys.includes('energy')) { header = keys; return; }
      }
      n++;
      const map = header || COLUMNS;
      const r = { line: i + 1, raw: raw.trim(), name: '', energy: '', type: '', from: '', path: '', note: '', lineStyle: '', step: '' };
      cells.forEach((c, k) => { const key = map[k]; if (key) r[key === 'line' ? 'lineStyle' : key] = c; });
      rows.push(r);
    });
    return { rows, header: !!header };
  }

  /** The points and links a table describes, with the columns of a layout, or errors. opts.energies: 'absolute' takes
   *  energies in hartree and makes them relative to opts.reference (a name; the first row by default) in opts.unit
   *  ('kcal', 'kj' or 'ev'). */
  function graphFromTable(text, opts) {
    opts = opts || {};
    const { rows } = readTable(text);
    const errors = [], warnings = [];
    const byName = new Map(), points = [], links = [], rowPoint = [];
    const where = r => `line ${r.line}`;
    // energies in hartree become relative ones
    let factor = 1, refE = 0;
    if (opts.energies === 'absolute') {
      factor = HARTREE[opts.unit || 'kcal'] || HARTREE.kcal;
      const ref = (opts.reference && rows.find(r => r.name.trim() === opts.reference)) || rows.find(r => readNumber(r.energy) !== null && !isNaN(readNumber(r.energy)));
      refE = ref ? readNumber(ref.energy) : 0;
      if (opts.reference && !rows.some(r => r.name.trim() === opts.reference)) errors.push(`the reference “${opts.reference}” is not a name in the table`);
    }
    rows.forEach((r, i) => {
      const name = r.name.trim();
      const v = readNumber(r.energy);
      if (Number.isNaN(v)) { errors.push(`${where(r)}: the energy “${r.energy}” is not a number`); rowPoint.push(null); return; }
      const e = v === null ? null : opts.energies === 'absolute' ? (v - refE) * factor : v;
      const t = plainWord(r.type);
      if (t && !TYPE_TS.test(t) && !TYPE_MIN.test(t)) warnings.push(`${where(r)}: the type “${r.type}” is not TS or min: taken as ${nameIsTS(name) ? 'TS' : 'a minimum'}`);
      const kind = TYPE_TS.test(t) ? 'ts' : TYPE_MIN.test(t) ? 'min' : nameIsTS(name) ? 'ts' : 'min';
      let p = name ? byName.get(name) : null;
      if (p) {
        // the same name is the same point: a merge, or a step back to it
        if (e !== null && Math.abs(e - p.e) > 1e-9) errors.push(`${where(r)}: “${name}” is given two energies, ${fmtE(p.e)} (line ${p.line}) and ${fmtE(e)}`);
        if (t && kind !== p.kind) warnings.push(`${where(r)}: “${name}” was a ${p.kind === 'ts' ? 'transition state' : 'minimum'} on line ${p.line}; it stays one`);
      } else {
        if (e === null) { errors.push(name ? `${where(r)}: “${name}” has no energy (a name seen for the first time needs one)` : `${where(r)}: a row without a name needs an energy`); rowPoint.push(null); return; }
        p = { key: name || `#${i + 1}`, name, e, kind, note: r.note.trim(), path: r.path.trim(), pathGiven: !!r.path.trim(), line: r.line, row: i + 1, step: null, lineStyle: '' };
        const st = readNumber(r.step);
        if (r.step.trim() && (st === null || Number.isNaN(st))) warnings.push(`${where(r)}: the step “${r.step}” is not a number`);
        else if (st !== null) p.step = st - 1;
        if (name) byName.set(name, p);
        points.push(p);
      }
      if (r.note.trim() && !p.note) p.note = r.note.trim();
      rowPoint.push(p);
      // its predecessors: From, else the row above
      const fromText = r.from.trim();
      let preds = [];
      if (/^(start|none|-|—|–|inicio|nenhum)$/i.test(fromText)) preds = [];
      else if (fromText) {
        for (const ref of fromText.split(/\s*[,;|]\s*/).filter(Boolean)) {
          const m = /^#(\d+)$/.exec(ref);
          const q = m ? rowPoint[+m[1] - 1] : byName.get(ref);
          if (q) preds.push(q);
          else if (m) errors.push(`${where(r)}: From “${ref}”: there is no point on row ${m[1]} above this one`);
          else if (rows.some(x => x.name.trim() === ref)) errors.push(`${where(r)}: From “${ref}”: “${ref}” comes further down the table; put it above this row`);
          else errors.push(`${where(r)}: From “${ref}” is not a name in the table`);
        }
      } else {
        let k = i - 1;
        while (k >= 0 && !rowPoint[k]) k--;
        if (k >= 0 && rowPoint[k] !== p) preds = [rowPoint[k]];
      }
      const style = STYLE_WORDS[plainWord(r.lineStyle)] || (r.lineStyle.trim() ? null : 'auto');
      if (style === null) warnings.push(`${where(r)}: the line “${r.lineStyle}” is not curve, smooth, dashed or solid: drawn automatically`);
      // a point without a Path takes the pathway of its first predecessor (so a branch that joins back does not
      // colour the main pathway); a line belongs to the row's Path, else to the pathway it comes from
      const first = preds.find(q => q !== p);
      if (first && !p.pathGiven && rowPoint.indexOf(p) === i && !p.path) p.path = first.path || '';
      for (const q of preds) {
        if (q === p) continue;
        if (links.some(l => l.a === q && l.b === p)) continue;
        links.push({ a: q, b: p, style: style || 'auto', path: r.path.trim() || q.path || '' });
      }
    });
    // checks of the shape of the profile (drawn all the same)
    const ins = new Map(points.map(p => [p, []])), outs = new Map(points.map(p => [p, []]));
    for (const l of links) { outs.get(l.a).push(l.b); ins.get(l.b).push(l.a); }
    for (const p of points) {
      const label = p.name ? `“${p.name}”` : `the point on line ${p.line}`;
      if (p.kind === 'ts' && !ins.get(p).length) warnings.push(`${label} is a transition state with nothing before it: drawn as half a curve`);
      if (p.kind === 'ts' && !outs.get(p).length) warnings.push(`${label} is a transition state with nothing after it: drawn as half a curve`);
      if (p.kind === 'ts') for (const q of outs.get(p)) if (q.kind === 'ts') warnings.push(`${label} and ${q.name ? '“' + q.name + '”' : 'the next point'} are two transition states joined directly; a transition state usually sits between two minima`);
      if (points.length > 1 && !ins.get(p).length && !outs.get(p).length) warnings.push(`${label} is not joined to any other point`);
    }
    const cols = columnsOf(points, links, warnings);
    // the point of each line of the table (for showing which point a row is)
    const lines = rows.map((r, i) => ({ line: r.line, point: rowPoint[i] || null }));
    return { points, links, cols, errors, warnings, rows: rows.length, lines };
  }
  const fmtE = e => (Math.round(e * 1e6) / 1e6).toString().replace('-', '−');
  /** Columns along the reaction coordinate: a point sits one column after the furthest of its predecessors (the longest
   *  route from a start), so parallel steps of two pathways line up; Step fixes a point's column. Lines that go round
   *  in a circle are reported, and the line that closes the circle is not used for the columns. */
  function columnsOf(points, links, warnings) {
    const preds = new Map(points.map(p => [p, []]));
    for (const l of links) preds.get(l.b).push(l.a);
    const col = new Map(), state = new Map();
    let circle = false;
    const visit = p => {
      if (col.has(p)) return col.get(p);
      if (state.get(p) === 1) { circle = true; return null; }
      state.set(p, 1);
      let c = 0;
      for (const q of preds.get(p)) { const cq = visit(q); if (cq !== null) c = Math.max(c, cq + 1); }
      if (p.step !== null && p.step !== undefined) c = p.step;
      state.set(p, 2); col.set(p, c);
      return c;
    };
    points.forEach(visit);
    if (circle && warnings) warnings.push('some lines go round in a circle (a point leads back to itself); they are drawn, but the circle is not used to place the points');
    return col;
  }

  /** A profile from a table: {profile, errors, warnings}. The profile is null when there are errors. */
  function fromTable(text, x, y, opts) {
    opts = opts || {};
    const g = graphFromTable(text, opts.input);
    if (g.errors.length) return { profile: null, errors: g.errors, warnings: g.warnings };
    if (!g.points.length) return { profile: null, errors: ['the table has no points: one row per point, its name and its energy'], warnings: g.warnings };
    const prof = create(x, y, opts.settings || {});
    const ids = new Map();
    for (const p of g.points) {
      const q = { id: uid('pt'), x: g.cols.get(p) * STEP(prof), e: p.e, kind: p.kind, name: p.name, note: p.note, path: p.path, color: null, valuePos: null, namePos: null, labels: {} };
      ids.set(p, q.id);
      prof.points.push(q);
    }
    for (const l of g.links) prof.links.push({ id: uid('pl'), a: ids.get(l.a), b: ids.get(l.b), style: l.style, path: l.path });
    return { profile: prof, errors: [], warnings: g.warnings, lineIds: lineIds(g, ids) };
  }

  /** A table again into an existing profile, keeping what was done by hand: points are matched by name (unnamed ones by
   *  their row), keep their places, colours, label moves and the style of their lines unless the table sets one; new
   *  points go in their column (next to the points already there); points the table no longer has are removed.
   *  Returns {errors, warnings}; nothing changes when there are errors. */
  function applyTable(prof, text, opts) {
    opts = opts || {};
    const g = graphFromTable(text, opts.input);
    if (g.errors.length) return { errors: g.errors, warnings: g.warnings };
    if (opts.settings) {
      // a new distance between columns spaces out the points where they are now (moves by hand included)
      const before = STEP(prof);
      Object.assign(prof, opts.settings);
      const k = STEP(prof) / before;
      if (Math.abs(k - 1) > 1e-9) {
        for (const q of prof.points) q.x *= k;
        if (prof.axisBox) { prof.axisBox.x0 *= k; prof.axisBox.x1 *= k; }
      }
    }
    const step = STEP(prof);
    const byName = new Map(prof.points.filter(q => q.name).map(q => [q.name, q]));
    const unnamedOld = prof.points.filter(q => !q.name).sort((a, b) => a.x - b.x);
    const match = new Map(), used = new Set();
    let u = 0;
    for (const p of g.points) {
      const q = p.name ? byName.get(p.name) : unnamedOld[u++];
      if (q && !used.has(q)) { match.set(p, q); used.add(q); }
    }
    // where the columns are now: from the points that keep their places
    const colX = new Map();
    for (const [p, q] of match) { const c = g.cols.get(p); if (!colX.has(c)) colX.set(c, []); colX.get(c).push(q.x); }
    const known = [...colX.keys()].sort((a, b) => a - b).map(c => [c, colX.get(c).reduce((s, v) => s + v, 0) / colX.get(c).length]);
    const xOf = c => {
      if (!known.length) return c * step;
      const exact = known.find(k => k[0] === c);
      if (exact) return exact[1];
      const lo = [...known].reverse().find(k => k[0] < c), hi = known.find(k => k[0] > c);
      if (lo && hi) return lo[1] + (hi[1] - lo[1]) * (c - lo[0]) / (hi[0] - lo[0]);
      return lo ? lo[1] + (c - lo[0]) * step : hi[1] - (hi[0] - c) * step;
    };
    const newPoints = [];
    const ids = new Map();
    for (const p of g.points) {
      let q = match.get(p);
      if (q) Object.assign(q, { e: p.e, kind: p.kind, name: p.name, note: p.note, path: p.path });
      else q = { id: uid('pt'), x: xOf(g.cols.get(p)), e: p.e, kind: p.kind, name: p.name, note: p.note, path: p.path, color: null, valuePos: null, namePos: null, labels: {} };
      ids.set(p, q.id);
      newPoints.push(q);
    }
    const oldLinks = prof.links;
    prof.points = newPoints;
    prof.links = g.links.map(l => {
      const a = ids.get(l.a), b = ids.get(l.b);
      const old = oldLinks.find(o => (o.a === a && o.b === b) || (o.a === b && o.b === a));
      return { id: old ? old.id : uid('pl'), a, b, style: l.style !== 'auto' ? l.style : old ? old.style : 'auto', path: l.path };
    });
    return { errors: [], warnings: g.warnings, lineIds: lineIds(g, ids) };
  }
  /** {line number of the table: id of its point}. */
  function lineIds(g, ids) {
    const out = {};
    for (const x of g.lines) if (x.point && ids.has(x.point)) out[x.line] = ids.get(x.point);
    return out;
  }

  /** The table of a profile (tab-separated, with a header): rows follow the pathways from left to right; From is written
   *  only where a row is not joined to the row above, Path only where the default (the pathway a row comes from) is not
   *  right; Note and Line only when used. Reading the table again (graphFromTable) gives the same points and lines. */
  function tableOf(prof) {
    const ins = new Map(prof.points.map(q => [q.id, []])), outs = new Map(prof.points.map(q => [q.id, []]));
    for (const l of prof.links) {
      const a = pointById(prof, l.a), b = pointById(prof, l.b);
      if (!a || !b) continue;
      // the direction of a line: from left to right (as drawn)
      const [s, t] = b.x >= a.x ? [a, b] : [b, a];
      outs.get(s.id).push({ q: t, l }); ins.get(t.id).push({ q: s, l });
    }
    // a pathway is followed before its branches: the successor on the same pathway first, then from left to right
    for (const [id, v] of outs) { const me = pointById(prof, id); v.sort((m, n) => ((m.q.path || '') !== (me.path || '')) - ((n.q.path || '') !== (me.path || '')) || m.q.x - n.q.x || m.q.e - n.q.e); }
    const insFor = q => ins.get(q.id).slice().sort((m, n) => m.q.x - n.q.x || m.q.e - n.q.e);
    const order = [], seen = new Set();
    const starts = prof.points.filter(q => !ins.get(q.id).length).sort((a, b) => a.x - b.x || a.e - b.e);
    const rest = prof.points.slice().sort((a, b) => a.x - b.x || a.e - b.e);
    // follow each chain as far as it goes before the next branch: rows of one pathway stay together
    const walk = q => {
      let cur = q;
      while (cur && !seen.has(cur.id)) {
        // a point whose predecessors are not all written yet waits (written after the last of them)
        if (ins.get(cur.id).some(m => !seen.has(m.q.id)) && order.length) return;
        seen.add(cur.id); order.push(cur);
        const next = outs.get(cur.id).map(m => m.q).filter(n => !seen.has(n.id));
        cur = next[0];
        for (const n of next.slice(1)) pending.push(n);
      }
    };
    const pending = [];
    for (const s of starts) { walk(s); while (pending.length) walk(pending.shift()); }
    let guard = 0;
    while (order.length < prof.points.length && guard++ < prof.points.length * 4) {
      const ready = rest.filter(q => !seen.has(q.id) && ins.get(q.id).every(m => seen.has(m.q.id)));
      walk(ready[0] || rest.find(q => !seen.has(q.id)));
      while (pending.length) walk(pending.shift());
    }
    // the rows of each point: one row, or more when its lines need different Path or Line cells (a merge of two
    // pathways drawn in different styles, say); a second row of a point repeats only its name
    const styleWord = st => (st && st !== 'auto' ? (st === 'line' ? 'solid' : st) : '');
    const out = [];
    for (const q of order) {
      const ins = insFor(q);
      if (!ins.length) { out.push({ q, first: true, from: out.length ? 'start' : 'above', path: q.path || '', line: '' }); continue; }
      // a line needs a Path cell only when it is not on the pathway of the point it comes from
      const groups = [];
      for (const m of ins) {
        const pathCell = (m.l.path || '') === (m.q.path || '') ? '' : (m.l.path || ''), line = styleWord(m.l.style);
        let gr = groups.find(x => x.path === pathCell && x.line === line);
        if (!gr) groups.push(gr = { path: pathCell, line, srcs: [] });
        gr.srcs.push(m.q);
      }
      // the first row gives the point its pathway: its Path cell, else the pathway of the first point in its From
      let k = groups.findIndex(gr => gr.path === '' && gr.srcs.some(x => (x.path || '') === (q.path || '')));
      if (k >= 0) { const gr = groups[k], j = gr.srcs.findIndex(x => (x.path || '') === (q.path || '')); gr.srcs.unshift(gr.srcs.splice(j, 1)[0]); }
      else k = groups.findIndex(gr => gr.path !== '' && gr.path === (q.path || ''));
      if (k < 0 && !q.name) { out.push({ q, first: true, from: ins.map(m => m.q), path: q.path || '', line: groups[0].line }); continue; }
      if (k < 0) out.push({ q, first: true, from: 'start', path: q.path || '', line: '' });
      else out.push({ q, first: true, from: groups[k].srcs, path: groups[k].path, line: groups[k].line });
      groups.forEach((gr, i) => {
        if (i === k) return;
        // an unnamed point cannot have a second row: its lines go in its first row
        if (q.name) out.push({ q, first: false, from: gr.srcs, path: gr.path, line: gr.line });
        else out[out.length - 1].from = out[out.length - 1].from.concat(gr.srcs);
      });
    }
    const rowNo = new Map();
    out.forEach((r, i) => { if (r.first) rowNo.set(r.q.id, i + 1); });
    const ref = q => (q.name ? q.name : `#${rowNo.get(q.id)}`);
    const used = { path: out.some(r => r.path), note: prof.points.some(q => q.note), line: out.some(r => r.line) };
    const cols = ['name', 'energy', 'type', 'from'].concat(used.path ? ['path'] : [], used.note ? ['note'] : [], used.line ? ['line'] : []);
    const lines = [cols.map(c => COLUMN_TITLES[c]).join('\t')];
    out.forEach((r, i) => {
      const q = r.q, prev = i > 0 ? out[i - 1].q : null;
      const from = r.from === 'start' ? 'start' : r.from === 'above' ? ''
        : r.first && r.from.length === 1 && r.from[0] === prev && prev !== q ? '' : r.from.map(ref).join(', ');
      const cells = r.first ? {
        name: q.name || '', energy: formatValue(q.e, Math.max(prof.decimals || 0, decimalsOf(q.e))).replace('−', '-'),
        type: q.kind === 'ts' ? 'TS' : nameIsTS(q.name) ? 'min' : '', from, path: r.path, note: q.note || '', line: r.line
      } : { name: q.name, energy: '', type: '', from, path: r.path, note: '', line: r.line };
      lines.push(cols.map(c => cells[c]).join('\t'));
    });
    return lines.join('\n');
  }
  const decimalsOf = e => { const s = String(Math.round(e * 1e6) / 1e6); const i = s.indexOf('.'); return i < 0 ? 0 : Math.min(4, s.length - i - 1); };

  // ---------------------------------------------------------------- earlier helpers (kept for scripts and tests)
  /** Rows {name, e, kind} → a profile, each point joined to the one before it. */
  function fromRows(rows, x, y, opts) {
    const prof = create(x, y, opts);
    let prev = null;
    rows.forEach((r, i) => { prev = addPoint(prof, { x: i * STEP(prof), e: r.e, kind: r.kind, name: r.name }, prev && prev.id); });
    return prof;
  }
  /** Lines of a table → {rows: [{name, e, kind}], errors} (the rows only, without their connections). */
  function parseTable(text) {
    const g = graphFromTable(text);
    return { rows: g.points.map(p => ({ name: p.name, e: p.e, kind: p.kind })), errors: g.errors.map(e => e.replace(/ is not a number$/, ' has no energy')) };
  }
  const toTable = tableOf;
  function applyRows(prof, rows) {
    const text = ['Name\tEnergy\tType'].concat(rows.map(r => [r.name, r.e, r.kind === 'ts' ? 'TS' : 'min'].join('\t'))).join('\n');
    return applyTable(prof, text);
  }

  BD.profiles = {
    DEFAULTS, LINK_STYLES, PATH_COLORS, HARTREE, UNIT_LABEL, COLUMNS, COLUMN_TITLES, create, normalize, pos, endOf, linkPath, resolvedStyle,
    sample, distToPolyline, formatValue, labelsOf, layoutAll, axesBox, axisTitle, legendEntries, legendSize, hit, boundsOf, addPoint, removePoint,
    nextStyle, snapE, saveShape, resize, resizeTo, pathsOf, pathColor, colorOfPoint, colorOfLink, readTable, splitLine, readNumber, nameIsTS,
    graphFromTable, fromTable, applyTable, tableOf, headerKey, alignedHeader, alignedCells, parseTable, toTable, fromRows, applyRows, pointById, levelWidth: W, stepOf: STEP
  };
})(typeof window !== 'undefined' ? window : globalThis);
