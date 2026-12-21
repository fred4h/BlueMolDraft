/* BlueMolDraft — dialogs (BD.ui): dialog, prompt and confirm drawn in the page, so they look and work the same in a
 * browser and in each system's web engine (window.prompt is missing from some desktop web views).
 *   dialog({title, body, buttons: [{label, value, primary}], wide, focus}) → Promise of the value of the button
 *     pressed (null when closed with Esc or ×); a button whose value function returns KEEP_OPEN leaves the dialog
 *     open (a form with mistakes); wide: true or 'x' (wider still);
 *   prompt(title, label, value, {placeholder, hint, multiline}) → Promise of the text, or null;
 *   confirm(title, text, {ok, cancel, danger}) → Promise of true or false.
 * body is a Node or plain text (never parsed as HTML). */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};
  if (typeof document === 'undefined') { BD.ui = BD.ui || {}; return; }

  /** el('div.cls', {attrs}, children…): an element; strings become text nodes. */
  function el(spec, attrs, ...kids) {
    const [tag, ...cls] = String(spec).split('.');
    const n = document.createElement(tag || 'div');
    if (cls.length) n.className = cls.join(' ');
    if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
      else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else if (k in n && typeof v !== 'string') n[k] = v;
      else n.setAttribute(k, v === true ? '' : String(v));
    }
    const add = c => {
      if (c === null || c === undefined || c === false) return;
      if (Array.isArray(c)) c.forEach(add);
      else n.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    };
    kids.forEach(add);
    return n;
  }

  let current = null;
  const KEEP_OPEN = Symbol('keep the dialog open');
  function dialog(o) {
    o = o || {};
    if (current) current.close(null);
    return new Promise(resolve => {
      const dlg = el('dialog', { id: 'dlg', class: 'bd-dlg' + (o.wide ? ' wide' : '') + (o.wide === 'x' ? ' xwide' : '') + (o.className ? ' ' + o.className : '') });
      const close = v => {
        if (!dlg.isConnected) return;
        try { dlg.close(); } catch (e) { /* not open */ }
        dlg.remove();
        if (current && current.dlg === dlg) current = null;
        resolve(v === undefined ? null : v);
      };
      const head = el('div.dlg-head', el('h2', o.title || ''), el('button.dlg-x', { type: 'button', title: 'Close', onclick: () => close(null) }, '×'));
      const body = el('div.dlg-body', typeof o.body === 'string' ? el('p', o.body) : o.body);
      const press = b => { const v = typeof b.value === 'function' ? b.value() : b.value; if (v !== KEEP_OPEN) close(v); };
      const btns = (o.buttons || [{ label: 'Close', value: null, primary: true }]).map(b =>
        el('button.btn' + (b.primary ? '.accent' : '') + (b.danger ? '.danger' : ''), { type: 'button', onclick: () => press(b) }, b.label));
      const foot = el('div.dlg-foot', btns);
      dlg.append(head, body, foot);
      dlg.addEventListener('cancel', e => { e.preventDefault(); close(null); });
      dlg.addEventListener('keydown', e => {
        // Enter in a field, or Ctrl+Enter (⌘↩) anywhere: the primary button
        if (e.key !== 'Enter' || e.defaultPrevented) return;
        const p = (o.buttons || []).find(b => b.primary);
        if (p && (e.ctrlKey || e.metaKey || (!e.shiftKey && e.target && e.target.tagName === 'INPUT'))) { e.preventDefault(); press(p); }
      });
      document.body.appendChild(dlg);
      current = { dlg, close };
      if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
      const f = o.focus ? dlg.querySelector(o.focus) : dlg.querySelector('input, textarea, select') || btns.find((b, i) => (o.buttons || [])[i] && o.buttons[i].primary);
      if (f) setTimeout(() => { f.focus(); if (f.select && f.tagName === 'INPUT') f.select(); }, 0);
    });
  }

  function prompt(title, label, value, opts) {
    opts = opts || {};
    const input = opts.multiline
      ? el('textarea.inp', { rows: opts.rows || 4, placeholder: opts.placeholder || '' })
      : el('input.inp', { type: 'text', placeholder: opts.placeholder || '', spellcheck: false, autocomplete: 'off' });
    input.value = value === undefined || value === null ? '' : String(value);
    const body = el('div.dlg-form', label ? el('label.dlg-label', label) : null, input, opts.hint ? el('p.dlg-note', opts.hint) : null);
    return dialog({ title, body, buttons: [{ label: 'Cancel', value: null }, { label: opts.ok || 'OK', value: () => input.value, primary: true }] });
  }

  function confirm(title, text, opts) {
    opts = opts || {};
    return dialog({ title, body: typeof text === 'string' ? el('p', text) : text,
      buttons: [{ label: opts.cancel || 'Cancel', value: false }, { label: opts.ok || 'OK', value: true, primary: !opts.danger, danger: !!opts.danger }] })
      .then(v => v === true);
  }

  BD.ui = { el, dialog, prompt, confirm, KEEP_OPEN, isOpen: () => !!current };
})(typeof window !== 'undefined' ? window : globalThis);
