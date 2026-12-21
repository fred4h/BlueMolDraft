'use strict';
const assert = require('assert');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');
require(path.join(SRC, 'elements.js'));
require(path.join(SRC, 'styles.js'));
require(path.join(SRC, 'engine.js'));
require(path.join(SRC, 'spectroscopy.js'));

const { engine, spectroscopy } = globalThis.BD;

// 1. ¹H and ¹³C NMR prediction on ethyl acetate (CC(=O)OCC)
const etoac = engine.parseSmiles('CC(=O)OCC');
const nmr = spectroscopy.predictNMR(etoac);
assert(nmr.proton.length === 3);
assert(nmr.carbon.some(c => c.shift > 165)); // ester carbonyl ~171.5 ppm
const och2 = nmr.proton.find(p => p.environment === 'O-CH');
assert(och2 && och2.shift > 3.5 && och2.multiplet === 'q');
const ch3 = nmr.proton.find(p => p.integration === 3 && p.multiplet === 't');
assert(ch3 && ch3.shift < 1.5);
assert.strictEqual(nmr.protonCurve.xs.length, 360);

// 2. Isotope pattern accuracy for bromochlorobenzene (M vs M+2 intensity ratio)
const bcb = engine.parseSmiles('Clc1ccc(Br)cc1');
const iso = spectroscopy.calcIsotopePattern(bcb, { adduct: '[M]+' });
assert(iso.length >= 3);
// [M+2] (~191.92) should be taller than [M] (~189.92) due to 79Br/81Br + 35Cl/37Cl
assert(iso[0].intensity > 70 && iso[0].intensity < 85);
assert.strictEqual(iso[2].intensity, 100);

// 3. Mass fragmentation cleaver on a simple linear molecule (CC(=O)Oc1ccccc1)
const phAc = engine.parseSmiles('CC(=O)Oc1ccccc1');
// Clean horizontal layout and slice vertically through center of molecule
const cleaned = engine.clean2D(phAc, { bondLength: 40 });
let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
cleaned.atoms.forEach(a => {
  minY = Math.min(minY, a.y); maxY = Math.max(maxY, a.y);
  minX = Math.min(minX, a.x); maxX = Math.max(maxX, a.x);
});
const midX = (minX + maxX) / 2;
const cleaved = spectroscopy.cleaveByLine(cleaned, midX, minY - 40, midX, maxY + 40);
assert(cleaved.cutBonds.length >= 1);
assert(cleaved.fragments.length >= 2);
assert(cleaved.fragments.every(f => f.radicalExactMass > 10));

console.log('test_spectroscopy.js passed');
