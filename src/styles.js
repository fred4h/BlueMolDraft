/* BlueMolDraft — drawing styles (BD.styles), given like ChemDraw's document settings: bond length, line widths, bond
 * spacing (a fraction of the bond length), hash spacing, margin around labels and label font, in points.
 *
 * Drawings are kept in world units in which the nominal bond length is 40 (BD.styles.BOND); get(id) returns the
 * style in those units (bondLength 40, lineWidth, fontSize… scaled by 40 / bondLengthPt) together with ptPerUnit,
 * the size of one world unit in an exported figure. A figure exported with the ACS style therefore has 14.4 pt bonds,
 * 0.6 pt lines and 10 pt labels whatever the zoom on screen.
 * Dual browser + Node.js module. */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};
  const BOND = 40;

  const PRESETS = {
    'acs-1996': {
      id: 'acs-1996',
      name: 'ACS Document 1996',
      description: 'The American Chemical Society style sheet: 14.4 pt bonds, 0.6 pt lines, 2 pt bold, 18 % spacing, Helvetica 10 pt',
      dark: false, canvasBg: '#ffffff', ink: '#000000', colorAtoms: false,
      bondLengthPt: 14.4, lineWidthPt: 0.6, boldWidthPt: 2.0, bondSpacing: 0.18, hashSpacingPt: 2.5, marginWidthPt: 1.6,
      family: 'sans', labelSizePt: 10, captionSizePt: 10
    },
    'compact': {
      id: 'compact',
      name: 'Compact (small figures)',
      description: 'The ACS proportions at 85 %: 12.2 pt bonds and 8.5 pt labels, for schemes that must fit a column',
      dark: false, canvasBg: '#ffffff', ink: '#000000', colorAtoms: false,
      bondLengthPt: 12.2, lineWidthPt: 0.5, boldWidthPt: 1.7, bondSpacing: 0.18, hashSpacingPt: 2.1, marginWidthPt: 1.35,
      family: 'sans', labelSizePt: 8.5, captionSizePt: 8.5
    },
    'slides': {
      id: 'slides',
      name: 'Slides and posters',
      description: 'Heavier lines and larger labels that stay readable when projected',
      dark: false, canvasBg: '#ffffff', ink: '#000000', colorAtoms: true,
      bondLengthPt: 20, lineWidthPt: 1.4, boldWidthPt: 3.6, bondSpacing: 0.2, hashSpacingPt: 3.2, marginWidthPt: 2.2,
      family: 'sans', labelSizePt: 14, captionSizePt: 14
    },
    'bluemoldraft-light': {
      id: 'bluemoldraft-light',
      name: 'BlueMolDraft Light',
      description: 'The ACS proportions with coloured heteroatoms, on white',
      dark: false, canvasBg: '#ffffff', ink: '#182233', colorAtoms: true,
      bondLengthPt: 14.4, lineWidthPt: 0.7, boldWidthPt: 2.0, bondSpacing: 0.18, hashSpacingPt: 2.5, marginWidthPt: 1.6,
      family: 'sans', labelSizePt: 10, captionSizePt: 10
    },
    'bluemoldraft-dark': {
      id: 'bluemoldraft-dark',
      name: 'BlueMolDraft Dark',
      description: 'Light lines and coloured heteroatoms on BlueMolecule’s dark navy',
      dark: true, canvasBg: '#0c131e', ink: '#e2e8f0', colorAtoms: true,
      bondLengthPt: 14.4, lineWidthPt: 0.75, boldWidthPt: 2.0, bondSpacing: 0.18, hashSpacingPt: 2.5, marginWidthPt: 1.6,
      family: 'sans', labelSizePt: 10, captionSizePt: 10
    }
  };
  // style names of earlier versions, kept so that their documents open with the nearest style
  // earlier names of styles, still read: rsc and nature (the prototype), bluedraft-* (before the program's rename)
  const ALIASES = { rsc: 'compact', nature: 'acs-1996', 'hand-sketched': 'bluemoldraft-light', 'bluedraft-light': 'bluemoldraft-light', 'bluedraft-dark': 'bluemoldraft-dark' };

  /** The style in world units (see the top of this file). Unknown ids give BlueMolDraft Light. */
  function get(id) {
    const p = PRESETS[id] || PRESETS[ALIASES[id]] || PRESETS['bluemoldraft-light'];
    const f = BOND / p.bondLengthPt;   // world units per point
    return Object.assign({}, p, {
      bondLength: BOND,
      lineWidth: p.lineWidthPt * f,
      boldWidth: p.boldWidthPt * f,
      spacing: p.bondSpacing * BOND,
      hashSpacing: p.hashSpacingPt * f,
      margin: p.marginWidthPt * f,
      wedgeWidth: Math.max(p.boldWidthPt * f, p.bondSpacing * BOND),
      fontSize: p.labelSizePt * f,
      captionFontSize: p.captionSizePt * f,
      ptPerUnit: 1 / f
    });
  }

  function list() {
    return Object.values(PRESETS).map(s => ({ id: s.id, name: s.name, description: s.description, dark: s.dark }));
  }

  /** The id a document should keep (old ids become current ones). */
  const normalize = id => (PRESETS[id] ? id : ALIASES[id] || 'bluemoldraft-light');

  BD.styles = { BOND, PRESETS, get, list, normalize };
})(typeof window !== 'undefined' ? window : globalThis);
