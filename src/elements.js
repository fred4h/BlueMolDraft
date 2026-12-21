/* BlueMolDraft — periodic table, isotopic abundances, CPK colors, and covalent/vdW radii.
 * Dual Browser + Node.js module attaching to BD.el.
 */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};

  const SYMBOLS = [
    'X',
    'H', 'He', 'Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne',
    'Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar',
    'K', 'Ca', 'Sc', 'Ti', 'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn', 'Ga', 'Ge', 'As', 'Se', 'Br', 'Kr',
    'Rb', 'Sr', 'Y', 'Zr', 'Nb', 'Mo', 'Tc', 'Ru', 'Rh', 'Pd', 'Ag', 'Cd', 'In', 'Sn', 'Sb', 'Te', 'I', 'Xe',
    'Cs', 'Ba', 'La', 'Ce', 'Pr', 'Nd', 'Pm', 'Sm', 'Eu', 'Gd', 'Tb', 'Dy', 'Ho', 'Er', 'Tm', 'Yb', 'Lu',
    'Hf', 'Ta', 'W', 'Re', 'Os', 'Ir', 'Pt', 'Au', 'Hg', 'Tl', 'Pb', 'Bi', 'Po', 'At', 'Rn',
    'Fr', 'Ra', 'Ac', 'Th', 'Pa', 'U', 'Np', 'Pu', 'Am', 'Cm', 'Bk', 'Cf', 'Es', 'Fm', 'Md', 'No', 'Lr',
    'Rf', 'Db', 'Sg', 'Bh', 'Hs', 'Mt', 'Ds', 'Rg', 'Cn', 'Nh', 'Fl', 'Mc', 'Lv', 'Ts', 'Og'
  ];

  const NAMES = [
    'Dummy',
    'Hydrogen', 'Helium', 'Lithium', 'Beryllium', 'Boron', 'Carbon', 'Nitrogen', 'Oxygen', 'Fluorine', 'Neon',
    'Sodium', 'Magnesium', 'Aluminium', 'Silicon', 'Phosphorus', 'Sulfur', 'Chlorine', 'Argon',
    'Potassium', 'Calcium', 'Scandium', 'Titanium', 'Vanadium', 'Chromium', 'Manganese', 'Iron', 'Cobalt', 'Nickel',
    'Copper', 'Zinc', 'Gallium', 'Germanium', 'Arsenic', 'Selenium', 'Bromine', 'Krypton',
    'Rubidium', 'Strontium', 'Yttrium', 'Zirconium', 'Niobium', 'Molybdenum', 'Technetium', 'Ruthenium', 'Rhodium',
    'Palladium', 'Silver', 'Cadmium', 'Indium', 'Tin', 'Antimony', 'Tellurium', 'Iodine', 'Xenon',
    'Caesium', 'Barium', 'Lanthanum', 'Cerium', 'Praseodymium', 'Neodymium', 'Promethium', 'Samarium', 'Europium',
    'Gadolinium', 'Terbium', 'Dysprosium', 'Holmium', 'Erbium', 'Thulium', 'Ytterbium', 'Lutetium',
    'Hafnium', 'Tantalum', 'Tungsten', 'Rhenium', 'Osmium', 'Iridium', 'Platinum', 'Gold', 'Mercury', 'Thallium',
    'Lead', 'Bismuth', 'Polonium', 'Astatine', 'Radon', 'Francium', 'Radium', 'Actinium', 'Thorium', 'Protactinium',
    'Uranium', 'Neptunium', 'Plutonium', 'Americium', 'Curium', 'Berkelium', 'Californium', 'Einsteinium', 'Fermium',
    'Mendelevium', 'Nobelium', 'Lawrencium', 'Rutherfordium', 'Dubnium', 'Seaborgium', 'Bohrium', 'Hassium',
    'Meitnerium', 'Darmstadtium', 'Roentgenium', 'Copernicium', 'Nihonium', 'Flerovium', 'Moscovium', 'Livermorium',
    'Tennessine', 'Oganesson'
  ];

  const COV = [
    0.30,
    0.31, 0.28, 1.28, 0.96, 0.84, 0.76, 0.71, 0.66, 0.57, 0.58,
    1.66, 1.41, 1.21, 1.11, 1.07, 1.05, 1.02, 1.06,
    2.03, 1.76, 1.70, 1.60, 1.53, 1.39, 1.39, 1.32, 1.26, 1.24, 1.32, 1.22, 1.22, 1.20, 1.19, 1.20, 1.20, 1.16,
    2.20, 1.95, 1.90, 1.75, 1.64, 1.54, 1.47, 1.46, 1.42, 1.39, 1.45, 1.44, 1.42, 1.39, 1.39, 1.38, 1.39, 1.40,
    2.44, 2.15, 2.07, 2.04, 2.03, 2.01, 1.99, 1.98, 1.98, 1.96, 1.94, 1.92, 1.92, 1.89, 1.90, 1.87, 1.87,
    1.75, 1.70, 1.62, 1.51, 1.44, 1.41, 1.36, 1.36, 1.32, 1.45, 1.46, 1.48, 1.40, 1.50, 1.50,
    2.60, 2.21, 2.15, 2.06, 2.00, 1.96, 1.90, 1.87, 1.80, 1.69
  ];

  const VDW_KNOWN = {
    1: 1.20, 2: 1.40, 3: 1.82, 4: 1.53, 5: 1.92, 6: 1.70, 7: 1.55, 8: 1.52, 9: 1.47, 10: 1.54,
    11: 2.27, 12: 1.73, 13: 1.84, 14: 2.10, 15: 1.80, 16: 1.80, 17: 1.75, 18: 1.88, 19: 2.75, 20: 2.31,
    26: 2.00, 27: 2.00, 28: 1.63, 29: 1.40, 30: 1.39, 31: 1.87, 32: 2.11, 33: 1.85, 34: 1.90, 35: 1.85, 36: 2.02,
    46: 1.63, 47: 1.72, 48: 1.58, 50: 2.17, 53: 1.98, 54: 2.16, 78: 1.75, 79: 1.66, 80: 1.55, 82: 2.02
  };

  const COLORS_HEX = {
    1: '9FB3C8', 2: 'D9FFFF', 3: 'CC80FF', 4: 'C2FF00', 5: 'FFB5B5', 6: '909090', 7: '3050F8', 8: 'FF0D0D', 9: '27C93F', 10: 'B3E3F5',
    11: 'AB5CF2', 12: '8AFF00', 13: 'BFA6A6', 14: 'F0C8A0', 15: 'FF8000', 16: 'D4A017', 17: '1AB21A', 18: '80D1E3',
    19: '8F40D4', 20: '3DFF00', 22: 'BFC2C7', 24: '8A99C7', 25: '9C7AC7', 26: 'E06633', 27: 'F090A0',
    28: '50D050', 29: 'C88033', 30: '7D80B0', 33: 'BD80E3', 34: 'FFA100', 35: 'A62929',
    44: '248F8F', 45: '0A7D8C', 46: '006985', 47: 'C0C0C0', 50: '668080', 53: '940094', 54: '429EB0',
    74: '2194D6', 76: '266696', 77: '175487', 78: '9FA8C7', 79: 'FFD123', 80: 'B8B8D0', 82: '575961'
  };

  // Publication-friendly 2D colors (darker contrast on white paper, crisp on dark navy)
  const HEX_2D_LIGHT = {
    6: '#182233', 7: '#1d4ed8', 8: '#dc2626', 9: '#15803d', 15: '#c2410c', 16: '#a16207',
    17: '#15803d', 35: '#991b1b', 53: '#7e22ce', 5: '#be185d', 14: '#92400e',
    26: '#b45309', 29: '#b45309', 46: '#0e7490', 78: '#475569', 1: '#334155'
  };
  const HEX_2D_DARK = {
    6: '#e2e8f0', 7: '#60a5fa', 8: '#f87171', 9: '#4ade80', 15: '#fb923c', 16: '#facc15',
    17: '#4ade80', 35: '#f87171', 53: '#c084fc', 5: '#f472b6', 14: '#fdba74',
    26: '#fb923c', 29: '#fbbf24', 46: '#22d3ee', 78: '#cbd5e1', 1: '#cbd5e1'
  };

  const MASS = [
    0,
    1.008, 4.0026, 6.94, 9.0122, 10.81, 12.011, 14.007, 15.999, 18.998, 20.180,
    22.990, 24.305, 26.982, 28.085, 30.974, 32.06, 35.45, 39.948,
    39.098, 40.078, 44.956, 47.867, 50.942, 51.996, 54.938, 55.845, 58.933, 58.693, 63.546, 65.38,
    69.723, 72.630, 74.922, 78.971, 79.904, 83.798,
    85.468, 87.62, 88.906, 91.224, 92.906, 95.95, 98, 101.07, 102.91, 106.42, 107.87, 112.41,
    114.82, 118.71, 121.76, 127.60, 126.90, 131.29,
    132.91, 137.33, 138.91, 140.12, 140.91, 144.24, 145, 150.36, 151.96, 157.25, 158.93, 162.50, 164.93,
    167.26, 168.93, 173.05, 174.97, 178.49, 180.95, 183.84, 186.21, 190.23, 192.22, 195.08, 196.97, 200.59,
    204.38, 207.2, 208.98, 209, 210, 222,
    223, 226, 227, 232.04, 231.04, 238.03, 237, 244, 243, 247, 247, 251, 252, 257, 258, 259, 266,
    267, 268, 269, 270, 277, 278, 281, 282, 285, 286, 289, 290, 293, 294, 294
  ];

  // Exact masses and natural abundances [mass, fraction] for MS isotope pattern simulation
  const ISOTOPES = {
    1: [[1.007825032, 0.999885], [2.014101778, 0.000115]],
    5: [[10.01293695, 0.199], [11.00930536, 0.801]],
    6: [[12.0, 0.9893], [13.00335484, 0.0107]],
    7: [[14.003074004, 0.99636], [15.000108899, 0.00364]],
    8: [[15.99491462, 0.99757], [16.999131757, 0.00038], [17.999159613, 0.00205]],
    9: [[18.998403163, 1.0]],
    11: [[22.98976928, 1.0]],
    12: [[23.9850417, 0.7899], [24.98583692, 0.1000], [25.98259293, 0.1101]],
    14: [[27.97692653, 0.92223], [28.97649466, 0.04685], [29.97377014, 0.03092]],
    15: [[30.973761998, 1.0]],
    16: [[31.972071174, 0.9499], [32.97145891, 0.0075], [33.967867004, 0.0425], [35.96708071, 0.0001]],
    17: [[34.968852682, 0.7576], [36.965902602, 0.2424]],
    19: [[38.96370649, 0.932581], [40.96182526, 0.067302]],
    20: [[39.96259086, 0.96941], [43.95548156, 0.02086]],
    26: [[53.939609, 0.05845], [55.934936, 0.91754], [56.935393, 0.02119], [57.933274, 0.00282]],
    29: [[62.9295977, 0.6915], [64.9277897, 0.3085]],
    30: [[63.929142, 0.4917], [65.926034, 0.2773], [66.927127, 0.0410], [67.924844, 0.1845]],
    34: [[73.922476, 0.0089], [75.919214, 0.0937], [76.919914, 0.0763], [77.917309, 0.2377], [79.916521, 0.4961], [81.916700, 0.0873]],
    35: [[78.9183376, 0.5069], [80.9162897, 0.4931]],
    46: [[101.9056, 0.0102], [103.9040, 0.1114], [104.9051, 0.2233], [105.9035, 0.2733], [107.9039, 0.2646], [109.9052, 0.1172]],
    47: [[106.905092, 0.51839], [108.904756, 0.48161]],
    53: [[126.9044719, 1.0]],
    78: [[191.9610, 0.00782], [193.9627, 0.3286], [194.9648, 0.3378], [195.9649, 0.2524], [197.9679, 0.07356]],
    79: [[196.9665688, 1.0]]
  };

  const DEFAULT_VALENCES = {
    1: [1], 5: [3], 6: [4], 7: [3, 5], 8: [2], 9: [1],
    14: [4], 15: [3, 5], 16: [2, 4, 6], 17: [1, 3, 5, 7],
    33: [3, 5], 34: [2, 4, 6], 35: [1, 3, 5, 7], 53: [1, 3, 5, 7]
  };

  const ELECTRONEGATIVITY = {
    1: 2.20, 5: 2.04, 6: 2.55, 7: 3.04, 8: 3.44, 9: 3.98,
    14: 1.90, 15: 2.19, 16: 2.58, 17: 3.16, 35: 2.96, 53: 2.66
  };

  const N = SYMBOLS.length;
  const covalent = new Float32Array(N);
  const vdw = new Float32Array(N);
  const color = [];
  const mass = new Float64Array(N);
  const monoMass = new Float64Array(N);
  const lookup = Object.create(null);

  for (let z = 0; z < N; z++) {
    covalent[z] = z < COV.length ? COV[z] : 1.6;
    vdw[z] = VDW_KNOWN[z] || (z === 0 ? 1.0 : 2.0);
    const hex = COLORS_HEX[z] || (z === 0 ? '4F8CFF' : 'FF1493');
    color.push([
      parseInt(hex.slice(0, 2), 16) / 255,
      parseInt(hex.slice(2, 4), 16) / 255,
      parseInt(hex.slice(4, 6), 16) / 255
    ]);
    mass[z] = z < MASS.length ? MASS[z] : 0;
    const iso = ISOTOPES[z];
    if (iso && iso.length) {
      let best = iso[0];
      for (const p of iso) if (p[1] > best[1]) best = p;
      monoMass[z] = best[0];
    } else {
      monoMass[z] = mass[z];
    }
    lookup[SYMBOLS[z].toLowerCase()] = z;
  }
  ['x', 'xx', 'r', 'r1', 'r2', 'r3', 'r4', 'a', 'q'].forEach(k => { lookup[k] = 0; });

  /** Atomic number of an element symbol ('C', 'Cl', 'cl', '8'); -1 for anything else. Only whole symbols count:
   *  'OH', 'Boc' or 'Ph' are labels, not elements (an earlier version read 'Boc' as boron and 'Ph' as phosphorus). */
  function toZ(label) {
    if (label === null || label === undefined) return -1;
    const s = String(label).trim();
    if (!s) return -1;
    if (/^\d+$/.test(s)) {
      const z = parseInt(s, 10);
      return z >= 0 && z < N ? z : -1;
    }
    if (s.length > 1 && s.slice(1) !== s.slice(1).toLowerCase()) return -1;   // 'CO' is not cobalt
    const lower = s.toLowerCase();
    return lower in lookup ? lookup[lower] : -1;
  }

  // valence electrons of the main-group elements that take implicit hydrogens
  const VALENCE_E = { 1: 1, 5: 3, 6: 4, 7: 5, 8: 6, 9: 7, 13: 3, 14: 4, 15: 5, 16: 6, 17: 7, 31: 3, 32: 4, 33: 5, 34: 6, 35: 7, 50: 4, 51: 5, 52: 6, 53: 7 };
  const SECOND_ROW = new Set([1, 5, 6, 7, 8, 9]);
  /** Implicit hydrogens of an atom from its element, the sum of its bond orders, its charge and radical (MDL codes
   *  1 singlet, 2 doublet, 3 triplet, or OpenChemLib's 16/32/48). Charges change the valence as the electrons do
   *  (N+ and B- take four bonds, O+ three, O- one); elements of the third row and below may also take two or four
   *  more bonds (P 3/5, S 2/4/6, Cl 1/3/5/7). Metals and noble gases take none. */
  function implicitH(z, used, charge, radical) {
    const ve = VALENCE_E[z];
    if (!ve) return 0;
    const e = ve - (charge || 0);
    if (e < 1 || e > 7) return 0;
    const unpaired = radical === 2 || radical === 32 ? 1 : radical ? 2 : 0;
    let v = (e <= 4 ? e : 8 - e) - unpaired;
    const u = Math.round(used || 0);
    if (u <= v) return Math.max(0, v - u);
    if (!SECOND_ROW.has(z) && e > 4) {
      while (v < u && v + 2 <= e - unpaired) v += 2;
      if (u <= v) return v - u;
    }
    return 0;
  }

  function symbol(z) { return z >= 0 && z < N ? SYMBOLS[z] : '?'; }
  function name(z) { return z >= 0 && z < N ? NAMES[z] : 'Unknown'; }
  function colorHex2D(z, dark) {
    const map = dark ? HEX_2D_DARK : HEX_2D_LIGHT;
    if (map[z]) return map[z];
    if (COLORS_HEX[z]) return '#' + COLORS_HEX[z];
    return dark ? '#cbd5e1' : '#182233';
  }
  function isotopesOf(z) {
    if (ISOTOPES[z]) return ISOTOPES[z];
    const m = monoMass[z] || mass[z] || 0;
    return [[m, 1.0]];
  }

  BD.el = {
    SYMBOLS, NAMES, covalent, vdw, color, mass, monoMass,
    DEFAULT_VALENCES, ELECTRONEGATIVITY,
    toZ, symbol, name, colorHex2D, isotopesOf, implicitH, count: N
  };
})(typeof window !== 'undefined' ? window : globalThis);
