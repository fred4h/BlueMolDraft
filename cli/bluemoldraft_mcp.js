#!/usr/bin/env node
/* BlueMolDraft stdio Model Context Protocol (MCP) Server (`bluemoldraft-mcp`).
 * Exposes deterministic chemical intelligence, nomenclature, NMR, MS isotopes, stoichiometry,
 * Markush enumeration, and SVG/CDXML/PDF rendering to AI assistants.
 */
'use strict';

const fs = require('fs');
const readline = require('readline');
const { resolveInputToDoc, profileDoc, exportDoc } = require('./bluemoldraft_cli.js');
const BD = globalThis.BD;

const TOOLS = [
  {
    name: 'inspect_molecule',
    description: 'Analyze a molecule (SMILES, IUPAC/common name, CAS, MOL, or CDXML) for formula, exact mass, MW, logP, logS, TPSA, HBD/HBA, pKa sites, CIP R/S & E/Z stereo, InChI/InChIKey, and valence diagnostics.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'SMILES, chemical name, CAS number, MOL block, or CDXML.' } },
      required: ['query']
    }
  },
  {
    name: 'name_to_structure',
    description: 'Convert an IUPAC name, common drug/reagent name, or CAS number into SMILES, MOL, and CDXML.',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string', description: 'Chemical name or CAS registry number.' } },
      required: ['name']
    }
  },
  {
    name: 'predict_nmr',
    description: 'Predict ¹H and ¹³C NMR chemical shifts (δ ppm), multiplets, J couplings, and atom environments.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'SMILES or chemical name.' } },
      required: ['query']
    }
  },
  {
    name: 'calc_isotopes',
    description: 'Calculate exact natural MS isotope envelope peaks for [M]+, [M+H]+, [M+Na]+, or [M-H]-.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        adduct: { type: 'string', enum: ['[M]+', '[M+H]+', '[M+Na]+', '[M-H]-'], default: '[M+H]+' }
      },
      required: ['query']
    }
  },
  {
    name: 'analyze_reaction',
    description: 'Compute reaction atom balance, atom economy %, atom-atom mapping, and a live stoichiometry reagent table.',
    inputSchema: {
      type: 'object',
      properties: {
        reaction: { type: 'string', description: 'Reaction SMILES (R1.R2>>P1) or CDXML/RXN content.' },
        limiting_mmol: { type: 'number', default: 1.0 }
      },
      required: ['reaction']
    }
  },
  {
    name: 'enumerate_markush',
    description: 'Enumerate Markush R-group combinations from a SMILES scaffold with dummy [*] attachment points.',
    inputSchema: {
      type: 'object',
      properties: {
        scaffold: { type: 'string', description: 'Scaffold SMILES using [*] for R1, R2... attachment sites.' },
        r_groups: { type: 'object', description: 'Map like {"R1": ["Me", "OMe", "Cl"]}' }
      },
      required: ['scaffold', 'r_groups']
    }
  },
  {
    name: 'export_drawing',
    description: 'Draw a molecule or reaction as a figure (SVG, PDF or EPS, sizes in points from the style) or write it as CDXML, molfile or .bdraft (optionally to out_path).',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        format: { type: 'string', enum: ['svg', 'cdxml', 'mol', 'bdraft', 'pdf', 'eps'], default: 'svg' },
        style: { type: 'string', enum: ['acs-1996', 'compact', 'slides', 'bluemoldraft-light', 'bluemoldraft-dark'], default: 'acs-1996', description: 'Drawing style; sizes in points as in ChemDraw (acs-1996: 14.4 pt bonds, Helvetica 10 pt).' },
        out_path: { type: 'string', description: 'Optional path to save output file.' }
      },
      required: ['query']
    }
  },
  {
    name: 'draw_energy_profile',
    description: 'Draw a free-energy (or potential-energy) profile from a table, as in the app: one row per point (Name, Energy, Type, From, Path, Note, Line, Step; tab-, semicolon- or comma-separated, a header row optional). A row joins the row above unless From names other points; the same name is the same point (branches and merges); names starting with TS are transition states (drawn as parabola tops), minima as levels; Path names a pathway (its own colour and legend entry). Energies may be absolute in hartree (energies: kcal, kj or ev) relative to a reference point. Returns the figure (SVG, PDF, EPS) or a ChemDraw XML / .bdraft file, and notes about the table.',
    inputSchema: {
      type: 'object',
      properties: {
        table: { type: 'string', description: 'The table as text (or the path of a .csv, .tsv, .txt, .xlsx or .ods file).' },
        energies: { type: 'string', enum: ['relative', 'kcal', 'kj', 'ev'], default: 'relative', description: 'relative: as typed; kcal/kj/ev: absolute energies in hartree converted to that unit, relative to reference.' },
        reference: { type: 'string', description: 'The name of the point at zero (energies in hartree); the first row by default.' },
        quantity: { type: 'string', description: 'The axis title, e.g. ΔG or ΔG_{sol} (rich text: _{} subscripts, ^{} superscripts).' },
        unit: { type: 'string', description: 'The unit on the axis, e.g. kcal mol^{−1}.' },
        format: { type: 'string', enum: ['svg', 'pdf', 'eps', 'cdxml', 'bdraft'], default: 'svg' },
        style: { type: 'string', enum: ['acs-1996', 'compact', 'slides', 'bluemoldraft-light', 'bluemoldraft-dark'], default: 'acs-1996' },
        out_path: { type: 'string', description: 'Optional path to save the output file.' }
      },
      required: ['table']
    }
  },
  {
    name: 'run_plugin',
    description: 'Run one of BlueMolDraft\'s built-in analysis plugins (lipinski-veber-auditor, green-chemistry-metrics, nmr-diagnostic-reporter).',
    inputSchema: {
      type: 'object',
      properties: {
        plugin_id: { type: 'string' },
        query: { type: 'string' }
      },
      required: ['plugin_id', 'query']
    }
  }
];

async function handleToolCall(name, args) {
  args = args || {};
  if (name === 'inspect_molecule') {
    const doc = await resolveInputToDoc(args.query);
    const mol = doc.molecules[0];
    const props = BD.engine.calcProperties(mol);
    const inchi = await BD.engine.getInchi(mol);
    const stereo = BD.engine.perceiveStereo(mol);
    const issues = BD.engine.checkChemistry(mol);
    return { resolvedName: BD.engine.structureToName(mol), ...props, ...inchi, stereo, issues };
  }
  if (name === 'name_to_structure') {
    const res = await BD.engine.nameToStructureAsync(args.name);
    const doc = { title: res.resolvedName, styleId: 'acs-1996', molecules: [res.mol], arrows: [], curvedArrows: [], annotations: [] };
    return {
      source: res.source,
      smiles: BD.engine.toSmiles(res.mol),
      mol: BD.engine.toMol(res.mol),
      cdxml: BD.cdxml.toCDXML(doc)
    };
  }
  if (name === 'predict_nmr') {
    const doc = await resolveInputToDoc(args.query);
    const nmr = BD.spectroscopy.predictNMR(doc.molecules[0]);
    return { proton: nmr.proton, carbon: nmr.carbon };
  }
  if (name === 'calc_isotopes') {
    const doc = await resolveInputToDoc(args.query);
    return {
      adduct: args.adduct || '[M+H]+',
      peaks: BD.spectroscopy.calcIsotopePattern(doc.molecules[0], { adduct: args.adduct || '[M+H]+' })
    };
  }
  if (name === 'analyze_reaction') {
    const doc = await resolveInputToDoc(args.reaction);
    const rxn = BD.reactions.interpretReaction(doc);
    const balance = BD.reactions.analyzeBalance(rxn.reactants, rxn.products);
    let table = BD.reactions.buildStoichiometry(doc);
    if (args.limiting_mmol && table.length) {
      const lim = table.find(r => r.limiting) || table[0];
      lim.mmol = Number(args.limiting_mmol) || 1.0;
      table = BD.reactions.recalculateStoichiometry(table);
    }
    const map = BD.reactions.mapReactionAtoms(rxn.reactants, rxn.products);
    return { balance, mappedAtoms: map.mapped, stoichiometry: table };
  }
  if (name === 'enumerate_markush') {
    const doc = await resolveInputToDoc(args.scaffold);
    const scaf = doc.molecules[0];
    let rIdx = 1;
    for (const a of scaf.atoms) {
      if (a.Z === 0 || a.symbol === '*' || a.symbol === 'R') {
        const lbl = `R${rIdx++}`;
        a.alias = lbl; a.symbol = lbl; a.Z = 0;
      }
    }
    const analogs = BD.reactions.enumerateMarkush(scaf, args.r_groups || {}, { max: 32 });
    return analogs.map(m => ({ title: m.title, ...m.properties }));
  }
  if (name === 'export_drawing') {
    const doc = await resolveInputToDoc(args.query, { style: args.style || 'acs-1996' });
    const fmt = (args.format || 'svg').toLowerCase();
    let payload;
    if (fmt === 'svg') payload = BD.render.exportSVG(doc);
    else if (fmt === 'cdxml') payload = BD.cdxml.toCDXML(doc);
    else if (fmt === 'mol') payload = BD.engine.toMol(doc.molecules[0]);
    else if (fmt === 'bdraft') payload = BD.cdxml.toBDraftJSON(doc);
    else if (fmt === 'pdf') payload = BD.render.exportPDF(doc);
    else if (fmt === 'eps') payload = BD.render.exportEPS(doc);
    else throw new Error(`Unsupported format "${fmt}"`);

    if (args.out_path) {
      fs.writeFileSync(args.out_path, payload instanceof Uint8Array ? Buffer.from(payload) : payload);
      return { ok: true, format: fmt, out_path: args.out_path, bytes: payload.length };
    }
    return {
      format: fmt,
      content: payload instanceof Uint8Array ? Buffer.from(payload).toString('base64') : payload,
      encoding: payload instanceof Uint8Array ? 'base64' : 'utf8'
    };
  }
  if (name === 'draw_energy_profile') {
    const { doc, warnings } = profileDoc(args.table, { hartree: args.energies && args.energies !== 'relative' ? args.energies : null, reference: args.reference,
      quantity: args.quantity, unit: args.unit, style: args.style });
    const fmt = (args.format || 'svg').toLowerCase(), payload = exportDoc(doc, fmt);
    const prof = doc.profiles[0], about = { points: prof.points.length, pathways: BD.profiles.pathsOf(prof).filter(Boolean), table: BD.profiles.tableOf(prof), warnings };
    if (args.out_path) {
      fs.writeFileSync(args.out_path, payload instanceof Uint8Array ? Buffer.from(payload) : payload);
      return Object.assign({ ok: true, format: fmt, out_path: args.out_path, bytes: payload.length }, about);
    }
    return Object.assign({ format: fmt, content: payload instanceof Uint8Array ? Buffer.from(payload).toString('base64') : payload, encoding: payload instanceof Uint8Array ? 'base64' : 'utf8' }, about);
  }
  if (name === 'run_plugin') {
    const doc = await resolveInputToDoc(args.query || 'c1ccccc1');
    return BD.plugins.runPlugin(args.plugin_id, doc, doc.molecules[0]);
  }
  throw new Error(`Unknown tool: ${name}`);
}

async function handleJsonRpc(msg) {
  if (!msg || typeof msg !== 'object') return null;
  const { id, method, params } = msg;
  if (method === 'notifications/initialized' || id === undefined) return null;

  try {
    let result;
    if (method === 'initialize') {
      result = {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'bluemoldraft-mcp', version: BD.version }
      };
    } else if (method === 'ping') {
      result = {};
    } else if (method === 'tools/list') {
      result = { tools: TOOLS };
    } else if (method === 'tools/call') {
      const data = await handleToolCall(params.name, params.arguments);
      result = { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
    } else {
      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
    }
    return { jsonrpc: '2.0', id, result };
  } catch (err) {
    return { jsonrpc: '2.0', id, error: { code: -32000, message: err.message } };
  }
}

if (require.main === module) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', async line => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const req = JSON.parse(trimmed);
      const res = await handleJsonRpc(req);
      if (res) process.stdout.write(JSON.stringify(res) + '\n');
    } catch (err) {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: err.message } }) + '\n');
    }
  });
}

module.exports = { TOOLS, handleToolCall, handleJsonRpc };
