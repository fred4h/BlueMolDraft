# Bundled chemistry libraries

BlueMolDraft runs with no downloads: these files are part of the program and are inlined into `dist/BlueMolDraft.html`
by `tools/build.py`. They are made from the npm packages by `tools/vendor_setup.py` (after `npm install`) and kept in
the repository, so that building BlueMolDraft needs only Python 3.

| File | Library | Version | Licence | Used for |
|---|---|---|---|---|
| `openchemlib-bundle.js` | [OpenChemLib](https://github.com/cheminfo/openchemlib-js) (Idorsia/Actelion, cheminfo), wrapped as a plain script with its MMFF94 and COD resources | 9.26.0 | BSD-3-Clause, see `LICENSE-openchemlib.txt` | SMILES, molfiles, 2D layout, stereo (CIP), properties, conformers and MMFF94, substructure search, MCS |
| `RDKit_minimal.js`, `RDKit_minimal.wasm` | [RDKit](https://www.rdkit.org) WebAssembly build (`@rdkit/rdkit`) | 2026.9.3 | BSD-3-Clause, see `LICENSE-rdkit.txt`; the build also contains code under the IUPAC/InChI-Trust licence (InChI) and the Boost Software License | InChI and InChIKey |

BlueMolDraft's own code is MIT-licensed (see `LICENSE` at the top of the repository); these licences allow the libraries
to be redistributed with it, provided their notices are kept.
