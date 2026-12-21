/* BlueMolDraft — dialogs for the figure objects (BD.figureUI): a point, a link and the settings of an energy profile, a
 * new profile from a table of values, and a curve of the pen tool. Each returns a Promise of what to apply (or
 * 'delete', or null when cancelled); the editor applies it, so that undo works as for everything else. */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};
  if (typeof document === 'undefined') { BD.figureUI = BD.figureUI || {}; return; }
  const el = (...a) => BD.ui.el(...a);
  const num = v => { const x = parseFloat(String(v).replace(/\u2212/g, '-').replace(',', '.')); return isFinite(x) ? x : null; };
  function select(id, options, value) {
    return el('select.inp', { id }, options.map(([v, label]) => el('option', { value: v, selected: v === value }, label)));
  }
  const input = (id, value, attrs) => el('input.inp', Object.assign({ id, type: 'text', value: value === null || value === undefined ? '' : String(value), spellcheck: false, autocomplete: 'off' }, attrs || {}));
  const grid = (...rows) => el('div.dlg-grid', rows.flatMap(([label, field]) => [el('label.dlg-label', { for: field.id }, label), field]));
  const unitText = prof => (BD.draw ? BD.draw.plain(prof.unit || '') : prof.unit) || 'energy units';
  const POS = [['auto', 'Automatic'], ['above', 'Above'], ['below', 'Below'], ['none', 'Hidden']];

  /** A point: name, energy, kind and where its value and name go. */
  function editPoint(prof, q) {
    const name = input('dlg-pt-name', q.name, { placeholder: 'TS1, INT2, MS-Da3-nitro…' });
    const energy = input('dlg-pt-e', BD.profiles.formatValue(q.e, Math.max(prof.decimals || 0, 2)).replace(/\u2212/g, '-').replace(/0+$/, '').replace(/\.$/, ''), { inputmode: 'decimal' });
    const kind = select('dlg-pt-kind', [['min', 'Minimum (a level)'], ['ts', 'Transition state (a top)']], q.kind);
    const vpos = select('dlg-pt-vpos', POS, q.valuePos || 'auto'), npos = select('dlg-pt-npos', POS, q.namePos || 'auto');
    const body = el('div', grid(['Name', name], ['Energy (' + unitText(prof) + ')', energy], ['Kind', kind], ['Value', vpos], ['Name goes', npos]),
      el('p.dlg-note', 'Subscripts as CH_{3}NO_{2}, superscripts as ^{‡}; \\bf{…} and \\it{…} for bold and italics. Drag a point with the profile tool to move it; Shift keeps its energy.'));
    return BD.ui.dialog({ title: 'Point of the energy profile', body, focus: '#dlg-pt-name', buttons: [
      { label: 'Delete point', value: 'delete', danger: true }, { label: 'Cancel', value: null },
      { label: 'OK', primary: true, value: () => ({ name: name.value.trim(), e: num(energy.value), kind: kind.value,
        valuePos: vpos.value === 'auto' ? null : vpos.value, namePos: npos.value === 'auto' ? null : npos.value }) }] });
  }

  /** A link: how it is drawn. */
  function editLink(prof, link) {
    const style = select('dlg-link-style', [['auto', 'Automatic: a curve to a transition state, dashed between minima'],
      ['curve', 'Curve (a parabola up to the top)'], ['smooth', 'Smooth curve (flat at both ends)'], ['dashed', 'Dashed line'], ['line', 'Solid line']], link.style || 'auto');
    return BD.ui.dialog({ title: 'Line between two points', body: grid(['Drawn as', style]), focus: '#dlg-link-style', buttons: [
      { label: 'Delete line', value: 'delete', danger: true }, { label: 'Cancel', value: null },
      { label: 'OK', primary: true, value: () => ({ style: style.value }) }] });
  }

  /** The fields shared by a new profile and the settings of one. */
  function settingsFields(prof, S) {
    const ptPer = S.ptPerUnit || 0.36;
    return {
      quantity: input('dlg-pf-q', prof.quantity, { placeholder: 'ΔG, ΔG_{sol}, ΔE, E_{rel}' }),
      unit: input('dlg-pf-u', prof.unit, { placeholder: 'kcal mol^{−1}, kJ mol^{−1}, eV' }),
      xLabel: input('dlg-pf-x', prof.xLabel, { placeholder: 'Reaction coordinate (or empty)' }),
      decimals: input('dlg-pf-d', prof.decimals, { inputmode: 'numeric' }),
      scale: input('dlg-pf-s', +(prof.scale * ptPer).toFixed(2), { inputmode: 'decimal' }),
      level: input('dlg-pf-w', +(BD.profiles.levelWidth(prof) * ptPer).toFixed(1), { inputmode: 'decimal' }),
      axes: el('input', { id: 'dlg-pf-axes', type: 'checkbox', checked: prof.axes !== false })
    };
  }
  function readSettings(f, S) {
    const ptPer = S.ptPerUnit || 0.36, out = { quantity: f.quantity.value.trim(), unit: f.unit.value.trim(), xLabel: f.xLabel.value.trim(), axes: f.axes.checked };
    const d = num(f.decimals.value), s = num(f.scale.value), w = num(f.level.value);
    if (d !== null) out.decimals = Math.max(0, Math.min(3, Math.round(d)));
    if (s !== null && s > 0) out.scale = s / ptPer;
    if (w !== null && w > 0) out.levelWidth = w / ptPer;
    return out;
  }
  function settingsGrid(f, prof) {
    return grid(['Axis title', f.quantity], ['Unit', f.unit], ['Horizontal axis', f.xLabel], ['Decimals', f.decimals],
      ['Height of 1 ' + unitText(prof) + ' (pt)', f.scale], ['Width of a level (pt)', f.level], ['Axes', el('label.dlg-check', f.axes, ' Draw the axes')]);
  }
  const TABLE_NOTE = 'One point per line, left to right: its name, its energy and TS for a transition state (names starting with TS are ' +
    'transition states too). Tabs, semicolons, commas or spaces between them; a table copied from a spreadsheet works. ' +
    'Each point is joined to the one before it; branches can be drawn afterwards with the profile tool.';

  /** Settings and values of a profile. Resolves {settings, rows} or 'delete' or null. */
  function editProfile(prof, S) {
    const f = settingsFields(prof, S);
    const table = el('textarea.inp', { id: 'dlg-pf-rows', rows: 8, spellcheck: false });
    table.value = BD.profiles.toTable(prof);
    const errs = el('p.dlg-note.dlg-error');
    const body = el('div', settingsGrid(f, prof), el('label.dlg-label', { for: 'dlg-pf-rows' }, 'Points'), table, el('p.dlg-note', TABLE_NOTE), errs);
    return BD.ui.dialog({ title: 'Energy profile', body, wide: true, focus: '#dlg-pf-rows', buttons: [
      { label: 'Delete profile', value: 'delete', danger: true }, { label: 'Cancel', value: null },
      { label: 'OK', primary: true, value: () => { const r = BD.profiles.parseTable(table.value); return { settings: readSettings(f, S), rows: r.rows, errors: r.errors }; } }] });
  }

  /** A new profile from a table of values. Resolves {settings, rows, errors} or null. */
  function newProfile(S) {
    const proto = BD.profiles.create(0, 0);
    const f = settingsFields(proto, S);
    const table = el('textarea.inp', { id: 'dlg-pf-rows', rows: 9, spellcheck: false, placeholder: 'Da3-cf3\t0.0\nDa3-cf1\t2.9\nTS1-Da3-nitro\t16.5\nMS-Da3-nitro\t3.8\nTS2-Da3-MT-si\t22.8\nMS-Da3-MT-si\t15.8' });
    const body = el('div', el('label.dlg-label', { for: 'dlg-pf-rows' }, 'Points'), table, el('p.dlg-note', TABLE_NOTE), settingsGrid(f, proto));
    return BD.ui.dialog({ title: 'New energy profile', body, wide: true, focus: '#dlg-pf-rows', buttons: [
      { label: 'Cancel', value: null },
      { label: 'Create', primary: true, value: () => { const r = BD.profiles.parseTable(table.value); return { settings: readSettings(f, S), rows: r.rows, errors: r.errors }; } }] });
  }

  /** A curve of the pen tool: line, weight, arrowheads, closed. */
  function editShape(sh) {
    const line = select('dlg-sh-line', [['solid', 'Solid'], ['dashed', 'Dashed']], sh.dashed ? 'dashed' : 'solid');
    const weight = select('dlg-sh-weight', [['normal', 'Normal (as bonds)'], ['bold', 'Bold (as bold bonds)']], sh.bold ? 'bold' : 'normal');
    const arrow = select('dlg-sh-arrow', [['none', 'None'], ['end', 'At the end'], ['start', 'At the start'], ['both', 'At both ends']], sh.arrow || 'none');
    const closed = el('input', { id: 'dlg-sh-closed', type: 'checkbox', checked: !!sh.closed });
    const body = el('div', grid(['Line', line], ['Weight', weight], ['Arrowheads', arrow], ['Shape', el('label.dlg-check', closed, ' Closed')]),
      el('p.dlg-note', 'With the pen tool: click for a corner, drag for a smooth point, click the first point to close, double-click or Enter to finish. Drag the points and handles of a curve to change it (Alt moves one handle alone).'));
    return BD.ui.dialog({ title: 'Curve', body, focus: '#dlg-sh-line', buttons: [
      { label: 'Delete curve', value: 'delete', danger: true }, { label: 'Cancel', value: null },
      { label: 'OK', primary: true, value: () => ({ dashed: line.value === 'dashed', bold: weight.value === 'bold', arrow: arrow.value, closed: closed.checked && sh.points.length > 2 }) }] });
  }

  BD.figureUI = { editPoint, editLink, editProfile, newProfile, editShape };
})(typeof window !== 'undefined' ? window : globalThis);
