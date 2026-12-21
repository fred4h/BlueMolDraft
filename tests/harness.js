/* BlueMolDraft tests: loads src/ modules into the global BD (as the page does) and counts checks (BluePlot's harness). */
'use strict';
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, '..', 'src');
const ALL = ['util', 'elements', 'styles', 'imagex', 'zip', 'sheets', 'draw', 'engine', 'templates', 'profiles', 'shapes', 'render', 'cdxml', 'reactions', 'spectroscopy', 'plugins'];
function load(...names) {
  for (const n of (names.length ? names : ALL)) require(path.join(SRC, n + '.js'));
  const BD = globalThis.BD;
  BD.version = BD.version || require('../package.json').version;
  return BD;
}
let passed = 0, failed = 0;
const fails = [];
function check(name, cond, detail) {
  if (cond) passed++;
  else { failed++; fails.push(name + (detail !== undefined ? ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : '')); }
}
const near = (a, b, tol) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= (tol === undefined ? 1e-9 : tol) * Math.max(1, Math.abs(b));
function throws(name, fn, re) { try { fn(); check(name, false, 'no error'); } catch (e) { check(name, !re || re.test(e.message), e.message); } }
async function rejects(name, fn, re) { try { await fn(); check(name, false, 'no error'); } catch (e) { check(name, !re || re.test(e.message), e.message); } }
function done(suite) {
  for (const f of fails) console.log('  FAIL ' + f);
  console.log((failed ? '✗ ' : '✓ ') + suite + ': ' + passed + ' passed' + (failed ? ', ' + failed + ' failed' : ''));
  process.exitCode = failed ? 1 : 0;
}
const fixture = n => fs.readFileSync(path.join(__dirname, 'fixtures', n));
/** A painter that records what is drawn (for checking the drawing without pictures). */
function recorder() {
  const ops = [];
  const rec = kind => (...args) => ops.push({ kind, args });
  return { kind: 'record', ops, rect: rec('rect'), line: rec('line'), polyline: rec('polyline'), path: rec('path'), circle: rec('circle'), text: rec('text') };
}
module.exports = { load, check, near, throws, rejects, done, fixture, recorder };
