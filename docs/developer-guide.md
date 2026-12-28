# BlueMolDraft developer guide

BlueMolDraft is one web page in plain JavaScript (no framework, no build step beyond inlining) and a small Tauri 2 host
in Rust — the layout of BluePlot and BlueMolecule. Every module is an IIFE that adds itself to the global `BD` object,
so the same files run in the page, in the single-file build, in Node.js for the tests and in the command line.

Internal names keep the program's first name, BlueDraft: the `BD` namespace, the `bd_` commands of the desktop app,
the `.bdraft` file format (its `app` field is written `BlueMolDraft`; files saying `BlueDraft` are read too), the
`bluedraft.*` keys of the page's storage and the `BD_UPDATER_PUBKEY` build variable.

## Modules (`src/`)

| Module | `BD.` | What it does |
|---|---|---|
| `vendor/` | `OCL`, `initRDKitModule` | OpenChemLib 9.26 and RDKit 2026.9.3 (WebAssembly), see `vendor/README.md` |
| `util.js` | `util` | Colours, numbers, ids (from BluePlot) |
| `elements.js` | `el` | Periodic table, masses and isotopes, colours, `toZ` (whole symbols only), `implicitH` (valence model with charges) |
| `styles.js` | `styles` | Drawing styles in points (ChemDraw's document settings) and in world units |
| `imagex.js` | `imagex` | PNG, TIFF, JPEG, WebP and picture-PDF encoders (BlueMolecule's) |
| `zip.js` | `zip` | DEFLATE, gzip and ZIP archives (BluePlot's), for spreadsheet files |
| `sheets.js` | `sheets` | Excel (`.xlsx`) and OpenDocument (`.ods`) workbooks as rows of text, for the tables of energy profiles |
| `draw.js` | `draw` | Painters for canvas, SVG, PDF and EPS with the standard fonts' metrics, rich text (BluePlot's) |
| `engine.js` | `engine` | The chemistry: OpenChemLib conversions, properties, stereo, checks, tautomers, 2D, 3D (MMFF94), substructures, names ↔ structures, InChI through RDKit |
| `templates.js` | `templates` | Ring and molecule templates, stencils, TLC plates, quiz grids |
| `profiles.js` | `profiles` | Energy profiles: tables to points, lines and pathways (`graphFromTable`, `fromTable`, `applyTable`, `tableOf`), values to heights, the parabolas and lines between points, texts placed together (`layoutAll`), colours and the legend, axes, hits, resizing |
| `shapes.js` | `shapes` | Pen curves (cubic Bézier, corner and smooth points, arrowheads) and ChemDraw's CurvePoints and CurveType |
| `render.js` | `render` | The drawing of a document through a painter: labels, bonds, arrows, profiles, curves, annotations; exports and the screen |
| `cdxml.js` | `cdxml` | ChemDraw XML (an XML reader of its own), RXN, `.bdraft`, HELM |
| `reactions.js` | `reactions` | Reading a scheme, stoichiometry, balance, atom mapping, Markush |
| `spectroscopy.js` | `spectroscopy` | Estimated NMR shifts, isotope patterns, the fragmentation cutter |
| `renderer3d.js` | `renderer3d` | The canvas 3D viewer |
| `fetchdb.js` | `fetchdb` | PubChem (only when allowed) and search links |
| `plugins.js` | `plugins` | BlueMolDraft's own analysis plugins; each gets only the functions its permissions name (not a sandbox: there is no loading of outside plugins) |
| `blue-link.js` | `BlueLink` (global) | The Blue link: the exchange format of BlueMolecule, BlueMolPlot and BlueMolDraft (the same file in the three repositories; [blue-link.md](blue-link.md)). `app.js` opens `.bdraftlink` files and sends links (Open in BlueMolecule, → BlueMolPlot); the desktop host (`desktop/src-tauri/src/bluelink.rs`, also shared) starts the other app and registers this one in `blue-suite/apps.json` |
| `native-bridge.js` | `native` | The desktop app's commands (open, save, write, read, clipboard, log, links, updates) or the browser (BluePlot's) |
| `ui.js` | `ui` | Dialogs in the page (`dialog`, `prompt`, `confirm`) |
| `figure-ui.js` | `figureUI` | The dialogs of a profile's point and line, and of pen curves |
| `profile-editor.js` | `profileEditor` | The table editor of energy profiles: the grid, pasting and opening tables, the settings, the preview |
| `canvas2d.js` | `canvas2d` | The editor: tools, mouse and keys on the drawing's `<svg>` |
| `app.js` | `app` | Documents, files, panels, menus, shortcuts, About and the updater, recovery |

## The document

```js
{ title, styleId, mode, molecules: [mol], arrows: [{kind, x1, y1, x2, y2, above, below}], curvedArrows: [{x1, y1, x2, y2, bend, fishhook}],
  annotations: [{kind: 'text' | 'box' | 'tlc' | 'quiz-grid' | 'stencil', …}], reagentTable: […],
  profiles: [profile], shapes: [shape] }
profile = { id, x, y (where energy 0 is), scale (world units per energy unit), quantity, unit, xLabel, decimals, levelWidth, axes, axisBox,
            points: [{ id, x (from profile.x), e, kind: 'min' | 'ts', name, valuePos, namePos }], links: [{ id, a, b, style: 'auto' | 'curve' | 'smooth' | 'dashed' | 'line' }] }
shape   = { id, points: [{ x, y, cin, cout }], closed, dashed, bold, arrow: 'none' | 'end' | 'start' | 'both' }
mol  = { id, title, titleKey, atoms: [atom], bonds: [bond], ringFills: [{atomIds, color}] }
atom = { id, Z, symbol, alias, x, y, charge, isotope, radical, mapNo, color, highlight }   // alias: 'Ph', 'OMe', 'R1'… (Z = 0)
bond = { id, a1, a2, order: 1 | 2 | 3 | 1.5 | 0.5, stereo: 'none' | 'up' | 'down' | 'either' | 'bold', centered }
```

Coordinates are **world units**, y down, in which the nominal bond length is 40 (`BD.styles.BOND`). A style gives its
sizes in points; `styles.get(id)` returns them in world units with `ptPerUnit`, so an exported ACS figure has 14.4 pt
bonds. Imported drawings are scaled to 40-unit bonds. A wedge (`up`) is narrow at `a1`. `titleKey` is the
OpenChemLib id code of the structure a title was given for: when the structure changes, the title is dropped.

`.bdraft` files are this document as JSON (`app: 'BlueMolDraft'`, `version`, `fileFormat: 1`), without undo history.

## The drawing (`render.js`)

`drawDocument(painter, doc, opts)` draws in world units through any painter of `draw.js`. The screen wraps
`screenMarkup()` (an SVG painter) in the editor's pan and zoom transform; `exportSVG`, `exportPDF`, `exportEPS` draw
through a painter scaled to points (`figure()` gives the size and placement); `rasterize()` draws on a canvas at a
resolution for PNG, TIFF and JPEG. Text widths come from the standard fonts' metrics, so labels sit the same in every
format (Helvetica, Arial, Liberation Sans and Nimbus Sans share them).

Labels (`layoutLabels`): implicit hydrogens come from OpenChemLib (`hydrogens()`, cached per molecule graph). The side
of the hydrogens is the first of right, left, below, above that no bond points to within ±75° (right and left first:
an OH stays horizontal over a vertical bond). The element symbol is centred on the atom: the text starts at
`x − width(prefix) − width(symbol)/2`. Each label has a box; bonds are clipped to the box grown by the style's margin
(`cutSegment`, Liang–Barsky). Double bonds: the smallest ring through the bond (`ringOf`, up to 10 atoms) puts the
second line inside it, shortened; otherwise centred when an end is terminal, else on the side with more neighbours.

## Energy profiles and pen curves

A profile point sits at `(profile.x + x, profile.y − e·scale)`: the diagram is drawn to scale, and dragging a point
changes its energy. A link from a level leaves from the level's end; a link to a transition state is one side of a
parabola with its vertex on the transition state (a quadratic Bézier whose control point is level with the top and
halfway across), so the two sides meet smoothly at the top. Everything is in world units, so profiles print at the
style's sizes; `scale`, `step` and `levelWidth` are shown to the user in points.

**Tables** ([the user's guide](energy-profiles.md)). `readTable` splits the text (tabs, semicolons, CSV, the short form
`name energy TS`, or columns aligned with spaces under a header) and maps the columns by the header row
(`headerKey`, English and Portuguese titles) or by position. `graphFromTable` turns the rows into points and links:
a row joins the row above unless From names points (`start`: none; `#n`: the point of row *n*); the same name is the
same point; a point without a Path takes the pathway of its first predecessor, a link the row's Path or its source's
pathway; energies in hartree are made relative with the factors in `HARTREE`. It returns the mistakes (`errors`, with
their line numbers) and the notes (`warnings`), and the columns from `columnsOf`: the longest route from a start, so
parallel steps line up, unless Step fixes a column. `fromTable` makes a profile; `applyTable` takes a table into an
existing profile and keeps what was done by hand (points matched by name keep `x`, `labels`, `color` and the styles of
their links; new points go between the columns where the kept points are now); `tableOf` writes the table of a
profile so that reading it again gives the same points, links and pathways (a point gets a second row only when its
lines need different Path or Line cells). Both return `lineIds` (the point of each line of the table), which the
editor uses to ring the point of the current row.

**Texts.** `labelsOf(prof, q, S)` returns a point's texts from `layoutAll`, which places the texts of the whole
profile at once and keeps the result until the profile changes (a signature of what affects the layout): texts moved
by hand (`q.labels.value`, `q.labels.name`: offsets from the text's own place) first, then the first pathway, then the
others, from left to right; each automatic text keeps off every line and level of the profile and off the texts
placed before it (down or up first, then sideways). The note follows its name.

**Pathways and resizing.** `pathsOf` lists the pathways in order of appearance; `pathColor` gives the colour chosen in
`profile.paths`, else the ink for the first pathway and `PATH_COLORS` for the others; `legendEntries` the named
pathways when there are two or more. `saveShape` and `resize` scale the points about the leftmost and the lowest
point (so the bottom-left corner of the axes stays), `resizeTo` finds the factors that bring the top-right corner of
the axes under the pointer (a few secant steps, because texts and margins do not scale). `axesBox` is the box of the
points and their texts (and the legend), or the box the user dragged out, never smaller than the points need.

**The editor** (`profile-editor.js`) keeps the grid as rows of cell texts, writes them as a table with a header line
(`serialize`; an empty row stays an empty line, so the messages' line numbers become row numbers), and builds the
preview with `fromTable` (a new profile) or `applyTable` on a copy (an existing one), drawn by `exportSVG` into an
`<img>`. `BD.ui.dialog` keeps it open while the table has mistakes (a button's value function returns
`BD.ui.KEEP_OPEN`). Files are read by `BD.sheets` (spreadsheets) or as text.

In ChemDraw XML a profile is written as a `<group>` holding ChemDraw lines (`<graphic GraphicType="Line">`, dashed with
`LineType="Dashed"`), `<curve>`s, `<arrow>`s for the axes and `<t>` texts (the legend too), each with the `color` of its
pathway from the colour table (entries 2 and 3 are white and black; the colours used are added from 4), plus an
`<objecttag Name="BlueMolDraft energy profile">` with the profile itself (lengths in points, the offsets of moved texts
included), which the reader uses instead of the picture. Pen curves are
`<curve>`s: `CurvePoints` holds three points per point (the incoming handle, the point, the outgoing handle; the ends'
outer handles on the ends), and `CurveType` the bits closed 1, dashed 2, bold 4, arrow at the end 8 and at the start
16. ChemDraw's own curves and plain lines are read as pen curves.

## Responsiveness

The page does no chemistry while a button is held on the drawing, and redraws at most once per screen frame while
dragging. After an edit, the chemistry runs 220 ms later and only for what changed: results that depend only on a
molecule's structure (`calcProperties`, `perceiveStereo`, `checkChemistry`, `structureToName`) are kept on the molecule
until its graph changes (`graphSignature`), OpenChemLib's drug-likeness and toxicity predictors (0.2–0.9 s per
molecule) run only when the Properties panel shows them and are kept per structure, and the InChI is computed only
for the Properties panel. `tests/browser_test.js` checks that drawing bonds in a figure with six large structures
causes no pause longer than 200 ms.

## ChemDraw XML

`parseCDXML` reads the published CDXML layout with a small XML reader (entities, comments, CDATA, the DOCTYPE):
fragments, nodes (`Element`, `Charge`, `Isotope`, `NumHydrogens`, `NodeType`; a node with a nested fragment or a
nickname type becomes a label), bonds (`Order`, `Display` including the `…End` forms, `DoublePosition`), groups,
`<arrow>` (straight; curved when it has `AngularSize` and `Center3D`), older `<graphic>` arrows (head first in
`BoundingBox`; skipped when `SupersededBy` names a newer arrow), and text with ChemDraw's faces (32 subscript,
64 superscript, 96 formula). Text centred just above or below an arrow becomes its conditions. Whatever else it meets
is listed in `warnings`. `toCDXML` writes fragments with label text and `NumHydrogens`, arrows with conditions, and
text; abbreviations are written as plain labels (`NodeType="Unspecified"`) and curved arrows not at all — see
[the review](review-2026-12.md) for what comes next. Neither direction has yet been checked against ChemDraw itself.

## Tests

```bash
for t in tests/test_*.js; do node "$t"; done   # engine (names, properties, stereo, 3D), render, cdxml, profiles (tables, pathways, editing) and curves, spreadsheets, reactions, spectroscopy, imagex, CLI and MCP
node tests/browser_test.js                     # the interface in Chromium (Playwright); OUT=dir for screenshots
PAGE=file://$PWD/dist/BlueMolDraft.html node tests/browser_test.js   # the single-file build, opened from a file
SERVE=desktop/www node tests/browser_test.js   # the desktop app's page, served as the app serves it
node tests/browser_tauri_bridge_test.js        # the desktop side of the page with a stand-in for Tauri: documents,
                                               # dialogs, saving, the updater (every case) and the self-test script
```

`tests/harness.js` loads the modules and counts checks; its `recorder()` painter records drawing calls, so the drawing
is tested without pictures. Set `CHROME=/path/to/chrome` to run the browser tests with a browser of your own.
`tools/docs_screenshots.js` makes the pictures in `docs/images` (the energy-profile pictures from the tables in
`docs/examples`). `tests/fixtures/profile-table.xlsx` was written by openpyxl and `profile-table.ods` by LibreOffice, so
the spreadsheet readers are tested on files from real programs.

## The desktop app

`desktop/src-tauri` is BluePlot's Tauri 2 host with BlueMolDraft's names (see [desktop/README.md](../desktop/README.md)).
The page talks to it through `src/native-bridge.js`; documents are passed as opaque ids, never as paths, and only files
the user opened or saved can be read or written. `tools/build.py` writes `desktop/www/index.html` and
`desktop/www/vendor/RDKit_minimal.wasm`, which the app loads from its own files.

## Versions and releases

The version is written in `src/app.js`, `tools/build.py`, `package.json`, `packaging/arch/PKGBUILD`,
`desktop/src-tauri/Cargo.toml`, `desktop/src-tauri/Cargo.lock` (the `bluemoldraft` entry) and
`desktop/src-tauri/tauri.conf.json`; `tools/build.py` stops if they differ, and the release workflow refuses a tag that
differs.

1. Raise the version in these files and add a section to `CHANGELOG.md`; merge to `main`.
2. Publish a GitHub release with the tag `vX.Y.Z`. Its notes are what the update dialog shows.
3. `.github/workflows/release.yml` checks that the update key in the secrets opens with its password and is the pair
   of `desktop/updater-key.pub`, builds the app for Linux, Windows and macOS (the repository variable
   `RELEASE_SYSTEMS`, for example `linux`, builds fewer), signs the update packages and attaches the AppImage, the
   `.deb`, the Windows installer, the macOS `.dmg`, the update files (`latest.json`, the `.sig` signatures, the macOS
   `.app.tar.gz`) and `BlueMolDraft.html`.
4. If a release build fails, fix the workflow on `main` and run it again for the tag:
   `gh workflow run release.yml --repo fred4h/BlueMolDraft -f tag=vX.Y.Z` (add `-f systems=windows` for one system).

The repository must be **public**: installed copies read `latest.json` from
`https://github.com/fred4h/BlueMolDraft/releases/latest/download/latest.json` without signing in.

**The update key** is the one BluePlot (repository fred4h/BlueMolPlot) and BlueMolecule use: the maintainer's
`~/.tauri/blueplot.key`. Its public half is already in this repository as `desktop/updater-key.pub` (the same file
as BlueMolPlot's). For releases, the private key and its password go into this repository's **Settings → Secrets and
variables → Actions** as the repository secrets `TAURI_SIGNING_PRIVATE_KEY` (the content of `~/.tauri/blueplot.key`)
and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` — the same values as in the BlueMolPlot repository. The private key never goes
into the repository. Keep a copy of it and its password in a password manager: GitHub never shows a secret again, and
without the key installed copies can no longer be updated.

Installed copies trust only the key they were built with, so the key must not change after the first release.
Actions › **Update key check** › Run workflow checks the secrets against `desktop/updater-key.pub` without building.
Builds without the key (pushes, the Arch package, `tools/install-linux.sh`) work normally but do not offer updates.

## CI

| Workflow | When | What |
|---|---|---|
| `tests.yml` | every push and pull request | unit tests, the single-file build, the browser tests on the source page, the built file and the desktop page, the desktop-bridge test |
| `desktop.yml` | pushes that touch the app; "Run workflow" | builds the desktop app (Linux; Windows or macOS on request), runs its self-test, keeps the packages as artifacts (they have no update key) |
| `release.yml` | a published release; "Run workflow" | checks the update key, then signed builds for Linux, Windows and macOS, `latest.json` and `BlueMolDraft.html` attached to the release |
| `update-key.yml` | changes to `desktop/updater-key.pub`; "Run workflow" | checks that the update key in the secrets opens with its password and is the pair of `desktop/updater-key.pub` |

## Updating the chemistry libraries

`npm install`, then `python3 tools/vendor_setup.py` rewrites `src/vendor/` from `node_modules` (OpenChemLib wrapped as
a plain script with its resources, RDKit copied). Update the versions in `src/vendor/README.md` and run the tests.
