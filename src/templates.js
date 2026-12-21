/* BlueMolDraft — chemical templates, functional groups, BioDraw & glassware stencils, TLC plate & multiple-choice quiz grid builders.
 * Dual Browser + Node.js module attaching to BD.templates.
 */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};

  const LIBRARY = [
    // Rings & Polycycles
    { id: 'benzene', name: 'Benzene', cat: 'Rings', smiles: 'c1ccccc1' },
    { id: 'cyclohexane', name: 'Cyclohexane', cat: 'Rings', smiles: 'C1CCCCC1' },
    { id: 'cyclopentane', name: 'Cyclopentane', cat: 'Rings', smiles: 'C1CCCC1' },
    { id: 'cyclopentadiene', name: 'Cyclopentadiene', cat: 'Rings', smiles: 'C1=CCC=C1' },
    { id: 'cyclobutane', name: 'Cyclobutane', cat: 'Rings', smiles: 'C1CCC1' },
    { id: 'cyclopropane', name: 'Cyclopropane', cat: 'Rings', smiles: 'C1CC1' },
    { id: 'cycloheptane', name: 'Cycloheptane', cat: 'Rings', smiles: 'C1CCCCCC1' },
    { id: 'cyclooctane', name: 'Cyclooctane', cat: 'Rings', smiles: 'C1CCCCCCC1' },
    { id: 'naphthalene', name: 'Naphthalene', cat: 'Rings', smiles: 'c1ccc2ccccc2c1' },
    { id: 'anthracene', name: 'Anthracene', cat: 'Rings', smiles: 'c1ccc2cc3ccccc3cc2c1' },
    { id: 'adamantane', name: 'Adamantane', cat: 'Rings', smiles: 'C1C2CC3CC1CC(C2)C3' },
    { id: 'chair', name: 'Chair Cyclohexane', cat: 'Rings', custom: 'chair' },
    // Heterocycles
    { id: 'pyridine', name: 'Pyridine', cat: 'Heterocycles', smiles: 'c1ccncc1' },
    { id: 'pyrimidine', name: 'Pyrimidine', cat: 'Heterocycles', smiles: 'c1cncnc1' },
    { id: 'pyrrole', name: 'Pyrrole', cat: 'Heterocycles', smiles: 'c1cc[nH]c1' },
    { id: 'furan', name: 'Furan', cat: 'Heterocycles', smiles: 'c1ccoc1' },
    { id: 'thiophene', name: 'Thiophene', cat: 'Heterocycles', smiles: 'c1ccsc1' },
    { id: 'imidazole', name: 'Imidazole', cat: 'Heterocycles', smiles: 'c1c[nH]cn1' },
    { id: 'indole', name: 'Indole', cat: 'Heterocycles', smiles: 'c1ccc2[nH]ccc2c1' },
    { id: 'quinoline', name: 'Quinoline', cat: 'Heterocycles', smiles: 'c1ccc2ncccc2c1' },
    { id: 'piperidine', name: 'Piperidine', cat: 'Heterocycles', smiles: 'C1CCNCC1' },
    { id: 'morpholine', name: 'Morpholine', cat: 'Heterocycles', smiles: 'C1COCCN1' },
    { id: 'thf', name: 'THF', cat: 'Heterocycles', smiles: 'C1CCOC1' },
    // Functional Groups & Protecting Groups
    { id: 'boc', name: 'Boc-Amine', cat: 'Groups', smiles: 'CC(C)(C)OC(=O)N' },
    { id: 'fmoc', name: 'Fmoc-Cl', cat: 'Groups', smiles: 'O=C(Cl)OCC1c2ccccc2-c2ccccc12' },
    { id: 'tosyl', name: 'Tosyl Chloride', cat: 'Groups', smiles: 'Cc1ccc(S(=O)(=O)Cl)cc1' },
    { id: 'bpin', name: 'Bpin Ester', cat: 'Groups', smiles: 'CC1(C)OB(C)OC1(C)C' },
    // Bio & Natural Products
    { id: 'glucose', name: 'D-Glucose', cat: 'Biomolecules', smiles: 'OC[C@H]1OC(O)[C@H](O)[C@@H](O)[C@@H]1O' },
    { id: 'adenine', name: 'Adenine', cat: 'Biomolecules', smiles: 'Nc1ncnc2[nH]cnc12' },
    { id: 'phenylalanine', name: 'L-Phenylalanine', cat: 'Biomolecules', smiles: 'N[C@@H](Cc1ccccc1)C(=O)O' },
    { id: 'porphyrin', name: 'Porphyrin Core', cat: 'Biomolecules', smiles: 'c1cc2cc3ccc([nH]3)cc3ccc(n3)cc3ccc([nH]3)cc1n2' },
    { id: 'cholesterol', name: 'Cholesterol', cat: 'Biomolecules', smiles: 'C[C@H](CCCC(C)C)[C@H]1CC[C@@H]2[C@@]1(CC[C@H]3[C@H]2CC=C4[C@@]3(CC[C@@H](C4)O)C)C' },
    // Reagents & Drugs
    { id: 'aspirin', name: 'Aspirin', cat: 'Drugs', smiles: 'CC(=O)Oc1ccccc1C(=O)O' },
    { id: 'caffeine', name: 'Caffeine', cat: 'Drugs', smiles: 'Cn1cnc2c1c(=O)n(C)c(=O)n2C' },
    { id: 'ibuprofen', name: 'Ibuprofen', cat: 'Drugs', smiles: 'CC(C)Cc1ccc(C(C)C(=O)O)cc1' },
    { id: 'cisplatin', name: 'Cisplatin', cat: 'Organometallics', smiles: 'N[Pt](N)(Cl)Cl' }
  ];

  // Vector Lab Glassware & BioDraw Pathway Stencils (rendered inside Draw Mode / Annotations)
  const STENCILS = {
    'flask-rb': {
      name: 'Round-Bottom Flask',
      cat: 'Glassware',
      w: 56, h: 74,
      paths: [
        'M22,4 L34,4 L34,26 C44,30 50,40 50,50 C50,63 40,70 28,70 C16,70 6,63 6,50 C6,40 12,30 22,26 Z',
        'M20,4 L36,4',
        'M10,54 Q28,58 46,54'
      ]
    },
    'flask-erlenmeyer': {
      name: 'Erlenmeyer Flask',
      cat: 'Glassware',
      w: 58, h: 74,
      paths: [
        'M22,4 L36,4 L36,24 L52,66 Q53,70 48,70 L10,70 Q5,70 6,66 L22,24 Z',
        'M20,4 L38,4',
        'M14,54 L44,54'
      ]
    },
    'sep-funnel': {
      name: 'Separatory Funnel',
      cat: 'Glassware',
      w: 48, h: 86,
      paths: [
        'M18,4 L30,4 M20,4 L20,12 C34,18 40,30 34,44 L27,62 L27,82 L21,82 L21,62 L14,44 C8,30 14,18 28,12',
        'M15,68 L33,68'
      ]
    },
    'beaker': {
      name: 'Beaker',
      cat: 'Glassware',
      w: 54, h: 68,
      paths: [
        'M8,8 L12,12 L12,62 Q12,65 16,65 L42,65 Q46,65 46,62 L46,12 L50,8',
        'M12,38 L46,38',
        'M18,26 L26,26 M18,38 L26,38 M18,50 L26,50'
      ]
    },
    'antibody': {
      name: 'Antibody (IgG)',
      cat: 'BioDraw',
      w: 64, h: 68,
      paths: [
        'M28,64 L28,36 L10,12 M36,64 L36,36 L54,12',
        'M20,16 L8,26 M44,16 L56,26',
        'M28,44 L36,44'
      ]
    },
    'dna': {
      name: 'DNA Helix',
      cat: 'BioDraw',
      w: 44, h: 80,
      paths: [
        'M10,4 C34,18 34,28 10,40 C-14,52 34,64 10,76',
        'M34,4 C10,18 10,28 34,40 C58,52 10,64 34,76',
        'M15,12 L29,12 M15,28 L29,28 M15,52 L29,52 M15,68 L29,68'
      ]
    },
    'membrane': {
      name: 'Cell Membrane Bilayer',
      cat: 'BioDraw',
      w: 96, h: 42,
      paths: [
        'M6,10 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 M18,10 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 M30,10 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 M42,10 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 M54,10 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 M66,10 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 M78,10 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0',
        'M6,32 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 M18,32 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 M30,32 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 M42,32 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 M54,32 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 M66,32 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 M78,32 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0',
        'M10,14 L10,28 M22,14 L22,28 M34,14 L34,28 M46,14 L46,28 M58,14 L58,28 M70,14 L70,28 M82,14 L82,28'
      ]
    },
    'enzyme': {
      name: 'Enzyme Active Site',
      cat: 'BioDraw',
      w: 68, h: 64,
      paths: [
        'M58,20 A28,28 0 1,0 58,44 L36,32 Z'
      ]
    }
  };

  function makeChairCyclohexane(cx, cy, bondLen) {
    const s = (bondLen || 40) / 40;
    const pts = [
      [-42, 6], [-8, -10], [26, 2], [44, -14], [10, 2], [-24, -10]
    ];
    // Classic clean chair perspective coordinates
    const coords = [
      [-40, 8], [-12, -10], [24, -2], [42, -18], [14, 0], [-22, -8]
    ];
    // Use well-proportioned chair hexagon
    const c = [
      [-38, 12], [-8, -8], [26, 2], [42, -16], [12, 4], [-22, -6]
    ];
    void pts; void coords; void c;
    const chair = [
      [-40, 12], [-10, -8], [22, 4], [40, -14], [10, 6], [-22, -6]
    ];
    // Even cleaner textbook chair projection:
    const tb = [
      [-36, 10], [-14, -14], [18, -6], [36, -16], [14, 8], [-18, 0]
    ];
    void chair;
    const mol = BD.engine.createEmptyMol('Chair Cyclohexane');
    const ids = tb.map(([x, y]) => {
      const id = BD.engine.uid('a');
      mol.atoms.push({
        id, Z: 6, symbol: 'C', alias: null,
        x: +(cx + x * s).toFixed(2), y: +(cy + y * s).toFixed(2), z: 0,
        charge: 0, isotope: 0, radical: 0, explicitH: null, mapNo: 0,
        color: null, highlight: null, esrType: 0, esrGroup: 0
      });
      return id;
    });
    for (let i = 0; i < 6; i++) {
      mol.bonds.push({
        id: BD.engine.uid('b'),
        a1: ids[i],
        a2: ids[(i + 1) % 6],
        order: 1,
        stereo: 'none',
        color: null,
        highlight: null
      });
    }
    return mol;
  }

  function buildTemplate(id, opts) {
    opts = opts || {};
    const cx = opts.x || 0, cy = opts.y || 0, bondLength = opts.bondLength || 40;
    const item = LIBRARY.find(t => t.id === id);
    if (!item) throw new Error(`Unknown template "${id}"`);
    if (item.custom === 'chair') return makeChairCyclohexane(cx, cy, bondLength);
    const mol = BD.engine.parseSmiles(item.smiles, { centerX: cx, centerY: cy, bondLength });
    mol.title = item.name;
    return mol;
  }

  /** Create an interactive TLC Plate canvas object. */
  function createTLCPlate(x, y, opts) {
    opts = opts || {};
    return {
      id: BD.engine.uid('tlc'),
      kind: 'tlc',
      x: x || 0,
      y: y || 0,
      width: opts.width || 110,
      height: opts.height || 150,
      lanes: opts.lanes || 3,
      eluent: opts.eluent || '1:1 EtOAc/Hex',
      spots: opts.spots || [
        { id: BD.engine.uid('sp'), lane: 0, rf: 0.35, color: '#2563eb', smear: 0, label: 'SM' },
        { id: BD.engine.uid('sp'), lane: 1, rf: 0.35, color: '#2563eb', smear: 0, label: '' },
        { id: BD.engine.uid('sp'), lane: 1, rf: 0.68, color: '#16a34a', smear: 0.08, label: '' },
        { id: BD.engine.uid('sp'), lane: 2, rf: 0.68, color: '#16a34a', smear: 0, label: 'Prod' }
      ]
    };
  }

  /** Create a 2x2 Multiple-Choice Quiz Grid annotation + place molecules cleanly in cells A-D. */
  function createQuizGrid(x, y, opts) {
    opts = opts || {};
    const cols = opts.cols || 2, rows = opts.rows || 2;
    const cellW = opts.cellW || 180, cellH = opts.cellH || 140;
    return {
      id: BD.engine.uid('grid'),
      kind: 'quiz-grid',
      x: x || -180,
      y: y || -140,
      cols,
      rows,
      cellW,
      cellH,
      labels: ['A', 'B', 'C', 'D', 'E', 'F'].slice(0, cols * rows),
      prompt: opts.prompt || 'Which compound matches the target structure?'
    };
  }

  // ---------------- BluePlot-inspired Rich Text & Curve Geometry ----------------

  const RICH_ESC = {
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ',
    lambda: 'λ', mu: 'μ', nu: 'ν', pi: 'π', rho: 'ρ', sigma: 'σ', omega: 'ω',
    Delta: 'Δ', Gamma: 'Γ', Sigma: 'Σ', Omega: 'Ω',
    ddagger: '‡', Dagger: '‡', dagger: '†', deg: '°', pm: '±',
    times: '×', cdot: '·', infty: '∞', to: '→', rightarrow: '→',
    leftarrow: '←', leftrightarrow: '↔', le: '≤', ge: '≥', ne: '≠', approx: '≈', minus: '−'
  };

  /** Parse BluePlot-style markup (\Delta, \ddagger, ^{...}, _{...}, \bf{...}, \it{...}) into positioned spans. */
  function parseRichText(src) {
    const s = String(src == null ? '' : src);
    const runs = [];
    let i = 0;
    function walk(st, stopOnBrace) {
      let buf = '';
      const flush = () => {
        if (buf) {
          runs.push({ t: buf, s: st.s, dy: st.dy, b: st.b, i: st.i });
          buf = '';
        }
      };
      while (i < s.length) {
        const c = s[i];
        if (stopOnBrace && c === '}') { i++; break; }
        if (c === '\\') {
          const m = /^\\([A-Za-z]+|.)/.exec(s.slice(i));
          const name = m ? m[1] : '';
          if ((name === 'bf' || name === 'it') && s[i + name.length + 1] === '{') {
            flush();
            i += name.length + 2;
            walk({ s: st.s, dy: st.dy, b: st.b || name === 'bf', i: st.i || name === 'it' }, true);
            continue;
          }
          if (RICH_ESC[name] !== undefined) {
            buf += RICH_ESC[name];
            i += name.length + 1;
            if (s[i] === ' ' && /^[A-Za-z]/.test(name)) i++;
            continue;
          }
          if (name.length === 1) { buf += name; i += 2; continue; }
          buf += c; i++; continue;
        }
        if ((c === '^' || c === '_') && i + 1 < s.length) {
          flush();
          const sub = { s: st.s * 0.72, dy: st.dy + (c === '^' ? -0.36 : 0.22) * st.s, b: st.b, i: st.i };
          i++;
          if (s[i] === '{') { i++; walk(sub, true); }
          else { runs.push({ t: s[i++], s: sub.s, dy: sub.dy, b: sub.b, i: sub.i }); }
          continue;
        }
        buf += c; i++;
      }
      flush();
    }
    walk({ s: 1, dy: 0, b: false, i: false }, false);
    return runs;
  }

  function richTextToPlain(src) {
    return parseRichText(src).map(r => r.t).join('');
  }

  /** Ramer-Douglas-Peucker simplification for freehand point sequences. */
  function rdpSimplify(pts, eps) {
    if (!pts || pts.length <= 2) return (pts || []).map(p => ({ x: +p.x.toFixed(2), y: +p.y.toFixed(2) }));
    const sqEps = (eps || 2.0) * (eps || 2.0);
    function segDistSq(p, a, b) {
      const dx = b.x - a.x, dy = b.y - a.y;
      if (dx === 0 && dy === 0) return (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
      return (p.x - (a.x + t * dx)) ** 2 + (p.y - (a.y + t * dy)) ** 2;
    }
    let maxD = 0, idx = 0;
    const end = pts.length - 1;
    for (let i = 1; i < end; i++) {
      const d = segDistSq(pts[i], pts[0], pts[end]);
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > sqEps) {
      const left = rdpSimplify(pts.slice(0, idx + 1), eps);
      const right = rdpSimplify(pts.slice(idx), eps);
      return left.slice(0, -1).concat(right);
    }
    return [
      { x: +pts[0].x.toFixed(2), y: +pts[0].y.toFixed(2) },
      { x: +pts[end].x.toFixed(2), y: +pts[end].y.toFixed(2) }
    ];
  }

  /** Convert anchor points [{x, y}] into C1 cubic Bezier segments + SVG path d. */
  function catmullRomSegments(pts, tension) {
    if (!pts || pts.length < 2) return [];
    const k = (tension == null ? 0.5 : tension) / 3; // centripetal-like factor 1/6 for Catmull-Rom
    const segs = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      segs.push({
        x0: p1.x, y0: p1.y,
        cx1: +(p1.x + (p2.x - p0.x) * k).toFixed(2),
        cy1: +(p1.y + (p2.y - p0.y) * k).toFixed(2),
        cx2: +(p2.x - (p3.x - p1.x) * k).toFixed(2),
        cy2: +(p2.y - (p3.y - p1.y) * k).toFixed(2),
        x: p2.x, y: p2.y
      });
    }
    return segs;
  }

  function catmullRomToSvgPath(pts, tension) {
    if (!pts || !pts.length) return '';
    if (pts.length === 1) return `M${pts[0].x},${pts[0].y} L${pts[0].x + 0.5},${pts[0].y + 0.5}`;
    if (pts.length === 2) return `M${pts[0].x},${pts[0].y} L${pts[1].x},${pts[1].y}`;
    const segs = catmullRomSegments(pts, tension);
    return `M${pts[0].x},${pts[0].y} ` + segs.map(s => `C${s.cx1},${s.cy1} ${s.cx2},${s.cy2} ${s.x},${s.y}`).join(' ');
  }

  /** Sample polyline coordinates from a Catmull-Rom path for hit-testing & vector PDF export. */
  function sampleCatmullRomPoints(pts, stepsPerSeg) {
    if (!pts || pts.length < 2) return (pts || []).map(p => [p.x, p.y]);
    const steps = stepsPerSeg || 8;
    const segs = catmullRomSegments(pts);
    const out = [[pts[0].x, pts[0].y]];
    for (const s of segs) {
      for (let i = 1; i <= steps; i++) {
        const u = i / steps, v = 1 - u;
        const x = v * v * v * s.x0 + 3 * v * v * u * s.cx1 + 3 * v * u * u * s.cx2 + u * u * u * s.x;
        const y = v * v * v * s.y0 + 3 * v * v * u * s.cy1 + 3 * v * u * u * s.cy2 + u * u * u * s.y;
        out.push([+x.toFixed(2), +y.toFixed(2)]);
      }
    }
    return out;
  }

  // ---------------- Free Energy Profile (Reaction Coordinate) ----------------

  const ENERGY_PRESETS = {
    'two-step': {
      name: 'Two-Step + Intermediate',
      yMin: -16, yMax: 28, unit: 'kcal/mol',
      states: [
        { kind: 'min', label: 'SM', energy: 0.0, t: 0.12 },
        { kind: 'ts',  label: 'TS_{1}^{\\ddagger}', energy: 19.5, t: 0.34 },
        { kind: 'min', label: 'Int_{1}', energy: -3.2, t: 0.54 },
        { kind: 'ts',  label: 'TS_{2}^{\\ddagger}', energy: 13.8, t: 0.74 },
        { kind: 'min', label: 'Prod', energy: -11.5, t: 0.90 }
      ]
    },
    'one-step': {
      name: 'Concerted 1-Step (Exothermic)',
      yMin: -15, yMax: 28, unit: 'kcal/mol',
      states: [
        { kind: 'min', label: 'R', energy: 0.0, t: 0.18 },
        { kind: 'ts',  label: 'TS^{\\ddagger}', energy: 20.5, t: 0.50 },
        { kind: 'min', label: 'P', energy: -9.4, t: 0.84 }
      ]
    },
    'endothermic': {
      name: 'Endothermic 1-Step',
      yMin: -6, yMax: 30, unit: 'kcal/mol',
      states: [
        { kind: 'min', label: 'R', energy: 0.0, t: 0.18 },
        { kind: 'ts',  label: 'TS^{\\ddagger}', energy: 23.0, t: 0.52 },
        { kind: 'min', label: 'P', energy: 8.2, t: 0.84 }
      ]
    }
  };

  /** Create a Free Energy Profile (Reaction Coordinate Diagram) object with MS plateaus & TS parabolas. */
  function createEnergyProfile(x, y, opts) {
    opts = opts || {};
    const presetKey = opts.preset || 'two-step';
    const preset = ENERGY_PRESETS[presetKey] || ENERGY_PRESETS['two-step'];
    return {
      id: BD.engine.uid('eprof'),
      kind: 'energy-profile',
      x: x == null ? -180 : +x.toFixed(1),
      y: y == null ? -110 : +y.toFixed(1),
      width: opts.width || 370,
      height: opts.height || 230,
      yMin: opts.yMin != null ? opts.yMin : preset.yMin,
      yMax: opts.yMax != null ? opts.yMax : preset.yMax,
      unit: opts.unit || preset.unit || 'kcal/mol',
      xLabel: opts.xLabel || 'Reaction Coordinate',
      yLabel: opts.yLabel || '\\Delta G (kcal/mol)',
      showAxes: opts.showAxes !== false,
      showGrid: opts.showGrid !== false,
      showValues: opts.showValues !== false,
      connectorStyle: opts.connectorStyle || 'dashed', // 'dashed' | 'solid' | 'smooth'
      color: opts.color || '#2563eb',
      tsColor: opts.tsColor || '#dc2626',
      plateauHalfW: opts.plateauHalfW || 20,
      tsWidth: opts.tsWidth || 26,
      states: (opts.states || preset.states).map((s, i) => ({
        id: s.id || BD.engine.uid('es'),
        kind: s.kind === 'ts' ? 'ts' : 'min',
        label: s.label || (s.kind === 'ts' ? `TS_{${i + 1}}^{\\ddagger}` : `MS_{${i + 1}}`),
        energy: +Number(s.energy || 0).toFixed(1),
        t: s.t != null ? +Number(s.t).toFixed(3) : +((i + 1) / ((opts.states || preset.states).length + 1)).toFixed(3)
      }))
    };
  }

  /**
   * Compute exact vector geometry for a Free Energy Profile:
   * - Minimum structures (MS): crisp horizontal flat bars
   * - Transition states (TS): exact quadratic parabolas centered at their apex
   * - Connecting links: dashed/solid lines or continuous C1 smooth reaction spline
   */
  function computeEnergyProfileGeometry(ann) {
    const padL = ann.showAxes === false ? 18 : 54;
    const padR = 16;
    const padT = 18;
    const padB = ann.showAxes === false ? 18 : 38;
    const px = ann.x + padL, py = ann.y + padT;
    const pw = Math.max(120, (ann.width || 360) - padL - padR);
    const ph = Math.max(80, (ann.height || 220) - padT - padB);
    const sorted = (ann.states || []).slice().sort((a, b) => a.t - b.t);
    const eVals = sorted.map(s => s.energy);
    const rawMin = eVals.length ? Math.min(ann.yMin != null ? ann.yMin : 0, ...eVals) : -10;
    const rawMax = eVals.length ? Math.max(ann.yMax != null ? ann.yMax : 25, ...eVals) : 25;
    const yMin = rawMin - Math.max(2, (rawMax - rawMin) * 0.08);
    const yMax = rawMax + Math.max(3, (rawMax - rawMin) * 0.12);
    const span = Math.max(1e-6, yMax - yMin);
    const eToY = e => +(py + ((yMax - e) / span) * ph).toFixed(2);
    const yToE = y => +(yMax - ((y - py) / ph) * span).toFixed(1);
    const xToT = x => +Math.max(0.05, Math.min(0.95, (x - px) / pw)).toFixed(3);

    const nodes = sorted.map(s => {
      const cx = +(px + Math.max(0.05, Math.min(0.95, s.t)) * pw).toFixed(2);
      const cy = eToY(s.energy);
      return Object.assign({}, s, { cx, cy });
    });

    const hwBase = Math.min(ann.plateauHalfW || 20, Math.max(10, pw / Math.max(3, nodes.length * 2.4)));
    const tsHalfBase = Math.min(ann.tsWidth || 26, Math.max(12, pw / Math.max(3, nodes.length * 2.1)));

    const plateaus = [];
    const parabolas = [];
    const connectors = [];
    const shapeByIdx = [];

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const prev = nodes[i - 1], next = nodes[i + 1];
      if (n.kind === 'min') {
        let hw = hwBase;
        if (prev) hw = Math.min(hw, Math.max(6, (n.cx - prev.cx) * 0.34));
        if (next) hw = Math.min(hw, Math.max(6, (next.cx - n.cx) * 0.34));
        const x1 = +(n.cx - hw).toFixed(2), x2 = +(n.cx + hw).toFixed(2);
        const item = { id: n.id, kind: 'min', cx: n.cx, cy: n.cy, x1, y1: n.cy, x2, y2: n.cy, state: n };
        plateaus.push(item);
        shapeByIdx.push({ leftX: x1, leftY: n.cy, rightX: x2, rightY: n.cy, cx: n.cx, cy: n.cy });
      } else {
        // Exact parabola passing through (cx - spanX, cy + drop), (cx, cy), (cx + spanX, cy + drop)
        // Control point at (cx, cy - drop) guarantees P(0.5) = (cx, cy) and y'(0) = 0 at apex!
        let sx = tsHalfBase;
        if (prev) sx = Math.min(sx, Math.max(8, (n.cx - prev.cx) * 0.38));
        if (next) sx = Math.min(sx, Math.max(8, (next.cx - n.cx) * 0.38));
        const dropPrev = prev ? Math.max(6, Math.min(28, (prev.cy - n.cy) * 0.35)) : 18;
        const dropNext = next ? Math.max(6, Math.min(28, (next.cy - n.cy) * 0.35)) : 18;
        const drop = +Math.max(8, (dropPrev + dropNext) * 0.5).toFixed(2);
        const xL = +(n.cx - sx).toFixed(2), xR = +(n.cx + sx).toFixed(2);
        const yFoot = +(n.cy + drop).toFixed(2);
        const ctrlY = +(n.cy - drop).toFixed(2);
        const d = `M${xL},${yFoot} Q${n.cx},${ctrlY} ${xR},${yFoot}`;
        const polyPts = [];
        for (let k = 0; k <= 12; k++) {
          const u = k / 12, v = 1 - u;
          polyPts.push([
            +(v * v * xL + 2 * v * u * n.cx + u * u * xR).toFixed(2),
            +(v * v * yFoot + 2 * v * u * ctrlY + u * u * yFoot).toFixed(2)
          ]);
        }
        parabolas.push({ id: n.id, kind: 'ts', cx: n.cx, cy: n.cy, xL, xR, yFoot, ctrlY, d, polyPts, state: n });
        shapeByIdx.push({ leftX: xL, leftY: yFoot, rightX: xR, rightY: yFoot, cx: n.cx, cy: n.cy });
      }
    }

    for (let i = 0; i < nodes.length - 1; i++) {
      const a = shapeByIdx[i], b = shapeByIdx[i + 1];
      connectors.push({ x1: a.rightX, y1: a.rightY, x2: b.leftX, y2: b.leftY });
    }

    // Continuous smooth curve passing cleanly with horizontal tangents through MS plateaus & TS peaks
    let smoothPath = '';
    let smoothPoly = [];
    if (nodes.length >= 2) {
      const segs = [];
      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i], b = nodes[i + 1];
        const dx = (b.cx - a.cx) * 0.45;
        segs.push({ x0: a.cx, y0: a.cy, cx1: +(a.cx + dx).toFixed(2), cy1: a.cy, cx2: +(b.cx - dx).toFixed(2), cy2: b.cy, x: b.cx, y: b.cy });
      }
      smoothPath = `M${nodes[0].cx},${nodes[0].cy} ` + segs.map(s => `C${s.cx1},${s.cy1} ${s.cx2},${s.cy2} ${s.x},${s.y}`).join(' ');
      smoothPoly = [[nodes[0].cx, nodes[0].cy]];
      for (const s of segs) {
        for (let k = 1; k <= 10; k++) {
          const u = k / 10, v = 1 - u;
          smoothPoly.push([
            +(v * v * v * s.x0 + 3 * v * v * u * s.cx1 + 3 * v * u * u * s.cx2 + u * u * u * s.x).toFixed(2),
            +(v * v * v * s.y0 + 3 * v * v * u * s.cy1 + 3 * v * u * u * s.cy2 + u * u * u * s.y).toFixed(2)
          ]);
        }
      }
    }

    return {
      plot: { x: px, y: py, w: pw, h: ph, yMin, yMax, zeroY: eToY(0) },
      nodes,
      plateaus,
      parabolas,
      connectors,
      smoothPath,
      smoothPoly,
      eToY,
      yToE,
      xToT
    };
  }

  BD.templates = {
    LIBRARY,
    STENCILS,
    ENERGY_PRESETS,
    buildTemplate,
    createTLCPlate,
    createQuizGrid,
    parseRichText,
    richTextToPlain,
    rdpSimplify,
    catmullRomToSvgPath,
    sampleCatmullRomPoints,
    createEnergyProfile,
    computeEnergyProfileGeometry
  };
})(typeof window !== 'undefined' ? window : globalThis);
