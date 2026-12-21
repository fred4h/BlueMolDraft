'use strict';
const assert = require('assert');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');
require(path.join(SRC, 'elements.js'));
require(path.join(SRC, 'styles.js'));
require(path.join(SRC, 'engine.js'));
require(path.join(SRC, 'reactions.js'));

const { engine, reactions } = globalThis.BD;

// 1. Reaction interpretation, balance, and stoichiometry grid
const sal = engine.parseSmiles('O=C(O)c1ccccc1O'); sal.atoms.forEach(a => { a.x -= 220; });
const ac2o = engine.parseSmiles('CC(=O)OC(C)=O'); ac2o.atoms.forEach(a => { a.x -= 120; });
const asp = engine.parseSmiles('CC(=O)Oc1ccccc1C(=O)O'); asp.atoms.forEach(a => { a.x += 220; });
const doc = {
  molecules: [sal, ac2o, asp],
  arrows: [{ id: 'a1', kind: 'forward', x1: -40, y1: 0, x2: 40, y2: 0 }]
};

const rxn = reactions.interpretReaction(doc);
assert.strictEqual(rxn.reactants.length, 2);
assert.strictEqual(rxn.products.length, 1);

const bal = reactions.analyzeBalance(rxn.reactants, rxn.products);
assert.strictEqual(bal.balanced, false);
assert.strictEqual(bal.delta.C, -2); // AcOH byproduct omitted on canvas
assert(bal.atomEconomy > 70 && bal.atomEconomy < 80);

let table = reactions.buildStoichiometry(doc);
assert.strictEqual(table.length, 3);
table[0].mmol = 2.0; // 2 mmol salicylic acid
table[1].equiv = 1.5; // 1.5 equiv Ac2O -> 3 mmol
table = reactions.recalculateStoichiometry(table);
assert(Math.abs(table[1].mmol - 3.0) < 0.01);
assert(table[1].volumeUl > 200); // Ac2O density lookup fills volume

// 2. Atom-atom mapping
const mapped = reactions.mapReactionAtoms([sal], [asp]);
assert(mapped.mapped >= 10);

// 3. Markush R-group enumeration from external substituent vertex
const scaf = engine.parseSmiles('c1ccccc1[U]');
const rAtom = scaf.atoms.find(a => a.Z === 92);
rAtom.alias = 'R1'; rAtom.symbol = 'R1'; rAtom.Z = 0;
const analogs = reactions.enumerateMarkush(scaf, { R1: ['Me', 'OMe', 'Cl'] });
assert.deepStrictEqual(analogs.map(m => m.properties.formula), ['C7H8', 'C7H8O', 'C6H5Cl']);

// 4. Collect series back into MCS core
const collected = reactions.collectMarkush(analogs);
assert(collected.coreMol.atoms.length >= 6);

console.log('test_reactions.js passed');
