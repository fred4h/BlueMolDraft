/* BlueMolDraft — the drawing of a document (BD.render): molecules, reaction and curved arrows, text, boxes, TLC plates,
 * stencils and quiz grids, drawn through a BD.draw painter. The screen (an SVG painter in world units) and every
 * exported file (SVG, PDF, EPS through the painters in points; PNG, TIFF, JPEG through the canvas painter) use this
 * one drawing, so a figure looks the same everywhere.
 *
 * What a chemist expects from a structure drawing, done here:
 *   - heteroatom labels carry their hydrogens (OH, NH2, H2N, NH with the H above or below when both sides are taken),
 *     with charges as superscripts after the element and isotopes before it; the element symbol is centred on the atom;
 *   - bonds stop a margin short of the label's box;
 *   - double bonds in rings are drawn with the second line inside the ring and shortened, terminal ones (C=O)
 *     centred, others on the side of their substituents; aromatic bonds as a line and a dashed inner line;
 *   - wedges widen from the stereocentre, hashes grow in length, wavy bonds for unknown stereo;
 *   - abbreviations (Ph, OMe, CO2Me…) read away from their bond (MeO, MeO2C when the bond comes from the right),
 *     with subscript digits.
 * Implicit hydrogens come from OpenChemLib (BD.engine), cached per molecule graph, with BD.el.implicitH as fallback.
 * Dual browser + Node.js module. */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};
  const D = () => BD.draw;

  const CAP = 0.718;          // Helvetica cap height (em)
  const ACCENT = '#2563eb', MAPCOL = '#059669';
  const GENERIC = /^(R|X|Y|Z|G|A|Q|Ar|Het|M|L)\d*['′″]*$/;   // R1, X, Ar: no subscripts
  const REVERSE = {
    OMe: 'MeO', OEt: 'EtO', OPr: 'PrO', OiPr: 'iPrO', OtBu: 'tBuO', OAc: 'AcO', OBn: 'BnO', OBz: 'BzO', OTs: 'TsO', OMs: 'MsO',
    OTf: 'TfO', OPh: 'PhO', OTBS: 'TBSO', OTMS: 'TMSO', OTBDMS: 'TBDMSO', OH: 'HO', SH: 'HS', SMe: 'MeS', NH2: 'H2N', NHMe: 'MeHN',
    NMe2: 'Me2N', NEt2: 'Et2N', NHAc: 'AcHN', NHBoc: 'BocHN', NHCbz: 'CbzHN', NHFmoc: 'FmocHN', NO2: 'O2N', CN: 'NC', CF3: 'F3C',
    CCl3: 'Cl3C', CO2Me: 'MeO2C', CO2Et: 'EtO2C', CO2tBu: 'tBuO2C', CO2H: 'HO2C', COOH: 'HOOC', COOMe: 'MeOOC', COOEt: 'EtOOC',
    CONH2: 'H2NOC', CHO: 'OHC', SO2Me: 'MeO2S', SO3H: 'HO3S', PO3H2: 'H2O3P', 'B(OH)2': '(HO)2B', BPin: 'pinB', N3: 'N3', COCl: 'ClOC'
  };
  const isNum = v => typeof v === 'number' && isFinite(v);

  // ---------------------------------------------------------------- geometry helpers
  /** Part of the segment P→Q inside the box [x1, y1, x2, y2] (Liang–Barsky): [t0, t1] or null. */
  function clipT(px, py, qx, qy, b) {
    let t0 = 0, t1 = 1;
    const dx = qx - px, dy = qy - py;
    const p = [-dx, dx, -dy, dy], q = [px - b[0], b[2] - px, py - b[1], b[3] - py];
    for (let i = 0; i < 4; i++) {
      if (Math.abs(p[i]) < 1e-12) { if (q[i] < 0) return null; continue; }
      const r = q[i] / p[i];
      if (p[i] < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
    }
    return [t0, t1];
  }
  const grow = (b, m) => [b[0] - m, b[1] - m, b[2] + m, b[3] + m];
  /** The segment P→Q shortened where it enters the label boxes of its two ends: [x1, y1, x2, y2] or null. */
  function cutSegment(px, py, qx, qy, boxA, boxB) {
    let s = 0, e = 1;
    if (boxA) { const t = clipT(px, py, qx, qy, boxA); if (t && t[0] <= 1e-9) s = Math.max(s, t[1]); }
    if (boxB) { const t = clipT(px, py, qx, qy, boxB); if (t && t[1] >= 1 - 1e-9) e = Math.min(e, t[0]); }
    if (e - s < 0.02) return null;
    const dx = qx - px, dy = qy - py;
    return [px + dx * s, py + dy * s, px + dx * e, py + dy * e];
  }

  // ---------------------------------------------------------------- implicit hydrogens
  const hCache = new Map();
  function graphKey(mol) {
    let k = '';
    for (const a of mol.atoms) k += a.id + ':' + (a.alias || a.Z) + ':' + (a.charge || 0) + ':' + (a.radical || 0) + ';';
    k += '|';
    for (const b of mol.bonds) k += b.a1 + '-' + b.a2 + ':' + b.order + ';';
    return k;
  }
  /** Map atom id → implicit hydrogens. */
  function hydrogens(mol) {
    const key = graphKey(mol);
    if (hCache.has(key)) return hCache.get(key);
    const map = new Map();
    let ok = false;
    if (BD.engine && BD.engine.getOCL && BD.engine.getOCL() && mol.atoms.length) {
      try {
        const { ocl } = BD.engine.toOCL(mol, { keepAliases: true });
        mol.atoms.forEach((a, i) => map.set(a.id, a.alias ? 0 : ocl.getImplicitHydrogens(i)));
        ok = true;
      } catch (e) { map.clear(); }
    }
    if (!ok) {
      const used = new Map(mol.atoms.map(a => [a.id, 0]));
      for (const b of mol.bonds) { const o = b.order >= 1 ? b.order : b.order === 0.5 ? 0 : 1; used.set(b.a1, used.get(b.a1) + o); used.set(b.a2, used.get(b.a2) + o); }
      for (const a of mol.atoms) map.set(a.id, a.alias || !(a.Z > 0) ? 0 : BD.el.implicitH(a.Z, used.get(a.id), a.charge, a.radical));
    }
    if (hCache.size > 200) hCache.delete(hCache.keys().next().value);
    hCache.set(key, map);
    return map;
  }

  // ---------------------------------------------------------------- labels
  const richEsc = s => String(s).replace(/[\\^_{}]/g, c => '\\' + c);
  /** Digits after a letter or ")" as subscripts (CO2Me → CO_{2}Me), except in generic labels (R1, X2). */
  function aliasRich(text) {
    if (GENERIC.test(text)) return richEsc(text);
    let out = '';
    const s = String(text);
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (/\d/.test(c) && i > 0 && /[A-Za-z)\]]/.test(s[i - 1])) {
        let j = i;
        while (j < s.length && /\d/.test(s[j])) j++;
        out += '_{' + s.slice(i, j) + '}';
        i = j - 1;
      } else out += richEsc(c);
    }
    return out;
  }
  const chargeText = q => (q ? (Math.abs(q) > 1 ? Math.abs(q) : '') + (q > 0 ? '+' : '−') : '');
  /** Where the hydrogens go: 'right', 'left', 'up' or 'down' — the first side, in that order of preference, that no
   *  bond points to (within ±75°); with every side taken, the least crowded one. */
  function hSide(atom, nbrs, z) {
    if (!nbrs.length) return [8, 16, 34, 52, 9, 17, 35, 53].includes(z) ? 'left' : 'right';   // H2O, HCl; NH3, CH4
    const dirs = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] };
    const score = {};
    for (const k in dirs) {
      let m = -2;
      for (const n of nbrs) {
        const dx = n.x - atom.x, dy = n.y - atom.y, l = Math.hypot(dx, dy) || 1;
        m = Math.max(m, (dx * dirs[k][0] + dy * dirs[k][1]) / l);
      }
      score[k] = m;
    }
    for (const k of ['right', 'left']) if (score[k] < 0.26) return k;
    return ['down', 'up', 'right', 'left'].reduce((a, b) => (score[b] < score[a] - 1e-9 ? b : a), 'down');
  }
  /** Direction (unit vector) away from an atom's bonds, for charges and radical dots on bare carbons. */
  function freeDir(atom, nbrs) {
    if (!nbrs.length) return [0.7071, -0.7071];
    let sx = 0, sy = 0;
    for (const n of nbrs) { const dx = n.x - atom.x, dy = n.y - atom.y, l = Math.hypot(dx, dy) || 1; sx += dx / l; sy += dy / l; }
    const l = Math.hypot(sx, sy);
    if (l < 0.2) {   // bonds all round (or straight through): above the atom
      const a = Math.atan2(nbrs[0].y - atom.y, nbrs[0].x - atom.x) + Math.PI / 2;
      const v = [Math.cos(a), Math.sin(a)];
      return v[1] > 0 ? [-v[0], -v[1]] : v;
    }
    return [-sx / l, -sy / l];
  }

  /** Lay out the labels of a molecule: Map atom id → {texts: [{x, y, src, size, color, anchor}], box, kind}. */
  function layoutLabels(mol, S, opts) {
    const fam = S.family || 'sans', size = S.fontSize, W = (src, sz) => D().measure(src, sz || size, fam, false);
    const H = hydrogens(mol);
    const byId = new Map(mol.atoms.map(a => [a.id, a]));
    const nbrs = new Map(mol.atoms.map(a => [a.id, []]));
    for (const b of mol.bonds) {
      const a1 = byId.get(b.a1), a2 = byId.get(b.a2);
      if (a1 && a2) { nbrs.get(a1.id).push(a2); nbrs.get(a2.id).push(a1); }
    }
    const out = new Map();
    const colorOf = a => a.color || (S.colorAtoms && a.Z > 1 && a.Z !== 6 ? BD.el.colorHex2D(a.Z, S.dark) : S.ink);
    for (const a of mol.atoms) {
      const nb = nbrs.get(a.id);
      const base = a.y + CAP * size / 2;   // the baseline that centres capitals on the atom
      const color = colorOf(a);
      if (a.alias) {
        const side = hSide(a, nb, 0);
        const rev = side === 'left' && nb.length;
        const text = rev ? (REVERSE[a.alias] || a.alias) : a.alias;
        const src = aliasRich(text), runs = D().rich(src), w = W(src);
        const first = runs.length ? runs[0].t[0] : '', lastRun = runs[runs.length - 1];
        const fw = first ? D().charW(first, fam, false) * size * runs[0].s / 1000 : 0;
        const lw = lastRun ? D().charW(lastRun.t[lastRun.t.length - 1], fam, false) * size * lastRun.s / 1000 : 0;
        const x0 = rev ? a.x + lw / 2 - w : a.x - fw / 2;
        out.set(a.id, { kind: 'alias', texts: [{ x: x0, y: base, src, size, color: a.color || S.ink }], box: [x0, base - (CAP + 0.04) * size, x0 + w, base + (/_\{/.test(src) ? 0.3 : 0.1) * size] });
        continue;
      }
      const z = a.Z;
      const isC = z === 6;
      const labelled = !isC || a.isotope || nb.length === 0 || (opts && opts.showCarbons);
      const q = a.charge || 0;
      if (!labelled) {
        if (q || a.radical) out.set(a.id, { kind: 'mark', charge: q, radical: a.radical, dir: freeDir(a, nb), color: S.ink });
        continue;
      }
      const sym = z > 0 ? BD.el.symbol(z) : String(a.symbol || '?');
      const symSrc = z > 0 ? sym : aliasRich(sym);
      const h = z > 0 ? (H.get(a.id) || 0) : 0;
      const hSrc = h ? 'H' + (h > 1 ? '_{' + h + '}' : '') : '';
      const iso = a.isotope ? '^{' + a.isotope + '}' : '';
      const chg = q ? '^{' + chargeText(q) + '}' : '';
      const side = h ? hSide(a, nb, z) : 'right';
      const symW = W(symSrc);
      let src, prefix;
      if (side === 'left') { src = hSrc + iso + symSrc + chg; prefix = hSrc + iso; }
      else if (side === 'right') { src = iso + symSrc + hSrc + chg; prefix = iso; }
      else { src = iso + symSrc + chg; prefix = iso; }
      const pw = prefix ? W(prefix) : 0, w = W(src);
      const x0 = a.x - pw - symW / 2;
      const texts = [{ x: x0, y: base, src, size, color }];
      const box = [x0, base - (CAP + 0.06) * size, x0 + w, base + (/_\{/.test(src) ? 0.3 : 0.1) * size];
      if (chg) box[1] = base - (CAP + 0.32) * size;
      if (side === 'up' || side === 'down') {
        const hy = side === 'up' ? base - 1.02 * size : base + 1.02 * size;
        const hw = W(hSrc);
        texts.push({ x: a.x - W('H') / 2, y: hy, src: hSrc, size, color });
        if (side === 'up') box[1] = hy - (CAP + 0.06) * size; else box[3] = hy + (h > 1 ? 0.3 : 0.1) * size;
        box[0] = Math.min(box[0], a.x - W('H') / 2); box[2] = Math.max(box[2], a.x - W('H') / 2 + hw);
      }
      out.set(a.id, { kind: 'element', texts, box, radical: a.radical });
    }
    return out;
  }

  // ---------------------------------------------------------------- rings and double-bond sides
  /** Smallest ring through a bond (atoms in order) or null; rings up to 10 atoms. */
  function ringOf(bond, adj) {
    const start = bond.a2, goal = bond.a1;
    const prev = new Map([[start, null]]);
    let frontier = [start];
    for (let depth = 0; depth < 9 && frontier.length; depth++) {
      const next = [];
      for (const u of frontier) {
        for (const v of adj.get(u) || []) {
          if ((u === start && v === goal) || prev.has(v)) continue;
          prev.set(v, u);
          if (v === goal) {
            const path = [];
            for (let w = v; w !== null; w = prev.get(w)) path.push(w);
            return path;
          }
          next.push(v);
        }
      }
      frontier = next;
    }
    return null;
  }

  // ---------------------------------------------------------------- bonds
  function drawBonds(P, mol, S, labels, ed) {
    const byId = new Map(mol.atoms.map(a => [a.id, a]));
    const adj = new Map(mol.atoms.map(a => [a.id, []]));
    for (const b of mol.bonds) { if (adj.has(b.a1) && adj.has(b.a2)) { adj.get(b.a1).push(b.a2); adj.get(b.a2).push(b.a1); } }
    const boxOf = a => { const l = labels.get(a.id); return l && l.box ? grow(l.box, S.margin) : null; };
    const lw = S.lineWidth, ink = S.ink, sp = S.spacing;
    for (const b of mol.bonds) {
      const a1 = byId.get(b.a1), a2 = byId.get(b.a2);
      if (!a1 || !a2) continue;
      const len = Math.hypot(a2.x - a1.x, a2.y - a1.y);
      if (len < 1e-3) continue;
      const ux = (a2.x - a1.x) / len, uy = (a2.y - a1.y) / len, nx = -uy, ny = ux;
      const B1 = boxOf(a1), B2 = boxOf(a2);
      const color = b.color || ink;
      const st = { stroke: color, width: lw, cap: 'round' };
      if (ed && (ed.selBonds.has(b.id) || b.highlight || (ed.highlightBonds && ed.highlightBonds.has(b.id)))) {
        P.line(a1.x, a1.y, a2.x, a2.y, { stroke: b.highlight || (ed.selBonds.has(b.id) ? '#4f8cff' : '#f59e0b'), width: S.fontSize * 0.55, cap: 'round', opacity: 0.35 });
      }
      const seg = (px, py, qx, qy, style) => { const c = cutSegment(px, py, qx, qy, B1, B2); if (c) P.line(c[0], c[1], c[2], c[3], style || st); return c; };
      let main = cutSegment(a1.x, a1.y, a2.x, a2.y, B1, B2);
      if (!main) {   // two labels close together: a short bond between them rather than none
        main = cutSegment(a1.x, a1.y, a2.x, a2.y, B1 && labels.get(a1.id).box, B2 && labels.get(a2.id).box) ||
          [a1.x + (a2.x - a1.x) * 0.38, a1.y + (a2.y - a1.y) * 0.38, a1.x + (a2.x - a1.x) * 0.62, a1.y + (a2.y - a1.y) * 0.62];
        P.line(main[0], main[1], main[2], main[3], st);
        continue;
      }
      if (b.stereo === 'up' || b.stereo === 'down') {
        const hw = S.wedgeWidth / 2;
        const [x1, y1, x2, y2] = main;
        if (b.stereo === 'up') {
          P.polyline([x1 + nx * lw * 0.3, y1 + ny * lw * 0.3, x2 + nx * hw, y2 + ny * hw, x2 - nx * hw, y2 - ny * hw, x1 - nx * lw * 0.3, y1 - ny * lw * 0.3], { fill: color, stroke: color, width: lw * 0.4 }, true);
        } else {
          const l = Math.hypot(x2 - x1, y2 - y1), n = Math.max(3, Math.round(l / S.hashSpacing));
          for (let k = 1; k <= n; k++) {
            const t = k / n, px = x1 + (x2 - x1) * t, py = y1 + (y2 - y1) * t, w = Math.max(lw * 0.6, hw * t);
            P.line(px + nx * w, py + ny * w, px - nx * w, py - ny * w, { stroke: color, width: lw, cap: 'butt' });
          }
        }
        continue;
      }
      if (b.stereo === 'either') {
        const [x1, y1, x2, y2] = main, l = Math.hypot(x2 - x1, y2 - y1), n = Math.max(3, Math.round(l / (sp * 0.9)));
        const amp = sp * 0.42, cmds = [['M', x1, y1]];
        for (let k = 0; k < n; k++) {
          const t0 = k / n, t1 = (k + 1) / n, s = k % 2 ? -1 : 1;
          const c1x = x1 + (x2 - x1) * (t0 + 0.25 / n) + nx * amp * s * 1.3, c1y = y1 + (y2 - y1) * (t0 + 0.25 / n) + ny * amp * s * 1.3;
          const c2x = x1 + (x2 - x1) * (t1 - 0.25 / n) + nx * amp * s * 1.3, c2y = y1 + (y2 - y1) * (t1 - 0.25 / n) + ny * amp * s * 1.3;
          cmds.push(['C', c1x, c1y, c2x, c2y, x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1]);
        }
        P.path(cmds, { stroke: color, width: lw, fill: 'none', cap: 'round' });
        continue;
      }
      if (b.stereo === 'bold') { P.line(main[0], main[1], main[2], main[3], { stroke: color, width: S.boldWidth, cap: 'butt' }); continue; }
      const order = b.order;
      if (order === 2 || order === 1.5) {
        // where the second line goes: inside a ring, centred at a terminal atom, else beside the substituents
        let side = 0, inRing = false;
        const ring = ringOf(b, adj);
        if (ring && ring.length >= 3) {
          let cx = 0, cy = 0;
          for (const id of ring) { const a = byId.get(id); cx += a.x; cy += a.y; }
          cx /= ring.length; cy /= ring.length;
          side = ((cx - a1.x) * nx + (cy - a1.y) * ny) >= 0 ? 1 : -1;
          inRing = true;
        } else {
          const n1 = adj.get(a1.id).filter(id => id !== a2.id), n2 = adj.get(a2.id).filter(id => id !== a1.id);
          if (n1.length && n2.length) {
            let s = 0;
            for (const id of n1) { const a = byId.get(id); s += Math.sign((a.x - a1.x) * nx + (a.y - a1.y) * ny); }
            for (const id of n2) { const a = byId.get(id); s += Math.sign((a.x - a2.x) * nx + (a.y - a2.y) * ny); }
            side = s > 0 ? 1 : s < 0 ? -1 : 0;
          }
        }
        if (order === 2 && (side === 0 || b.centered)) {
          seg(a1.x + nx * sp / 2, a1.y + ny * sp / 2, a2.x + nx * sp / 2, a2.y + ny * sp / 2);
          seg(a1.x - nx * sp / 2, a1.y - ny * sp / 2, a2.x - nx * sp / 2, a2.y - ny * sp / 2);
          continue;
        }
        if (!side) side = 1;
        P.line(main[0], main[1], main[2], main[3], st);
        const shrink = sp * (inRing ? 0.62 : 0.5);
        const s1 = labels.has(a1.id) && labels.get(a1.id).box ? 0 : shrink, s2 = labels.has(a2.id) && labels.get(a2.id).box ? 0 : shrink;
        const ox = nx * sp * side, oy = ny * sp * side;
        seg(a1.x + ux * s1 + ox, a1.y + uy * s1 + oy, a2.x - ux * s2 + ox, a2.y - uy * s2 + oy,
          order === 1.5 ? { stroke: color, width: lw, dash: [lw * 2.2, lw * 2.2] } : st);
        continue;
      }
      if (order === 3) {
        P.line(main[0], main[1], main[2], main[3], st);
        seg(a1.x + nx * sp, a1.y + ny * sp, a2.x + nx * sp, a2.y + ny * sp);
        seg(a1.x - nx * sp, a1.y - ny * sp, a2.x - nx * sp, a2.y - ny * sp);
        continue;
      }
      if (order === 0.5) { P.line(main[0], main[1], main[2], main[3], { stroke: color, width: lw, dash: [lw * 2.5, lw * 2] }); continue; }
      P.line(main[0], main[1], main[2], main[3], st);
    }
  }

  // ---------------------------------------------------------------- atoms
  function drawAtoms(P, mol, S, labels, ed, opts) {
    const fam = S.family || 'sans';
    for (const a of mol.atoms) {
      if (ed) {
        const issue = ed.issueAtoms.has(a.id);
        if (issue || ed.selAtoms.has(a.id) || a.highlight || ed.highlightAtoms.has(a.id)) {
          const col = issue ? '#ef4444' : a.highlight || (ed.selAtoms.has(a.id) ? '#4f8cff' : '#f59e0b');
          P.circle(a.x, a.y, S.fontSize * 0.52, { fill: col, fillOpacity: 0.22, stroke: col, width: 1.2, opacity: 0.7 });
        }
      }
      const l = labels.get(a.id);
      if (l && l.texts) for (const t of l.texts) P.text(t.x, t.y, t.src, { size: t.size, family: fam, color: t.color });
      if (l && l.kind === 'mark') {
        const r = S.fontSize * 0.42;
        if (l.charge) P.text(a.x + l.dir[0] * r, a.y + l.dir[1] * r + S.fontSize * 0.26, chargeText(l.charge), { size: S.fontSize * 0.72, family: fam, color: l.color, anchor: 'middle' });
        if (l.radical) P.circle(a.x + l.dir[0] * r * (l.charge ? 1.9 : 1), a.y + l.dir[1] * r * (l.charge ? 1.9 : 1), Math.max(S.lineWidth * 1.15, S.fontSize * 0.07), { fill: S.ink });
      } else if (l && l.radical && l.box) {
        P.circle((l.box[0] + l.box[2]) / 2, l.box[1] - S.fontSize * 0.12, Math.max(S.lineWidth * 1.15, S.fontSize * 0.07), { fill: S.ink });
      }
      if (opts.stereo && opts.stereo.atomStereo[a.id]) {
        P.text(a.x + S.fontSize * 0.42, a.y - S.fontSize * 0.42, '(' + opts.stereo.atomStereo[a.id] + ')', { size: S.fontSize * 0.55, family: fam, color: ACCENT, italic: true });
      }
      if (opts.showMapNos && a.mapNo) {
        P.text(a.x - S.fontSize * 0.45, a.y - S.fontSize * 0.4, String(a.mapNo), { size: S.fontSize * 0.5, family: 'mono', color: MAPCOL, anchor: 'end' });
      }
    }
    if (opts.stereo) {
      const byId = new Map(mol.atoms.map(x => [x.id, x]));
      for (const b of mol.bonds) {
        const s = opts.stereo.bondStereo[b.id];
        const a1 = byId.get(b.a1), a2 = byId.get(b.a2);
        if (s && a1 && a2) P.text((a1.x + a2.x) / 2, (a1.y + a2.y) / 2 - S.fontSize * 0.35, '(' + s + ')', { size: S.fontSize * 0.55, family: fam, color: ACCENT, anchor: 'middle', italic: true });
      }
    }
  }

  function drawMolecule(P, mol, S, ed, opts) {
    if (!mol || !mol.atoms || !mol.atoms.length) return;
    const labels = layoutLabels(mol, S, opts);
    const byId = new Map(mol.atoms.map(a => [a.id, a]));
    for (const rf of (mol.ringFills || [])) {
      const pts = [];
      for (const id of rf.atomIds || []) { const a = byId.get(id); if (a) pts.push(a.x, a.y); }
      if (pts.length >= 6) P.polyline(pts, { fill: rf.color || '#4f8cff', fillOpacity: rf.color ? undefined : 0.18 }, true);
    }
    drawBonds(P, mol, S, labels, ed);
    drawAtoms(P, mol, S, labels, ed, opts);
  }

  // ---------------------------------------------------------------- arrows
  function arrowHead(P, hx, hy, ux, uy, S, color, half) {
    const L = 7.2 * S.lineWidth, Wd = 2.7 * S.lineWidth, nx = -uy, ny = ux;
    const bx = hx - ux * L, by = hy - uy * L, notchX = hx - ux * L * 0.78, notchY = hy - uy * L * 0.78;
    const pts = half === 1 ? [hx, hy, bx + nx * Wd, by + ny * Wd, notchX, notchY]
      : half === -1 ? [hx, hy, notchX, notchY, bx - nx * Wd, by - ny * Wd]
        : [hx, hy, bx + nx * Wd, by + ny * Wd, notchX, notchY, bx - nx * Wd, by - ny * Wd];
    P.polyline(pts, { fill: color, stroke: color, width: S.lineWidth * 0.5 }, true);
    return L * 0.7;
  }
  function drawArrow(P, arr, S) {
    const dx = arr.x2 - arr.x1, dy = arr.y2 - arr.y1, len = Math.hypot(dx, dy);
    if (len < 1) return;
    const ux = dx / len, uy = dy / len, nx = -uy, ny = ux, color = arr.color || S.ink, lw = S.lineWidth;
    const st = { stroke: color, width: lw, cap: 'butt' };
    const kind = arr.kind || 'forward';
    if (kind === 'equilibrium') {
      const off = S.spacing * 0.55;
      const back = arrowHead(P, arr.x2 + nx * -off, arr.y2 + ny * -off, ux, uy, S, color, -1);
      P.line(arr.x1 - nx * off, arr.y1 - ny * off, arr.x2 - ux * back - nx * off, arr.y2 - uy * back - ny * off, st);
      const back2 = arrowHead(P, arr.x1 + nx * off, arr.y1 + ny * off, -ux, -uy, S, color, -1);
      P.line(arr.x2 + nx * off, arr.y2 + ny * off, arr.x1 + ux * back2 + nx * off, arr.y1 + uy * back2 + ny * off, st);
    } else if (kind === 'retro') {
      const off = S.spacing * 0.55, L = S.spacing * 1.6;
      P.line(arr.x1 + nx * off, arr.y1 + ny * off, arr.x2 - ux * L * 0.55 + nx * off, arr.y2 - uy * L * 0.55 + ny * off, st);
      P.line(arr.x1 - nx * off, arr.y1 - ny * off, arr.x2 - ux * L * 0.55 - nx * off, arr.y2 - uy * L * 0.55 - ny * off, st);
      P.polyline([arr.x2 - ux * L + nx * L * 0.85, arr.y2 - uy * L + ny * L * 0.85, arr.x2, arr.y2, arr.x2 - ux * L - nx * L * 0.85, arr.y2 - uy * L - ny * L * 0.85], { stroke: color, width: lw, join: 'miter' }, false);
    } else {
      const back = arrowHead(P, arr.x2, arr.y2, ux, uy, S, color, 0);
      let x1 = arr.x1, y1 = arr.y1;
      if (kind === 'resonance') { const b2 = arrowHead(P, arr.x1, arr.y1, -ux, -uy, S, color, 0); x1 += ux * b2; y1 += uy * b2; }
      P.line(x1, y1, arr.x2 - ux * back, arr.y2 - uy * back, st);
      if (kind === 'nogo') {
        const mx = (arr.x1 + arr.x2) / 2, my = (arr.y1 + arr.y2) / 2, r = S.spacing * 1.1;
        P.line(mx - r, my - r, mx + r, my + r, { stroke: color, width: lw * 1.1 });
        P.line(mx + r, my - r, mx - r, my + r, { stroke: color, width: lw * 1.1 });
      }
    }
    const mx = (arr.x1 + arr.x2) / 2, my = (arr.y1 + arr.y2) / 2, cs = S.captionFontSize, fam = S.family || 'sans';
    if (arr.above) richLines(P, mx, my - cs * 0.55, arr.above, cs, fam, S.ink, 'middle', true);
    if (arr.below) richLines(P, mx, my + cs * 1.25, arr.below, cs, fam, S.ink, 'middle', false);
  }
  /** Text with line breaks: above an arrow the last line sits on y, otherwise the first one. */
  function richLines(P, x, y, text, size, fam, color, anchor, upward) {
    const lines = String(text).split(/\n/);
    const step = size * 1.2;
    lines.forEach((ln, i) => {
      const yy = upward ? y - (lines.length - 1 - i) * step : y + i * step;
      P.text(x, yy, ln, { size, family: fam, color, anchor: anchor || 'start' });
    });
  }
  function drawCurved(P, ca, S) {
    const dx = ca.x2 - ca.x1, dy = ca.y2 - ca.y1, len = Math.hypot(dx, dy) || 1;
    const bend = isNum(ca.bend) ? ca.bend : 28;
    const qx = (ca.x1 + ca.x2) / 2 - (dy / len) * bend, qy = (ca.y1 + ca.y2) / 2 + (dx / len) * bend;
    const color = ca.color || S.ink;
    // the head points along the curve's end; the curve stops where the head begins
    let tx = ca.x2 - qx, ty = ca.y2 - qy;
    const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    const back = arrowHead(P, ca.x2, ca.y2, tx, ty, S, color, ca.fishhook ? 1 : 0);
    const ex = ca.x2 - tx * back, ey = ca.y2 - ty * back;
    const c1x = ca.x1 + (2 / 3) * (qx - ca.x1), c1y = ca.y1 + (2 / 3) * (qy - ca.y1);
    const c2x = ex + (2 / 3) * (qx - ex), c2y = ey + (2 / 3) * (qy - ey);
    P.path([['M', ca.x1, ca.y1], ['C', c1x, c1y, c2x, c2y, ex, ey]], { stroke: color, width: S.lineWidth, fill: 'none', cap: 'round' });
  }

  // ---------------------------------------------------------------- annotations
  /** Absolute SVG path data (M L H V C Q Z, as the stencils use) to painter commands. */
  function pathCmds(d, ox, oy, k) {
    const cmds = [], tok = String(d).match(/[MLHVCQZmlhvcqz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || [];
    let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0;
    const num = () => parseFloat(tok[i++]);
    const X = v => ox + v * k, Y = v => oy + v * k;
    while (i < tok.length) {
      if (/[A-Za-z]/.test(tok[i])) cmd = tok[i++];
      const c = cmd.toUpperCase(), rel = cmd !== c;
      if (c === 'Z') { cmds.push(['Z']); x = sx; y = sy; continue; }
      if (c === 'M' || c === 'L') { let nx2 = num(), ny2 = num(); if (rel) { nx2 += x; ny2 += y; } x = nx2; y = ny2; if (c === 'M') { sx = x; sy = y; } cmds.push([c, X(x), Y(y)]); if (c === 'M') cmd = rel ? 'l' : 'L'; }
      else if (c === 'H') { let v = num(); if (rel) v += x; x = v; cmds.push(['L', X(x), Y(y)]); }
      else if (c === 'V') { let v = num(); if (rel) v += y; y = v; cmds.push(['L', X(x), Y(y)]); }
      else if (c === 'C') { const p = [num(), num(), num(), num(), num(), num()]; if (rel) for (let j = 0; j < 6; j += 2) { p[j] += x; p[j + 1] += y; } cmds.push(['C', X(p[0]), Y(p[1]), X(p[2]), Y(p[3]), X(p[4]), Y(p[5])]); x = p[4]; y = p[5]; }
      else if (c === 'Q') {
        const p = [num(), num(), num(), num()]; if (rel) { p[0] += x; p[1] += y; p[2] += x; p[3] += y; }
        cmds.push(['C', X(x + (2 / 3) * (p[0] - x)), Y(y + (2 / 3) * (p[1] - y)), X(p[2] + (2 / 3) * (p[0] - p[2])), Y(p[3] + (2 / 3) * (p[1] - p[3])), X(p[2]), Y(p[3])]);
        x = p[2]; y = p[3];
      } else i++;
    }
    return cmds;
  }
  function roundRect(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    const k = 0.5523 * r;
    return [['M', x + r, y], ['L', x + w - r, y], ['C', x + w - r + k, y, x + w, y + r - k, x + w, y + r], ['L', x + w, y + h - r],
      ['C', x + w, y + h - r + k, x + w - r + k, y + h, x + w - r, y + h], ['L', x + r, y + h], ['C', x + r - k, y + h, x, y + h - r + k, x, y + h - r],
      ['L', x, y + r], ['C', x, y + r - k, x + r - k, y, x + r, y], ['Z']];
  }
  /** Spot positions of a TLC plate (also used for clicking on them). */
  function tlcSpots(ann) {
    const baseY = ann.y + ann.height - 22, frontY = ann.y + 18, laneW = (ann.width - 20) / Math.max(1, ann.lanes || 1);
    return (ann.spots || []).map(sp => ({ spot: sp, x: ann.x + 10 + (sp.lane + 0.5) * laneW, y: baseY - sp.rf * (baseY - frontY), ry: 5.5 + (sp.smear || 0) * 32 }));
  }
  function drawAnnotationsBehind(P, doc, S) {
    const fam = S.family || 'sans';
    for (const ann of (doc.annotations || [])) {
      if (ann.kind === 'quiz-grid') {
        if (ann.prompt) P.text(ann.x, ann.y - 12, ann.prompt, { size: S.captionFontSize, family: fam, color: S.ink, bold: true });
        for (let r = 0; r < ann.rows; r++) for (let c = 0; c < ann.cols; c++) {
          const x = ann.x + c * ann.cellW, y = ann.y + r * ann.cellH;
          P.path(roundRect(x, y, ann.cellW, ann.cellH, 6), { stroke: S.ink, width: 1.2, opacity: 0.35, fill: 'none' });
          P.text(x + 10, y + 20, ((ann.labels && ann.labels[r * ann.cols + c]) || String(r * ann.cols + c + 1)) + ')', { size: 13, family: fam, color: ACCENT, bold: true });
        }
      } else if (ann.kind === 'box') {
        P.path(roundRect(ann.x, ann.y, ann.w, ann.h, 6), { stroke: ann.stroke || S.ink, width: S.lineWidth, dash: ann.dashed ? [S.lineWidth * 3, S.lineWidth * 2.4] : null, fill: ann.fill || 'none' });
      } else if (ann.kind === 'tlc') {
        P.path(roundRect(ann.x, ann.y, ann.width, ann.height, 4), { fill: S.dark ? '#111c2d' : '#f8fafc', stroke: S.ink, width: S.lineWidth });
        const baseY = ann.y + ann.height - 22, frontY = ann.y + 18;
        P.line(ann.x + 8, baseY, ann.x + ann.width - 8, baseY, { stroke: S.ink, width: 1, dash: [3, 3] });
        P.line(ann.x + 8, frontY, ann.x + ann.width - 8, frontY, { stroke: S.ink, width: 1, dash: [4, 3] });
        for (const s of tlcSpots(ann)) {
          const k = 0.5523, rx = 6, ry = s.ry;
          P.path([['M', s.x + rx, s.y], ['C', s.x + rx, s.y + ry * k, s.x + rx * k, s.y + ry, s.x, s.y + ry], ['C', s.x - rx * k, s.y + ry, s.x - rx, s.y + ry * k, s.x - rx, s.y],
            ['C', s.x - rx, s.y - ry * k, s.x - rx * k, s.y - ry, s.x, s.y - ry], ['C', s.x + rx * k, s.y - ry, s.x + rx, s.y - ry * k, s.x + rx, s.y], ['Z']],
          { fill: s.spot.color || ACCENT, fillOpacity: 0.85, stroke: S.ink, width: 0.8 });
          if (s.spot.label) P.text(s.x, baseY + 13, s.spot.label, { size: 10, family: fam, color: S.ink, anchor: 'middle' });
        }
        if (ann.eluent) P.text(ann.x + ann.width / 2, ann.y + ann.height + 14, ann.eluent, { size: 10.5, family: fam, color: S.ink, anchor: 'middle' });
      } else if (ann.kind === 'stencil') {
        const st = BD.templates && BD.templates.STENCILS[ann.stencilId];
        if (!st) continue;
        for (const d of st.paths) P.path(pathCmds(d, ann.x, ann.y, ann.scale || 1), { stroke: ann.color || S.ink, width: 1.8 * (ann.scale || 1), fill: 'none', cap: 'round' });
      }
    }
  }
  function drawTexts(P, doc, S) {
    for (const ann of (doc.annotations || [])) {
      if (ann.kind !== 'text') continue;
      richLines(P, ann.x, ann.y, ann.text || '', ann.size || S.captionFontSize, S.family || 'sans', ann.color || S.ink, 'start', false);
    }
  }

  // ---------------------------------------------------------------- energy profiles
  /** An energy profile (BD.profiles): axes, levels, the curves and lines between them, values and names. ed.profile
   *  ({id, pointId, handles}) marks the profile being drawn on the screen. */
  function drawProfile(P, prof, S, ed) {
    const PR = BD.profiles, fam = S.family || 'sans', fs = S.captionFontSize, ink = prof.color || S.ink, lw = S.lineWidth;
    if (prof.axes !== false) {
      const B = PR.axesBox(prof, S), st = { stroke: ink, width: lw, cap: 'butt' };
      const up = arrowHead(P, B.x0, B.y0, 0, -1, S, ink, 0), right = arrowHead(P, B.x1, B.y1, 1, 0, S, ink, 0);
      P.line(B.x0, B.y1 + lw / 2, B.x0, B.y0 + up, st);
      P.line(B.x0 - lw / 2, B.y1, B.x1 - right, B.y1, st);
      const title = PR.axisTitle(prof);
      if (title) P.text(B.x0 + fs * 0.5, B.y0 + fs * 0.85, title, { size: fs, family: fam, color: ink, anchor: 'start' });
      if (prof.xLabel) P.text((B.x0 + B.x1) / 2, B.y1 + fs * 1.35, prof.xLabel, { size: fs, family: fam, color: ink, anchor: 'middle' });
      // the legend: one entry per named pathway, at the top right inside the axes
      const lg = PR.legendEntries(prof);
      if (lg.length) {
        const size = PR.legendSize(prof, S), x0 = B.x1 - size.w - fs * 0.6;
        lg.forEach((e, i) => {
          const y = B.y0 + fs * 0.9 + i * fs * 1.25, c = e.color || ink;
          P.line(x0, y - fs * 0.3, x0 + fs * 1.4, y - fs * 0.3, { stroke: c, width: lw * 1.2, cap: 'butt' });
          P.text(x0 + fs * 1.8, y, e.name, { size: fs, family: fam, color: c, anchor: 'start' });
        });
      }
    }
    for (const link of prof.links) {
      const lp = PR.linkPath(prof, link);
      if (!lp) continue;
      P.path(lp.cmds, { stroke: PR.colorOfLink(prof, link) || ink, width: lw, fill: 'none', cap: 'butt', join: 'round', dash: lp.style === 'dashed' ? [lw * 3.2, lw * 2.4] : null });
    }
    const w = PR.levelWidth(prof), L = PR.layoutAll(prof, S);
    for (const q of prof.points) {
      const at = PR.pos(prof, q), c = PR.colorOfPoint(prof, q) || ink;
      if (q.kind === 'min') P.line(at.x - w / 2, at.y, at.x + w / 2, at.y, { stroke: c, width: lw, cap: 'butt' });
      for (const l of L.get(q.id) || []) l.lines.forEach((ln, i) => P.text(l.x, l.ys[i], ln, { size: fs, family: fam, color: c, anchor: 'middle', bold: l.bold }));
    }
    if (ed && ed.profile && ed.profile.id === prof.id) {
      const cur = ed.profile.pointId && PR.pointById(prof, ed.profile.pointId);
      if (cur) { const at = PR.pos(prof, cur); P.circle(at.x, at.y, lw * 4.5, { stroke: ACCENT, width: lw * 1.2, fill: 'none' }); }
      if (ed.profile.handles) {
        const B = PR.axesBox(prof, S), r = lw * 2.6;
        if (prof.axes !== false) for (const [hx, hy] of [[B.x0, B.y0], [B.x1, B.y1], [B.x0, B.y1]]) P.rect(hx - r, hy - r, 2 * r, 2 * r, { fill: '#ffffff', stroke: ACCENT, width: lw });
        // the resize handle (top right): filled, with a diagonal
        P.rect(B.x1 - r, B.y0 - r, 2 * r, 2 * r, { fill: ACCENT, stroke: ACCENT, width: lw });
        P.line(B.x1 - r * 0.6, B.y0 + r * 0.6, B.x1 + r * 0.6, B.y0 - r * 0.6, { stroke: '#ffffff', width: lw * 0.8 });
      }
    }
  }

  // ---------------------------------------------------------------- the document
  /** Draw a whole document with painter P in world units. opts: stereo ({atomStereo, bondStereo}) to label R/S and
   *  E/Z, showMapNos, showCarbons, editor ({selAtoms, selBonds, highlightAtoms, issues}) for the screen only. */
  function drawDocument(P, doc, opts) {
    opts = opts || {};
    const S = BD.styles.get(doc.styleId);
    const ed = opts.editor ? {
      selAtoms: opts.editor.selAtoms || new Set(), selBonds: opts.editor.selBonds || new Set(),
      highlightAtoms: opts.editor.highlightAtoms || new Set(), highlightBonds: opts.editor.highlightBonds || new Set(),
      issueAtoms: new Set((opts.editor.issues || []).filter(i => i.atomId && i.severity === 'error').map(i => i.atomId)),
      profile: opts.editor.profile || null, shape: opts.editor.shape || null
    } : null;
    drawAnnotationsBehind(P, doc, S);
    if (BD.profiles) for (const prof of (doc.profiles || [])) drawProfile(P, prof, S, ed);
    if (BD.shapes) for (const sh of (doc.shapes || [])) BD.shapes.draw(P, sh, S, { arrowHead: (hx, hy, ux, uy, color, half) => arrowHead(P, hx, hy, ux, uy, S, color, half), editing: ed && ed.shape });
    for (const arr of (doc.arrows || [])) drawArrow(P, arr, S);
    for (const mol of (doc.molecules || [])) drawMolecule(P, mol, S, ed, opts);
    for (const ca of (doc.curvedArrows || [])) drawCurved(P, ca, S);
    drawTexts(P, doc, S);
  }

  /** Bounds of everything drawn, in world units: {minX, minY, maxX, maxY} (null for an empty document). */
  function bounds(doc, opts) {
    const S = BD.styles.get(doc.styleId), fam = S.family || 'sans';
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (x, y) => { if (!isNum(x) || !isNum(y)) return; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; };
    const addText = (x, y, text, size, anchor, upward) => {
      const lines = String(text || '').split(/\n/);
      lines.forEach((ln, i) => {
        const w = D().measure(ln, size, fam, false), yy = upward ? y - (lines.length - 1 - i) * size * 1.2 : y + i * size * 1.2;
        const xs = anchor === 'middle' ? x - w / 2 : x;
        add(xs, yy - size * 0.8); add(xs + w, yy + size * 0.25);
      });
    };
    for (const m of (doc.molecules || [])) {
      if (!m.atoms || !m.atoms.length) continue;
      const labels = layoutLabels(m, S, opts);
      for (const a of m.atoms) {
        add(a.x, a.y);
        const l = labels.get(a.id);
        if (l && l.box) { add(l.box[0], l.box[1]); add(l.box[2], l.box[3]); }
        if (opts && opts.stereo && opts.stereo.atomStereo[a.id]) add(a.x + S.fontSize * 1.6, a.y - S.fontSize * 0.9);
      }
      const half = S.wedgeWidth / 2 + S.spacing;
      for (const a of m.atoms) { add(a.x - half * 0.2, a.y - half * 0.2); add(a.x + half * 0.2, a.y + half * 0.2); }
    }
    for (const arr of (doc.arrows || [])) {
      add(arr.x1, arr.y1); add(arr.x2, arr.y2);
      const pad = 3 * S.lineWidth; add(arr.x2 + pad, arr.y2 + pad); add(arr.x2 - pad, arr.y2 - pad);
      const mx = (arr.x1 + arr.x2) / 2, my = (arr.y1 + arr.y2) / 2;
      if (arr.above) addText(mx, my - S.captionFontSize * 0.55, arr.above, S.captionFontSize, 'middle', true);
      if (arr.below) addText(mx, my + S.captionFontSize * 1.25, arr.below, S.captionFontSize, 'middle', false);
    }
    for (const ca of (doc.curvedArrows || [])) {
      const dx = ca.x2 - ca.x1, dy = ca.y2 - ca.y1, len = Math.hypot(dx, dy) || 1, bend = isNum(ca.bend) ? ca.bend : 28;
      add(ca.x1, ca.y1); add(ca.x2, ca.y2);
      add((ca.x1 + ca.x2) / 2 - (dy / len) * bend * 0.6, (ca.y1 + ca.y2) / 2 + (dx / len) * bend * 0.6);
    }
    if (BD.profiles) for (const prof of (doc.profiles || [])) for (const [x, y] of BD.profiles.boundsOf(prof, S)) add(x, y);
    if (BD.shapes) for (const sh of (doc.shapes || [])) for (const [x, y] of BD.shapes.boundsOf(sh, S)) add(x, y);
    for (const ann of (doc.annotations || [])) {
      if (ann.kind === 'text') addText(ann.x, ann.y, ann.text, ann.size || S.captionFontSize, 'start', false);
      else if (ann.kind === 'box') { add(ann.x, ann.y); add(ann.x + ann.w, ann.y + ann.h); }
      else if (ann.kind === 'tlc') { add(ann.x, ann.y); add(ann.x + ann.width, ann.y + ann.height + (ann.eluent ? 20 : 4)); }
      else if (ann.kind === 'quiz-grid') { add(ann.x, ann.y - (ann.prompt ? 26 : 0)); add(ann.x + ann.cols * ann.cellW, ann.y + ann.rows * ann.cellH); }
      else if (ann.kind === 'stencil') { const st = BD.templates && BD.templates.STENCILS[ann.stencilId]; const k = ann.scale || 1; add(ann.x, ann.y); if (st) add(ann.x + st.w * k, ann.y + st.h * k); }
      else add(ann.x, ann.y);
    }
    return x0 <= x1 ? { minX: x0, minY: y0, maxX: x1, maxY: y1 } : null;
  }

  // ---------------------------------------------------------------- figures
  /** A painter that takes world units and draws in the units of P: (x + tx) · k. */
  function scaled(P, k, tx, ty) {
    const X = x => (x + tx) * k, Y = y => (y + ty) * k;
    const st = s => {
      if (!s) return s;
      const o = Object.assign({}, s);
      if (isNum(o.width)) o.width *= k;
      if (o.dash) o.dash = o.dash.map(v => v * k);
      return o;
    };
    return {
      kind: P.kind,
      rect: (x, y, w, h, s) => P.rect(X(x), Y(y), w * k, h * k, st(s)),
      line: (x1, y1, x2, y2, s) => P.line(X(x1), Y(y1), X(x2), Y(y2), st(s)),
      polyline: (pts, s, closed) => P.polyline(pts.map((v, i) => (i % 2 ? Y(v) : X(v))), st(s), closed),
      path: (cmds, s) => P.path(cmds.map(c => (c[0] === 'Z' ? c : [c[0]].concat(c.slice(1).map((v, i) => (i % 2 ? Y(v) : X(v)))))), st(s)),
      circle: (cx, cy, r, s) => P.circle(X(cx), Y(cy), r * k, st(s)),
      text: (x, y, src, s) => P.text(X(x), Y(y), src, Object.assign({}, s, { size: (s.size || 10) * k }))
    };
  }
  /** Size and placement of an exported figure: bond lengths follow the style (ACS: 14.4 pt), margin in points. */
  function figure(doc, opts) {
    opts = opts || {};
    const S = BD.styles.get(doc.styleId);
    const b = bounds(doc, opts) || { minX: -60, minY: -40, maxX: 60, maxY: 40 };
    const k = S.ptPerUnit, m = isNum(opts.margin) ? opts.margin : 6;
    return { S, k, w: (b.maxX - b.minX) * k + 2 * m, h: (b.maxY - b.minY) * k + 2 * m, tx: -b.minX + m / k, ty: -b.minY + m / k };
  }
  function paint(P, doc, f, opts) {
    if (!opts.transparent) P.rect(0, 0, f.w, f.h, { fill: f.S.canvasBg });
    drawDocument(scaled(P, f.k, f.tx, f.ty), doc, opts);
  }
  /** SVG of the document (sizes in points), as a string. opts: transparent, margin (pt), stereo, showMapNos. */
  function exportSVG(doc, opts) {
    opts = opts || {};
    const f = figure(doc, opts), P = D().svgPainter(f.w, f.h);
    paint(P, doc, f, opts);
    return P.done(doc.title || 'BlueMolDraft drawing');
  }
  /** Vector PDF (one page the size of the drawing) as bytes. */
  function exportPDF(doc, opts) {
    opts = opts || {};
    const f = figure(doc, opts), P = D().pdfPainter(f.w, f.h);
    paint(P, doc, f, opts);
    return P.done(doc.title || 'BlueMolDraft drawing');
  }
  /** Encapsulated PostScript (no transparency) as a string. */
  function exportEPS(doc, opts) {
    opts = Object.assign({}, opts, { transparent: false });
    const f = figure(doc, opts), P = D().epsPainter(f.w, f.h);
    paint(P, doc, f, opts);
    return P.done(doc.title || 'BlueMolDraft drawing');
  }
  /** Pixels of the document at dpi (default 300) through a canvas: {width, height, data (RGBA)}. Browser only. */
  function rasterize(doc, opts) {
    opts = opts || {};
    if (typeof document === 'undefined') throw new Error('Pictures need the app or a browser; the command line writes SVG, PDF and EPS.');
    const f = figure(doc, opts), dpi = opts.dpi || 300, s = dpi / 72;
    const W = Math.max(1, Math.round(f.w * s)), H = Math.max(1, Math.round(f.h * s));
    if (W * H > 16384 * 16384 / 2) throw new Error('The picture would be too large: lower the resolution.');
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    paint(D().canvasPainter(ctx, s), doc, f, opts);
    const img = ctx.getImageData(0, 0, W, H);
    return { width: W, height: H, data: new Uint8Array(img.data.buffer.slice(0)) };
  }
  /** The screen: SVG markup in world units (the editor wraps it in its pan and zoom transform). */
  function screenMarkup(doc, opts) {
    const P = D().svgPainter(0, 0);
    drawDocument(P, doc, opts);
    return P.body();
  }

  BD.render = { drawDocument, bounds, figure, exportSVG, exportPDF, exportEPS, rasterize, screenMarkup, layoutLabels, hydrogens, tlcSpots, aliasRich, REVERSE, cutSegment, ringOf };
})(typeof window !== 'undefined' ? window : globalThis);
