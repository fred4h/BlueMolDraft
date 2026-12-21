/* BlueMolDraft — ChemDraw XML (.cdxml) reading and writing, MDL RXN, BlueMolDraft's own .bdraft documents, HELM.
 * Dual Browser + Node.js module attaching to BD.cdxml.
 */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};

  const escXml = s => String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const VERSION = () => BD.version || '';

  // ---------------------------------------------------------------- a small XML reader
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const decode = s => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const c = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return isFinite(c) ? String.fromCodePoint(c) : m; }
    return ENT[e] !== undefined ? ENT[e] : m;
  });
  function xmlAttrs(src) {
    const out = {}, re = /([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
    let m;
    while ((m = re.exec(src || '')) !== null) out[m[1]] = decode(m[3] !== undefined ? m[3] : m[4]);
    return out;
  }
  /** XML text to a tree of {name, attrs, children, text} (comments, CDATA text, the DOCTYPE and processing
   *  instructions handled; no namespaces). Mismatched closing tags close back to the matching element. */
  function parseXML(text) {
    const root = { name: '#root', attrs: {}, children: [], text: '' };
    const stack = [root];
    const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^>[]|\[[\s\S]*?\])*>|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
    let m;
    while ((m = re.exec(text)) !== null) {
      const top = stack[stack.length - 1];
      if (m[1] !== undefined) top.text += m[1];
      else if (m[2]) { for (let i = stack.length - 1; i > 0; i--) if (stack[i].name === m[2]) { stack.length = i; break; } }
      else if (m[3]) {
        const el = { name: m[3], attrs: xmlAttrs(m[4]), children: [], text: '' };
        top.children.push(el);
        if (!m[5]) stack.push(el);
      } else if (m[6] !== undefined) top.text += decode(m[6]);
    }
    return root;
  }
  const kids = (el, name) => el.children.filter(c => !name || c.name === name);
  const pts = s => String(s || '').trim().split(/[\s,]+/).map(Number);

  // ChemDraw text runs: face 32 subscript, 64 superscript, 96 "formula" (digits as subscripts), 1 bold, 2 italic
  function runsToRich(t) {
    const runs = kids(t, 's');
    if (!runs.length) return richEscape(t.text || '');
    return runs.map(s => {
      const face = parseInt(s.attrs.face || '0', 10) || 0, txt = s.text || '';
      if ((face & 96) === 96) return txt.replace(/(\d+)/g, '_{$1}').replace(/([\\^{}])/g, '\\$1');
      if (face & 32) return '_{' + richEscape(txt) + '}';
      if (face & 64) return '^{' + richEscape(txt) + '}';
      return richEscape(txt);
    }).join('');
  }
  const richEscape = s => String(s).replace(/[\\^_{}]/g, c => '\\' + c);
  const plainText = t => (kids(t, 's').length ? kids(t, 's').map(s => s.text || '').join('') : (t.text || '')).trim();

  /** ChemDraw XML (.cdxml) to a BlueMolDraft document {molecules, arrows, curvedArrows, annotations, styleId, warnings}.
   *  Read: fragments (atoms with elements, charges, isotopes, labels; abbreviations and R-groups as labels; bonds
   *  with their order, wedges, hashes, wavy and bold display, also reversed), groups, reaction arrows (modern
   *  <arrow> and older line graphics), curved arrows (as arcs), free text with subscripts and superscripts.
   *  Drawings are scaled so that their median bond is BlueMolDraft's 40 units. warnings lists what was skipped. */
  function parseCDXML(xmlText) {
    const text = String(xmlText || '');
    const tree = parseXML(text);
    const cdxml = tree.children.find(c => c.name === 'CDXML');
    if (!cdxml) throw new Error('Not a ChemDraw XML file (no <CDXML> element)');
    const molecules = [], arrows = [], curvedArrows = [], texts = [], skipped = {}, profilesRaw = [], shapesRaw = [];
    const skip = name => { skipped[name] = (skipped[name] || 0) + 1; };
    const lens = [];

    function readFragment(frag) {
      const mol = BD.engine.createEmptyMol('');
      const idMap = new Map();
      for (const n of kids(frag, 'n')) {
        const a = n.attrs, type = a.NodeType || 'Element';
        if (type === 'ExternalConnectionPoint') continue;
        const p = pts(a.p || '0 0');
        const t = kids(n, 't')[0];
        const label = t ? plainText(t) : '';
        const id = BD.engine.uid('a');
        idMap.set(a.id, id);
        const atom = { id, Z: 6, symbol: 'C', alias: null, x: p[0] || 0, y: p[1] || 0, z: 0, charge: a.Charge ? parseInt(a.Charge, 10) || 0 : 0,
          isotope: a.Isotope ? parseInt(a.Isotope, 10) || 0 : 0, radical: a.Radical === 'Doublet' ? 2 : a.Radical === 'Triplet' ? 3 : a.Radical === 'Singlet' ? 1 : 0,
          explicitH: null, mapNo: 0, color: null, highlight: null, esrType: 0, esrGroup: 0 };
        const generic = /^(Nickname|Fragment|GenericNickname|Unspecified|Variable|Anonymous|LinkNode|MultiAttachment)$/.test(type);
        if (generic || kids(n, 'fragment').length) {
          atom.alias = label || (a.GenericNickname || 'R');
          atom.symbol = atom.alias; atom.Z = 0;
        } else {
          const z = a.Element ? parseInt(a.Element, 10) : 6;
          atom.Z = z >= 0 && z < BD.el.count ? z : 6;
          atom.symbol = BD.el.symbol(atom.Z);
        }
        mol.atoms.push(atom);
      }
      for (const b of kids(frag, 'b')) {
        const a = b.attrs;
        let a1 = idMap.get(a.B), a2 = idMap.get(a.E);
        if (!a1 || !a2 || a1 === a2) continue;
        const ord = String(a.Order || '1').trim().split(/\s+/)[0];
        let order = ord === '2' ? 2 : ord === '3' ? 3 : ord === '1.5' ? 1.5 : /^(dative|0\.5|hydrogen|ionic)$/.test(ord) ? 0.5 : 1;
        let stereo = 'none';
        const disp = a.Display || '';
        if (disp === 'WedgeBegin') stereo = 'up';
        else if (disp === 'WedgeEnd') { stereo = 'up'; [a1, a2] = [a2, a1]; }
        else if (disp === 'WedgedHashBegin' || disp === 'Hash') stereo = 'down';
        else if (disp === 'WedgedHashEnd') { stereo = 'down'; [a1, a2] = [a2, a1]; }
        else if (disp === 'Wavy') stereo = 'either';
        else if (disp === 'Bold') stereo = 'bold';
        else if (disp === 'Dash' && order === 1) order = 0.5;
        const bond = { id: BD.engine.uid('b'), a1, a2, order, stereo, color: null, highlight: null };
        if (a.DoublePosition === 'Center') bond.centered = true;
        mol.bonds.push(bond);
      }
      const byId = new Map(mol.atoms.map(x => [x.id, x]));
      for (const b of mol.bonds) { const p = byId.get(b.a1), q = byId.get(b.a2); lens.push(Math.hypot(p.x - q.x, p.y - q.y)); }
      if (mol.atoms.length) molecules.push(mol);
    }
    function readArrow(a) {
      const head = pts(a.Head3D || a.Head || ''), tail = pts(a.Tail3D || a.Tail || '');
      if (head.length < 2 || tail.length < 2 || head.some(v => !isFinite(v)) || tail.some(v => !isFinite(v))) return;
      if (a.AngularSize && a.Center3D) {   // a curved arrow: an arc from tail to head
        const c = pts(a.Center3D), r = Math.hypot(tail[0] - c[0], tail[1] - c[1]);
        const mx = (head[0] + tail[0]) / 2, my = (head[1] + tail[1]) / 2;
        const dx = head[0] - tail[0], dy = head[1] - tail[1], len = Math.hypot(dx, dy) || 1;
        const dm = Math.hypot(mx - c[0], my - c[1]) || 1e-9, major = Math.abs(parseFloat(a.AngularSize)) > 180;
        const ax = c[0] + (major ? -1 : 1) * (mx - c[0]) / dm * r, ay = c[1] + (major ? -1 : 1) * (my - c[1]) / dm * r;
        const nx = -dy / len, ny = dx / len, sag = (ax - mx) * nx + (ay - my) * ny;
        curvedArrows.push({ id: BD.engine.uid('ca'), x1: tail[0], y1: tail[1], x2: head[0], y2: head[1], bend: 2 * sag, fishhook: /^Half/.test(a.ArrowheadHead || '') });
        return;
      }
      const hh = a.ArrowheadHead || 'Full', ht = a.ArrowheadTail || 'None';
      const kind = a.ArrowheadType === 'Retrosynthetic' || (a.ArrowheadType === 'Angle' && a.ArrowShaftSpacing) ? 'retro'
        : a.NoGo ? 'nogo'
          : /^Half/.test(hh) && /^Half/.test(ht) ? 'equilibrium'
            : hh === 'Full' && ht === 'Full' ? 'resonance' : 'forward';
      arrows.push({ id: BD.engine.uid('arr'), kind, x1: tail[0], y1: tail[1], x2: head[0], y2: head[1], above: '', below: '' });
    }
    function readGraphic(g) {
      const a = g.attrs;
      if (a.SupersededBy) return;   // ChemDraw also writes old-style copies of its arrows
      if (a.GraphicType === 'Line' && a.ArrowType && a.ArrowType !== 'NoHead') {
        const bb = pts(a.BoundingBox);   // head first, then tail
        if (bb.length === 4 && bb.every(isFinite)) {
          const t = a.ArrowType;
          arrows.push({ id: BD.engine.uid('arr'), kind: /Equilibrium/i.test(t) ? 'equilibrium' : /Retro/i.test(t) ? 'retro' : /Resonance/i.test(t) ? 'resonance' : /NoGo/i.test(t) ? 'nogo' : 'forward',
            x1: bb[2], y1: bb[3], x2: bb[0], y2: bb[1], above: '', below: '' });
          return;
        }
      }
      if (a.GraphicType === 'Line' && BD.shapes) {
        // a plain line (the levels of energy diagrams drawn in ChemDraw, say)
        const bb = pts(a.BoundingBox);
        if (bb.length === 4 && bb.every(isFinite)) {
          shapesRaw.push(BD.shapes.normalize({ points: [{ x: bb[0], y: bb[1] }, { x: bb[2], y: bb[3] }], dashed: /dash/i.test(a.LineType || ''), bold: /bold/i.test(a.LineType || '') }));
          return;
        }
      }
      skip('graphic ' + (a.GraphicType || ''));
    }
    function readCurve(c) {
      const a = c.attrs, nums = pts(a.CurvePoints);
      if (!BD.shapes || nums.length < 4 || !nums.every(isFinite)) { skip('curve'); return; }
      const sh = BD.shapes.fromCurvePoints(nums, parseInt(a.CurveType || '0', 10) || 0, (x, y) => [x, y]);
      if (/yes|true/i.test(a.Closed || '')) sh.closed = sh.points.length > 2;
      // newer ChemDraw versions give a curve's heads as attributes too
      const on = v => v && v !== 'Unspecified' && v !== 'None';
      const head = on(a.ArrowheadHead), tail = on(a.ArrowheadTail);
      if (head || tail) sh.arrow = head && tail ? 'both' : head ? 'end' : 'start';
      shapesRaw.push(sh);
    }
    function walk(el) {
      for (const c of el.children) {
        if (c.name === 'fragment') readFragment(c);
        else if (c.name === 'arrow') readArrow(c.attrs);
        else if (c.name === 'graphic') readGraphic(c);
        else if (c.name === 't') {
          const p = pts(c.attrs.p || '');
          const rich = runsToRich(c);
          if (p.length >= 2 && isFinite(p[0]) && rich.trim()) texts.push({ x: p[0], y: p[1], text: rich, just: c.attrs.Justification || c.attrs.LabelJustification || 'Left' });
        } else if (c.name === 'curve') readCurve(c);
        else if (c.name === 'group' && BD.profiles && kids(c, 'objecttag').some(isProfileTag)) {
          // a profile written by BlueMolDraft: the tag holds it; the lines and texts beside it are its picture for ChemDraw
          try { profilesRaw.push(JSON.parse(kids(c, 'objecttag').find(isProfileTag).attrs.Value)); }
          catch (e) { walk(c); }
        } else if (c.name === 'group' || c.name === 'page' || c.name === 'altgroup') walk(c);
        else if (!/^(colortable|fonttable|step|scheme|templategrid|bracketedgroup|bracketattachment|crossingbond|chemicalproperty|objecttag|annotation|spectrum|embeddedobject|stylesheet)$/.test(c.name)) skip(c.name);
        else if (c.name === 'bracketedgroup' || c.name === 'spectrum' || c.name === 'embeddedobject') skip(c.name);
      }
    }
    walk(cdxml);

    // scale: the median bond becomes 40 units (ChemDraw coordinates are points)
    lens.sort((a, b) => a - b);
    const med = lens.length ? lens[Math.floor(lens.length / 2)] : 0;
    // without bonds, the document's own bond length (ChemDraw's setting, 14.4 pt in the ACS style)
    const docBond = parseFloat(cdxml.attrs.BondLength);
    const k = (BD.styles ? BD.styles.BOND : 40) / (med > 1e-3 ? med : docBond > 1 ? docBond : 14.4);
    for (const m of molecules) for (const a of m.atoms) { a.x = +(a.x * k).toFixed(2); a.y = +(a.y * k).toFixed(2); }
    for (const a of arrows) { a.x1 *= k; a.y1 *= k; a.x2 *= k; a.y2 *= k; }
    for (const c of curvedArrows) { c.x1 *= k; c.y1 *= k; c.x2 *= k; c.y2 *= k; c.bend *= k; }
    const profiles = profilesRaw.map(o => profileFromPoints(o, k));
    const shapes = shapesRaw.map(sh => {
      const r = v => +(v * k).toFixed(2);
      for (const p of sh.points) { p.x = r(p.x); p.y = r(p.y); if (p.cin) p.cin = [r(p.cin[0]), r(p.cin[1])]; if (p.cout) p.cout = [r(p.cout[0]), r(p.cout[1])]; }
      return sh;
    });
    // text right above or below an arrow becomes its conditions
    const S = BD.styles ? BD.styles.get('acs-1996') : { captionFontSize: 27.8 };
    const annotations = texts.map(t => {
      // ChemDraw places text by its baseline origin: the left end, the centre or the right end of the first line
      const tw = BD.draw ? BD.draw.measure(t.text.split('\n')[0], S.captionFontSize, 'sans', false) : 0;
      const x = t.x * k - (/^Center$/i.test(t.just) ? tw / 2 : /^Right$/i.test(t.just) ? tw : 0);
      return { id: BD.engine.uid('txt'), kind: 'text', x, y: t.y * k, text: t.text };
    });
    for (const arr of arrows) {
      const minX = Math.min(arr.x1, arr.x2) - 10, maxX = Math.max(arr.x1, arr.x2) + 10, ay = (arr.y1 + arr.y2) / 2;
      if (Math.abs(arr.y1 - arr.y2) > 4) continue;
      for (const t of annotations.slice()) {
        const tw = BD.draw ? BD.draw.measure(t.text.split('\n')[0], S.captionFontSize, 'sans', false) : 50;
        const cx = t.x + tw / 2;
        if (cx < minX || cx > maxX) continue;
        if (t.y < ay && ay - t.y < S.captionFontSize * 2.2) { arr.above = arr.above ? arr.above + '\n' + t.text : t.text; annotations.splice(annotations.indexOf(t), 1); }
        else if (t.y > ay && t.y - ay < S.captionFontSize * 3) { arr.below = arr.below ? arr.below + '\n' + t.text : t.text; annotations.splice(annotations.indexOf(t), 1); }
      }
    }
    const warnings = Object.entries(skipped).map(([k2, n]) => `${n} × ${k2}`);
    return { format: 'cdxml', styleId: 'acs-1996', molecules, arrows, curvedArrows, annotations, profiles, shapes, warnings };
  }

  /** Rich text (CH_{2}Cl_{2}, mol^{−1}) to ChemDraw <s> runs. */
  function richToRuns(src, size, bold, color) {
    const runs = BD.draw ? BD.draw.rich(src) : [{ t: String(src), s: 1, dy: 0 }];
    return runs.map(r => {
      const face = r.s < 1 ? (r.dy > 0 ? 32 : 64) : 0;
      return `<s font="3" size="${size}" face="${face | (r.b || bold ? 1 : 0) | (r.i ? 2 : 0)}"${color ? ` color="${color}"` : ''}>${escXml(r.t)}</s>`;
    }).join('');
  }
  /** ChemDraw's colour table: entries 2 (white) and 3 (black) first, then the colours used, numbered from 4. */
  function colorTable() {
    const used = [];
    const id = hex => {
      const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
      if (!m || /^0{6}$/.test(m[1])) return null;
      const h = m[1].toLowerCase();
      if (!used.includes(h)) used.push(h);
      return 4 + used.indexOf(h);
    };
    const xml = () => '<colortable><color r="1" g="1" b="1"/><color r="0" g="0" b="0"/>' +
      used.map(h => `<color r="${(parseInt(h.slice(0, 2), 16) / 255).toFixed(4)}" g="${(parseInt(h.slice(2, 4), 16) / 255).toFixed(4)}" b="${(parseInt(h.slice(4, 6), 16) / 255).toFixed(4)}"/>`).join('') + '</colortable>';
    return { id, xml };
  }

  // ---------------------------------------------------------------- energy profiles and curves in ChemDraw XML
  const PROFILE_TAG = 'BlueMolDraft energy profile';
  const isProfileTag = o => o.attrs.Name === PROFILE_TAG || o.attrs.Name === 'BlueDraft energy profile';   // also the earlier name
  /** A profile with its lengths in page points (k: points per world unit), for the tag that brings it back. */
  function profileInPoints(prof, k) {
    const out = JSON.parse(JSON.stringify(BD.profiles.normalize(prof)));
    out.units = 'pt';
    out.x *= k; out.y *= k; out.scale *= k; out.levelWidth = BD.profiles.levelWidth(prof) * k; out.step = BD.profiles.stepOf(prof) * k;
    if (out.axisBox) for (const key of ['x0', 'y0', 'x1', 'y1']) out.axisBox[key] *= k;
    for (const q of out.points) { q.x *= k; for (const r in q.labels || {}) q.labels[r] = q.labels[r].map(v => v * k); }
    return out;
  }
  /** The tag's profile back in world units (k: world units per point). */
  function profileFromPoints(obj, k) {
    const out = JSON.parse(JSON.stringify(obj));
    if (out.units === 'pt') {
      out.x *= k; out.y *= k; out.scale *= k; if (out.levelWidth) out.levelWidth *= k; if (out.step) out.step *= k;
      if (out.axisBox) for (const key of ['x0', 'y0', 'x1', 'y1']) out.axisBox[key] *= k;
      for (const q of out.points || []) {
        q.x *= k;
        for (const r in q.labels || {}) if (Array.isArray(q.labels[r])) q.labels[r] = q.labels[r].map(v => v * k);
      }
    }
    delete out.units;
    return BD.profiles.normalize(out);
  }
  /** ChemDraw elements of one profile: a group with BlueMolDraft's tag (ChemDraw keeps it, BlueMolDraft reads it back), the
   *  axes as arrows, levels and straight links as lines, curved links as <curve>, values, names and the legend as text,
   *  each in the colour of its pathway (colorId: a colour → its number in the colour table). */
  function profileXml(prof, f, k, newId, colorId) {
    const S = BD.styles.get('acs-1996'), PR = BD.profiles, out = [], fs = S.captionFontSize;
    const cid = hex => (colorId ? colorId(hex) : null);
    const col = hex => { const c = cid(hex); return c ? ` color="${c}"` : ''; };
    out.push(`<group id="${newId()}">`);
    out.push(`<objecttag id="${newId()}" TagType="Unknown" Name="${PROFILE_TAG}" Value="${escXml(JSON.stringify(profileInPoints(prof, k)))}"/>`);
    const line = (x1, y1, x2, y2, type, color) => out.push(`<graphic id="${newId()}" BoundingBox="${f(x1)} ${f(y1)} ${f(x2)} ${f(y2)}" GraphicType="Line"${type ? ` LineType="${type}"` : ''}${col(color)}/>`);
    const text = (x, y, src, bold, color, just) => out.push(`<t id="${newId()}" p="${f(x)} ${f(y)}"${just === 'left' ? '' : ' Justification="Center"'}${col(color)}>${richToRuns(src, 10, bold, cid(color))}</t>`);
    const ink = prof.color || null;
    if (prof.axes !== false) {
      const B = PR.axesBox(prof, S);
      for (const [x1, y1, x2, y2] of [[B.x0, B.y1, B.x0, B.y0], [B.x0, B.y1, B.x1, B.y1]])
        out.push(`<arrow id="${newId()}" FillType="None" ArrowheadHead="Full" ArrowheadType="Solid" HeadSize="1000" ArrowheadCenterSize="875" ArrowheadWidth="250" Head3D="${f(x2)} ${f(y2)} 0" Tail3D="${f(x1)} ${f(y1)} 0"${col(ink)}/>`);
      const title = PR.axisTitle(prof);
      if (title) text(B.x0 + fs * 0.5, B.y0 + fs * 0.85, title, false, ink, 'left');
      if (prof.xLabel) text((B.x0 + B.x1) / 2, B.y1 + fs * 1.35, prof.xLabel, false, ink);
      const lg = PR.legendEntries(prof);
      if (lg.length) {
        const x0 = B.x1 - PR.legendSize(prof, S).w - fs * 0.6;
        lg.forEach((e, i) => {
          const y = B.y0 + fs * 0.9 + i * fs * 1.25, c = e.color || ink;
          line(x0, y - fs * 0.3, x0 + fs * 1.4, y - fs * 0.3, null, c);
          text(x0 + fs * 1.8, y, e.name, false, c, 'left');
        });
      }
    }
    for (const link of prof.links) {
      const lp = PR.linkPath(prof, link);
      if (!lp) continue;
      const [m, c] = lp.cmds, color = PR.colorOfLink(prof, link) || ink;
      if (c[0] === 'L') line(m[1], m[2], c[1], c[2], lp.style === 'dashed' ? 'Dashed' : null, color);
      else out.push(`<curve id="${newId()}" CurvePoints="${[m[1], m[2], m[1], m[2], c[1], c[2], c[3], c[4], c[5], c[6], c[5], c[6]].map(f).join(' ')}"${col(color)}/>`);
    }
    const w = PR.levelWidth(prof), L = PR.layoutAll(prof, S);
    for (const q of prof.points) {
      const at = PR.pos(prof, q), color = PR.colorOfPoint(prof, q) || ink;
      if (q.kind === 'min') line(at.x - w / 2, at.y, at.x + w / 2, at.y, null, color);
      for (const l of L.get(q.id) || []) l.lines.forEach((ln, i) => text(l.x, l.ys[i], ln, l.bold, color));
    }
    out.push('</group>');
    return out.join('\n');
  }
  /** A pen curve as a ChemDraw <curve>: three points per point, CurveType bits, arrowheads also as attributes. */
  function shapeXml(sh, f, newId) {
    if (!sh.points || sh.points.length < 2) return '';
    const heads = sh.closed ? '' : (sh.arrow === 'end' || sh.arrow === 'both' ? ' ArrowheadHead="Full"' : '') + (sh.arrow === 'start' || sh.arrow === 'both' ? ' ArrowheadTail="Full"' : '');
    return `<curve id="${newId()}" CurvePoints="${BD.shapes.curvePoints(sh, (x, y) => [f(x), f(y)]).join(' ')}" CurveType="${BD.shapes.curveType(sh)}"${sh.closed ? ' Closed="yes"' : ''}${heads ? heads + ' ArrowheadType="Solid" HeadSize="1000"' : ''}/>`;
  }

  /** A BlueMolDraft document as ChemDraw XML: fragments (labels with their hydrogens, charges, isotopes, wedges,
   *  hashes, wavy and bold bonds), reaction arrows with their conditions, free text, energy profiles (drawn as
   *  ChemDraw lines, curves and text, plus a tag that brings the profile back into BlueMolDraft) and pen curves.
   *  Abbreviations are written as labels without their structure, and curved arrows are not written yet. */
  function toCDXML(doc) {
    const mols = doc.molecules || [], arrows = doc.arrows || [], annotations = doc.annotations || [];
    let nextId = 10;
    // ChemDraw points: 14.4 pt per bond, as in the ACS style
    const k = 14.4 / (BD.styles ? BD.styles.BOND : 40);
    const f = v => (v * k).toFixed(2);
    const lines = [
      '<?xml version="1.0" encoding="UTF-8" ?>',
      '<!DOCTYPE CDXML SYSTEM "http://www.cambridgesoft.com/xml/cdxml.dtd" >',
      `<CDXML CreationProgram="BlueMolDraft ${escXml(VERSION())}" BondLength="14.40" LineWidth="0.60" BoldWidth="2" BondSpacing="18" HashSpacing="2.50" MarginWidth="1.60" ChainAngle="120" LabelFont="3" LabelSize="10" CaptionFont="3" CaptionSize="10">`,
      '<colortable/>',   // filled in at the end with the colours used
      '<fonttable><font id="3" charset="iso-8859-1" name="Arial"/></fonttable>',
      '<page id="1">'
    ];
    for (const mol of mols) {
      lines.push(`<fragment id="${nextId++}">`);
      const idMap = new Map();
      const H = BD.render ? BD.render.hydrogens(mol) : new Map();
      const S = BD.styles ? BD.styles.get('acs-1996') : null;
      const L = BD.render && S ? BD.render.layoutLabels(mol, S, {}) : new Map();
      for (const a of (mol.atoms || [])) {
        const nid = nextId++;
        idMap.set(a.id, nid);
        const attrs = [`id="${nid}"`, `p="${f(a.x)} ${f(a.y)}"`];
        if (a.alias && /^(R\d*'*|\*)$/.test(a.alias)) attrs.push('NodeType="GenericNickname"', `GenericNickname="${escXml(a.alias === '*' ? 'R' : a.alias)}"`);
        else if (a.alias) attrs.push('NodeType="Unspecified"');
        else if (a.Z > 0 && a.Z !== 6) attrs.push(`Element="${a.Z}"`);
        if (a.charge) attrs.push(`Charge="${a.charge}"`);
        if (a.isotope) attrs.push(`Isotope="${a.isotope}"`);
        const h = H.get(a.id) || 0;
        const lab = L.get(a.id);
        if (a.alias || (lab && lab.kind === 'element')) {
          let text;
          if (a.alias) text = lab && lab.texts ? BD.draw.rich(lab.texts[0].src).map(r => r.t).join('') : a.alias;
          else {
            const sym = BD.el.symbol(a.Z), hs = h ? 'H' + (h > 1 ? h : '') : '';
            const left = lab && lab.texts[0] && BD.draw.rich(lab.texts[0].src).map(r => r.t).join('').startsWith('H') && h;
            text = left ? hs + sym : sym + hs;
            if (h) attrs.push(`NumHydrogens="${h}"`);
            if (left) attrs.push('LabelJustification="Right"');
          }
          const tx = lab && lab.texts ? lab.texts[0].x : a.x, ty = lab && lab.texts ? lab.texts[0].y : a.y;
          lines.push(`<n ${attrs.join(' ')}><t p="${f(tx)} ${f(ty)}" LabelJustification="${/LabelJustification="Right"/.test(attrs.join(' ')) ? 'Right' : 'Left'}"><s font="3" size="10" face="96">${escXml(text)}</s></t></n>`);
        } else lines.push(`<n ${attrs.join(' ')}/>`);
      }
      for (const b of (mol.bonds || [])) {
        const id1 = idMap.get(b.a1), id2 = idMap.get(b.a2);
        if (!id1 || !id2) continue;
        const attrs = [`id="${nextId++}"`, `B="${id1}"`, `E="${id2}"`];
        if (b.order === 2) attrs.push('Order="2"'); else if (b.order === 3) attrs.push('Order="3"'); else if (b.order === 1.5) attrs.push('Order="1.5"'); else if (b.order === 0.5) attrs.push('Order="dative"');
        if (b.stereo === 'up') attrs.push('Display="WedgeBegin"'); else if (b.stereo === 'down') attrs.push('Display="WedgedHashBegin"');
        else if (b.stereo === 'either') attrs.push('Display="Wavy"'); else if (b.stereo === 'bold') attrs.push('Display="Bold"');
        if (b.centered) attrs.push('DoublePosition="Center"');
        lines.push(`<b ${attrs.join(' ')}/>`);
      }
      lines.push('</fragment>');
    }
    const cs = 10;
    for (const arr of arrows) {
      const extra = arr.kind === 'retro' ? ' ArrowheadType="Angle" ArrowShaftSpacing="400"'
        : arr.kind === 'equilibrium' ? ' ArrowheadHead="HalfLeft" ArrowheadTail="HalfLeft" ArrowShaftSpacing="400"'
          : arr.kind === 'resonance' ? ' ArrowheadHead="Full" ArrowheadTail="Full"'
            : arr.kind === 'nogo' ? ' ArrowheadHead="Full" NoGo="Cross"' : ' ArrowheadHead="Full"';
      lines.push(`<arrow id="${nextId++}" FillType="None" ArrowheadType="Solid" HeadSize="1000" ArrowheadCenterSize="875" ArrowheadWidth="250" Head3D="${f(arr.x2)} ${f(arr.y2)} 0" Tail3D="${f(arr.x1)} ${f(arr.y1)} 0"${extra}/>`);
      const mx = (arr.x1 + arr.x2) / 2, my = (arr.y1 + arr.y2) / 2;
      if (arr.above) String(arr.above).split('\n').reverse().forEach((ln, i) => lines.push(`<t id="${nextId++}" p="${f(mx)} ${f(my - 14 - i * 32)}" Justification="Center">${richToRuns(ln, cs)}</t>`));
      if (arr.below) String(arr.below).split('\n').forEach((ln, i) => lines.push(`<t id="${nextId++}" p="${f(mx)} ${f(my + 36 + i * 32)}" Justification="Center">${richToRuns(ln, cs)}</t>`));
    }
    for (const ann of annotations) {
      if (ann.kind !== 'text' || !ann.text) continue;
      String(ann.text).split('\n').forEach((ln, i) => lines.push(`<t id="${nextId++}" p="${f(ann.x)} ${f(ann.y + i * 32)}">${richToRuns(ln, cs)}</t>`));
    }
    const newId = () => nextId++, colors = colorTable();
    if (BD.profiles) for (const prof of (doc.profiles || [])) lines.push(profileXml(prof, v => f(v), k, newId, colors.id));
    if (BD.shapes) for (const sh of (doc.shapes || [])) { const x = shapeXml(sh, v => f(v), newId); if (x) lines.push(x); }
    lines.push('</page>', '</CDXML>');
    lines[3] = colors.xml();
    return lines.join('\n') + '\n';
  }

  /** Export reaction components (reactants -> products) as an MDL RXN V2000 string. */
  function toRXN(reactants, products) {
    const rList = reactants || [], pList = products || [];
    const header = `$RXN\n\n      BlueMolDraft ${VERSION()}\n\n${String(rList.length).padStart(3)}${String(pList.length).padStart(3)}\n`;
    const body = [...rList, ...pList].map(m => '$MOL\n' + BD.engine.toMol(m)).join('');
    return header + body;
  }

  /** Parse an MDL RXN string into { reactants, products }. */
  function parseRXN(rxnText) {
    const parts = String(rxnText || '').split('$MOL\n');
    if (parts.length < 2) throw new Error('Invalid RXN file');
    const countsLine = parts[0].split(/\r?\n/)[4] || '';
    const nr = parseInt(countsLine.slice(0, 3), 10) || 0;
    const np = parseInt(countsLine.slice(3, 6), 10) || 0;
    const mols = parts.slice(1).map(mb => BD.engine.parseMol(mb));
    return {
      reactants: mols.slice(0, nr),
      products: mols.slice(nr, nr + np)
    };
  }

  // Amino acid one-letter codes -> SMILES for HELM biopolymer expansion
  const AA_SMILES = {
    A: 'N[C@@H](C)C(=O)', R: 'N[C@@H](CCCNC(=N)N)C(=O)', N: 'N[C@@H](CC(=O)N)C(=O)',
    D: 'N[C@@H](CC(=O)O)C(=O)', C: 'N[C@@H](CS)C(=O)', E: 'N[C@@H](CCC(=O)O)C(=O)',
    Q: 'N[C@@H](CCC(=O)N)C(=O)', G: 'NCC(=O)', H: 'N[C@@H](Cc1c[nH]cn1)C(=O)',
    I: 'N[C@@H]([C@@H](C)CC)C(=O)', L: 'N[C@@H](CC(C)C)C(=O)', K: 'N[C@@H](CCCCN)C(=O)',
    M: 'N[C@@H](CCSC)C(=O)', F: 'N[C@@H](Cc1ccccc1)C(=O)', P: 'N1CCC[C@H]1C(=O)',
    S: 'N[C@@H](CO)C(=O)', T: 'N[C@@H]([C@H](O)C)C(=O)', W: 'N[C@@H](Cc1c[nH]c2ccccc12)C(=O)',
    Y: 'N[C@@H](Cc1ccc(O)cc1)C(=O)', V: 'N[C@@H](C(C)C)C(=O)'
  };
  const RNA_BASES = {
    A: 'n1cnc2c(N)ncnc12', U: 'n1ccc(=O)[nH]c1=O', G: 'n1cnc2c(=O)[nH]c(N)nc21', C: 'n1ccc(N)nc1=O', T: 'n1cc(C)c(=O)[nH]c1=O'
  };

  /** Parse Pistoia HELM notation (e.g. PEPTIDE1{A.G.S.K}$$$$ or RNA1{R(A)P.R(U)P}$$$$). */
  function parseHELM(helmStr) {
    const s = String(helmStr || '').trim();
    const sections = s.split('$');
    const polymerPart = sections[0] || '';
    const polymers = [];
    for (const seg of polymerPart.split('|').filter(Boolean)) {
      const m = seg.match(/^([A-Z]+\d+)\{([^}]*)\}$/);
      if (!m) continue;
      const id = m[1];
      const kind = id.startsWith('PEPTIDE') ? 'PEPTIDE' : id.startsWith('RNA') ? 'RNA' : 'CHEM';
      const monomers = m[2].split('.').filter(Boolean).map(tok => tok.replace(/^\[|\]$/g, ''));
      polymers.push({ id, kind, monomers });
    }
    const edges = [];
    if (sections[1]) {
      for (const e of sections[1].split('|').filter(Boolean)) {
        const em = e.match(/^([^,]+),([^,]+),(\d+):([^-\s]+)-(\d+):([^\s|]+)$/);
        if (em) edges.push({ from: em[1], to: em[2], fromPos: +em[3], fromR: em[4], toPos: +em[5], toR: em[6] });
      }
    }
    if (!polymers.length) throw new Error('Could not parse HELM polymer string (expected e.g. PEPTIDE1{A.C.D.E}$$$$)');

    // Also attempt linear peptide/oligo atomistic SMILES synthesis for short sequences (<= 20 monomers)
    let peptideSmiles = null;
    if (polymers.length === 1 && polymers[0].kind === 'PEPTIDE' && polymers[0].monomers.length <= 20) {
      const frags = polymers[0].monomers.map(m => AA_SMILES[m.toUpperCase()]).filter(Boolean);
      if (frags.length === polymers[0].monomers.length) peptideSmiles = frags.join('') + 'O';
    }
    return { helm: s, polymers, edges, peptideSmiles };
  }

  function toBDraftJSON(doc) {
    return JSON.stringify({
      app: 'BlueMolDraft',
      version: VERSION(),
      fileFormat: 1,
      title: doc.title || 'Untitled',
      mode: doc.mode || 'structure',
      styleId: doc.styleId || 'bluemoldraft-light',
      molecules: doc.molecules || [],
      arrows: doc.arrows || [],
      curvedArrows: doc.curvedArrows || [],
      annotations: doc.annotations || [],
      reagentTable: doc.reagentTable || [],
      profiles: doc.profiles || [],
      shapes: doc.shapes || [],
      markush: doc.markush || { scaffoldIdx: 0, rGroups: {} },
      helm: doc.helm || ''
    }, null, 2);
  }

  function parseBDraftJSON(text) {
    const obj = JSON.parse(text);
    // 'BlueDraft': the program's name until December 2026
    if (!obj || (obj.app !== 'BlueMolDraft' && obj.app !== 'BlueDraft')) throw new Error('Not a valid .bdraft document');
    return {
      title: obj.title || 'Untitled',
      mode: obj.mode || 'structure',
      styleId: BD.styles ? BD.styles.normalize(obj.styleId) : (obj.styleId || 'bluemoldraft-light'),
      molecules: (obj.molecules || []).map(BD.engine.normalizeMol),
      arrows: obj.arrows || [],
      curvedArrows: obj.curvedArrows || [],
      annotations: obj.annotations || [],
      reagentTable: obj.reagentTable || [],
      profiles: BD.profiles ? (obj.profiles || []).map(BD.profiles.normalize) : (obj.profiles || []),
      shapes: BD.shapes ? (obj.shapes || []).map(BD.shapes.normalize) : (obj.shapes || []),
      markush: obj.markush || { scaffoldIdx: 0, rGroups: {} },
      helm: obj.helm || ''
    };
  }

  BD.cdxml = {
    parseCDXML,
    toCDXML,
    toRXN,
    parseRXN,
    parseHELM,
    toBDraftJSON,
    parseBDraftJSON,
    parseXML,
    AA_SMILES,
    RNA_BASES
  };
})(typeof window !== 'undefined' ? window : globalThis);
