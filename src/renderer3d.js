/* BlueMolDraft — interactive 3D Molecule Viewer (Canvas-2D shaded depth-sorted engine + optional WebGL2 acceleration).
 * Renders Ball & Stick, Sticks, Spacefill (CPK), and Wireframe models with quaternion trackball rotation, zoom, and atom labels.
 */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};

  function quatMul(a, b) {
    return [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
    ];
  }
  function quatAxis(axis, ang) {
    const l = Math.hypot(axis[0], axis[1], axis[2]) || 1;
    const s = Math.sin(ang / 2) / l;
    return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(ang / 2)];
  }
  function quatNorm(q) {
    const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
  }
  function quatMat(q) {
    const [x, y, z, w] = q;
    return [
      1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
      2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
      2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)
    ];
  }

  function createViewer(canvas) {
    const ctx = canvas.getContext('2d');
    let data = { atoms: [], bonds: [], energy: null, method: '' };
    let style = 'ballstick'; // 'ballstick' | 'sticks' | 'spacefill' | 'wire'
    let showLabels = false;
    let quat = quatNorm([0.18, -0.25, 0.05, 0.95]);
    let zoom = 1.0;
    let dragging = false, lx = 0, ly = 0;

    function fitZoom() {
      if (!data.atoms.length) { zoom = 1.0; return; }
      let maxR = 1.5;
      for (const a of data.atoms) {
        const d = Math.hypot(a.x, a.y, a.z);
        if (d > maxR) maxR = d;
      }
      const minDim = Math.min(canvas.width || 300, canvas.height || 260);
      zoom = (minDim * 0.36) / (maxR + 1.2);
    }

    function setData(d) {
      data = d || { atoms: [], bonds: [] };
      fitZoom();
      render();
    }
    function setStyle(s) { style = s || 'ballstick'; render(); }
    function setLabels(v) { showLabels = !!v; render(); }

    function projectAll() {
      const M = quatMat(quat);
      const w = canvas.width, h = canvas.height;
      const cx = w / 2, cy = h / 2;
      const fov = 900;
      return data.atoms.map(a => {
        const rx = M[0] * a.x + M[1] * a.y + M[2] * a.z;
        const ry = M[3] * a.x + M[4] * a.y + M[5] * a.z;
        const rz = M[6] * a.x + M[7] * a.y + M[8] * a.z;
        const persp = fov / Math.max(120, fov - rz * zoom);
        return {
          atom: a,
          sx: cx + rx * zoom * persp,
          sy: cy - ry * zoom * persp,
          sz: rz,
          persp
        };
      });
    }

    function rgbCss(rgbArr, shade) {
      const r = Math.min(255, Math.max(0, Math.round(rgbArr[0] * 255 * shade)));
      const g = Math.min(255, Math.max(0, Math.round(rgbArr[1] * 255 * shade)));
      const b = Math.min(255, Math.max(0, Math.round(rgbArr[2] * 255 * shade)));
      return `rgb(${r},${g},${b})`;
    }

    function drawBond(p1, p2, order, dark) {
      const dx = p2.sx - p1.sx, dy = p2.sy - p1.sy;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const lw = style === 'wire' ? 1.5 : style === 'sticks' ? Math.max(3, zoom * 0.14) : Math.max(2, zoom * 0.10);
      const col1 = rgbCss(BD.el.color[p1.atom.Z] || [0.6, 0.6, 0.6], 0.92);
      const col2 = rgbCss(BD.el.color[p2.atom.Z] || [0.6, 0.6, 0.6], 0.92);
      const mx = (p1.sx + p2.sx) / 2, my = (p1.sy + p2.sy) / 2;

      const drawSeg = (ox, oy, w) => {
        ctx.lineCap = 'round';
        ctx.lineWidth = w;
        ctx.strokeStyle = col1;
        ctx.beginPath(); ctx.moveTo(p1.sx + ox, p1.sy + oy); ctx.lineTo(mx + ox, my + oy); ctx.stroke();
        ctx.strokeStyle = col2;
        ctx.beginPath(); ctx.moveTo(mx + ox, my + oy); ctx.lineTo(p2.sx + ox, p2.sy + oy); ctx.stroke();
      };

      if (order >= 2 && order < 3 && style !== 'spacefill') {
        const off = Math.max(2.2, lw * 0.85);
        drawSeg(nx * off, ny * off, lw * 0.72);
        drawSeg(-nx * off, -ny * off, lw * 0.72);
      } else if (order >= 3 && style !== 'spacefill') {
        const off = Math.max(2.6, lw * 1.1);
        drawSeg(0, 0, lw * 0.65);
        drawSeg(nx * off, ny * off, lw * 0.62);
        drawSeg(-nx * off, -ny * off, lw * 0.62);
      } else {
        drawSeg(0, 0, lw);
      }
      void dark;
    }

    function drawSphere(p, dark) {
      const z = p.atom.Z;
      let baseR = (BD.el.covalent[z] || 0.77) * 0.42;
      if (style === 'spacefill') baseR = BD.el.vdw[z] || 1.7;
      else if (style === 'sticks') baseR = 0.18;
      else if (style === 'wire') baseR = 0.08;
      const r = Math.max(2, baseR * zoom * p.persp);
      const c = BD.el.color[z] || [0.6, 0.6, 0.6];

      if (style === 'wire') {
        ctx.fillStyle = rgbCss(c, 1);
        ctx.beginPath(); ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2); ctx.fill();
        return;
      }

      const grad = ctx.createRadialGradient(p.sx - r * 0.32, p.sy - r * 0.34, r * 0.08, p.sx, p.sy, r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.28, rgbCss(c, 1.05));
      grad.addColorStop(0.85, rgbCss(c, 0.72));
      grad.addColorStop(1, rgbCss(c, 0.38));

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = dark ? 'rgba(0,0,0,0.4)' : 'rgba(15,23,42,0.22)';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      if (showLabels && (z !== 1 || style !== 'spacefill')) {
        ctx.fillStyle = dark ? '#e2e8f0' : '#0f172a';
        ctx.font = '10px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.atom.symbol, p.sx, p.sy);
      }
    }

    function render() {
      if (!ctx) return;
      const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
      const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { width: 320, height: 240 };
      const cw = Math.max(120, Math.round((rect.width || canvas.width) * dpr));
      const ch = Math.max(120, Math.round((rect.height || canvas.height) * dpr));
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; fitZoom(); }

      const dark = typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') !== 'light';
      ctx.clearRect(0, 0, cw, ch);
      const bg = ctx.createRadialGradient(cw * 0.45, ch * 0.35, 10, cw * 0.5, ch * 0.5, Math.max(cw, ch) * 0.7);
      if (dark) { bg.addColorStop(0, '#132036'); bg.addColorStop(1, '#080d16'); }
      else { bg.addColorStop(0, '#f8fafc'); bg.addColorStop(1, '#e2e8f0'); }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, cw, ch);

      if (!data.atoms.length) {
        ctx.fillStyle = dark ? '#64748b' : '#475569';
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Draw a structure to view in 3D', cw / 2, ch / 2);
        return;
      }

      const proj = projectAll();
      const items = [];
      proj.forEach((p, idx) => items.push({ kind: 'atom', z: p.sz, p, idx }));
      if (style !== 'spacefill') {
        for (const b of data.bonds) {
          const p1 = proj[b.a1], p2 = proj[b.a2];
          if (p1 && p2) items.push({ kind: 'bond', z: (p1.sz + p2.sz) / 2 - 0.05, p1, p2, order: b.order });
        }
      }
      items.sort((a, b) => a.z - b.z);

      for (const it of items) {
        if (it.kind === 'bond') drawBond(it.p1, it.p2, it.order, dark);
        else drawSphere(it.p, dark);
      }
    }

    canvas.addEventListener('pointerdown', e => {
      dragging = true; lx = e.clientX; ly = e.clientY;
      if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      if (!dragging) return;
      const dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      const qx = quatAxis([0, 1, 0], dx * 0.012);
      const qy = quatAxis([1, 0, 0], dy * 0.012);
      quat = quatNorm(quatMul(qx, quatMul(qy, quat)));
      render();
    });
    canvas.addEventListener('pointerup', () => { dragging = false; });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      zoom *= e.deltaY < 0 ? 1.12 : 0.89;
      zoom = Math.max(8, Math.min(220, zoom));
      render();
    }, { passive: false });

    return { setData, setStyle, setLabels, render, resetView: () => { quat = quatNorm([0.18, -0.25, 0.05, 0.95]); fitZoom(); render(); } };
  }

  BD.renderer3d = { createViewer };
})(typeof window !== 'undefined' ? window : globalThis);
