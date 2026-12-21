---
name: bluedraft
description: Draw chemical structures and reaction schemes as journal figures (SVG, PDF, EPS, CDXML) and compute formulas, masses, descriptors, isotope patterns and stoichiometry with the BlueDraft command line or MCP server, instead of working them out by hand.
---

# BlueDraft

When a task needs a molecule's formula, mass or descriptors, a reaction's stoichiometry, an isotope pattern or a
figure of a structure, use BlueDraft rather than computing by hand or writing SVG bonds yourself. Its command line and
MCP server use the same code as the BlueDraft program (OpenChemLib and RDKit for the chemistry, BlueDraft's renderer
for the figures) and need no network.

## Command line (`node cli/bluedraft_cli.js`, or `bluedraft` when installed with npm)

```bash
bluedraft inspect "CC(=O)Oc1ccccc1C(=O)O"                      # name, formula, masses, logP, TPSA, stereo, InChI(Key), checks (JSON)
bluedraft convert aspirin --to svg --out aspirin.svg            # figure: svg, pdf or eps (--style, --transparent)
bluedraft convert drawing.cdxml --to mol                         # smiles, mol, sdf, cdxml, bdraft
bluedraft nmr "CCO"                                              # estimated ¹H and ¹³C shifts (increment rules: orientation only)
bluedraft isotopes caffeine --adduct "[M+H]+"                    # isotope pattern
bluedraft reaction "O=C(O)c1ccccc1O.CC(=O)OC(C)=O>>CC(=O)Oc1ccccc1C(=O)O" --mmol 2.5
bluedraft markush "c1ccc([*:1])cc1" --r R1=Me,OMe,F
bluedraft tautomers "Oc1ccccn1"
bluedraft plugins --run lipinski-veber-auditor "CC(=O)Oc1ccccc1C(=O)O"
```

Input is SMILES, a name, a CAS number, or a file (`.bdraft`, `.cdxml`, molfile, SMILES). Names: BlueDraft's list of
common compounds and simple systematic names of chains (`but-2-ene`, `propan-2-ol`); for other systematic names set
`BLUEDRAFT_OPSIN_JAR` to the jar file of OPSIN (needs Java), or give SMILES. BlueDraft does not guess: a name it
cannot read is an error.

## MCP server (`node cli/bluedraft_mcp.js`)

Tools: `inspect_molecule`, `name_to_structure`, `predict_nmr`, `calc_isotopes`, `analyze_reaction`,
`enumerate_markush`, `export_drawing` (svg, pdf, eps, cdxml, mol, bdraft; optional `out_path`) and `run_plugin`.

```json
{ "mcpServers": { "bluedraft": { "command": "node", "args": ["/path/to/BlueDraft/cli/bluedraft_mcp.js"] } } }
```

## Figures

Styles give sizes in points, as ChemDraw's document settings do: `acs-1996` (14.4 pt bonds, 0.6 pt lines, Helvetica
10 pt — for most journals), `compact` (85 %, for schemes that must fit a column), `slides`, `bluedraft-light`,
`bluedraft-dark`. Export at 100 %; do not scale figures in the manuscript. Hydrogens on heteroatoms, label placement,
bond clipping and ring double bonds are handled by BlueDraft.
