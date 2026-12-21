/* BlueMolDraft — the drawing canvas (BD.canvas2d.mountEditor): tools, mouse and keyboard on the <svg> of the page.
 * The drawing itself is BD.render's (the same as in exported files); this module edits the document:
 *   bonds (single, double, triple, wedge, hash, wavy; clicking a bond cycles its order), chains, rings (on empty
 *   space, sprouted from an atom or fused on a bond), elements (the quick bar or a key over an atom: C N O S P F
 *   L(Cl) B(Br) I H), charges, reaction and curved arrows, text, boxes, TLC plates, quiz grids, stencils, the mass
 *   fragmentation cutter; selection (click, Shift-click, box), moving molecules, the selection or one atom (Shift),
 *   deleting, copy and paste inside BlueMolDraft, pan (middle button, Alt-drag, the hand tool) and zoom (wheel, at the
 *   pointer). A bond drawn onto an atom of another molecule joins the two molecules.
 * Every change goes through api.pushSnapshot() (undo) and api.onDocChanged(). */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function svgEl(tag, attrs, text) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v !== undefined && v !== null) el.setAttribute(k, String(v));
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }
  function distPtSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy;
    if (len2 < 1e-6) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }
  const newAtom = (x, y, sym) => {
    const z = BD.el.toZ(sym || 'C');
    return { id: BD.engine.uid('a'), Z: z > 0 ? z : 6, symbol: z > 0 ? BD.el.symbol(z) : 'C', alias: null, x: +x.toFixed(2), y: +y.toFixed(2), z: 0, charge: 0, isotope: 0, radical: 0, explicitH: null, mapNo: 0, color: null, highlight: null };
  };
  const newBond = (a1, a2, order, stereo) => ({ id: BD.engine.uid('b'), a1, a2, order: order || 1, stereo: stereo || 'none', color: null, highlight: null });

  function mountEditor(svg, api) {
    let tool = 'bond', element = 'C', bondOrder = 1, bondStereo = 'none', ringSize = 6, ringAromatic = true;
    let arrowKind = 'forward', stencilId = 'flask-rb';
    let panX = 0, panY = 0, zoom = 1;
    let hover = { atom: null, bond: null };
    let drag = null;
    let clipboard = null;
    let lastClick = { t: 0, changed: false };
    let lastDown = { t: 0, x: 0, y: 0 };   // pointer events carry no click count: double-clicks are timed here
    let curProfile = null, curPoint = null;  // the energy profile being drawn and the point new points join
    let penShape = null, editShape = null;   // the curve being drawn with the pen, the curve whose points are shown

    const doc = () => api.getDoc();
    const style = () => BD.styles.get(doc().styleId);
    function screenToWorld(cx, cy) {
      const r = svg.getBoundingClientRect();
      return { x: (cx - r.left - r.width / 2 - panX) / zoom, y: (cy - r.top - r.height / 2 - panY) / zoom };
    }
    function hitTest(wx, wy, opts) {
      let atomHit = null, bondHit = null, bestA = 15 / zoom, bestB = 9 / zoom;
      for (const mol of (doc().molecules || [])) {
        if (opts && opts.skipMol === mol) continue;
        const byId = new Map(mol.atoms.map(a => [a.id, a]));
        for (const a of mol.atoms) {
          if (opts && opts.skipAtom === a) continue;
          const d = Math.hypot(wx - a.x, wy - a.y);
          if (d < bestA) { bestA = d; atomHit = { mol, atom: a }; }
        }
        for (const b of mol.bonds) {
          const a1 = byId.get(b.a1), a2 = byId.get(b.a2);
          if (!a1 || !a2) continue;
          const d = distPtSeg(wx, wy, a1.x, a1.y, a2.x, a2.y);
          if (d < bestB) { bestB = d; bondHit = { mol, bond: b }; }
        }
      }
      return { atomHit, bondHit };
    }
    /** Arrows, curved arrows and annotations under a point (for selecting, erasing, editing). */
    function objectAt(wx, wy) {
      const d = doc(), tol = 10 / zoom;
      for (const arr of (d.arrows || [])) if (distPtSeg(wx, wy, arr.x1, arr.y1, arr.x2, arr.y2) < tol) return { kind: 'arrow', obj: arr, list: 'arrows' };
      for (const ca of (d.curvedArrows || [])) if (distPtSeg(wx, wy, ca.x1, ca.y1, ca.x2, ca.y2) < tol * 2.5) return { kind: 'curved', obj: ca, list: 'curvedArrows' };
      const S = style();
      for (const sh of (d.shapes || [])) { const h = BD.shapes.hit(sh, wx, wy, tol * 0.6, editShape === sh.id); if (h) return { kind: 'shape', obj: sh, list: 'shapes', part: h }; }
      for (const prof of (d.profiles || [])) {
        // the profile being drawn on with the profile tool shows its handles (axes, resize)
        const h = BD.profiles.hit(prof, wx, wy, S, tol * 0.6, { handles: tool === 'profile' && prof.id === curProfile });
        if (h) return { kind: 'profile', obj: prof, list: 'profiles', part: h };
      }
      for (const ann of (d.annotations || [])) {
        if (ann.kind === 'text') {
          const w = BD.draw.measure(String(ann.text || '').split('\n')[0], ann.size || S.captionFontSize, S.family || 'sans', false);
          const n = String(ann.text || '').split('\n').length, sz = ann.size || S.captionFontSize;
          if (wx >= ann.x - tol && wx <= ann.x + w + tol && wy >= ann.y - sz && wy <= ann.y + (n - 1) * sz * 1.2 + sz * 0.3) return { kind: 'text', obj: ann, list: 'annotations' };
        } else {
          const w = ann.w || ann.width || (ann.cols ? ann.cols * ann.cellW : 60), h = ann.h || ann.height || (ann.rows ? ann.rows * ann.cellH : 70);
          if (wx >= ann.x && wx <= ann.x + w && wy >= ann.y && wy <= ann.y + h) return { kind: ann.kind, obj: ann, list: 'annotations' };
        }
      }
      return null;
    }
    function tlcSpotAt(wx, wy) {
      for (const ann of (doc().annotations || [])) {
        if (ann.kind !== 'tlc') continue;
        for (const s of BD.render.tlcSpots(ann)) if (Math.abs(wx - s.x) < 8 && Math.abs(wy - s.y) < s.ry + 3) return { tlc: ann, spot: s.spot };
      }
      return null;
    }
    function snapAngle(x1, y1, x2, y2, len) {
      const dist = Math.hypot(x2 - x1, y2 - y1);
      if (dist < 10) return { x: x1 + len, y: y1 };
      const ang = Math.round(Math.atan2(y2 - y1, x2 - x1) / (Math.PI / 12)) * (Math.PI / 12);
      return { x: +(x1 + Math.cos(ang) * (len || dist)).toFixed(2), y: +(y1 + Math.sin(ang) * (len || dist)).toFixed(2) };
    }
    function neighbours(mol, atom) {
      const byId = new Map(mol.atoms.map(a => [a.id, a])), out = [];
      for (const b of mol.bonds) {
        if (b.a1 === atom.id && byId.has(b.a2)) out.push(byId.get(b.a2));
        else if (b.a2 === atom.id && byId.has(b.a1)) out.push(byId.get(b.a1));
      }
      return out;
    }
    /** The direction for a new bond from an atom: 120° from a single neighbour (zig-zag), away from several. */
    function sproutAngle(mol, atom) {
      const nb = neighbours(mol, atom);
      if (!nb.length) return -Math.PI / 6;
      if (nb.length === 1) {
        const inc = Math.atan2(nb[0].y - atom.y, nb[0].x - atom.x);
        const cand = [inc + 2 * Math.PI / 3, inc - 2 * Math.PI / 3];
        const nn = neighbours(mol, nb[0]).filter(a => a !== atom);
        let pick;
        if (nn.length) {
          // continue a zig-zag: the new bond parallel to the bond before the previous one
          const vx = nb[0].x - nn[0].x, vy = nb[0].y - nn[0].y;
          pick = cand.reduce((b0, c) => (Math.cos(c) * vx + Math.sin(c) * vy > Math.cos(b0) * vx + Math.sin(b0) * vy ? c : b0));
        } else {
          // the second bond of a chain: the more horizontal way, rightwards when it is a tie
          pick = cand.reduce((b0, c) => { const d = Math.abs(Math.cos(c)) - Math.abs(Math.cos(b0)); return d > 1e-6 || (Math.abs(d) <= 1e-6 && Math.cos(c) > Math.cos(b0)) ? c : b0; });
        }
        return pick;
      }
      let sx = 0, sy = 0;
      for (const n of nb) { const d = Math.hypot(n.x - atom.x, n.y - atom.y) || 1; sx += (n.x - atom.x) / d; sy += (n.y - atom.y) / d; }
      if (Math.hypot(sx, sy) < 1e-3) return Math.atan2(nb[0].y - atom.y, nb[0].x - atom.x) + Math.PI / 2;
      return Math.atan2(-sy, -sx);
    }
    /** Move every atom and bond of molecule `from` into `to` (a bond joined them). */
    function mergeInto(to, from) {
      if (to === from) return;
      to.atoms.push(...from.atoms);
      to.bonds.push(...from.bonds);
      to.title = '';
      const d = doc();
      d.molecules = d.molecules.filter(m => m !== from);
    }
    function placeRing(cx, cy, n, aromatic, hits) {
      const bl = style().bondLength, rad = bl / (2 * Math.sin(Math.PI / n));
      const arom = aromatic && n === 6;
      if (hits && hits.atomHit) {
        const { mol, atom } = hits.atomHit;
        const dir = sproutAngle(mol, atom);
        const rcx = atom.x + Math.cos(dir) * rad, rcy = atom.y + Math.sin(dir) * rad;
        const start = Math.atan2(atom.y - rcy, atom.x - rcx);
        const ids = [atom.id];
        for (let k = 1; k < n; k++) { const a = newAtom(rcx + Math.cos(start + k * 2 * Math.PI / n) * rad, rcy + Math.sin(start + k * 2 * Math.PI / n) * rad); mol.atoms.push(a); ids.push(a.id); }
        // aromatic rings sprouted from an atom: the anchor's ring bonds stay single when the anchor already has a double bond
        const hasDouble = mol.bonds.some(b => (b.a1 === atom.id || b.a2 === atom.id) && b.order >= 2);
        for (let k = 0; k < n; k++) mol.bonds.push(newBond(ids[k], ids[(k + 1) % n], arom && (k % 2 === (hasDouble ? 1 : 0)) ? 2 : 1));
        return mol;
      }
      if (hits && hits.bondHit) {
        const { mol, bond } = hits.bondHit;
        const a1 = mol.atoms.find(a => a.id === bond.a1), a2 = mol.atoms.find(a => a.id === bond.a2);
        const mx = (a1.x + a2.x) / 2, my = (a1.y + a2.y) / 2, len = Math.hypot(a2.x - a1.x, a2.y - a1.y) || bl;
        let nx = -(a2.y - a1.y) / len, ny = (a2.x - a1.x) / len;
        // fuse on the side with fewer atoms
        let s = 0;
        for (const a of mol.atoms) s += Math.sign((a.x - mx) * nx + (a.y - my) * ny);
        if (s > 0) { nx = -nx; ny = -ny; }
        const r2 = len / (2 * Math.sin(Math.PI / n)), apo = len / (2 * Math.tan(Math.PI / n));
        const rcx = mx + nx * apo, rcy = my + ny * apo;
        const ang1 = Math.atan2(a1.y - rcy, a1.x - rcx), ang2 = Math.atan2(a2.y - rcy, a2.x - rcx);
        let step = 2 * Math.PI / n;
        if ((((ang2 - ang1) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI > 0) step = -step;
        const ids = [a2.id];
        for (let k = 1; k <= n - 2; k++) { const a = newAtom(rcx + Math.cos(ang2 + step * k) * r2, rcy + Math.sin(ang2 + step * k) * r2); mol.atoms.push(a); ids.push(a.id); }
        ids.push(a1.id);
        const fusedDouble = bond.order >= 2;
        for (let k = 0; k < ids.length - 1; k++) mol.bonds.push(newBond(ids[k], ids[k + 1], arom && (k % 2 === (fusedDouble ? 1 : 0)) ? 2 : 1));
        if (arom && !fusedDouble && n === 6) { /* the shared bond keeps its order */ }
        return mol;
      }
      const mol = BD.engine.createEmptyMol('');
      const ids = [];
      for (let k = 0; k < n; k++) { const ang = -Math.PI / 2 + k * 2 * Math.PI / n + (n % 2 ? 0 : Math.PI / n); const a = newAtom(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad); mol.atoms.push(a); ids.push(a.id); }
      for (let k = 0; k < n; k++) mol.bonds.push(newBond(ids[k], ids[(k + 1) % n], arom && k % 2 === 0 ? 2 : 1));
      doc().molecules.push(mol);
      api.setSelectedMolId(mol.id);
      return mol;
    }

    // ---------------------------------------------------------------- drawing
    function render(overlayEl) {
      const r = svg.getBoundingClientRect();
      const tx = (r.width || 800) / 2 + panX, ty = (r.height || 520) / 2 + panY;
      const d = doc(), S = style();
      svg.style.background = S.canvasBg;
      const markup = BD.render.screenMarkup(d, {
        stereo: api.getFlag('showStereo') ? api.getStereoMap() : null,
        showMapNos: api.getFlag('showMapNos'),
        editor: { selAtoms: api.getSelAtoms(), selBonds: api.getSelBonds(), highlightAtoms: api.getHighlightAtoms(), issues: api.getIssues(),
          profile: tool === 'profile' && curProfile ? { id: curProfile, pointId: curPoint, handles: true } : null,
          shape: editShape && (tool === 'pen' || tool === 'select') ? { id: editShape } : null }
      });
      svg.innerHTML = `<g id="bd-world" transform="translate(${tx.toFixed(2)},${ty.toFixed(2)}) scale(${zoom.toFixed(4)})">${markup}<g id="bd-overlay"></g></g>`;
      if (overlayEl) svg.querySelector('#bd-overlay').appendChild(overlayEl);
    }
    // while dragging, the drawing is redrawn at most once per screen frame (pointer events can come faster than a
    // big drawing redraws in a slow web engine; without this the drawing trails behind the pointer)
    let framePending = false;
    function requestRender() {
      if (framePending) return;
      framePending = true;
      const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : f => setTimeout(f, 16);
      raf(() => { framePending = false; render(); });
    }
    function overlay(el) {
      const ov = svg.querySelector('#bd-overlay');
      if (!ov) { render(el); return; }
      while (ov.firstChild) ov.removeChild(ov.firstChild);
      if (el) ov.appendChild(el);
    }
    const changed = () => { lastClick = { t: Date.now(), changed: true }; api.onDocChanged(); render(); };
    /** The second click of a double-click on an atom, an arrow or a text edits it; what the first click did (a new
     *  bond from the atom, say) is undone. Double-clicks on bonds stay two clicks (single → double → triple). */
    function doubleClick(w) {
      let hits = hitTest(w.x, w.y), obj = hits.atomHit ? null : objectAt(w.x, w.y);
      if (!hits.atomHit && !obj) return false;
      if (lastClick.changed && Date.now() - lastClick.t < 700 && api.undo) {
        api.undo();
        hits = hitTest(w.x, w.y);
        obj = hits.atomHit ? null : objectAt(w.x, w.y);
      }
      lastClick = { t: 0, changed: false };
      drag = null;
      if (hits.atomHit) editAtom(hits.atomHit.mol, hits.atomHit.atom);
      else if (obj && obj.kind === 'arrow') editArrow(obj.obj);
      else if (obj && obj.kind === 'text') editText(obj.obj);
      else if (obj && obj.kind === 'curved') { api.pushSnapshot(); obj.obj.fishhook = !obj.obj.fishhook; changed(); }
      else if (obj && obj.kind === 'profile') editProfilePart(obj.obj, obj.part);
      else if (obj && obj.kind === 'shape') editShapeDialog(obj.obj);
      else return false;
      return true;
    }

    // ---------------------------------------------------------------- energy profiles and pen curves
    const profileById = id => (doc().profiles || []).find(p => p.id === id) || null;
    /** Double-click on a profile: a point (or its text), a line, or the profile's table and settings. */
    async function editProfilePart(prof, part) {
      if (part.part === 'point' || part.part === 'label') {
        const q = part.point, res = await BD.figureUI.editPoint(prof, q);
        if (!res) return;
        api.pushSnapshot();
        if (res === 'delete') { BD.profiles.removePoint(prof, q.id); if (curPoint === q.id) curPoint = null; }
        else {
          // a text placed by hand goes back to its place when asked, or when its side is chosen again
          const labels = Object.assign({}, q.labels);
          if (res.resetLabels) { delete labels.value; delete labels.name; }
          if ((res.valuePos || null) !== (q.valuePos || null)) delete labels.value;
          if ((res.namePos || null) !== (q.namePos || null)) delete labels.name;
          // the lines into the point were on its pathway: they change with it
          if ((res.path || '') !== (q.path || '')) for (const l of prof.links) if (l.b === q.id && (l.path || '') === (q.path || '')) l.path = res.path;
          Object.assign(q, { name: res.name, kind: res.kind, note: res.note, path: res.path, color: res.color, valuePos: res.valuePos, namePos: res.namePos, labels });
          if (res.e !== null) q.e = res.e;
        }
        changed();
      } else if (part.part === 'link') {
        const res = await BD.figureUI.editLink(prof, part.link);
        if (!res) return;
        api.pushSnapshot();
        if (res === 'delete') prof.links = prof.links.filter(l => l !== part.link); else part.link.style = res.style;
        changed();
      } else {
        const res = await BD.profileEditor.open({ profile: prof, styleId: doc().styleId });
        if (!res) return;
        api.pushSnapshot();
        if (res === 'delete') { doc().profiles = doc().profiles.filter(p => p !== prof); if (curProfile === prof.id) curProfile = curPoint = null; }
        else applyProfileTable(prof, res);
        changed();
      }
    }
    /** What the table editor returned, into a profile: the table again (keeping what was done by hand), or a new layout. */
    function applyProfileTable(prof, res) {
      if (res.relayout) {
        const r = BD.profiles.fromTable(res.text, prof.x, prof.y, { input: res.input, settings: res.settings });
        if (!r.profile) return r;
        Object.assign(prof, r.profile, { id: prof.id, axisBox: null });
      } else {
        const r = BD.profiles.applyTable(prof, res.text, { input: res.input, settings: res.settings });
        if (r.errors.length) return r;
      }
      prof.paths = res.paths || {};
      if (curPoint && !BD.profiles.pointById(prof, curPoint)) curPoint = null;
      return { errors: [] };
    }
    async function editShapeDialog(sh) {
      const res = await BD.figureUI.editShape(sh);
      if (!res) return;
      api.pushSnapshot();
      if (res === 'delete') { doc().shapes = doc().shapes.filter(x => x !== sh); if (editShape === sh.id) editShape = null; }
      else Object.assign(sh, res);
      changed();
    }
    /** Dragging a text of a point (its value, or its name with its note): it starts from where it is drawn now. */
    function labelDrag(prof, part, e) {
      const labs = BD.profiles.labelsOf(prof, part.point, style());
      const lab = labs.find(l => l.role === part.role) || labs.find(l => l.role === 'note');
      return { kind: 'profile-label', prof, point: part.point, role: part.role, off0: lab ? lab.off : [0, 0], sx: e.clientX, sy: e.clientY, moved: false };
    }
    /** A profile made elsewhere (the values dialog): in the middle of an empty view, else below what is drawn. */
    function insertProfile(prof) {
      const S = style(), r = svg.getBoundingClientRect(), d = doc();
      const B = BD.profiles.axesBox(prof, S), used = BD.render.bounds(d);
      if (used) { prof.x += used.minX - B.x0; prof.y += used.maxY + S.bondLength * 2 - B.y0; }
      else { const c = screenToWorld(r.left + r.width / 2, r.top + r.height / 2); prof.x += c.x - (B.x0 + B.x1) / 2; prof.y += c.y - (B.y0 + B.y1) / 2; }
      api.pushSnapshot();
      (doc().profiles = doc().profiles || []).push(prof);
      curProfile = prof.id;
      const right = prof.points.slice().sort((a, b) => b.x - a.x)[0];
      curPoint = right ? right.id : null;
      changed();
      return prof;
    }
    /** The pen's curve is finished (Enter, Esc, a double-click, another tool): a curve of one point is dropped. */
    function finishPen() {
      if (!penShape) return;
      const d = doc(), sh = (d.shapes || []).find(x => x.id === penShape);
      penShape = null;
      overlay(null);
      if (sh && sh.points.length < 2) { d.shapes = d.shapes.filter(x => x !== sh); editShape = null; }
      api.onDocChanged();
      render();
    }
    /** Erase a figure object's part: a point or a line of a profile, a point of a curve, else the whole object. */
    function eraseObject(o) {
      const d = doc();
      if (o.kind === 'profile' && o.part && o.part.part === 'point') { BD.profiles.removePoint(o.obj, o.part.point.id); if (curPoint === o.part.point.id) curPoint = null; if (!o.obj.points.length) d.profiles = d.profiles.filter(p => p !== o.obj); }
      else if (o.kind === 'profile' && o.part && o.part.part === 'link') o.obj.links = o.obj.links.filter(l => l !== o.part.link);
      else if (o.kind === 'shape' && o.part && o.part.part === 'anchor' && o.obj.points.length > 2) { o.obj.points.splice(o.part.index, 1); if (o.obj.points.length < 3) o.obj.closed = false; }
      else d[o.list] = d[o.list].filter(x => x !== o.obj);
    }

    // ---------------------------------------------------------------- actions
    function deleteAtom(mol, atom) {
      mol.atoms = mol.atoms.filter(a => a !== atom);
      mol.bonds = mol.bonds.filter(b => b.a1 !== atom.id && b.a2 !== atom.id);
      mol.title = '';
      const d = doc();
      d.molecules = d.molecules.filter(m => m.atoms.length > 0);
    }
    function deleteSelection() {
      const sa = api.getSelAtoms(), sb = api.getSelBonds();
      if (!sa.size && !sb.size) return false;
      api.pushSnapshot();
      const d = doc();
      for (const mol of d.molecules) {
        const before = mol.atoms.length + mol.bonds.length;
        mol.bonds = mol.bonds.filter(b => !sb.has(b.id) && !sa.has(b.a1) && !sa.has(b.a2));
        mol.atoms = mol.atoms.filter(a => !sa.has(a.id));
        if (mol.atoms.length + mol.bonds.length !== before) mol.title = '';
      }
      d.molecules = d.molecules.filter(m => m.atoms.length > 0);
      api.setSelection([], []);
      changed();
      return true;
    }
    function setElement(atom, sym) {
      const z = BD.el.toZ(sym);
      atom.Z = z > 0 ? z : 6;
      atom.symbol = z > 0 ? BD.el.symbol(z) : 'C';
      atom.alias = null;
    }
    async function editAtom(mol, a) {
      const val = await api.prompt('Atom label', 'Element, abbreviation or R-group (N, Cl, Ph, OMe, CO2Me, Boc, R1…)', a.alias || a.symbol,
        { hint: 'Elements get their hydrogens automatically; abbreviations are expanded for formulas and properties.' });
      if (val === null || !String(val).trim()) return;
      const v = String(val).trim();
      api.pushSnapshot();
      const z = BD.el.toZ(v);
      if (z > 0) { a.Z = z; a.symbol = BD.el.symbol(z); a.alias = null; }
      else { a.alias = v; a.symbol = v; a.Z = 0; }
      mol.title = '';
      changed();
    }
    const ARROW_KINDS = [['forward', 'Reaction  →'], ['equilibrium', 'Equilibrium  ⇌'], ['resonance', 'Resonance  ↔'],
      ['retro', 'Retrosynthesis  ⇒'], ['nogo', 'No reaction  (crossed)']];
    /** One dialog for an arrow: its kind and the text above and below it. */
    async function editArrow(arr) {
      const ui = BD.ui, el = ui.el;
      const kind = el('select.inp', { id: 'dlg-arrow-kind' }, ARROW_KINDS.map(([v, l]) => el('option', { value: v, selected: (arr.kind || 'forward') === v }, l)));
      const above = el('textarea.inp', { id: 'dlg-arrow-above', rows: 2, placeholder: 'Et_{3}N, CH_{2}Cl_{2}' });
      const below = el('textarea.inp', { id: 'dlg-arrow-below', rows: 2, placeholder: '0 °C to rt, 2 h, 85 %' });
      above.value = arr.above || ''; below.value = arr.below || '';
      const body = el('div.dlg-form', el('label.dlg-label', 'Arrow'), kind, el('label.dlg-label', 'Above (reagents)'), above,
        el('label.dlg-label', 'Below (conditions)'), below,
        el('p.dlg-note', 'Subscripts as CH_{2}Cl_{2}, superscripts as mol^{−1}, Greek as \\Delta; a new line with Enter.'));
      const res = await ui.dialog({ title: 'Reaction arrow', body, focus: '#dlg-arrow-above',
        buttons: [{ label: 'Cancel', value: null }, { label: 'OK', primary: true, value: () => ({ kind: kind.value, above: above.value, below: below.value }) }] });
      if (!res) return;
      api.pushSnapshot();
      Object.assign(arr, res);
      changed();
    }
    async function editText(ann) {
      const t = await api.prompt('Text', 'Subscripts as CH_{2}Cl_{2}, superscripts as mol^{−1}; Greek as \\alpha, \\Delta', ann.text || '', { multiline: true, rows: 3 });
      if (t === null) return;
      api.pushSnapshot();
      if (!t.trim()) doc().annotations = doc().annotations.filter(x => x !== ann);
      else ann.text = t;
      changed();
    }
    function copySelection() {
      const d = doc(), sa = api.getSelAtoms();
      const mols = sa.size ? d.molecules.filter(m => m.atoms.some(a => sa.has(a.id))) : [api.getSelectedMol()].filter(Boolean);
      if (!mols.length) return null;
      clipboard = JSON.parse(JSON.stringify(mols));
      return mols;
    }
    function paste() {
      if (!clipboard || !clipboard.length) return false;
      api.pushSnapshot();
      const d = doc(), ids = [];
      for (const src of clipboard) {
        const m = BD.engine.cloneMol(src);
        m.id = BD.engine.uid('mol');
        const map = new Map();
        m.atoms.forEach(a => { const nid = BD.engine.uid('a'); map.set(a.id, nid); a.id = nid; a.x += 30; a.y += 30; ids.push(nid); });
        m.bonds.forEach(b => { b.id = BD.engine.uid('b'); b.a1 = map.get(b.a1); b.a2 = map.get(b.a2); });
        d.molecules.push(m);
        api.setSelectedMolId(m.id);
      }
      clipboard = clipboard.map(m => { const c = JSON.parse(JSON.stringify(m)); c.atoms.forEach(a => { a.x += 30; a.y += 30; }); return c; });
      api.setSelection(ids, []);
      changed();
      return true;
    }

    // ---------------------------------------------------------------- pointer
    svg.addEventListener('pointerdown', e => {
      svg.focus && svg.focus({ preventScroll: true });
      if (e.button === 1 || (e.button === 0 && e.altKey) || tool === 'pan') {
        drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, px: panX, py: panY };
        return;
      }
      if (e.button !== 0) return;
      const w = screenToWorld(e.clientX, e.clientY);
      const now = Date.now(), isDouble = now - lastDown.t < 450 && Math.hypot(e.clientX - lastDown.x, e.clientY - lastDown.y) < 6;
      lastDown = isDouble ? { t: 0, x: 0, y: 0 } : { t: now, x: e.clientX, y: e.clientY };
      if (isDouble && tool === 'pen' && penShape) { finishPen(); return; }
      if (isDouble && doubleClick(w)) return;
      // what this click changes is recorded afresh: a double-click undoes only what its own first click did
      if (!isDouble) lastClick = { t: now, changed: false };
      const d = doc(), S = style();
      const spot = tlcSpotAt(w.x, w.y);
      if (spot && (tool === 'select' || tool === 'bond')) {
        drag = { kind: 'tlc-spot', tlc: spot.tlc, spot: spot.spot, startY: w.y, startRf: spot.spot.rf, startSmear: spot.spot.smear || 0, shift: e.shiftKey };
        return;
      }
      const hits = hitTest(w.x, w.y);

      if (tool === 'select') {
        const sa = api.getSelAtoms();
        if (hits.atomHit || hits.bondHit) {
          const mol = (hits.atomHit || hits.bondHit).mol;
          api.setSelectedMolId(mol.id);
          if (hits.atomHit && e.shiftKey) {
            drag = { kind: 'move-atoms', atoms: [hits.atomHit.atom], lx: w.x, ly: w.y, moved: false };
          } else if (hits.atomHit && sa.has(hits.atomHit.atom.id) && sa.size > 1) {
            const all = d.molecules.flatMap(m => m.atoms.filter(a => sa.has(a.id)));
            drag = { kind: 'move-atoms', atoms: all, lx: w.x, ly: w.y, moved: false };
          } else {
            api.setSelection(mol.atoms.map(a => a.id), mol.bonds.map(b => b.id));
            drag = { kind: 'move-atoms', atoms: mol.atoms.slice(), lx: w.x, ly: w.y, moved: false };
          }
          render();
          return;
        }
        const obj = objectAt(w.x, w.y);
        if (obj && obj.kind === 'profile' && e.shiftKey && (obj.part.part === 'point' || obj.part.part === 'label')) {
          drag = obj.part.part === 'label' ? labelDrag(obj.obj, obj.part, e)
            : { kind: 'profile-point', prof: obj.obj, point: obj.part.point, sx: e.clientX, sy: e.clientY, x0: obj.part.point.x, e0: obj.part.point.e, moved: false };
          return;
        }
        if (obj && obj.kind === 'shape' && editShape === obj.obj.id && (obj.part.part === 'anchor' || obj.part.part === 'handle')) {
          drag = { kind: 'shape-edit', sh: obj.obj, part: obj.part, lx: w.x, ly: w.y, moved: false };
          return;
        }
        editShape = obj && obj.kind === 'shape' ? obj.obj.id : null;
        if (obj) {
          drag = { kind: 'move-obj', obj: obj.obj, objKind: obj.kind, lx: w.x, ly: w.y, moved: false };
          render();
          return;
        }
        api.setSelection([], []);
        drag = { kind: 'marquee', x1: w.x, y1: w.y, x2: w.x, y2: w.y };
        render();
        return;
      }

      if (tool === 'erase') {
        api.pushSnapshot();
        if (hits.atomHit) deleteAtom(hits.atomHit.mol, hits.atomHit.atom);
        else if (hits.bondHit) { hits.bondHit.mol.bonds = hits.bondHit.mol.bonds.filter(b => b !== hits.bondHit.bond); hits.bondHit.mol.title = ''; }
        else {
          const obj = objectAt(w.x, w.y);
          if (obj) eraseObject(obj);
        }
        changed();
        return;
      }

      if (tool === 'charge-plus' || tool === 'charge-minus') {
        if (hits.atomHit) {
          api.pushSnapshot();
          hits.atomHit.atom.charge = (hits.atomHit.atom.charge || 0) + (tool === 'charge-plus' ? 1 : -1);
          hits.atomHit.mol.title = '';
          changed();
        }
        return;
      }

      if (tool === 'ring') {
        api.pushSnapshot();
        const mol = placeRing(w.x, w.y, ringSize, ringAromatic, hits);
        if (mol) mol.title = '';
        changed();
        return;
      }

      if (tool === 'profile') {
        const o = objectAt(w.x, w.y);
        if (o && o.kind === 'profile') {
          const prof = o.obj, part = o.part;
          curProfile = prof.id;
          if (part.part === 'point' || part.part === 'label') {
            curPoint = part.point.id;
            // a level or a top moves the point; a value, a name or a note moves that text alone
            drag = part.part === 'label' ? labelDrag(prof, part, e)
              : { kind: 'profile-point', prof, point: part.point, sx: e.clientX, sy: e.clientY, x0: part.point.x, e0: part.point.e, moved: false };
            render();
            return;
          }
          if (part.part === 'link') { api.pushSnapshot(); part.link.style = BD.profiles.nextStyle(prof, part.link); changed(); return; }
          if (part.part === 'axis-scale') { drag = { kind: 'profile-scale', prof, saved: BD.profiles.saveShape(prof, style()), moved: false }; render(); return; }
          if (/^axis-/.test(part.part)) { drag = { kind: 'profile-axis', prof, which: part.part, moved: false }; render(); return; }
          render();   // the axes or a title: this profile becomes the one drawn on (double-click: its settings)
          return;
        }
        api.pushSnapshot();
        let prof = profileById(curProfile);
        if (!prof) {
          prof = BD.profiles.create(w.x, w.y);
          (d.profiles = d.profiles || []).push(prof);
          curProfile = prof.id;
          curPoint = BD.profiles.addPoint(prof, { x: 0, e: 0, kind: e.shiftKey ? 'ts' : 'min' }).id;
        } else {
          const energy = BD.profiles.snapE((prof.y - w.y) / prof.scale, prof.decimals);
          curPoint = BD.profiles.addPoint(prof, { x: w.x - prof.x, e: energy, kind: e.shiftKey ? 'ts' : 'min' }, curPoint).id;
        }
        changed();
        return;
      }

      if (tool === 'pen') {
        let sh = penShape && (d.shapes || []).find(x => x.id === penShape);
        if (!sh) {
          const o = objectAt(w.x, w.y);
          if (o && o.kind === 'shape' && (o.part.part === 'anchor' || (o.part.part === 'handle' && editShape === o.obj.id))) {
            editShape = o.obj.id;
            drag = { kind: 'shape-edit', sh: o.obj, part: o.part, lx: w.x, ly: w.y, moved: false };
            render();
            return;
          }
          if (o && o.kind === 'shape') { editShape = o.obj.id; render(); return; }
          api.pushSnapshot();
          sh = BD.shapes.create([{ x: w.x, y: w.y, cin: null, cout: null }]);
          (d.shapes = d.shapes || []).push(sh);
          penShape = editShape = sh.id;
          drag = { kind: 'pen-point', sh, index: 0, moved: false };
          render();
          return;
        }
        const first = sh.points[0], last = sh.points[sh.points.length - 1];
        if (sh.points.length > 2 && Math.hypot(w.x - first.x, w.y - first.y) < 9 / zoom) { sh.closed = true; finishPen(); changed(); return; }
        const p = e.shiftKey ? snapAngle(last.x, last.y, w.x, w.y, 0) : w;
        sh.points.push({ x: p.x, y: p.y, cin: null, cout: null });
        drag = { kind: 'pen-point', sh, index: sh.points.length - 1, moved: false };
        render();
        return;
      }

      if (tool === 'bond' || tool === 'chain') {
        if (tool === 'bond' && hits.bondHit && !hits.atomHit) {
          api.pushSnapshot();
          const b = hits.bondHit.bond;
          if (bondStereo !== 'none') {
            if (b.stereo === bondStereo) { const t = b.a1; b.a1 = b.a2; b.a2 = t; }   // a second click turns the wedge round
            b.stereo = bondStereo; b.order = 1;
          } else if (bondOrder === 1) { b.order = b.order === 1 ? 2 : b.order === 2 ? 3 : 1; b.stereo = 'none'; }
          else { b.order = b.order === bondOrder ? 1 : bondOrder; b.stereo = 'none'; }
          hits.bondHit.mol.title = '';
          changed();
          return;
        }
        drag = {
          kind: tool === 'chain' ? 'chain-drag' : 'bond-drag',
          mol: hits.atomHit ? hits.atomHit.mol : null,
          startAtom: hits.atomHit ? hits.atomHit.atom : null,
          x1: hits.atomHit ? hits.atomHit.atom.x : w.x, y1: hits.atomHit ? hits.atomHit.atom.y : w.y,
          swap: hits.atomHit && element !== 'C' && tool === 'bond' ? element : null,
          bl: S.bondLength
        };
        return;
      }

      if (tool === 'arrow' || tool === 'curved' || tool === 'cleaver' || tool === 'box') {
        drag = { kind: tool, x1: w.x, y1: w.y };
        return;
      }

      if (tool === 'text') {
        const obj = objectAt(w.x, w.y);
        if (obj && obj.kind === 'text') { editText(obj.obj); return; }
        api.prompt('New text', 'Subscripts as CH_{2}Cl_{2}, superscripts as mol^{−1}', '', { multiline: true, rows: 3 }).then(t => {
          if (!t || !t.trim()) return;
          api.pushSnapshot();
          d.annotations.push({ id: BD.engine.uid('txt'), kind: 'text', x: w.x, y: w.y, text: t });
          changed();
        });
        return;
      }
      if (tool === 'tlc' || tool === 'quiz' || tool === 'stencil') {
        api.pushSnapshot();
        if (tool === 'tlc') d.annotations.push(BD.templates.createTLCPlate(w.x - 55, w.y - 75));
        else if (tool === 'quiz') d.annotations.push(BD.templates.createQuizGrid(w.x - 180, w.y - 140));
        else d.annotations.push({ id: BD.engine.uid('st'), kind: 'stencil', stencilId, x: w.x - 28, y: w.y - 34, scale: 1 });
        changed();
      }
    });

    svg.addEventListener('pointermove', e => {
      const w = screenToWorld(e.clientX, e.clientY);
      if (!drag) {
        const h = hitTest(w.x, w.y);
        const o = h.atomHit || h.bondHit ? null : objectAt(w.x, w.y);
        hover = { atom: h.atomHit, bond: h.atomHit ? null : h.bondHit, obj: o };
        const pp = o && o.kind === 'profile' ? o.part.part : null;
        svg.style.cursor = tool === 'pan' ? 'grab' : pp === 'axis-scale' ? 'nesw-resize' : pp && tool === 'profile' && /^axis-(top|right|corner)$/.test(pp) ? 'move'
          : pp === 'label' && tool === 'profile' ? 'move' : (h.atomHit || h.bondHit || o) ? 'pointer' : tool === 'select' ? 'default' : 'crosshair';
        // the pen's next segment follows the pointer
        const sh = penShape && (doc().shapes || []).find(x => x.id === penShape);
        if (tool === 'pen' && sh && sh.points.length) {
          const last = sh.points[sh.points.length - 1], c = last.cout || [last.x, last.y];
          const p = e.shiftKey ? snapAngle(last.x, last.y, w.x, w.y, 0) : w;
          overlay(svgEl('path', { d: `M${last.x},${last.y} C${c[0]},${c[1]} ${p.x},${p.y} ${p.x},${p.y}`, fill: 'none', stroke: '#4f8cff', 'stroke-width': 1.5 / zoom, 'stroke-dasharray': `${4 / zoom} ${3 / zoom}` }));
        }
        return;
      }
      if (drag.kind === 'profile-point') {
        const dxs = e.clientX - drag.sx, dys = e.clientY - drag.sy;
        if (!drag.moved) { if (Math.hypot(dxs, dys) < 3) return; api.pushSnapshot(); drag.moved = true; }
        drag.point.x = +(drag.x0 + dxs / zoom).toFixed(2);
        // the energy follows only a clear vertical move (and never with Shift), so spacing points out keeps their values
        drag.point.e = e.shiftKey || Math.abs(dys) < 5 ? drag.e0 : BD.profiles.snapE(drag.e0 - dys / zoom / drag.prof.scale, drag.prof.decimals);
        requestRender();
        return;
      }
      if (drag.kind === 'profile-label') {
        const dxs = e.clientX - drag.sx, dys = e.clientY - drag.sy;
        if (!drag.moved) { if (Math.hypot(dxs, dys) < 3) return; api.pushSnapshot(); drag.moved = true; }
        // Shift keeps the text in line with where it was (horizontally or vertically)
        const lock = e.shiftKey ? (Math.abs(dxs) > Math.abs(dys) ? [1, 0] : [0, 1]) : [1, 1];
        drag.point.labels = Object.assign({}, drag.point.labels, { [drag.role]: [+(drag.off0[0] + lock[0] * dxs / zoom).toFixed(2), +(drag.off0[1] + lock[1] * dys / zoom).toFixed(2)] });
        requestRender();
        return;
      }
      if (drag.kind === 'profile-scale') {
        if (!drag.moved) { api.pushSnapshot(); drag.moved = true; }
        // the top-right corner of the axes follows the pointer; Shift keeps the proportions
        BD.profiles.resizeTo(drag.prof, drag.saved, style(), w.x, w.y, e.shiftKey);
        requestRender();
        return;
      }
      if (drag.kind === 'profile-axis') {
        const prof = drag.prof;
        if (!drag.moved) {
          api.pushSnapshot(); drag.moved = true;
          if (!prof.axisBox) { const B = BD.profiles.axesBox(prof, style()); prof.axisBox = { x0: B.x0 - prof.x, y0: B.y0 - prof.y, x1: B.x1 - prof.x, y1: B.y1 - prof.y }; }
        }
        const b = prof.axisBox;
        if (drag.which === 'axis-top') b.y0 = w.y - prof.y;
        else if (drag.which === 'axis-right') b.x1 = w.x - prof.x;
        else { b.x0 = w.x - prof.x; b.y1 = w.y - prof.y; }
        requestRender();
        return;
      }
      if (drag.kind === 'pen-point') {
        const pnt = drag.sh.points[drag.index];
        if (!drag.moved && Math.hypot(w.x - pnt.x, w.y - pnt.y) * zoom < 3) return;
        drag.moved = true;
        // dragging makes a smooth point: the curve leaves it towards the pointer
        pnt.cout = [w.x, w.y]; pnt.cin = [2 * pnt.x - w.x, 2 * pnt.y - w.y];
        requestRender();
        return;
      }
      if (drag.kind === 'shape-edit') {
        const dx = w.x - drag.lx, dy = w.y - drag.ly;
        if (!drag.moved) { if (Math.hypot(dx, dy) * zoom < 2) return; api.pushSnapshot(); drag.moved = true; }
        drag.lx = w.x; drag.ly = w.y;
        const pnt = drag.sh.points[drag.part.index];
        if (drag.part.part === 'anchor') {
          pnt.x += dx; pnt.y += dy;
          if (pnt.cin) { pnt.cin[0] += dx; pnt.cin[1] += dy; }
          if (pnt.cout) { pnt.cout[0] += dx; pnt.cout[1] += dy; }
        } else {
          const which = drag.part.which, other = which === 'cin' ? 'cout' : 'cin';
          pnt[which] = [w.x, w.y];
          // the other handle stays in line (a smooth point), unless Alt makes a corner
          if (pnt[other] && !e.altKey) {
            const L = Math.hypot(pnt[other][0] - pnt.x, pnt[other][1] - pnt.y), dxh = pnt.x - w.x, dyh = pnt.y - w.y, M = Math.hypot(dxh, dyh) || 1;
            pnt[other] = [pnt.x + dxh / M * L, pnt.y + dyh / M * L];
          }
        }
        requestRender();
        return;
      }
      if (drag.kind === 'pan') {
        panX = drag.px + (e.clientX - drag.sx); panY = drag.py + (e.clientY - drag.sy);
        const wg = svg.querySelector('#bd-world'), r = svg.getBoundingClientRect();
        if (wg) wg.setAttribute('transform', `translate(${(r.width || 800) / 2 + panX},${(r.height || 520) / 2 + panY}) scale(${zoom})`);
        return;
      }
      if (drag.kind === 'tlc-spot') {
        if (!drag.moved) { api.pushSnapshot(); drag.moved = true; }
        const span = Math.max(40, drag.tlc.height - 40);
        if (drag.shift || e.shiftKey) drag.spot.smear = Math.max(0, Math.min(0.8, drag.startSmear + (w.y - drag.startY) / 70));
        else drag.spot.rf = Math.max(0.02, Math.min(0.98, +(drag.startRf - (w.y - drag.startY) / span).toFixed(2)));
        requestRender();
        return;
      }
      if (drag.kind === 'move-atoms' || drag.kind === 'move-obj') {
        const dx = w.x - drag.lx, dy = w.y - drag.ly;
        if (!drag.moved) { if (Math.hypot(dx, dy) * zoom < 2) return; api.pushSnapshot(); }
        drag.lx = w.x; drag.ly = w.y; drag.moved = true;
        if (drag.kind === 'move-atoms') for (const a of drag.atoms) { a.x += dx; a.y += dy; }
        else {
          const o = drag.obj;
          if (drag.objKind === 'shape') BD.shapes.translate(o, dx, dy);
          else if ('x1' in o) { o.x1 += dx; o.y1 += dy; o.x2 += dx; o.y2 += dy; } else { o.x += dx; o.y += dy; }
        }
        requestRender();
        return;
      }
      drag.x2 = w.x; drag.y2 = w.y;
      const blue = '#4f8cff';
      if (drag.kind === 'bond-drag') {
        const p = snapAngle(drag.x1, drag.y1, w.x, w.y, drag.bl);
        overlay(svgEl('line', { x1: drag.x1, y1: drag.y1, x2: p.x, y2: p.y, stroke: blue, 'stroke-width': 2.2, 'stroke-dasharray': '4 3' }));
      } else if (drag.kind === 'chain-drag') {
        const pts = chainPoints(drag, w);
        const g = svgEl('g');
        g.appendChild(svgEl('polyline', { points: pts.map(p => p.join(',')).join(' '), fill: 'none', stroke: blue, 'stroke-width': 2, 'stroke-dasharray': '4 3' }));
        g.appendChild(svgEl('text', { x: pts[pts.length - 1][0] + 8, y: pts[pts.length - 1][1], fill: blue, 'font-size': 12, 'font-weight': 700, 'font-family': 'Helvetica, Arial, sans-serif' }, String(pts.length - (drag.startAtom ? 1 : 0))));
        overlay(g);
      } else if (drag.kind === 'marquee' || drag.kind === 'box') {
        overlay(svgEl('rect', { x: Math.min(drag.x1, w.x), y: Math.min(drag.y1, w.y), width: Math.abs(w.x - drag.x1), height: Math.abs(w.y - drag.y1), fill: 'rgba(79,140,255,0.1)', stroke: blue, 'stroke-dasharray': '4 3' }));
      } else if (drag.kind === 'cleaver') {
        overlay(svgEl('line', { x1: drag.x1, y1: drag.y1, x2: w.x, y2: w.y, stroke: '#ef4444', 'stroke-width': 2, 'stroke-dasharray': '5 4' }));
      } else if (drag.kind === 'arrow' || drag.kind === 'curved') {
        const p = drag.kind === 'arrow' ? snapArrow(drag, w) : w;
        overlay(svgEl('line', { x1: drag.x1, y1: drag.y1, x2: p.x, y2: p.y, stroke: blue, 'stroke-width': 2 }));
      }
    });
    /** Arrows snap to horizontal and vertical (within 6°). */
    function snapArrow(d, w) {
      const ang = Math.atan2(w.y - d.y1, w.x - d.x1), len = Math.hypot(w.x - d.x1, w.y - d.y1);
      const q = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
      return Math.abs(ang - q) < Math.PI / 30 ? { x: d.x1 + Math.cos(q) * len, y: d.y1 + Math.sin(q) * len } : w;
    }
    /** Points of a zig-zag chain from the drag start towards the pointer, one per bond length. */
    function chainPoints(d, w) {
      const bl = d.bl, len = Math.hypot(w.x - d.x1, w.y - d.y1);
      const n = Math.max(1, Math.min(30, Math.round(len / (bl * 0.866))));
      const ang = Math.atan2(w.y - d.y1, w.x - d.x1);
      const ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;
      const pts = [[d.x1, d.y1]];
      for (let k = 1; k <= n; k++) {
        const along = k * bl * 0.866, side = (k % 2 ? -1 : 0) * bl * 0.5;
        pts.push([+(d.x1 + ux * along + nx * side).toFixed(2), +(d.y1 + uy * along + ny * side).toFixed(2)]);
      }
      return pts;
    }

    svg.addEventListener('pointerup', e => {
      if (!drag) return;
      const d0 = drag;
      drag = null;
      const w = screenToWorld(e.clientX, e.clientY);
      const d = doc();
      if (d0.kind === 'pan') return;
      if (d0.kind === 'tlc-spot') { if (d0.moved) changed(); return; }
      if (/^profile-(point|axis|label|scale)$/.test(d0.kind) || d0.kind === 'shape-edit') { if (d0.moved) changed(); else render(); return; }
      if (d0.kind === 'pen-point') { api.onDocChanged(); render(); return; }
      if (d0.kind === 'move-atoms' || d0.kind === 'move-obj') {
        if (d0.moved) {
          if (d0.kind === 'move-atoms' && d0.atoms.length === 1) {
            // an atom dropped on another atom of a different molecule joins the two
            const a = d0.atoms[0], mol = d.molecules.find(m => m.atoms.includes(a));
            const hit = hitTest(a.x, a.y, { skipAtom: a });
            if (mol && hit.atomHit && hit.atomHit.mol !== mol) {
              const t = hit.atomHit;
              for (const b of mol.bonds) { if (b.a1 === a.id) b.a1 = t.atom.id; if (b.a2 === a.id) b.a2 = t.atom.id; }
              mol.atoms = mol.atoms.filter(x => x !== a);
              mergeInto(t.mol, mol);
            }
          }
          changed();
        } else render();
        return;
      }
      if (d0.kind === 'marquee') {
        const x1 = Math.min(d0.x1, w.x), x2 = Math.max(d0.x1, w.x), y1 = Math.min(d0.y1, w.y), y2 = Math.max(d0.y1, w.y);
        const sa = [], sb = [];
        for (const m of d.molecules) {
          for (const a of m.atoms) if (a.x >= x1 && a.x <= x2 && a.y >= y1 && a.y <= y2) sa.push(a.id);
          const s = new Set(sa);
          for (const b of m.bonds) if (s.has(b.a1) && s.has(b.a2)) sb.push(b.id);
        }
        api.setSelection(sa, sb);
        const mol = d.molecules.find(m => m.atoms.some(a => sa.includes(a.id)));
        if (mol) api.setSelectedMolId(mol.id);
        render();
        return;
      }
      if (d0.kind === 'box') {
        const rw = Math.abs(w.x - d0.x1), rh = Math.abs(w.y - d0.y1);
        if (rw > 12 && rh > 12) {
          api.pushSnapshot();
          d.annotations.push({ id: BD.engine.uid('box'), kind: 'box', x: Math.min(d0.x1, w.x), y: Math.min(d0.y1, w.y), w: rw, h: rh, dashed: true });
          changed();
        } else render();
        return;
      }
      if (d0.kind === 'bond-drag') {
        const dist = Math.hypot(w.x - d0.x1, w.y - d0.y1);
        if (dist < 10 && d0.startAtom && d0.swap) {   // a click on an atom with an element chosen: change the element
          api.pushSnapshot();
          setElement(d0.startAtom, d0.swap);
          d0.mol.title = '';
          changed();
          return;
        }
        api.pushSnapshot();
        let mol = d0.mol;
        if (!mol) { mol = BD.engine.createEmptyMol(''); d.molecules.push(mol); }
        api.setSelectedMolId(mol.id);
        let a1 = d0.startAtom;
        if (!a1) { a1 = newAtom(d0.x1, d0.y1); mol.atoms.push(a1); }
        const end = dist < 10 ? (() => { const ang = sproutAngle(mol, a1); return { x: a1.x + Math.cos(ang) * d0.bl, y: a1.y + Math.sin(ang) * d0.bl }; })()
          : snapAngle(a1.x, a1.y, w.x, w.y, d0.bl);
        // the end lands on an existing atom (of this molecule: a ring closes; of another: the molecules join)
        const target = hitTest(dist < 10 ? end.x : w.x, dist < 10 ? end.y : w.y, { skipAtom: a1 }).atomHit || hitTest(end.x, end.y, { skipAtom: a1 }).atomHit;
        let a2 = target ? target.atom : null;
        if (a2 && mol.bonds.some(b => (b.a1 === a1.id && b.a2 === a2.id) || (b.a2 === a1.id && b.a1 === a2.id))) a2 = null;
        if (a2 && target.mol !== mol) mergeInto(target.mol, mol), mol = target.mol;
        if (!a2) { a2 = newAtom(end.x, end.y, element); mol.atoms.push(a2); }
        mol.bonds.push(newBond(a1.id, a2.id, bondOrder, bondStereo));
        mol.title = '';
        api.setSelectedMolId(mol.id);
        changed();
        return;
      }
      if (d0.kind === 'chain-drag') {
        api.pushSnapshot();
        let mol = d0.mol;
        if (!mol) { mol = BD.engine.createEmptyMol(''); d.molecules.push(mol); }
        let prev = d0.startAtom;
        const pts = chainPoints(d0, w);
        if (!prev) { prev = newAtom(pts[0][0], pts[0][1]); mol.atoms.push(prev); }
        for (let k = 1; k < pts.length; k++) {
          const cur = newAtom(pts[k][0], pts[k][1]);
          mol.atoms.push(cur);
          mol.bonds.push(newBond(prev.id, cur.id, 1));
          prev = cur;
        }
        mol.title = '';
        api.setSelectedMolId(mol.id);
        changed();
        return;
      }
      if (d0.kind === 'arrow') {
        const p = snapArrow(d0, w);
        if (Math.hypot(p.x - d0.x1, p.y - d0.y1) > 15) {
          api.pushSnapshot();
          d.arrows.push({ id: BD.engine.uid('arr'), kind: arrowKind, x1: d0.x1, y1: d0.y1, x2: p.x, y2: p.y, above: '', below: '' });
          changed();
        } else render();
        return;
      }
      if (d0.kind === 'curved') {
        if (Math.hypot(w.x - d0.x1, w.y - d0.y1) > 12) {
          api.pushSnapshot();
          d.curvedArrows.push({ id: BD.engine.uid('ca'), x1: d0.x1, y1: d0.y1, x2: w.x, y2: w.y, fishhook: !!e.shiftKey, bend: 28 });
          changed();
        } else render();
        return;
      }
      if (d0.kind === 'cleaver') {
        const mol = api.getSelectedMol();
        if (mol && Math.hypot(w.x - d0.x1, w.y - d0.y1) > 8) {
          const res = BD.spectroscopy.cleaveByLine(mol, d0.x1, d0.y1, w.x, w.y);
          api.onCleaveResult(res);
          render(svgEl('line', { x1: d0.x1, y1: d0.y1, x2: w.x, y2: w.y, stroke: '#ef4444', 'stroke-width': 1.8, 'stroke-dasharray': '5 4' }));
        } else render();
      }
    });

    svg.addEventListener('wheel', e => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      const before = screenToWorld(e.clientX, e.clientY);
      zoom = Math.max(0.2, Math.min(6, zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
      // keep the point under the pointer in place
      panX = e.clientX - r.left - r.width / 2 - before.x * zoom;
      panY = e.clientY - r.top - r.height / 2 - before.y * zoom;
      render();
    }, { passive: false });

    function handleHotkey(e) {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return false;
      if (BD.ui && BD.ui.isOpen && BD.ui.isOpen()) return false;
      const k = e.key, mod = e.ctrlKey || e.metaKey;
      if (k === 'Escape') {
        // also ends the pen's curve and lets the next click of the profile tool start a new profile
        if (penShape) finishPen();
        curProfile = curPoint = null; editShape = null;
        drag = null; overlay(null); api.setSelection([], []); render(); return true;
      }
      if (k === 'Enter' && penShape) { finishPen(); return true; }
      if ((k === 'Delete' || k === 'Backspace') && !mod) {
        if (deleteSelection()) return true;
        if (hover.obj && !hover.atom && !hover.bond) { api.pushSnapshot(); eraseObject(hover.obj); hover = { atom: null, bond: null, obj: null }; changed(); return true; }
        if (hover.atom) { api.pushSnapshot(); deleteAtom(hover.atom.mol, hover.atom.atom); hover = { atom: null, bond: null }; changed(); return true; }
        if (hover.bond) { api.pushSnapshot(); hover.bond.mol.bonds = hover.bond.mol.bonds.filter(b => b !== hover.bond.bond); hover.bond.mol.title = ''; hover = { atom: null, bond: null }; changed(); return true; }
        return false;
      }
      if (mod && k.toLowerCase() === 'a') {
        const d = doc();
        api.setSelection(d.molecules.flatMap(m => m.atoms.map(a => a.id)), d.molecules.flatMap(m => m.bonds.map(b => b.id)));
        render();
        return true;
      }
      if (hover.atom && !mod && !e.altKey) {
        const map = { c: 'C', n: 'N', o: 'O', s: 'S', p: 'P', f: 'F', l: 'Cl', b: 'Br', i: 'I', h: 'H' };
        const sym = map[k.toLowerCase()];
        if (sym) { api.pushSnapshot(); setElement(hover.atom.atom, sym); hover.atom.mol.title = ''; changed(); return true; }
        if (k === '+' || k === '-') { api.pushSnapshot(); hover.atom.atom.charge = (hover.atom.atom.charge || 0) + (k === '+' ? 1 : -1); hover.atom.mol.title = ''; changed(); return true; }
      }
      if (hover.bond && !mod && (k === '1' || k === '2' || k === '3')) {
        api.pushSnapshot();
        hover.bond.bond.order = parseInt(k, 10);
        hover.bond.bond.stereo = 'none';
        hover.bond.mol.title = '';
        changed();
        return true;
      }
      if (mod && k === 'ArrowRight') {   // ChemDraw's shortcut: a copy of the molecule after a new reaction arrow
        const sel = api.getSelectedMol();
        if (sel && sel.atoms.length) {
          api.pushSnapshot();
          const b = BD.reactions.molBounds(sel);
          const width = b.maxX - b.minX, gap = 150;
          const clone = BD.engine.cloneMol(sel);
          clone.id = BD.engine.uid('mol');
          const map = new Map();
          clone.atoms.forEach(a => { const nid = BD.engine.uid('a'); map.set(a.id, nid); a.id = nid; a.x += width + gap; });
          clone.bonds.forEach(cb => { cb.id = BD.engine.uid('b'); cb.a1 = map.get(cb.a1); cb.a2 = map.get(cb.a2); });
          doc().arrows.push({ id: BD.engine.uid('arr'), kind: 'forward', x1: b.maxX + 30, y1: b.cy, x2: b.maxX + gap - 30, y2: b.cy, above: '', below: '' });
          doc().molecules.push(clone);
          api.setSelectedMolId(clone.id);
          changed();
          return true;
        }
      }
      return false;
    }

    function fitView() {
      const b = BD.render.bounds(doc(), {});
      const r = svg.getBoundingClientRect();
      if (b) {
        const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
        const mw = Math.max(160, b.maxX - b.minX + 120), mh = Math.max(120, b.maxY - b.minY + 120);
        zoom = Math.max(0.3, Math.min(1.6, Math.min((r.width || 700) / mw, (r.height || 500) / mh)));
        panX = -cx * zoom; panY = -cy * zoom;
      } else { panX = 0; panY = 0; zoom = 1; }
      render();
    }

    return {
      render, handleHotkey, fitView, copySelection, paste, deleteSelection, insertProfile,
      setTool: t => {
        if (t !== 'pen' && penShape) finishPen();
        if (t !== 'pen' && t !== 'select') editShape = null;
        tool = t; drag = null;
        if (t === 'profile' && !profileById(curProfile)) {
          // the last profile carries on, from its rightmost point
          const profs = doc().profiles || [], prof = profs[profs.length - 1];
          curProfile = prof ? prof.id : null;
          const right = prof && prof.points.slice().sort((a, b) => b.x - a.x)[0];
          curPoint = right ? right.id : null;
        }
        render();
      },
      /** the energy profile being drawn on and its current point (for the app's hints and tests) */
      getProfileState: () => ({ profileId: curProfile, pointId: curPoint, penShape, editShape }),
      getTool: () => tool,
      setElement: el => { element = el; },
      setBondStyle: (ord, st) => { bondOrder = ord; bondStereo = st || 'none'; },
      setRingConfig: (sz, arom) => { ringSize = sz; ringAromatic = !!arom; },
      setArrowKind: k => { arrowKind = k; },
      setStencilId: s => { stencilId = s; },
      zoomBy: f => { zoom = Math.max(0.2, Math.min(6, zoom * f)); panX *= f; panY *= f; render(); },
      getZoom: () => zoom,
      /** true while a button is held on the drawing: the app leaves its chemistry for later */
      isBusy: () => !!drag
    };
  }

  // the exports of earlier versions, for scripts that used them
  const exportDocumentSVG = doc => BD.render.exportSVG(doc);
  const exportDocumentPDF = doc => BD.render.exportPDF(doc);
  BD.canvas2d = { mountEditor, exportDocumentSVG, exportDocumentPDF };
})(typeof window !== 'undefined' ? window : globalThis);
