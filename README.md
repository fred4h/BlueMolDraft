# BlueMolDraft

**Chemical structures and reaction schemes for publications** — a desktop program for Linux, Windows and macOS in
the spirit of ChemDraw and ChemSketch, built the same way as [BlueMolecule](https://github.com/fred4h/BlueMolecule)
and [BluePlot](https://github.com/fred4h/BlueMolPlot): one plain-JavaScript page, wrapped by [Tauri 2](https://tauri.app)
in a native window with its own icon, installers, "Open with" entries and a built-in updater. (It was called
BlueDraft until December 2026; drawings saved then open as they are.)

> **A vibe-coded project.** BlueMolDraft's code was written by AI assistants from its author's instructions: its first
> version with another coding assistant, and from version 0.1.0 by Claude (Anthropic), which reviewed and rebuilt it
> ([what the review found](docs/review-2026-12.md)). Names, formulas and masses are checked by automated tests against
> OpenChemLib and RDKit, and the interface by tests in a real browser — but, as with any software, check what you
> publish: the drawing, the name and the numbers.

![A reaction scheme in the ACS style, with its stoichiometry table](docs/images/scheme.png)

## What it does

![An energy profile with two pathways, made from a table and drawn to scale](docs/images/energy-profile.png)

**Drawing**
- Bonds (single, double, triple, wedge, hash, wavy; bold ones from ChemDraw files), zig-zag chains, rings (3 to 8, benzene), fused rings on a
  bond or sprouted from an atom; elements from a bar or a key over an atom (C N O S P F, L for Cl, B for Br, I, H);
  charges; abbreviations (Ph, OMe, CO2Me, Boc, Fmoc, Ts, OTf…) and R-groups.
- Labels drawn as chemists write them: OH and HO, NH₂ and H₂N, the H of a ring NH above or below, charges and isotopes
  as superscripts, abbreviations reading away from their bond (MeO₂C). Double bonds inside rings, centred C=O.
- Reaction arrows (reaction, equilibrium, resonance, retrosynthesis, no reaction) with conditions above and below,
  curved electron-pushing arrows and fishhooks, text with subscripts, superscripts and Greek letters, boxes,
  TLC plates, quiz grids and glassware stencils. Ctrl+→ starts a reaction from a molecule, as in ChemDraw.
- **Energy profiles** drawn to scale, from a **table** of names and energies (typed, pasted from a spreadsheet, or
  opened from CSV, Excel or OpenDocument files; energies in hartree converted): branches and pathways that join
  again, each pathway in its own colour with a legend, minima as levels, transition states as parabola tops. Then
  drag points and texts, resize, restyle lines, or change the table again without losing what you did by hand
  ([guide](docs/energy-profiles.md)). Profiles can also be clicked in by hand. A **pen** for free curves and lines,
  as ChemDraw's.
- Select, move (a molecule, a selection or one atom), delete, copy and paste, undo and redo; a bond drawn onto another
  molecule joins them. Unsaved drawings are recovered after a crash.
- **Styles** given like ChemDraw's document settings: ACS Document 1996 (14.4 pt bonds, 0.6 pt lines, Helvetica
  10 pt), Compact, Slides and posters, BlueMolDraft Light and Dark.

**Chemistry**
- Formula, exact mass and molecular weight, elemental analysis, logP, logS, TPSA, H-bond donors and acceptors,
  Lipinski's rule of five, drug-likeness; CIP R/S and E/Z; valence and charge checks; tautomers; rough pKa sites.
- SMILES, InChI and InChIKey; substructure highlighting; clean-up of the 2D layout; a 3D model minimised with MMFF94.
- Names to structures: a list of common compounds, drugs, solvents and reagents (with CAS numbers), simple systematic
  names read exactly (propan-2-ol, but-2-ene, 4-chlorobenzoic acid), and PubChem when you allow it. Structures to
  names for the list and for unbranched chains — no name rather than a wrong one.
- Reactions: stoichiometry table (equivalents, mmol, mass, volume, limiting reagent), balance, atom economy, atom
  mapping; Markush R-group enumeration.
- MS isotope patterns of [M]⁺, [M+H]⁺, [M+Na]⁺ and [M−H]⁻, a fragmentation cutter, and estimated ¹H and ¹³C NMR shifts
  (simple increment rules, for orientation).

**Files**
- BlueMolDraft documents (`.bdraft`), ChemDraw XML (`.cdxml`), molfiles (`.mol`), SD files (`.sdf`), reaction files
  (`.rxn`), SMILES files (`.smi`, one structure per line with its name), HELM peptides.
- Figures as SVG, PDF and EPS (vector, text stays text) and PNG, TIFF and JPEG at any resolution, with a transparent
  background if wanted; sizes follow the style.

**With BlueMolecule and BlueMolPlot**: **File › Open in BlueMolecule (3D)** builds the drawing in 3D in
[BlueMolecule](https://github.com/fred4h/BlueMolecule); **→ BlueMolPlot** above the spectra sends them to
[BlueMolPlot](https://github.com/fred4h/BlueMolPlot) as a worksheet and a graph; structures sent from BlueMolecule open
here as drawings. See [the Blue link](docs/blue-link.md).

**For scripts and AI assistants**: a command line (`node cli/bluemoldraft_cli.js`) and an MCP server
(`node cli/bluemoldraft_mcp.js`) with the same chemistry and drawing, energy profiles from tables included, and an
agent skill (`skills/bluemoldraft/SKILL.md`).

Not there (yet): binary ChemDraw files (`.cdx`), ChemSketch files, a structure-to-name generator beyond chains,
journal styles other than ACS with verified values. The [review](docs/review-2026-12.md) lists what comes next.

## Install

Download the latest release from the
**[Releases page](https://github.com/fred4h/BlueMolDraft/releases/latest)**. BlueMolDraft is a desktop program of its own (its own
window and icon, not a browser tab) with a built-in updater:

| System | Download | Install |
|---|---|---|
| Any 64-bit Linux, Arch included | `BlueMolDraft_VERSION_amd64.AppImage` | `chmod +x` it and run it; it updates itself |
| Ubuntu, Kubuntu, Debian… | `BlueMolDraft_VERSION_amd64.deb` | `sudo apt install ./BlueMolDraft_VERSION_amd64.deb` |
| Windows 10 and 11 | `BlueMolDraft_VERSION_x64-setup.exe` | Run it (no administrator rights needed); the first time, SmartScreen asks: *More info › Run anyway* ([details](docs/installation.md#windows)) |
| macOS 10.15 or later, Apple silicon and Intel | `BlueMolDraft_VERSION_universal.dmg` | Drag BlueMolDraft into Applications; the first time, open it with right-click › *Open* ([details](docs/installation.md#macos)) |

**Updates**: Help › Check for updates… asks GitHub for the latest release, as BlueMolecule and BluePlot do. A new
version is installed only after its signature is checked. BlueMolDraft also checks when it starts, unless you untick
that ([details](docs/installation.md#updates)).

**Build it yourself**: on Arch Linux, `packaging/arch/PKGBUILD` makes a native package (`makepkg -si`); on other
Linux systems `tools/install-linux.sh` installs into `~/.local`. Builds from source do not update themselves. Details,
uninstalling and troubleshooting: [docs/installation.md](docs/installation.md).

**Without installing anything**: open `BlueMolDraft.html` (from a release, or `dist/BlueMolDraft.html` after a build) in
Chrome, Edge or Firefox. Everything works offline except the system's own Open and Save dialogs and the updater.

## Use

Start drawing on the welcome aspirin, or type a name, a CAS number or SMILES in the Build panel. The
[user guide](docs/user-guide.md) explains drawing, labels, reactions, figures and files; F1 lists the keyboard and
mouse shortcuts.

## Build and test

```bash
python3 tools/build.py                       # dist/BlueMolDraft.html, desktop/www/ and the icons (Python 3 only)
for t in tests/test_*.js; do node "$t"; done # the chemistry, drawing and files (Node.js 18 or newer)
npm install --no-save playwright@1 && npx playwright install chromium
node tests/browser_test.js                   # the interface in Chromium; screenshots in /tmp/bdui
node tests/browser_tauri_bridge_test.js      # the desktop side of the page and the updater, with a stand-in for Tauri
```

The desktop app: `cd desktop && npx @tauri-apps/cli@2 build` (see [desktop/README.md](desktop/README.md)). How the
code is organised, the tests, releases and the update key: [docs/developer-guide.md](docs/developer-guide.md).

## License

MIT © 2026 Frederico Henrique Do. C. R. Ferreira — see [LICENSE](LICENSE). The bundled OpenChemLib and RDKit are
BSD-licensed ([src/vendor/README.md](src/vendor/README.md)).
