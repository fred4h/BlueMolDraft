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

  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('MCP timeout')), 12000);
    const iv = setInterval(() => {
      if (replies.length >= 5) { clearTimeout(t); clearInterval(iv); resolve(); }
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

  await testMcpStdio();
  console.log('test_cli_mcp.js passed');
}

main().catch(err => { console.error(err); process.exit(1); });
