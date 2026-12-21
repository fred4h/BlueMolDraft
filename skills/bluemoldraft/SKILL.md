---
name: bluemoldraft
description: Draw chemical structures, reaction schemes and energy profiles (free-energy diagrams with branches) as journal figures (SVG, PDF, EPS, CDXML) and compute formulas, masses, descriptors, isotope patterns and stoichiometry with the BlueMolDraft command line or MCP server, instead of working them out by hand.
---

# BlueMolDraft

When a task needs a molecule's formula, mass or descriptors, a reaction's stoichiometry, an isotope pattern, a
figure of a structure or an energy profile of a mechanism, use BlueMolDraft rather than computing by hand or writing SVG
bonds and curves yourself. Its command line and
MCP server use the same code as the BlueMolDraft program (OpenChemLib and RDKit for the chemistry, BlueMolDraft's renderer
for the figures) and need no network.

## Command line (`node cli/bluemoldraft_cli.js`, or `bluemoldraft` when installed with npm)

```bash
bluemoldraft inspect "CC(=O)Oc1ccccc1C(=O)O"                      # name, formula, masses, logP, TPSA, stereo, InChI(Key), checks (JSON)
bluemoldraft convert aspirin --to svg --out aspirin.svg            # figure: svg, pdf or eps (--style, --transparent)
bluemoldraft convert drawing.cdxml --to mol                         # smiles, mol, sdf, cdxml, bdraft
bluemoldraft nmr "CCO"                                              # estimated ¹H and ¹³C shifts (increment rules: orientation only)
bluemoldraft isotopes caffeine --adduct "[M+H]+"                    # isotope pattern
bluemoldraft reaction "O=C(O)c1ccccc1O.CC(=O)OC(C)=O>>CC(=O)Oc1ccccc1C(=O)O" --mmol 2.5
bluemoldraft markush "c1ccc([*:1])cc1" --r R1=Me,OMe,F
bluemoldraft tautomers "Oc1ccccn1"
bluemoldraft plugins --run lipinski-veber-auditor "CC(=O)Oc1ccccc1C(=O)O"
bluemoldraft profile profile.tsv --to svg --out profile.svg         # energy profile from a table (.csv, .tsv, .txt, .xlsx, .ods)
bluemoldraft profile energies.csv --hartree kcal --reference R --to cdxml   # absolute energies (hartree) → relative kcal/mol
```

Input is SMILES, a name, a CAS number, or a file (`.bdraft`, `.cdxml`, molfile, SMILES). Names: BlueMolDraft's list of
common compounds and simple systematic names of chains (`but-2-ene`, `propan-2-ol`); for other systematic names set
`BLUEMOLDRAFT_OPSIN_JAR` to the jar file of OPSIN (needs Java), or give SMILES. BlueMolDraft does not guess: a name it
cannot read is an error.

## MCP server (`node cli/bluemoldraft_mcp.js`)

Tools: `inspect_molecule`, `name_to_structure`, `predict_nmr`, `calc_isotopes`, `analyze_reaction`,
`enumerate_markush`, `export_drawing` (svg, pdf, eps, cdxml, mol, bdraft; optional `out_path`), `draw_energy_profile`
(a table → svg, pdf, eps, cdxml or bdraft, with notes about the table) and `run_plugin`.

```json
{ "mcpServers": { "bluemoldraft": { "command": "node", "args": ["/path/to/BlueMolDraft/cli/bluemoldraft_mcp.js"] } } }
```

## Figures

Styles give sizes in points, as ChemDraw's document settings do: `acs-1996` (14.4 pt bonds, 0.6 pt lines, Helvetica
10 pt — for most journals), `compact` (85 %, for schemes that must fit a column), `slides`, `bluemoldraft-light`,
`bluemoldraft-dark`. Export at 100 %; do not scale figures in the manuscript. Hydrogens on heteroatoms, label placement,
bond clipping and ring double bonds are handled by BlueMolDraft.

## Energy profiles

One row per point: `Name`, `Energy`, then optional `Type` (TS or min), `From`, `Path`, `Note`, `Line`, `Step`
(tab-, semicolon- or comma-separated; a header row optional). A row is joined to the row above unless `From` names the
points it comes from (several names: a merge; `start`: no line). The same name in two rows is the same point, which is how
a branch joins back. Names starting with a capital TS are transition states (the top of two parabolas); minima are
levels; two minima are joined by a dashed line. `Path` names a pathway: its points and lines get their own colour and a
legend entry; rows under it stay on it. Full rules and examples: `docs/energy-profiles.md`.

```
Name	Energy	From	Path
R	0.0		A
TS1	18.2
INT1	4.5
TS2	21.0
P	-6.3
TS2b	24.5	INT1	B
INT2b	2.0
TS3b	15.1
P		TS3b	B
```
