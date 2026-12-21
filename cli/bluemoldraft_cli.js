#!/usr/bin/env node
/* BlueMolDraft on the command line (`bluemoldraft`): the same chemistry and drawing code as the app (src/), for scripts
 * and AI assistants. Pictures are written as SVG, PDF and EPS (PNG needs the app or a browser). */
'use strict';

const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');
for (const f of ['util', 'elements', 'styles', 'imagex', 'zip', 'sheets', 'draw', 'engine', 'templates', 'profiles', 'shapes', 'render', 'cdxml', 'reactions', 'spectroscopy', 'plugins']) {
  require(path.join(SRC, f + '.js'));
}
globalThis.BD.version = globalThis.BD.version || require(path.join(__dirname, '..', 'package.json')).version;

const BD = globalThis.BD;

async function resolveInputToDoc(input, opts) {
  opts = opts || {};
  const styleId = opts.style || 'acs-1996';
  let raw = String(input || '').trim();
  if (raw && fs.existsSync(raw) && fs.statSync(raw).isFile()) {
    raw = fs.readFileSync(raw, 'utf8');
  }
  if (!raw) throw new Error('Input is empty');

  if (raw.startsWith('{') && /"(BlueMolDraft|BlueDraft)"/.test(raw)) {
    const doc = BD.cdxml.parseBDraftJSON(raw);
    if (opts.style) doc.styleId = styleId;
    return doc;
  }
  if (/<CDXML\b/i.test(raw)) {
    const doc = BD.cdxml.parseCDXML(raw);
    if (opts.style) doc.styleId = styleId;
    return doc;
  }
  if (raw.includes('>>')) {
    const [lhs, rhs] = raw.split('>>');
    const rList = lhs.split('.').filter(Boolean).map(s => BD.engine.parseSmiles(s));
    const pList = rhs.split('.').filter(Boolean).map(s => BD.engine.parseSmiles(s));
    rList.forEach((m, i) => m.atoms.forEach(a => { a.x -= 200 + i * 140; }));
    pList.forEach((m, i) => m.atoms.forEach(a => { a.x += 200 + i * 140; }));
    return {
      title: 'Reaction',
      styleId,
      molecules: [...rList, ...pList],
      arrows: [{ id: BD.engine.uid('arr'), kind: 'forward', x1: -60, y1: 0, x2: 60, y2: 0, above: '', below: '' }],
      curvedArrows: [],
      annotations: []
    };
  }
  if (raw.includes('M  END')) {
    const mol = BD.engine.parseMol(raw);
    return { title: mol.title || 'Molecule', styleId, molecules: [mol], arrows: [], curvedArrows: [], annotations: [] };
  }
  // Try SMILES first if no spaces and looks like SMILES, otherwise nameToStructureAsync
  let mol = null;
  const looksLikeSmiles = !/\s/.test(raw) && !/^\d+-\d+-\d+$/.test(raw);
  if (looksLikeSmiles) {
    try { mol = BD.engine.parseSmiles(raw); } catch (e) { mol = null; }
  }
  if (!mol) {
    try {
      const res = await BD.engine.nameToStructureAsync(raw);
      mol = res.mol;
    } catch (e) {
      mol = BD.engine.parseSmiles(raw);
    }
  }
  return { title: mol.title || raw, styleId, molecules: [mol], arrows: [], curvedArrows: [], annotations: [] };
}

/** An energy profile from a table (docs/energy-profiles.md): the text of the table, or a file (.csv, .tsv, .txt, .xlsx,
 *  .ods). opts: hartree ('kcal' | 'kj' | 'ev': absolute energies in hartree, made relative to opts.reference or the
 *  first row), quantity, unit, xLabel, decimals, style. Returns {doc, warnings}; mistakes in the table are thrown. */
function profileDoc(input, opts) {
  opts = opts || {};
  let text = String(input || '');
  if (text && !/[\n\t]/.test(text) && fs.existsSync(text) && fs.statSync(text).isFile()) {
    const bytes = new Uint8Array(fs.readFileSync(text));
    const kind = BD.sheets.kind(text, bytes);
    if (kind === 'text') text = Buffer.from(bytes).toString('utf8').replace(/^\ufeff/, '');
    else {
      const wb = BD.sheets.read(bytes, text);
      if (!wb.sheets.length) throw new Error('The spreadsheet has no cells with values');
      text = BD.sheets.toText(wb.sheets[0].rows);
    }
  }
  const input2 = opts.hartree ? { energies: 'absolute', unit: String(opts.hartree).toLowerCase(), reference: opts.reference || undefined } : {};
  if (opts.hartree && !BD.profiles.HARTREE[input2.unit]) throw new Error('--hartree takes kcal, kj or ev');
  const settings = {};
  if (opts.hartree) settings.unit = BD.profiles.UNIT_LABEL[input2.unit];
  for (const k of ['quantity', 'unit', 'xLabel']) if (typeof opts[k] === 'string') settings[k] = opts[k];
  if (opts.decimals !== undefined && opts.decimals !== true) settings.decimals = Math.max(0, Math.min(4, parseInt(opts.decimals, 10) || 0));
  const r = BD.profiles.fromTable(text, 0, 0, { input: input2, settings });
  if (!r.profile) throw new Error('The table has mistakes:\n  ' + r.errors.join('\n  '));
  const doc = { title: 'Energy profile', styleId: opts.style || 'acs-1996', molecules: [], arrows: [], curvedArrows: [], annotations: [], profiles: [r.profile], shapes: [] };
  return { doc, warnings: r.warnings };
}
/** A document in a format: svg, pdf, eps (figures), cdxml, bdraft. */
function exportDoc(doc, fmt, opts) {
  opts = opts || {};
  if (fmt === 'svg') return BD.render.exportSVG(doc, { transparent: !!opts.transparent });
  if (fmt === 'pdf') return BD.render.exportPDF(doc, { transparent: !!opts.transparent });
  if (fmt === 'eps') return BD.render.exportEPS(doc);
  if (fmt === 'cdxml') return BD.cdxml.toCDXML(doc);
  if (fmt === 'bdraft' || fmt === 'json') return BD.cdxml.toBDraftJSON(doc);
  throw new Error(`Unsupported target format: ${fmt}`);
}

function parseFlags(argv) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        if (flags[k] !== undefined) {
          flags[k] = Array.isArray(flags[k]) ? [...flags[k], next] : [flags[k], next];
        } else {
          flags[k] = next;
        }
        i++;
      } else {
        flags[k] = true;
      }
    } else {
      pos.push(a);
    }
  }
  return { pos, flags };
}

async function runCli(argv) {
  const { pos, flags } = parseFlags(argv);
  const cmd = pos[0] || 'help';
  const target = pos[1];

  if (cmd === 'help' || flags.help) {
    return (
      'BlueMolDraft CLI\n' +
      'Usage:\n' +
      '  bluemoldraft inspect <smiles|name|file>\n' +
      '  bluemoldraft convert <smiles|name|file> --to <smiles|mol|sdf|cdxml|bdraft|svg|pdf|eps> [--style acs-1996] [--transparent] [--out FILE]\n' +
      '  bluemoldraft nmr <smiles|name|file>\n' +
      '  bluemoldraft isotopes <smiles|name|file> [--adduct "[M+H]+"]\n' +
      '  bluemoldraft reaction "<R1.R2>><P1>" [--mmol 1.0]\n' +
      '  bluemoldraft markush "<scaffold_with_R1>" --r R1=Me,OMe,F\n' +
      '  bluemoldraft tautomers <smiles|name|file>\n' +
      '  bluemoldraft plugins [--run <id> <smiles|name|file>]\n' +
      '  bluemoldraft profile <table.csv|.tsv|.txt|.xlsx|.ods> --to <svg|pdf|eps|cdxml|bdraft> [--hartree kcal|kj|ev] [--reference NAME]\n' +
      '                       [--quantity ΔG] [--unit "kcal mol^{−1}"] [--style acs-1996] [--out FILE]   (an energy profile, docs/energy-profiles.md)\n'
    );
  }

  if (cmd === 'inspect') {
    const doc = await resolveInputToDoc(target, flags);
    const mol = doc.molecules[0];
    const props = BD.engine.calcProperties(mol);
    const inchi = await BD.engine.getInchi(mol);
    const stereo = BD.engine.perceiveStereo(mol);
    const issues = BD.engine.checkChemistry(mol);
    const name = BD.engine.structureToName(mol);
    return JSON.stringify({ name, ...props, ...inchi, stereo, issues }, null, 2);
  }

  if (cmd === 'convert') {
    const doc = await resolveInputToDoc(target, flags);
    const mol = doc.molecules[0];
    const fmt = String(flags.to || 'smiles').toLowerCase();
    let out;
    if (fmt === 'smiles' || fmt === 'smi') out = BD.engine.toSmiles(mol);
    else if (fmt === 'mol') out = BD.engine.toMol(mol);
    else if (fmt === 'cdxml') out = BD.cdxml.toCDXML(doc);
    else if (fmt === 'bdraft' || fmt === 'json') out = BD.cdxml.toBDraftJSON(doc);
    else if (fmt === 'sdf') out = BD.engine.toSdf(doc.molecules);
    else if (fmt === 'svg') out = BD.render.exportSVG(doc, { transparent: !!flags.transparent });
    else if (fmt === 'pdf') out = BD.render.exportPDF(doc, { transparent: !!flags.transparent });
    else if (fmt === 'eps') out = BD.render.exportEPS(doc);
    else throw new Error(`Unsupported target format: ${fmt}`);

    if (flags.out) {
      fs.writeFileSync(flags.out, out instanceof Uint8Array ? Buffer.from(out) : out);
      return JSON.stringify({ ok: true, format: fmt, out: flags.out, bytes: out.length });
    }
    if (out instanceof Uint8Array) return Buffer.from(out).toString('base64');
    return out;
  }

  if (cmd === 'nmr') {
    const doc = await resolveInputToDoc(target, flags);
    const nmr = BD.spectroscopy.predictNMR(doc.molecules[0]);
    return JSON.stringify({ proton: nmr.proton, carbon: nmr.carbon }, null, 2);
  }

  if (cmd === 'isotopes') {
    const doc = await resolveInputToDoc(target, flags);
    const iso = BD.spectroscopy.calcIsotopePattern(doc.molecules[0], { adduct: flags.adduct || '[M+H]+' });
    return JSON.stringify(iso, null, 2);
  }

  if (cmd === 'reaction') {
    const doc = await resolveInputToDoc(target, flags);
    const rxn = BD.reactions.interpretReaction(doc);
    const bal = BD.reactions.analyzeBalance(rxn.reactants, rxn.products);
    let table = BD.reactions.buildStoichiometry(doc);
    if (flags.mmol && table.length) {
      const lim = table.find(r => r.limiting) || table[0];
      lim.mmol = parseFloat(flags.mmol) || 1.0;
      table = BD.reactions.recalculateStoichiometry(table);
    }
    const mapped = BD.reactions.mapReactionAtoms(rxn.reactants, rxn.products);
    return JSON.stringify({ balance: bal, mappedAtoms: mapped.mapped, stoichiometry: table }, null, 2);
  }

  if (cmd === 'markush') {
    const doc = await resolveInputToDoc(target, flags);
    const scaf = doc.molecules[0];
    // Allow passing SMILES with [U] or * or R1 placeholders -> convert * / U / labeled atoms
    const rList = Array.isArray(flags.r) ? flags.r : (flags.r ? [flags.r] : []);
    const rMap = {};
    for (const pair of rList) {
      const [k, v] = String(pair).split('=');
      if (k && v) rMap[k.trim()] = v.split(',').map(s => s.trim());
    }
    // attachment points without a number ([*], *, R, or [U] as older versions wrote them) become R1, R2… in turn;
    // [*:2] is R2 already
    const used = new Set(scaf.atoms.map(a => String(a.alias || '')).filter(l => /^R\d+$/.test(l)));
    let rIdx = 1;
    for (const a of scaf.atoms) {
      const lbl = String(a.alias || a.symbol || '');
      if (a.Z === 92 || (!(a.Z > 0) && (lbl === '*' || lbl === 'R'))) {
        while (used.has('R' + rIdx)) rIdx++;
        const name = 'R' + rIdx; used.add(name);
        a.alias = name; a.symbol = name; a.Z = 0;
      }
    }
    const analogs = BD.reactions.enumerateMarkush(scaf, rMap, { max: 32 });
    return JSON.stringify(analogs.map(m => ({ title: m.title, ...m.properties })), null, 2);
  }

  if (cmd === 'tautomers') {
    const doc = await resolveInputToDoc(target, flags);
    const tauts = BD.engine.findTautomers(doc.molecules[0], { max: 12 });
    return JSON.stringify(tauts.map(t => ({ rule: t.tautomerRule, smiles: t.smiles })), null, 2);
  }

  if (cmd === 'profile') {
    if (!target) throw new Error('profile needs a table: a file (.csv, .tsv, .txt, .xlsx, .ods) or its text');
    const { doc, warnings } = profileDoc(target, flags);
    const fmt = String(flags.to || 'svg').toLowerCase();
    const out = exportDoc(doc, fmt, flags);
    for (const w of warnings) process.stderr.write('note: ' + w + '\n');
    if (flags.out) {
      fs.writeFileSync(flags.out, out instanceof Uint8Array ? Buffer.from(out) : out);
      const prof = doc.profiles[0];
      return JSON.stringify({ ok: true, format: fmt, out: flags.out, bytes: out.length, points: prof.points.length, pathways: BD.profiles.pathsOf(prof).length, warnings });
    }
    if (out instanceof Uint8Array) return Buffer.from(out).toString('base64');
    return out;
  }

  if (cmd === 'plugins') {
    if (flags.run) {
      const doc = await resolveInputToDoc(pos[1] || 'c1ccccc1', flags);
      const res = await BD.plugins.runPlugin(flags.run, doc, doc.molecules[0]);
      return JSON.stringify(res, null, 2);
    }
    return JSON.stringify(BD.plugins.list(), null, 2);
  }

  throw new Error(`Unknown command "${cmd}". Run with --help.`);
}

if (require.main === module) {
  runCli(process.argv.slice(2))
    .then(out => { process.stdout.write(out + (out.endsWith('\n') ? '' : '\n')); })
    .catch(err => { process.stderr.write('bluemoldraft error: ' + err.message + '\n'); process.exit(1); });
}

module.exports = { resolveInputToDoc, runCli, profileDoc, exportDoc };
