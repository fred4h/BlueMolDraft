/* BlueMolDraft — ¹H & ¹³C NMR shift/multiplet prediction, MS isotope pattern calculator, and bond-cleavage fragmentation tool.
 * Dual Browser + Node.js module attaching to BD.spectroscopy.
 */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};

  function hasNeighborPred(ocl, idx, pred) {
    for (let k = 0; k < ocl.getConnAtoms(idx); k++) {
      const nb = ocl.getConnAtom(idx, k);
      const bo = ocl.getConnBondOrder(idx, k);
      if (pred(nb, bo)) return nb;
    }
    return -1;
  }

  function countAdjacentProtons(ocl, idx) {
    let total = 0;
    for (let k = 0; k < ocl.getConnAtoms(idx); k++) {
      const nb = ocl.getConnAtom(idx, k);
      if (ocl.getAtomicNo(nb) === 6) {
        total += ocl.getImplicitHydrogens(nb) + ocl.getExplicitHydrogens(nb);
      }
    }
    return total;
  }

  function multiplicityLabel(nNeighbors) {
    const names = ['s', 'd', 't', 'q', 'quint', 'sext', 'sept', 'oct', 'non'];
    return nNeighbors < names.length ? names[nNeighbors] : 'm';
  }

  /** Predict ¹H and ¹³C NMR chemical shifts, multiplets, and atom assignments via structural HOSE/incremental rules. */
  function predictNMR(mol) {
    const OCL = BD.engine.getOCL();
    const { ocl, expanded } = BD.engine.toOCL(mol);
    ocl.ensureHelperArrays(OCL.Molecule.cHelperRings);

    const hPeaks = [];
    const cPeaks = [];

    for (let i = 0; i < ocl.getAllAtoms(); i++) {
      const z = ocl.getAtomicNo(i);
      const atom = expanded.atoms[i];
      const atomId = atom ? atom.id : null;
      const deg = ocl.getConnAtoms(i);
      const hCount = ocl.getImplicitHydrogens(i) + ocl.getExplicitHydrogens(i);
      const isArom = ocl.isAromaticAtom(i);

      if (z === 6) {
        // Check bond orders on carbon
        let maxBo = 1;
        let hasC_O = false, hasC_N = false, hasC_Hal = false, hasAromNbr = false;
        let hasCarbonylO = false, hasEsterOrAcidO = false, hasAmideN = false;
        let ewgCount = 0;

        for (let k = 0; k < deg; k++) {
          const nb = ocl.getConnAtom(i, k);
          const nz = ocl.getAtomicNo(nb);
          const bo = ocl.getConnBondOrder(i, k);
          if (bo > maxBo) maxBo = bo;
          if (ocl.isAromaticAtom(nb)) hasAromNbr = true;
          if (nz === 8) {
            if (bo === 2) hasCarbonylO = true;
            else { hasC_O = true; ewgCount++; }
          } else if (nz === 7) {
            hasC_N = true; ewgCount++;
            if (bo === 1) hasAmideN = true;
          } else if (nz === 9 || nz === 17 || nz === 35 || nz === 53) {
            hasC_Hal = true; ewgCount++;
          } else if (nz === 16) {
            ewgCount += 0.6;
          }
        }

        // ---- ¹³C Shift Prediction ----
        let cShift = 20.0;
        let cEnv = 'Aliphatic C';
        if (hasCarbonylO) {
          if (hasC_O) { cShift = 171.5; cEnv = 'Carboxylic acid / Ester C=O'; }
          else if (hasAmideN) { cShift = 169.0; cEnv = 'Amide C=O'; }
          else if (hCount >= 1) { cShift = 194.5; cEnv = 'Aldehyde C=O'; }
          else { cShift = 205.0; cEnv = 'Ketone C=O'; }
        } else if (isArom) {
          cShift = 128.5;
          cEnv = 'Aromatic C';
          if (hasC_O) { cShift += 28.0; cEnv = 'Aromatic C-O'; }
          else if (hasC_N) { cShift += 18.0; cEnv = 'Aromatic C-N'; }
          else if (hasC_Hal) cShift += 4.5;
          else if (deg === 3 && hCount === 0) cShift += 9.5;
        } else if (maxBo === 3) {
          cShift = 78.0; cEnv = 'Alkyne sp C';
        } else if (maxBo === 2) {
          cShift = 124.0 + (deg === 3 ? 12 : 0) + (hasC_O ? 20 : 0);
          cEnv = 'Alkene sp² C';
        } else {
          // sp³ carbon
          cShift = 14.0 + (deg - 1) * 9.5;
          if (hasC_O) { cShift += 44.0; cEnv = 'C-O sp³'; }
          else if (hasC_N) { cShift += 32.0; cEnv = 'C-N sp³'; }
          else if (hasC_Hal) { cShift += 24.0; cEnv = 'C-Halogen'; }
          else if (hasAromNbr) { cShift += 15.0; cEnv = 'Benzylic C'; }
        }
        cPeaks.push({
          atomId,
          atomIndex: i,
          shift: +cShift.toFixed(1),
          label: `C${i + 1}`,
          environment: cEnv,
          attachedH: hCount
        });

        // ---- ¹H Shift Prediction ----
        if (hCount > 0) {
          let hShift = 1.0;
          let hEnv = 'Alkyl CH';
          let jHz = 7.1;
          let nAdj = countAdjacentProtons(ocl, i);

          if (hasCarbonylO) {
            hShift = 9.85;
            hEnv = 'Aldehyde CHO';
            jHz = 2.1;
          } else if (isArom) {
            hShift = 7.26;
            hEnv = 'Aromatic CH';
            jHz = 8.0;
            // Ortho substituent effects
            for (let k = 0; k < deg; k++) {
              const nb = ocl.getConnAtom(i, k);
              if (!ocl.isAromaticAtom(nb)) continue;
              const oN = hasNeighborPred(ocl, nb, x => ocl.getAtomicNo(x) === 8 && !ocl.isAromaticAtom(x));
              const cN = hasNeighborPred(ocl, nb, x => ocl.getAtomicNo(x) === 6 && hasNeighborPred(ocl, x, y => ocl.getAtomicNo(y) === 8) >= 0);
              const nN = hasNeighborPred(ocl, nb, x => ocl.getAtomicNo(x) === 7 && !ocl.isAromaticAtom(x));
              if (oN >= 0) hShift -= 0.35;
              if (nN >= 0) hShift -= 0.45;
              if (cN >= 0) hShift += 0.65;
            }
            nAdj = Math.min(2, Array.from({ length: deg }, (_, k) => ocl.getConnAtom(i, k))
              .filter(nb => ocl.isAromaticAtom(nb) && ocl.getImplicitHydrogens(nb) > 0).length);
          } else if (maxBo === 3) {
            hShift = 2.45; hEnv = 'Terminal alkyne ≡C-H'; nAdj = 0; jHz = 0;
          } else if (maxBo === 2) {
            hShift = 5.45 + (hasC_O ? 1.1 : 0);
            hEnv = 'Vinylic =C-H';
            jHz = 10.5;
          } else {
            // sp³ CH / CH2 / CH3
            hShift = hCount === 3 ? 0.92 : hCount === 2 ? 1.32 : 1.65;
            if (hasC_O) { hShift += 2.65; hEnv = 'O-CH'; }
            else if (hasC_N) { hShift += 1.75; hEnv = 'N-CH'; }
            else if (hasC_Hal) { hShift += 2.40; hEnv = 'X-CH'; }
            else if (hasAromNbr) { hShift += 1.35; hEnv = 'Benzylic CH'; }
            else {
              const nearCarbonyl = hasNeighborPred(ocl, i, nb => ocl.getAtomicNo(nb) === 6 && hasNeighborPred(ocl, nb, (x, bo) => ocl.getAtomicNo(x) === 8 && bo === 2) >= 0);
              if (nearCarbonyl >= 0) { hShift += 1.25; hEnv = 'α-Carbonyl CH'; }
            }
            if (ewgCount > 1) hShift += 0.65 * (ewgCount - 1);
          }

          hPeaks.push({
            atomId,
            atomIndex: i,
            shift: +hShift.toFixed(2),
            integration: hCount,
            multiplet: multiplicityLabel(nAdj),
            jHz: nAdj > 0 ? jHz : 0,
            label: `${hCount}H (${multiplicityLabel(nAdj)})`,
            environment: hEnv
          });
        }
      } else if ((z === 8 || z === 7) && hCount > 0) {
        // Exchangeable OH / NH
        let hShift = z === 8 ? 3.8 : 2.2;
        let hEnv = z === 8 ? 'Alcohol OH (broad)' : 'Amine NH (broad)';
        const nb = deg > 0 ? ocl.getConnAtom(i, 0) : -1;
        if (nb >= 0 && z === 8) {
          const isAcid = hasNeighborPred(ocl, nb, (x, bo) => ocl.getAtomicNo(x) === 8 && bo === 2) >= 0;
          if (isAcid) { hShift = 11.4; hEnv = 'Carboxylic acid COOH'; }
          else if (ocl.isAromaticAtom(nb)) { hShift = 5.4; hEnv = 'Phenolic Ar-OH'; }
        } else if (nb >= 0 && z === 7) {
          const isAmide = hasNeighborPred(ocl, nb, (x, bo) => ocl.getAtomicNo(x) === 8 && bo === 2) >= 0;
          if (isAmide) { hShift = 7.8; hEnv = 'Amide NH'; }
          else if (ocl.isAromaticAtom(nb)) { hShift = 4.1; hEnv = 'Aniline NH'; }
        }
        hPeaks.push({
          atomId,
          atomIndex: i,
          shift: +hShift.toFixed(2),
          integration: hCount,
          multiplet: 'br s',
          jHz: 0,
          label: `${hCount}H (br s)`,
          environment: hEnv
        });
      }
    }

    hPeaks.sort((a, b) => b.shift - a.shift);
    cPeaks.sort((a, b) => b.shift - a.shift);
    return {
      proton: hPeaks,
      carbon: cPeaks,
      protonCurve: simulateNmrCurve(hPeaks, 0, 13, 360, 0.035),
      carbonCurve: simulateNmrCurve(cPeaks, 0, 220, 360, 0.55)
    };
  }

  function simulateNmrCurve(peaks, xMin, xMax, nPts, width) {
    const xs = new Array(nPts);
    const ys = new Array(nPts).fill(0);
    for (let k = 0; k < nPts; k++) xs[k] = xMin + (xMax - xMin) * (k / (nPts - 1));
    for (const p of peaks) {
      const subPeaks = expandMultipletSubpeaks(p);
      for (const [pos, weight] of subPeaks) {
        for (let k = 0; k < nPts; k++) {
          const d = (xs[k] - pos) / width;
          ys[k] += weight / (1 + d * d);
        }
      }
    }
    return { xs, ys };
  }

  function expandMultipletSubpeaks(p) {
    const mult = p.multiplet || 's';
    const map = { s: 0, d: 1, t: 2, q: 3, quint: 4, sext: 5, sept: 6 };
    const n = map[mult];
    const integ = p.integration || 1;
    if (!n || !p.jHz) return [[p.shift, integ]];
    const jPpm = p.jHz / 400; // 400 MHz spectrometer
    const pascal = [1];
    for (let i = 0; i < n; i++) {
      const next = new Array(pascal.length + 1).fill(0);
      for (let k = 0; k < pascal.length; k++) { next[k] += pascal[k]; next[k + 1] += pascal[k]; }
      pascal.splice(0, pascal.length, ...next);
    }
    const sum = pascal.reduce((a, b) => a + b, 0);
    return pascal.map((w, idx) => [p.shift + (idx - n / 2) * jPpm, (integ * w) / sum]);
  }

  /** Calculate exact natural isotope envelope via discrete mass-distribution convolution. */
  function calcIsotopePattern(mol, opts) {
    opts = opts || {};
    const adduct = opts.adduct || '[M]+';
    const OCL = BD.engine.getOCL();
    const { ocl } = BD.engine.toOCL(mol);
    const counts = {};
    let totalH = 0;
    for (let i = 0; i < ocl.getAllAtoms(); i++) {
      const z = ocl.getAtomicNo(i);
      counts[z] = (counts[z] || 0) + 1;
      totalH += ocl.getImplicitHydrogens(i);
    }
    if (totalH > 0) counts[1] = (counts[1] || 0) + totalH;
    if (adduct === '[M+H]+') counts[1] = (counts[1] || 0) + 1;
    else if (adduct === '[M+Na]+') counts[11] = (counts[11] || 0) + 1;
    else if (adduct === '[M-H]-' && counts[1] > 0) counts[1] -= 1;

    // Sparse nominal-rounded (to 0.001 Da) distribution convolution
    let dist = [[0, 1.0]];
    const mergeDist = (arr) => {
      arr.sort((a, b) => a[0] - b[0]);
      const merged = [];
      for (const item of arr) {
        if (item[1] < 1e-5) continue;
        if (merged.length && Math.abs(merged[merged.length - 1][0] - item[0]) < 0.004) {
          const prev = merged[merged.length - 1];
          const tot = prev[1] + item[1];
          prev[0] = (prev[0] * prev[1] + item[0] * item[1]) / tot;
          prev[1] = tot;
        } else {
          merged.push([item[0], item[1]]);
        }
      }
      return merged.sort((a, b) => b[1] - a[1]).slice(0, 24).sort((a, b) => a[0] - b[0]);
    };

    const convolveSingle = (d, isoList) => {
      const out = [];
      for (const [m1, p1] of d) {
        for (const [m2, p2] of isoList) out.push([m1 + m2, p1 * p2]);
      }
      return mergeDist(out);
    };

    // Binary exponentiation of isotope distribution for fast handling of C50H100...
    const powerDist = (isoList, count) => {
      let res = [[0, 1.0]];
      let base = isoList.map(x => x.slice());
      let n = count;
      while (n > 0) {
        if (n & 1) {
          const out = [];
          for (const [m1, p1] of res) for (const [m2, p2] of base) out.push([m1 + m2, p1 * p2]);
          res = mergeDist(out);
        }
        n >>= 1;
        if (n > 0) {
          const out = [];
          for (const [m1, p1] of base) for (const [m2, p2] of base) out.push([m1 + m2, p1 * p2]);
          base = mergeDist(out);
        }
      }
      return res;
    };

    for (const [zStr, count] of Object.entries(counts)) {
      if (!count) continue;
      const iso = BD.el.isotopesOf(parseInt(zStr, 10));
      const pDist = powerDist(iso, count);
      const next = [];
      for (const [m1, p1] of dist) for (const [m2, p2] of pDist) next.push([m1 + m2, p1 * p2]);
      dist = mergeDist(next);
    }

    const maxProb = dist.reduce((m, x) => Math.max(m, x[1]), 0) || 1;
    const electronShift = adduct.endsWith('+') ? -0.000549 : adduct.endsWith('-') ? +0.000549 : 0;
    return dist.map(([mz, p]) => ({
      mz: +(mz + electronShift).toFixed(4),
      intensity: +((p / maxProb) * 100).toFixed(2),
      probability: +p.toFixed(5)
    })).filter(p => p.intensity >= 0.05);
  }

  function segsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
    const ccw = (p1x, p1y, p2x, p2y, p3x, p3y) => (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
    return (ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy)) &&
           (ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy));
  }

  /** ChemDraw-style Mass Fragmentation Cleaver: split a molecule across bonds cut by segment (x1,y1)-(x2,y2). */
  function cleaveByLine(mol, x1, y1, x2, y2) {
    const atomById = new Map(mol.atoms.map(a => [a.id, a]));
    const cutBonds = [];
    for (const b of mol.bonds) {
      const a1 = atomById.get(b.a1), a2 = atomById.get(b.a2);
      if (!a1 || !a2) continue;
      if (segsIntersect(x1, y1, x2, y2, a1.x, a1.y, a2.x, a2.y)) cutBonds.push(b);
    }
    if (!cutBonds.length) return { cutBonds: [], fragments: [] };

    const cutSet = new Set(cutBonds.map(b => b.id));
    const adj = new Map(mol.atoms.map(a => [a.id, []]));
    for (const b of mol.bonds) {
      if (cutSet.has(b.id)) continue;
      adj.get(b.a1).push(b);
      adj.get(b.a2).push(b);
    }

    // Connected components after cleaving intersected bonds
    const seen = new Set();
    const fragments = [];
    for (const a of mol.atoms) {
      if (seen.has(a.id)) continue;
      const compAtoms = [];
      const compBondSet = new Set();
      const q = [a.id];
      seen.add(a.id);
      while (q.length) {
        const cur = q.shift();
        compAtoms.push(atomById.get(cur));
        for (const b of adj.get(cur)) {
          compBondSet.add(b);
          const other = b.a1 === cur ? b.a2 : b.a1;
          if (!seen.has(other)) { seen.add(other); q.push(other); }
        }
      }
      // Build fragment sub-molecule (with implicit valences adjusted by subtracting radical electron mass)
      const fragMol = {
        id: BD.engine.uid('frag'),
        title: 'Fragment',
        atoms: compAtoms.map(x => Object.assign({}, x)),
        bonds: Array.from(compBondSet).map(b => Object.assign({}, b))
      };
      // Compute radical mass vs protonated mass: count how many cleaved bonds touched this component
      let cleavedTouches = 0;
      const compIds = new Set(compAtoms.map(x => x.id));
      for (const cb of cutBonds) {
        if (compIds.has(cb.a1)) cleavedTouches += cb.order >= 1 ? Math.round(cb.order) : 1;
        if (compIds.has(cb.a2)) cleavedTouches += cb.order >= 1 ? Math.round(cb.order) : 1;
      }
      const props = BD.engine.calcProperties(fragMol);
      // Subtract hydrogen valence added by OCL on open valence if pure radical cleavage
      const hShift = cleavedTouches * BD.el.monoMass[1];
      const radMass = +(props.exactMass - hShift).toFixed(4);
      fragments.push({
        atomIds: Array.from(compIds),
        saturatedFormula: props.formula,
        saturatedExactMass: props.exactMass,
        radicalExactMass: radMass > 0 ? radMass : props.exactMass,
        cleavedValence: cleavedTouches,
        smiles: props.smiles
      });
    }

    return { cutBonds: cutBonds.map(b => b.id), fragments };
  }

  BD.spectroscopy = {
    predictNMR,
    calcIsotopePattern,
    cleaveByLine
  };
})(typeof window !== 'undefined' ? window : globalThis);
