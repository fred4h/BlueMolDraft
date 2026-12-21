'use strict';
const assert = require('assert');
const path = require('path');
const { execFileSync, spawn } = require('child_process');

const CLI = path.join(__dirname, '..', 'cli', 'bluemoldraft_cli.js');
const MCP = path.join(__dirname, '..', 'cli', 'bluemoldraft_mcp.js');

function runCliCmd(args) {
  return execFileSync('node', [CLI, ...args], { encoding: 'utf8', timeout: 15000 });
}

async function testMcpStdio() {
  const proc = spawn('node', [MCP], { stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '';
  const replies = [];
  proc.stdout.on('data', chunk => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line) replies.push(JSON.parse(line));
    }
  });

  const send = obj => proc.stdin.write(JSON.stringify(obj) + '\n');
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
  send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'inspect_molecule', arguments: { query: 'aspirin' } } });
  send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'export_drawing', arguments: { query: 'caffeine', format: 'svg', style: 'acs-1996' } } });
  send({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'run_plugin', arguments: { plugin_id: 'lipinski-veber-auditor', query: 'ibuprofen' } } });
  send({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'draw_energy_profile', arguments: { table: 'Name\tEnergy\tFrom\tPath\nR\t0\nTS1\t18\nP\t-5\nTS2\t24\tR\tB\nP\t\tTS2\tB', quantity: 'ΔG_{sol}' } } });

  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('MCP timeout')), 12000);
    const iv = setInterval(() => {
      if (replies.length >= 6) { clearTimeout(t); clearInterval(iv); resolve(); }
    }, 50);
  });
  proc.kill();

  const byId = new Map(replies.map(r => [r.id, r]));
  assert.strictEqual(byId.get(1).result.serverInfo.name, 'bluemoldraft-mcp');
  assert(byId.get(2).result.tools.length >= 8);
  const asp = JSON.parse(byId.get(3).result.content[0].text);
  assert.strictEqual(asp.formula, 'C9H8O4');
  assert.strictEqual(asp.inchiKey, 'BSYNRYMUTXBXSQ-UHFFFAOYSA-N');
  const svgOut = JSON.parse(byId.get(4).result.content[0].text);
  assert(svgOut.content.includes('<svg') && svgOut.content.includes('</svg>'));
  const plugOut = JSON.parse(byId.get(5).result.content[0].text);
  assert.strictEqual(plugOut.result.lipinskiViolations, 0);
  const pro = JSON.parse(byId.get(6).result.content[0].text);
  assert(pro.content.includes('<svg') && pro.points === 4 && pro.pathways.join() === 'B' && /TS2\t24\.0\tTS\tR\tB/.test(pro.table) && /ΔG/.test(pro.content));
}

async function main() {
  const insp = JSON.parse(runCliCmd(['inspect', 'CC(=O)Oc1ccccc1C(=O)O']));
  assert.strictEqual(insp.formula, 'C9H8O4');

  const svg = runCliCmd(['convert', 'caffeine', '--to', 'svg', '--style', 'acs-1996']);
  assert(svg.includes('<svg') && svg.includes('</svg>'));
  const eps = runCliCmd(['convert', 'aspirin', '--to', 'eps']);
  assert(eps.startsWith('%!PS-Adobe-3.0 EPSF-3.0'));
  const name = JSON.parse(runCliCmd(['inspect', 'but-2-ene']));
  assert.strictEqual(name.formula, 'C4H8');

  const rxn = JSON.parse(runCliCmd(['reaction', 'O=C(O)c1ccccc1O.CC(=O)OC(C)=O>>CC(=O)Oc1ccccc1C(=O)O', '--mmol', '2']));
  assert.strictEqual(rxn.stoichiometry.length, 3);

  const mku = JSON.parse(runCliCmd(['markush', 'c1ccccc1[U]', '--r', 'R1=Me,Cl']));
  assert.deepStrictEqual(mku.map(x => x.formula), ['C7H8', 'C6H5Cl']);

  const plugs = JSON.parse(runCliCmd(['plugins']));
  assert(plugs.length >= 3);

  // energy profiles from a table: a spreadsheet with two pathways, energies in hartree, mistakes reported
  const os = require('os'), fs = require('fs');
  const outSvg = path.join(os.tmpdir(), 'bmd-profile-test.svg');
  const prof = JSON.parse(runCliCmd(['profile', path.join(__dirname, 'fixtures', 'profile-table.xlsx'), '--to', 'svg', '--out', outSvg]));
  assert.strictEqual(prof.points, 8);
  assert.strictEqual(prof.pathways, 2);
  assert(/TS2b/.test(fs.readFileSync(outSvg, 'utf8')));
  const hartree = runCliCmd(['profile', 'R\t-1000.000\nTS1\t-999.970\nP\t-1000.012'.replace(/\\t/g, '\t').replace(/\\n/g, '\n'), '--hartree', 'kcal', '--to', 'cdxml']);
  assert(/>18\.8</.test(hartree) && />−7\.5</.test(hartree) && /BlueMolDraft energy profile/.test(hartree));
  let failed = false;
  try { execFileSync('node', [CLI, 'profile', 'R\tx', '--to', 'svg'], { encoding: 'utf8', timeout: 15000, stdio: 'pipe' }); } catch (e) { failed = /not a number/.test(String(e.stderr)); }
  assert(failed, 'a table with a mistake is an error');

  await testMcpStdio();
  console.log('test_cli_mcp.js passed');
}

main().catch(err => { console.error(err); process.exit(1); });
