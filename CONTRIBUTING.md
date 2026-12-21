# Contributing

Thank you for helping. BlueMolDraft is a vibe-coded project: most of its code was written by AI assistants from its
author's instructions, and changes are welcome in the same way as in any other project.

- **Problems**: open an issue with what you did, what you expected and what happened; attach the drawing if you can
  (`.bdraft`, or the ChemDraw or molfile that does not open right) and, for the desktop app, its log file (see
  docs/installation.md).
- **Drawings that look wrong** (a label, a bond, an exported figure): please attach the same structure drawn in
  ChemDraw or another program as a picture or a `.cdxml`, so that it can be added to the tests.
- **Chemistry that looks wrong** (a name, a formula, a descriptor): please give the value of another program (RDKit,
  ChemDraw, PubChem…).
- **Code**: keep to plain JavaScript in `src/` (no frameworks, no dependencies at run time other than OpenChemLib and
  RDKit in `src/vendor/`), add a test in `tests/`, and run `for t in tests/test_*.js; do node "$t"; done`,
  `node tests/browser_test.js` and `node tests/browser_tauri_bridge_test.js` before sending a pull request
  ([developer guide](docs/developer-guide.md)). Text in the interface is plain, short English.
