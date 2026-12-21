# Changes

## Unreleased

- **Energy profiles from a table** ([guide](docs/energy-profiles.md)): Insert › Energy profile from a table… opens a
  table editor with a grid (Name, Energy, Type, From, Path, Note, Line, Step), a preview as the profile will print,
  and the settings. Each row joins the row above; From makes branches and merges; the same name is the same point, so
  pathways join again; Path names a pathway, drawn in its own colour with a legend. Points go in columns along the
  longest route, so parallel steps of two pathways line up (Step fixes a column). Tables are typed, pasted from a
  spreadsheet, or opened from `.csv`, `.tsv`, `.txt`, `.xlsx` and `.ods` files (also with File › Open); tables aligned
  with spaces are read too. Absolute energies in hartree are converted to kcal mol⁻¹, kJ mol⁻¹ or eV relative to a
  chosen point. Mistakes are shown on their rows before anything is drawn.
- Editing a profile: double-click its axes for its table — changes keep the points and texts moved by hand, colours
  and line styles (or *Lay out again* from the table). With the profile tool, drag a value or a name to move that text,
  and drag the handle at the top-right corner of the axes to resize the profile (Shift keeps its proportions). The
  point dialog has a note (a second line under the name), the pathway and a colour of the point's own, and puts moved
  texts back in their places.
- Texts of a profile no longer overlap each other: all are placed together, keeping off every line and level.
- ChemDraw XML: profiles are written in the colours of their pathways, with the legend; the moved texts and the step
  between columns come back when the file is read again.
- Command line: `bluemoldraft profile <table> --to svg|pdf|eps|cdxml|bdraft` (with `--hartree` and `--reference`);
  MCP server: the tool `draw_energy_profile`.
- Dialogs: Ctrl+Enter (⌘↩) presses OK.

## 0.1.0 — not released yet

The program is called **BlueMolDraft** (BlueDraft until December 2026); its repository is fred4h/BlueMolDraft.

The first version in the Blue suite, rebuilt from the earlier prototype on the basis of BluePlot and
BlueMolecule ([review](docs/review-2026-12.md)).

- Drawing: bonds, chains that zig-zag by themselves, rings fused on bonds and grown from atoms, wedges and hashes,
  labels and abbreviations (double-click an atom), charges, element keys as in ChemDraw (C, N, O, S, P, F, L, B, I, H;
  1, 2, 3 for bond orders), joining molecules by dropping a bond or an atom on them, copy and paste inside the drawing
  and as SMILES for other programs, undo and redo, zoom at the pointer.
- Labels as in journal figures: hydrogens on heteroatoms (OH and HO, NH₂ and H₂N, NH above or below), the element
  centred on its atom, bonds stopping short of labels, double bonds inside rings, charges and isotopes as superscripts.
- Styles with ChemDraw's sizes in points: ACS Document 1996 (14.4 pt bonds, 0.6 pt lines, Helvetica 10 pt), Compact,
  Slides and posters, BlueMolDraft Light and Dark.
- Figures in SVG, PDF and EPS (text stays text, same sizes as in the style) and PNG, TIFF and JPEG at the resolution
  set in File › Figure settings; Edit › Copy as SVG.
- Files: BlueMolDraft drawings (`.bdraft`), ChemDraw XML (`.cdxml`: structures, labels, wedges and hashes, arrows with
  their conditions, text; read and written), molfiles, SD files, reaction files, SMILES files, HELM. Open several
  files at once, by dropping them on the window or from the file manager.
- Reactions: arrows with conditions, curved arrows and fishhooks, the stoichiometry table, balance, atom economy,
  atom mapping, Markush libraries; Ctrl+→ copies a molecule after a new arrow.
- Chemistry: properties, CIP descriptors, chemistry checks (unknown labels too), tautomers, names of common compounds
  and of unbranched chains, systematic names read for simple chains, InChI and InChIKey through RDKit, 3D models
  minimised with MMFF94, isotope patterns and estimated NMR shifts.
- Unsaved drawings are recovered after a crash; the title shows unsaved changes; closing asks before discarding.
- The desktop app for Linux (AppImage, `.deb`, Arch package), Windows and macOS, with its own icon, file
  associations, one window for all files and signed updates from GitHub releases (Help › Check for updates).
- The single-file `BlueMolDraft.html` that runs in a browser without installing anything, RDKit included.
- The command line (`bluemoldraft`) and the MCP server (`bluemoldraft-mcp`) draw figures with the same code as the program.
- Energy profiles: free-energy diagrams drawn to scale, by clicking (minima as levels, transition states as the tops
  of parabolas, dashed lines between minima) or from a table of names and energies pasted from a spreadsheet; points
  dragged to new energies, named and typed exactly; branches; axes with ΔG and units; texts kept off the lines;
  saved in `.bdraft`, exported with the figure and written to ChemDraw XML.
- A pen tool for free curves and lines as in ChemDraw (corners and smooth points, handles, dashes, bold, arrowheads,
  closed shapes); ChemDraw's curves and plain lines open as pen curves.
- Drawing no longer stalls: after every edit the prototype recalculated drug-likeness and toxicity (0.2–0.8 s per
  molecule, for every molecule of the drawing) — up to 4 s in a figure with several large structures. They are now
  worked out only for the Properties panel and kept per structure, and nothing is recalculated while drawing.

Compared with the prototype: the Python launcher, the PyQt window and the Python sidecar are gone (the desktop app is
the Tauri window of the Blue suite); 3D models are now really minimised with MMFF94 (the prototype's call failed
quietly); names of chains with substituents (but-2-ene, propan-2-ol…) are no longer misread; ChemDraw files no longer
show labels twice; `*` in SMILES is an attachment point (R), not carbon; tautomers no longer include impossible
structures.
