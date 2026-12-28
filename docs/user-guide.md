# BlueMolDraft user guide

BlueMolDraft draws chemical structures and reaction schemes and prepares them as figures. The window has the menus and
the style at the top, the tools on the left, the drawing in the middle with the element bar under it, the spectra
below it and the panels on the right (Build, Properties, Reaction, Spectra, 3D / Bio, Plugins / AI). Each open drawing
is a tab above the panels.

![BlueMolDraft at start-up](images/welcome.png)

## Drawing

| To | Do |
|---|---|
| Draw a bond | With a bond tool, click on empty space (a bond appears) or drag; click an atom to add a bond to it — the chain zig-zags by itself |
| Close a ring or join two molecules | Drag a bond onto an existing atom; on an atom of another molecule, the two molecules become one |
| Change a bond | Click it: single → double → triple → single. With the wedge or hash tool a click makes it a wedge, a second click turns it round. Or point at it and press 1, 2 or 3 |
| Change an atom | Point at it and press C, N, O, S, P, F, L (Cl), B (Br), I or H; or choose an element in the bar under the drawing and click the atom. + and − change its charge |
| A label: OMe, CO2Me, Ph, Boc, R1… | Double-click the atom and type the label. Known abbreviations count in formulas and masses; Structure › Expand abbreviations draws them out |
| A chain | The chain tool (⋀): drag; the number of carbons follows the pointer |
| A ring | Benzene, cyclohexane, cyclopentane or cyclopropane: click on empty space, on an atom (the ring grows from it) or on a bond (the ring is fused on it) |
| Select and move | The select tool (↖): click a molecule to select and move it; drag on empty space for a box; Shift+drag an atom to move only that atom; drop an atom on an atom of another molecule to join them |
| Delete | Delete or Backspace: the selection, or the atom or bond under the pointer. The eraser tool deletes what you click, arrows and text included |
| Copy and paste | Ctrl+C and Ctrl+V; the copy is also on the clipboard as SMILES for other programs |
| Undo, redo | Ctrl+Z, Ctrl+Y (or Ctrl+Shift+Z) |
| Clean up | Ctrl+Shift+K redraws the selected molecule with regular bond lengths and angles |
| Zoom, pan | The wheel zooms at the pointer; drag with the middle button, Alt+drag or the hand tool to pan; Ctrl+0 fits the drawing; Ctrl+= and Ctrl+− zoom |

Hydrogens on heteroatoms are drawn by BlueMolDraft: an oxygen with one bond is written OH (or HO when its bond comes from
the right), a nitrogen NH₂ or H₂N, the hydrogen of a ring NH goes above or below the N. Charges are written as
superscripts; a charged carbon in a chain shows only its charge.

## Reactions, arrows and text

- **Arrows**: the arrow tool draws a reaction arrow (snapped to horizontal and vertical). Double-click an arrow to
  choose its kind (reaction, equilibrium, resonance, retrosynthesis, no reaction) and write the reagents above and
  the conditions below it. **Ctrl+→** on a molecule copies it after a new arrow, as in ChemDraw.
- **Curved arrows**: the ↷ tool; hold Shift while drawing (or double-click the arrow later) for a fishhook, the
  single-electron arrow.
- **Text**: the T tool. Text and arrow conditions understand `CH_{2}Cl_{2}` (subscripts), `mol^{−1}` (superscripts)
  and `\alpha`, `\beta`, `\Delta`… (Greek), and new lines.
- **The Reaction panel** reads the scheme (molecules left of the arrow are reactants, right of it products, above
  or below it reagents) and makes the stoichiometry table: choose the limiting reagent, type its mmol and the
  equivalents of the others to get masses and volumes (densities of common liquids are known). It shows the balance
  and the atom economy, maps atoms between reactants and products, and enumerates Markush libraries from R1, R2…
  labels.
- **Draw mode** (top bar) switches to the select tool for laying out boxes, TLC plates, quiz grids and stencils;
  TLC spots move with the mouse (their Rf), and tail with Shift+drag.

## Energy profiles

Free-energy (or potential-energy) diagrams like those of mechanism papers, drawn **to scale**: every point sits at the
height of its energy, so the drawing cannot drift from the numbers. The full guide, with the rules of the table and
worked examples, is [Energy profiles from a table](energy-profiles.md).

![An energy profile with two pathways, made from a table](images/energy-profile.png)

- **From a table**: Insert › Energy profile from a table… One row per point — its name and its energy; names that
  start with TS are transition states. Each row is joined to the row above; **From** names the points a row comes
  from instead (a branch, or a merge), the same name twice is the same point (a pathway joining another), and
  **Path** names a pathway (its own colour and an entry in the legend). Type the rows, paste them from a spreadsheet,
  or open a `.csv`, `.tsv`, `.xlsx` or `.ods` file (File › Open of such a file does the same); energies in hartree are
  converted to kcal mol⁻¹, kJ mol⁻¹ or eV relative to the point you choose. A preview shows the profile as it will
  print, and mistakes are shown on their rows before anything is drawn.

  ```
  Name    Energy  From    Path
  R       0.0             A
  TS1     18.2
  INT1    4.5
  TS2     21.0
  P       -6.3
  TS2b    24.5    INT1    B
  INT2b   2.0
  TS3b    15.1
  P               TS3b    B
  ```

- **By hand**, with the energy profile tool (the curve icon in the tool rail, or Insert › Draw an energy profile):
  **click** for a minimum (a short flat level), **Shift+click** for a transition state (the top of a curve). The first
  click places the profile and its 0.0; each new point is joined to the previous one, its energy read from the height
  of the click. Click an existing point first to start a branch from it; Esc ends the profile, so that the next click
  starts a new one.
- **How points are joined**: a transition state is reached by parabolas from the levels on either side (the top is
  smooth, as in the published diagrams); two minima are joined by a dashed line. Click a line to change it (parabola,
  smooth curve, dashed line, solid line), or double-click it to choose.
- **Adjusting**, with the profile tool: drag a level or a top to move the point — it takes the energy of its new
  height (hold Shift to move it sideways only); drag a value or a name to move just that text; drag the filled handle
  at the top-right corner of the axes to resize the profile (Shift keeps the proportions). Double-click a point for
  its name, exact energy, kind, a note (a second line under the name), its pathway and colour, and where its value
  and name go. Names take subscripts (`TS_{2}`) and bold or italics (`\bf{…}`, `\it{…}`).
- **The table and settings**: double-click the axes. The table of the profile opens in the editor; what you change
  there keeps what you did by hand (moved points and texts, colours, line styles), unless you tick *Lay out again*.
  The settings: axis title (`ΔG`, `ΔG_{sol}`, `ΔE`…), unit, a title for the horizontal axis, decimals, the height of
  one energy unit (3 pt per kcal/mol by default), the step between columns and the width of the levels, the axes, the
  legend and the colours of the pathways.
- **Axes**: they surround the points by themselves; with the profile tool, drag the small squares at the top, at the
  right end and at the corner to make room for the structures you place around the diagram.
- Values are written above a level and below a top, names (bold) the other way round; texts keep off the lines and
  off each other.
- Profiles are part of the drawing: they are saved in `.bdraft` files, exported with everything else (SVG, PDF, EPS,
  pictures) and written to ChemDraw XML as ChemDraw lines, curves and text in the colours of their pathways — so
  ChemDraw shows them — with a tag that BlueMolDraft reads back as an editable profile.

## Free drawing (pen)

The pen tool draws curves and lines as ChemDraw's pen tool does: **click** for a corner, **click and drag** for a smooth
point (the drag sets its handles), Shift for steps of 15°; click the first point to close the shape; double-click or
Enter to finish. To change a curve, click it with the pen or the select tool: its points and handles appear; drag them
(Alt moves one handle alone, for a corner). Double-click a curve for a dashed line, bold, arrowheads at either end, or
a closed shape. Curves and lines drawn with ChemDraw's own tools open as pen curves.

## Chemistry

- **Properties**: name (from BlueMolDraft's list of common compounds and for unbranched chains), formula, exact mass,
  molecular weight, elemental analysis, logP and logS, TPSA, donors and acceptors, rotatable bonds, rings, Lipinski's
  rule of five, drug-likeness, CIP descriptors, rough pKa sites, SMILES, InChI and InChIKey, the chemistry check
  (valences, charges, unknown labels) and tautomers.
- **Structure › Show R/S and E/Z labels** writes the descriptors on the drawing (and in exported figures while on).
- **Build**: type a name (common or simple systematic), a CAS number or SMILES and press Insert. Names BlueMolDraft cannot
  read can come from PubChem once you tick *Allow PubChem network*; nothing else in the Build panel uses the network.
- **Spectra**: the MS isotope pattern for the adduct you choose, the fragmentation cutter (✂: drag across bonds), and
  estimated ¹H and ¹³C shifts. The shifts come from simple increment rules — use them for orientation, not to assign
  spectra.
- **3D / Bio**: a 3D model minimised with MMFF94 (ball and stick, sticks, space filling, wireframe), and HELM peptides.

## Figures

File › Export a figure writes **SVG, PDF or EPS** (vector; text stays text) or **PNG, TIFF or JPEG**. The sizes follow
the drawing's style: with *ACS Document 1996* every bond is 14.4 pt, lines 0.6 pt and labels Helvetica 10 pt, whatever
the zoom, so figures drop into a journal template at 100 %. File › Figure settings sets the resolution of pictures
(300 dpi by default), a transparent background and the margin. Edit › Copy as SVG puts the figure on the clipboard.

| Style | For |
|---|---|
| ACS Document 1996 | ACS journals and most others: the ChemDraw style sheet's values |
| Compact (small figures) | The ACS proportions at 85 %, for schemes that must fit a column |
| Slides and posters | Heavier lines and larger labels |
| BlueMolDraft Light / Dark | Coloured heteroatoms on white or on dark navy, for the screen |

## Files

| Format | Open | Save |
|---|---|---|
| BlueMolDraft (`.bdraft`) | ✓ | ✓ File › Save (Ctrl+S) and Save as (Ctrl+Shift+S) |
| ChemDraw XML (`.cdxml`) | ✓ structures, labels and abbreviations, wedges and hashes, arrows with their conditions, text | ✓ |
| Molfile (`.mol`), SD file (`.sdf`) | ✓ (the first 48 molecules of an SD file) | ✓ |
| Reaction file (`.rxn`) | ✓ | ✓ |
| SMILES (`.smi`) | ✓ one per line, with the name after it; `*` and `[*:1]` are the labels R and R1 | ✓ |
| HELM | paste a peptide | — |

Energy profiles and pen curves are kept in `.bdraft` files and written to ChemDraw XML (as lines, curves and text that
ChemDraw shows, plus a tag that brings a profile back into BlueMolDraft); curves and plain lines in ChemDraw files open as
pen curves.

Open files with File › Open (Ctrl+O), by dropping them on the window, from the file manager (*Open with*) or from the
command line (`bluemoldraft drawing.cdxml`). Paste SMILES, molfiles, CDXML or HELM with Ctrl+Shift+V. When a ChemDraw file
holds things BlueMolDraft does not read yet (brackets, shapes), the message after opening lists them.

Unsaved drawings are kept in the background: if BlueMolDraft closes unexpectedly, it offers to recover them at the next
start.

## With BlueMolecule and BlueMolPlot

- **File › Open in BlueMolecule (3D)** sends the selected molecule (or every molecule of the drawing, up to 20) to
  [BlueMolecule](https://github.com/fred4h/BlueMolecule), which builds it in 3D from its SMILES: for a calculation input,
  a conformer, a look at its shape.
- **→ BlueMolPlot**, above the spectra, sends the one on show to [BlueMolPlot](https://github.com/fred4h/BlueMolPlot):
  - the ¹H NMR spectrum, as the simulated curve plus the signals with their integrations and assignments;
  - the ¹³C NMR spectrum;
  - the MS isotope pattern, as sticks of m/z.

  It opens as a worksheet and its graph, with the ppm axis from high to low.
- Structures that BlueMolecule sends (its **Export › Send to BlueMolDraft**) open here as drawings, laid out from
  their SMILES.

In the desktop apps, the other app starts by itself (or the one already open is used). Start each app once after
installing it, so that the others can find it. In a browser the link is downloaded instead: open it in the other app
with File › Open. See [the Blue link](blue-link.md).

## Updates

Help › Check for updates… asks GitHub for the latest release; a new version is installed only when its signature
matches BlueMolDraft's key ([installation](installation.md#updates)).

## Shortcuts

F1 in the program lists them. The most used: Ctrl+N new, Ctrl+O open, Ctrl+S save, Ctrl+Z/Ctrl+Y undo/redo,
Ctrl+C/Ctrl+V copy/paste, Delete, Ctrl+A select all, Esc clear the selection (and end a profile or a pen curve),
Enter finish a pen curve, Ctrl+Shift+K clean up, Ctrl+Shift+V paste a structure, Ctrl+→ reaction arrow, Ctrl+0 fit.
