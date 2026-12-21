# Energy profiles from a table

BlueMolDraft draws free-energy (or potential-energy) profiles, the diagrams of mechanism papers, from a table of names
and energies. Each minimum becomes a short flat level and each transition state the top of two half-parabolas. Every
point sits at the height of its energy, so the drawing always matches the numbers. A table can describe one pathway or
several, branching from a shared intermediate and joining again at a shared product. Each pathway gets its own colour
and a legend entry.

The profile stays editable after it is made. You can drag points and texts, resize the profile, restyle its lines and
change the table again; changes to the table keep what you did by hand.

![A profile with two pathways, drawn from the table below](images/profile-two-pathways.png)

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

Each row is joined to the row above it. **From** starts a branch: TS2b comes from INT1, not from P. **Path** names the
pathway, and the rows under it stay on it. A name written a second time is the same point, so the last row joins
pathway B back to P, with no energy needed.

- [Quick start](#quick-start)
- [The table](#the-table)
  - [Columns](#columns)
  - [How rows are joined](#how-rows-are-joined)
  - [Pathways, colours and the legend](#pathways-colours-and-the-legend)
  - [Where points go](#where-points-go)
  - [Minima, transition states and lines](#minima-transition-states-and-lines)
  - [Energies in hartree](#energies-in-hartree)
  - [Typing, pasting and opening tables](#typing-pasting-and-opening-tables)
  - [Mistakes and notes](#mistakes-and-notes)
- [The table editor](#the-table-editor)
- [After the profile is made](#after-the-profile-is-made)
- [Files](#files)
- [Command line and MCP server](#command-line-and-mcp-server)
- [Examples](#examples)
- [Why the table works this way](#why-the-table-works-this-way)

## Quick start

1. **Insert › Energy profile from a table…**
2. Type the rows (a name and an energy per row), or paste a table copied from a spreadsheet into the first cell. A
   preview shows the profile as it will print.
3. Click **Create**, or press Ctrl+Enter (⌘↩ on a Mac).

You can also open a `.csv`, `.tsv`, `.xlsx` or `.ods` file with **File › Open**: the table editor opens with it. To
change a profile later, double-click its axes.

![The table editor: the grid, the preview and the settings](images/profile-editor.png)

## The table

### Columns

| Column | What it holds | When empty |
| --- | --- | --- |
| **Name** | The name of the point, drawn in bold (under a level, over a top). The same name in two rows is the same point. | A point without a name (it cannot be referred to by name; see `#n` below). |
| **Energy** | The energy of the point. | Allowed only for a name already given above. |
| **Type** | `TS` (transition state) or `min` (minimum). | Names starting with a capital **TS** are transition states (TS1, TS-2, TSP-ox…); everything else is a minimum. `Ts` (tosyl) is not a transition state. |
| **From** | The points this row comes from, by name, separated by commas: one name for a branch, several for a merge. `start` for none. | The row above. |
| **Path** | The pathway of the point and of the lines into it. It sets their colour and legend entry. | The pathway of the point it comes from. |
| **Note** | A second line under the name, such as a conformer or a condition. | No note. |
| **Line** | How the lines into this point are drawn: `curve`, `smooth`, `dashed` or `solid`. | Automatic: a curve to or from a transition state, a dashed line between two minima. |
| **Step** | The column of the point along the reaction coordinate (1, 2, 3…). | One column after the furthest point it comes from. |

Only **Name** and **Energy** are needed. The other columns can be left out of a table altogether.

The **header row** is optional. With a header, the columns can come in any order, and BlueMolDraft recognises common
titles in English and Portuguese: `ΔG (kcal/mol)`, `G`, `E`, `Energy`, `Energia`; `Species`, `Structure`, `Nome`;
`Kind`, `Tipo`; `After`, `Parent`, `Origem`; `Pathway`, `Route`, `Branch`, `Caminho`, `Via`. Without a header, the
columns are read in the order of the table above.

Lines starting with `#` are comments. Empty lines are skipped.

### How rows are joined

- **The row above.** A row without a From is joined to the point of the row above. A plain list of names and energies
  is therefore one pathway from left to right.
- **From** joins a row to other points instead:
  - one name starts a **branch** (`TS2b` From `INT1`);
  - several names, such as `INT1, INT1'`, make a **merge**: one point reached from both;
  - `start` gives a row no predecessor, so it begins a separate profile line, for example a second reactant pair.
- **The same name is the same point.** Writing `P` again with From `TS3b` adds a line from TS3b to the existing P;
  it does not make a second P. The energy of a repeated name can be left empty. If it is given, it must be the same
  as before, or BlueMolDraft reports the conflict.
- **`#n`** refers to the point on row *n* (counting rows with values). It is meant for points without a name. Names
  are clearer, and they survive inserting and moving rows.
- The names in From must appear **above** the row. A table is read from the top down, the way it is written.

### Pathways, colours and the legend

A point without a Path takes the pathway of the **first** point in its From (or of the row above). The rows under a
branch therefore stay on the branch. A point after a merge stays on its first pathway: in the example at the top, P
stays on pathway A even though the line from TS3b into P belongs to B.

The lines into a point belong to the Path of its row when one is given. Otherwise each line takes the pathway of the
point it comes from, so the line that joins B back to P is drawn in B's colour.

Colours: the first pathway is drawn in the ink of the style (black for the ACS style). The others take blue, red,
green, purple, orange, teal, pink and olive, in the order the pathways appear. Choose your own colours in the table
editor (*Colours of the pathways*), or give a single point its own colour in its dialog.

The legend lists the **named** pathways when there are two pathways or more. Leaving the first pathway unnamed keeps it
out of the legend (see the [three-pathway example](#examples)). Turn the legend off in the settings.

### Where points go

Points are placed in **columns**, one *step* apart: 48 pt by default, set in the settings. Each point goes one column
after the furthest of the points it comes from, along the longest route from a start. This has two effects:

- parallel steps of two pathways line up: TS2 and TS2b in the first example share a column;
- a merge sits after the longer of its routes: P is one column after TS3b, and the line TS2 → P is drawn longer.

**Step** fixes a column when you want another arrangement, such as products drawn side by side or a merge pulled
left. Steps count from 1. After the profile is made, you can also drag any point sideways.

### Minima, transition states and lines

- A **minimum** is a short flat level. Its value is written above it and its name below.
- A **transition state** is the top of the curves that join it to the points on either side. Each side is half of a
  parabola with its vertex on the transition state, so the top is smooth, as in published diagrams. Its value is
  written below the top and its name above.
- **Two minima** in a row are joined by a dashed line, for example a complex that forms or a conformer change.
- **Line** overrides how the lines into a point are drawn: `curve` (the parabola), `smooth` (a curve flat at both
  ends), `dashed` or `solid`. After the profile is made, clicking a line with the profile tool cycles through these.

Texts never overlap one another or touch a line. A text that would collide moves away from the line first, then
sideways. The first pathway is placed first and the branches move around it. Texts you drag by hand stay where you put
them, and the automatic ones keep clear of them.

### Energies in hartree

Absolute energies from a calculation (Gaussian, ORCA…) can go into the table unchanged. In the editor, choose
**Energies › Absolute in hartree → kcal mol⁻¹** (or kJ mol⁻¹, or eV) and choose the point at zero under *Relative to*
(the first row by default). The conversion factors are 1 Eh = 627.509474 kcal mol⁻¹ = 2625.499639 kJ mol⁻¹ =
27.211386 eV. The unit on the axis changes with the conversion.

The energies are converted when the table is read. The table of a finished profile therefore shows relative energies.

When every energy in a table looks like an absolute one and the editor is still on *Relative*, the editor suggests
switching.

### Typing, pasting and opening tables

- **Separators**: tabs (a table copied from Excel, LibreOffice or Google Sheets), semicolons, or commas (CSV, with
  quotes for cells that contain commas, as in `"INT1, INT2"`). Rows of only a name and an energy can also be written
  as `name energy`, or `name energy TS`, separated by spaces.
- **Numbers**: `16.5`, `16,5` (a decimal comma), `−3.3` (a true minus sign), `+2`, `1.5e-3`.
- **Files**: `.csv`, `.tsv` and `.txt` are read as text. Excel (`.xlsx`, `.xlsm`) and OpenDocument (`.ods`) workbooks
  are read from their first sheet that has values, and the cells keep the digits stored in the file. Old Excel files
  (`.xls`) are not read; save them as `.xlsx` or CSV.
- Names take the same rich text as other texts in BlueMolDraft: `TS_{2}`, `[Pd]^{‡}`, `\bf{…}`, `\it{…}`,
  `\alpha`.

### Mistakes and notes

The editor checks the table on every change. Mistakes (red, with the row marked) must be corrected before the profile
can be created. Notes (amber) describe something unusual, and the profile is still drawn.

| Message | What to do |
| --- | --- |
| *the energy “x” is not a number* | Correct the number (a comma or a dot for decimals). |
| *“X” has no energy* | A name seen for the first time needs its energy. |
| *“X” is given two energies* | A repeated name is the same point; leave the energy of the second row empty, or rename one of them. |
| *From “X” is not a name in the table* | Correct the spelling (names are case-sensitive), or add the row of X. |
| *“X” comes further down the table* | Move the row of X above the row that refers to it. |
| *there is no point on row n above this one* | A `#n` reference points nowhere; use the name instead. |
| *a transition state with nothing before it / after it* | It is drawn as half a curve. Add the missing minimum, or make it `min`. |
| *two transition states joined directly* | A transition state normally sits between two minima; check the order of the rows. |
| *not joined to any other point* | The row has `start` and nothing comes from it. |
| *some lines go round in a circle* | A point leads back to itself; the lines are drawn but not used to place the points. |
| *the type / the line … is not …* | An unknown word in Type or Line; it is drawn automatically. |

## The table editor

**Insert › Energy profile from a table…** opens the editor for a new profile. Double-clicking the axes of a profile
opens the editor for that profile's table. Opening a table file with File › Open also starts the editor.

- **The grid**: one row per point. Enter moves down a row, as in a spreadsheet; Shift+Enter and the arrow keys move
  up and down. An empty row always waits at the end. *Insert row*, *Delete row*, *Move up* and *Move down* act on the
  current row (its number is blue), and `#n` references follow their rows. Hover over a column title for a reminder
  of what goes in it. *More columns* shows Note, Line and Step.
- **Pasting**: a block copied from a spreadsheet fills the grid from the cell you paste into, to the right and down.
  If the first row of the block is a header, each column goes where its title says. A single cell pastes as usual.
- **Open a table…** reads a `.csv`, `.tsv`, `.txt`, `.xlsx` or `.ods` file into the grid. **Copy table** copies the
  grid as tab-separated text for a spreadsheet or a text file, so you can keep your tables with your data.
- **The preview** shows the profile as it will print in the drawing's style. A ring marks the point of the current
  row.
- **Messages** appear under the grid, with the rows that have mistakes marked in red and the rows with notes in amber.
  *Create* (or *OK*) waits until the mistakes are corrected.
- **Settings**:
  - *Energies*: relative (as typed), or absolute in hartree converted to kcal mol⁻¹, kJ mol⁻¹ or eV; *Relative to*:
    the point at zero.
  - *Axis title* (`ΔG`, `ΔG_{sol}`, `ΔE`, `E_{rel}`), *Unit* (`kcal mol^{−1}`), *Horizontal axis* (for example
    `Reaction coordinate`; empty for none), *Decimals*.
  - *Height of 1 unit*, in points (3 pt per kcal mol⁻¹ by default); *Step between columns* (48 pt); *Width of a
    level* (17 pt). The texts always keep the style's size.
  - *Axes* and *Legend of the pathways* on or off; *Colours of the pathways* (click a colour to choose another,
    *auto* to go back to the automatic one).
  - *Lay out again from the table* (when editing a profile): places every point in its column and every text in its
    automatic place, forgetting the moves made by hand.
- **Delete profile** (when editing) removes the profile. Cancel or Esc leaves the drawing as it was.

## After the profile is made

With the **energy profile tool** (the curve icon in the tool rail):

| To | Do |
| --- | --- |
| Move a point | Drag its level or top. It takes the energy of its new height; hold Shift to move it sideways only. |
| Move a value, a name or a note | Drag the text (Shift keeps it in line horizontally or vertically). The note goes with its name. |
| Resize the profile | Drag the filled handle at the top-right corner of the axes. The bottom-left corner stays; hold Shift to keep the proportions. Points spread apart and energy units grow taller, while texts and levels keep their size. |
| Make room around the diagram | Drag the small squares at the top and right ends of the axes and at their corner. |
| Change a line | Click it: curve → smooth → dashed → solid. Double-click it to choose, or to delete it. |
| Edit a point | Double-click it: name, energy, minimum or transition state, note, pathway, its own colour, where its value and name go, and *Texts back in their places*. |
| Edit the table and settings | Double-click the axes, the axis title or the legend. |
| Add a point by hand | Click (a minimum) or Shift+click (a transition state); it joins the current point (the one with a ring). Click a point first to branch from it. |
| Start a new profile | Esc, then click. |

With the **select tool**, drag a profile to move it as a whole. Shift+drag a point or a text to move just that.
Everything can be undone (Ctrl+Z).

**Changing the table keeps your work.** Points are matched by name, and points without a name by their order. They
keep their places, their texts moved by hand, their colours and the styles of their lines (unless the table now sets a
Line). New points go into their columns among the existing ones, and points no longer in the table are removed. A new
*Step between columns* spaces the points out from where they are now. To start over from the table, tick *Lay out
again from the table*.

## Files

- **.bdraft** (BlueMolDraft's own format) keeps everything: the table's points and lines, pathways, colours, texts
  moved by hand and settings.
- **ChemDraw XML (.cdxml)**: the profile is written as ChemDraw lines, curves and text in the colours of its pathways,
  with the legend, so ChemDraw shows it as drawn. It also carries a tag that brings it back into BlueMolDraft as an
  editable profile, complete with pathways, colours and hand-made changes.
- **SVG, PDF, EPS and pictures**: exported with the rest of the drawing, at the sizes of the style (ACS 1996: 14.4 pt
  bonds, Helvetica 10 pt), ready for a journal.

## Command line and MCP server

The same tables work without the app, for scripts and AI assistants:

```bash
bluemoldraft profile profile.tsv --to svg --out profile.svg
bluemoldraft profile results.xlsx --to pdf --out profile.pdf
bluemoldraft profile energies.csv --hartree kcal --reference R --to cdxml --out profile.cdxml
bluemoldraft profile profile.tsv --quantity "ΔG_{sol}" --unit "kJ mol^{−1}" --style compact --to eps
```

Notes about the table go to the standard error stream, and a table with mistakes stops with them. The MCP server
(`bluemoldraft-mcp`) has the tool `draw_energy_profile`, which takes the table as text (or a file path) and returns the
figure, the table as BlueMolDraft reads it, and the notes.

## Examples

These tables are in [`docs/examples`](examples). Open them with File › Open, or paste them into the editor.

**One pathway** ([single-pathway.tsv](examples/single-pathway.tsv)): a plain list, each row joined to the one above.
Minima next to each other are joined by dashed lines (R → RC, INT1 → INT1′).

```
Name    Energy
R       0.0
RC      -2.1
TS1     15.8
INT1    3.2
INT1'   1.9
TS2     19.4
P       -12.6
```

![One pathway](images/profile-single.png)

**Two pathways that join again** ([two-pathways.tsv](examples/two-pathways.tsv)): the table at the top of this page.
Naming both pathways (A on the first row, B on the branch) puts both in the legend.

**Three pathways from one intermediate** ([three-pathways.tsv](examples/three-pathways.tsv)): three branches with From
`INT`, each named by its Path. The steps before the branch are left unnamed, so they are drawn in black and kept out
of the legend. The Note puts a second line under INT.

```
Name    Energy  From    Path    Note
R       0.0
TS1     14.2
INT     -3.5                    σ complex
TS-o    17.9    INT     ortho
P-o     -15.2
TS-m    22.4    INT     meta
P-m     -11.8
TS-p    16.1    INT     para
P-p     -17.0
```

![Three pathways from one intermediate](images/profile-three-pathways.png)

**Energies in hartree** ([hartree.csv](examples/hartree.csv)): absolute energies from a calculation, as CSV. With
*Energies › Absolute in hartree → kcal mol⁻¹* they become relative to R. TS1 is a transition state by its name; the
Type column says so as well.

```
Name,E (hartree),Type
R,-655.432187,
TS1,-655.401243,TS
INT,-655.428874,
TS2,-655.396015,TS
P,-655.452901,
```

![Energies in hartree, converted to kcal/mol](images/profile-hartree.png)

**Two starting points into one transition state**: two conformers that react through the same transition state. The
second row has From `start`, so it is not joined to the first, and the transition state comes from both.

```
Name        Energy  From
R-anti      0.0
R-gauche    1.2     start
TS          16.4    R-anti, R-gauche
P           -7.5
```

**Products in the same column**: pathway A is shorter than pathway B, and Step puts its product in the same column
as B's (column 5, counting from 1). The curve from TS1 to P1 is drawn longer.

```
Name    Energy  From    Path    Step
R       0.0             A
TS1     21.0
P1      -6.0                    5
TS2     14.0    R       B
INT2    2.5
TS3     11.0
P2      -9.0
```

## Why the table works this way

The table was designed around one idea: *a row joins the row above, unless it says otherwise*. Before settling on it,
these simpler plans were considered and rejected, and the rules above are how the design avoids their problems.

- **"Everything below is connected to what is above, and a branch column marks where branches start."** This breaks
  as soon as a branch ends. The row after a branch would be joined to the last point of the branch, so a second
  branch from the same intermediate, or a return to the main pathway, could not be written. **From** names the point a
  row comes from instead. It is empty in the common case and explicit where the structure changes.
- **Branches that join again.** A common product (P reached by two pathways) cannot be written as "one row per
  point" without referring to it twice. **The same name is the same point**, so the joining row names P again without
  repeating its energy. A different energy for the same name is reported, because it is almost always a typing
  mistake.
- **References by row number** break when rows are inserted, deleted or sorted, especially in a spreadsheet. **Names**
  are the references. `#n` exists only for points without a name, and the editor renumbers it when rows move.
- **Where a point goes horizontally.** Placing points by their row number puts parallel steps of two pathways in
  different places, so the diagram reads as if one pathway came after the other. **Columns along the longest route**
  line up parallel steps, and **Step** overrides when a different arrangement reads better.
- **Which pathway a point belongs to after a merge.** A point reached from two pathways takes its **first** pathway
  (the first name in From, or the row above), and the line that joins it from the other pathway keeps that pathway's
  colour. Otherwise everything after a merge would switch to the colour of the branch.
- **Transition states by name** ("TS1") are convenient but risky: `Ts` (tosyl), `TSA` or a species called "TS-free"
  are not transition states. Only a **capital TS at the start** counts, and **Type** overrides it either way.
- **Absolute energies** (hartree) are what calculations give. Converting them by hand invites rounding mistakes, so the
  table takes them as they are, with a reference point and the exact conversion factors.
- **Making a profile again from the table must not undo work done by hand.** Points are matched by name and keep their
  places, moved texts, colours and line styles; only *Lay out again* starts over.
- **Mistakes must be visible before anything is drawn.** The editor reports each mistake with its row and marks the
  row, and the profile is created only from a correct table. A table that is correct but unusual (a transition state
  at an end, two transition states in a row) is drawn, with a note.
