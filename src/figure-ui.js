/* BlueMolDraft — dialogs for the figure objects (BD.figureUI): a point and a line of an energy profile (its table and
 * settings are in BD.profileEditor), and a curve of the pen tool. Each returns a Promise of what to apply (or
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

  /** A point: name, energy, kind, its note and pathway, its colour and where its value and name go. */
  function editPoint(prof, q) {
    const name = input('dlg-pt-name', q.name, { placeholder: 'TS1, INT2, CH_{3}CN complex…' });
    const energy = input('dlg-pt-e', BD.profiles.formatValue(q.e, Math.max(prof.decimals || 0, 2)).replace(/\u2212/g, '-').replace(/0+$/, '').replace(/\.$/, ''), { inputmode: 'decimal' });
    const kind = select('dlg-pt-kind', [['min', 'Minimum (a level)'], ['ts', 'Transition state (a top)']], q.kind);
    const note = input('dlg-pt-note', q.note, { placeholder: 'A second line under the name' });
    const path = input('dlg-pt-path', q.path, { placeholder: 'Empty: the first pathway' });
    const own = el('input', { id: 'dlg-pt-own', type: 'checkbox', checked: !!q.color });
    const color = el('input', { id: 'dlg-pt-color', type: 'color', value: q.color || BD.profiles.colorOfPoint(prof, q) || '#000000' });
    color.addEventListener('input', () => { own.checked = true; });
    const vpos = select('dlg-pt-vpos', POS, q.valuePos || 'auto'), npos = select('dlg-pt-npos', POS, q.namePos || 'auto');
    const moved = q.labels && Object.keys(q.labels).length;
    const reset = el('input', { id: 'dlg-pt-reset', type: 'checkbox' });
    const body = el('div', grid(['Name', name], ['Energy (' + unitText(prof) + ')', energy], ['Kind', kind], ['Note', note], ['Pathway', path],
      ['Colour', el('label.dlg-check', own, ' Its own colour ', color)], ['Value', vpos], ['Name goes', npos]),
    moved ? el('label.dlg-check', reset, ' Texts back in their places (they were moved by hand)') : null,
    el('p.dlg-note', 'Subscripts as CH_{3}NO_{2}, superscripts as ^{‡}; \\bf{…} and \\it{…} for bold and italics. With the profile tool, drag a level or a top to move the point (Shift keeps its energy) and drag a text to move the text.'));
    return BD.ui.dialog({ title: 'Point of the energy profile', body, focus: '#dlg-pt-name', buttons: [
      { label: 'Delete point', value: 'delete', danger: true }, { label: 'Cancel', value: null },
      { label: 'OK', primary: true, value: () => ({ name: name.value.trim(), e: num(energy.value), kind: kind.value, note: note.value.trim(), path: path.value.trim(),
        color: own.checked ? color.value : null, valuePos: vpos.value === 'auto' ? null : vpos.value, namePos: npos.value === 'auto' ? null : npos.value, resetLabels: reset.checked }) }] });
  }

  /** A link: how it is drawn. */
  function editLink(prof, link) {
    const style = select('dlg-link-style', [['auto', 'Automatic: a curve to a transition state, dashed between minima'],
      ['curve', 'Curve (a parabola up to the top)'], ['smooth', 'Smooth curve (flat at both ends)'], ['dashed', 'Dashed line'], ['line', 'Solid line']], link.style || 'auto');
    return BD.ui.dialog({ title: 'Line between two points', body: grid(['Drawn as', style]), focus: '#dlg-link-style', buttons: [
      { label: 'Delete line', value: 'delete', danger: true }, { label: 'Cancel', value: null },
      { label: 'OK', primary: true, value: () => ({ style: style.value }) }] });
  }

  /** The table and settings of a profile, and a new profile from a table: BD.profileEditor. */
  const editProfile = (prof, styleId) => BD.profileEditor.open({ profile: prof, styleId });
  const newProfile = styleId => BD.profileEditor.open({ styleId });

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
