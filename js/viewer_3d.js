// HASIN Measure v1.6.0 — Offline Pure-Canvas Read-Only 3D Mass Viewer (Single Source of Truth)
const v3d = {
  yaw: 0.62,
  pitch: 1.48,
  targetPitch: 0.66,
  zoom: 1,
  panX: 0,
  panY: 0,
  wallTranslucent: true,
  animId: null,
  animStart: 0,
  startPitch: 1.48,
  dragging: false,
  lastX: 0,
  lastY: 0,
  pinchDist: 0,
  startZoom: 1,
  activePointers: new Map()
};

function v3dClamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function open3DViewer() {
  state.viewMode = '3d';
  const ov = $('viewer3dOverlay');
  if (!ov) return;
  ov.classList.add('open');
  if ($('vmPlanBtn')) { $('vmPlanBtn').classList.remove('active'); $('vmPlanBtn').setAttribute('aria-selected', 'false'); }
  if ($('vmElevBtn')) { $('vmElevBtn').classList.remove('active'); $('vmElevBtn').setAttribute('aria-selected', 'false'); }
  if ($('vm3dBtn')) { $('vm3dBtn').classList.add('active'); $('vm3dBtn').setAttribute('aria-selected', 'true'); }
  if ($('elevModeHint')) $('elevModeHint').classList.remove('show');

  // Smooth top-down (~85°) -> angled 3/4 (~38°) transition over ~450ms
  v3d.yaw = 0.64;
  v3d.startPitch = 1.48;
  v3d.pitch = 1.48;
  v3d.targetPitch = 0.66;
  v3d.zoom = 1;
  v3d.panX = 0;
  v3d.panY = 0;
  v3d.animStart = Date.now();
  if ($('v3dWallBtn')) {
    $('v3dWallBtn').textContent = v3d.wallTranslucent ? '벽 투명' : '벽 불투명';
    $('v3dWallBtn').classList.toggle('active', v3d.wallTranslucent);
  }
  v3dStartIntroAnim();
}

function close3DViewer(nextMode = 'plan') {
  const ov = $('viewer3dOverlay');
  if (ov) ov.classList.remove('open');
  if (v3d.animId && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(v3d.animId);
    v3d.animId = null;
  }
  if ($('vm3dBtn')) { $('vm3dBtn').classList.remove('active'); $('vm3dBtn').setAttribute('aria-selected', 'false'); }
  if (nextMode !== '3d') {
    state.viewMode = nextMode === 'elev' ? 'elev' : 'plan';
    renderAll();
  }
}

function reset3DView() {
  v3d.yaw = 0.64;
  v3d.pitch = 0.66;
  v3d.zoom = 1;
  v3d.panX = 0;
  v3d.panY = 0;
  render3DScene();
  if (typeof showToast === 'function') showToast('3D 뷰 초기화');
}

function toggle3DWallOpacity() {
  v3d.wallTranslucent = !v3d.wallTranslucent;
  if ($('v3dWallBtn')) {
    $('v3dWallBtn').textContent = v3d.wallTranslucent ? '벽 투명' : '벽 불투명';
    $('v3dWallBtn').classList.toggle('active', v3d.wallTranslucent);
  }
  render3DScene();
}

function v3dStartIntroAnim() {
  const step = () => {
    const t = Math.min(1, (Date.now() - v3d.animStart) / 450);
    const eased = 1 - Math.pow(1 - t, 3);
    v3d.pitch = v3d.startPitch + (v3d.targetPitch - v3d.startPitch) * eased;
    render3DScene();
    if (t < 1 && state.viewMode === '3d' && typeof requestAnimationFrame === 'function') {
      v3d.animId = requestAnimationFrame(step);
    } else {
      v3d.animId = null;
    }
  };
  if (v3d.animId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(v3d.animId);
  render3DScene();
  if (typeof requestAnimationFrame === 'function') v3d.animId = requestAnimationFrame(step);
  else { v3d.pitch = v3d.targetPitch; render3DScene(); }
}

function v3dMakeBoxFaces(cx, cy, cz, ux, uy, ix, iy, w, d, h, fillRgb, stroke, alpha) {
  const hw = w / 2;
  const hd = d / 2;
  const c = (su, sd, z) => ({
    x: cx + ux * (su * hw) + ix * (sd * hd),
    y: cy + uy * (su * hw) + iy * (sd * hd),
    z
  });
  const p = [
    c(-1, -1, cz), c(1, -1, cz), c(1, 1, cz), c(-1, 1, cz),
    c(-1, -1, cz + h), c(1, -1, cz + h), c(1, 1, cz + h), c(-1, 1, cz + h)
  ];
  const quads = [
    { idx: [4, 5, 6, 7], shade: 1.08 },
    { idx: [0, 1, 5, 4], shade: 0.90 },
    { idx: [1, 2, 6, 5], shade: 0.78 },
    { idx: [2, 3, 7, 6], shade: 0.86 },
    { idx: [3, 0, 4, 7], shade: 0.74 }
  ];
  return quads.map(q => ({
    pts: q.idx.map(i => p[i]),
    rgb: fillRgb,
    shade: q.shade,
    stroke,
    alpha
  }));
}

function v3dBuildFaces(geo) {
  const faces = [];
  if (!geo || !Array.isArray(geo.walls) || geo.walls.length === 0) return faces;
  const wallH = state.ceilingHeightMm || 2400;
  const verts = geo.vertices || [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  verts.forEach(v => {
    if (v.xMm < minX) minX = v.xMm;
    if (v.xMm > maxX) maxX = v.xMm;
    if (v.yMm < minY) minY = v.yMm;
    if (v.yMm > maxY) maxY = v.yMm;
  });
  if (!isFinite(minX)) return faces;
  const cx0 = (minX + maxX) / 2;
  const cy0 = (minY + maxY) / 2;

  // Floor polygon
  if (verts.length >= 3) {
    faces.push({
      pts: verts.map(v => ({ x: v.xMm - cx0, y: v.yMm - cy0, z: 0 })),
      rgb: [40, 49, 68], shade: 1.0, stroke: 'rgba(148,163,184,0.42)', alpha: 0.88
    });
  }

  // Polygon winding check for inward normal
  let area2 = 0;
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i], b = verts[(i + 1) % verts.length];
    area2 += (a.xMm * b.yMm - b.xMm * a.yMm);
  }
  const isCW = area2 > 0;
  const wallAlpha = v3d.wallTranslucent ? 0.24 : 0.86;

  // Outer walls + elevation items
  geo.walls.forEach(w => {
    const x1 = w.start.xMm - cx0, y1 = w.start.yMm - cy0;
    const x2 = w.end.xMm - cx0, y2 = w.end.yMm - cy0;
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    let nx = isCW ? (dy / len) : (-dy / len);
    let ny = isCW ? (-dx / len) : (dx / len);
    if (geo.closureErrorMm > 200) {
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      if ((nx * (-mx) + ny * (-my)) > 0) { nx = -nx; ny = -ny; }
    }
    const ix = -nx, iy = -ny;

    faces.push({
      pts: [
        { x: x1, y: y1, z: 0 }, { x: x2, y: y2, z: 0 },
        { x: x2, y: y2, z: wallH }, { x: x1, y: y1, z: wallH }
      ],
      rgb: [203, 213, 225],
      shade: 0.85 + Math.abs(ux) * 0.12,
      stroke: 'rgba(226,232,240,0.52)',
      alpha: wallAlpha
    });

    (w.elevations || []).forEach(raw => {
      const e = typeof normalizeElevItem === 'function' ? normalizeElevItem(raw, 0, wallH) : raw;
      const wVal = e.w ?? e.wMm ?? 600;
      const hVal = e.h ?? e.hMm ?? 600;
      const dVal = Math.max(e.d ?? e.dMm ?? 0, e.type === 'beam' ? 300 : (e.type === 'furniture' ? 500 : 40));
      const xOff = e.x ?? e.xMm ?? 0;
      const bot = e.bottom ?? e.yMm ?? 0;
      const centerAlong = xOff + wVal / 2;
      const ex = x1 + ux * centerAlong;
      const ey = y1 + uy * centerAlong;
      const inwardShift = e.type === 'door' && e.doorSwing === 'out' ? -dVal / 2 : dVal / 2;

      if (e.type === 'door') {
        faces.push(...v3dMakeBoxFaces(ex, ey, bot, ux, uy, ix, iy, wVal, Math.max(50, dVal), hVal, [253, 186, 116], '#FCD34D', 0.78));
      } else if (e.type === 'window') {
        faces.push(...v3dMakeBoxFaces(ex, ey, bot, ux, uy, ix, iy, wVal, 36, hVal, [125, 211, 252], '#93C5FD', 0.44));
      } else if (e.type === 'outlet') {
        faces.push(...v3dMakeBoxFaces(ex + ix * 18, ey + iy * 18, bot, ux, uy, ix, iy, Math.max(120, wVal), 28, Math.max(120, hVal), [167, 139, 250], '#C4B5FD', 0.90));
      } else if (e.type === 'beam') {
        faces.push(...v3dMakeBoxFaces(ex + ix * inwardShift, ey + iy * inwardShift, bot, ux, uy, ix, iy, wVal, dVal, hVal, [253, 164, 175], '#FDA4AF', 0.56));
      } else if (e.type === 'furniture' || e.type === 'cabinet') {
        faces.push(...v3dMakeBoxFaces(ex + ix * inwardShift, ey + iy * inwardShift, bot, ux, uy, ix, iy, wVal, dVal, hVal, [45, 212, 191], '#5EEAD4', 0.76));
      }
    });
  });

  // Extra walls (P#)
  (state.extraWalls || []).forEach(ew => {
    const rad = normDeg(ew.angleDeg || 0) * (Math.PI / 180);
    const x1 = ew.start.xMm - cx0, y1 = ew.start.yMm - cy0;
    const x2 = x1 + Math.cos(rad) * ew.lengthMm, y2 = y1 + Math.sin(rad) * ew.lengthMm;
    faces.push({
      pts: [
        { x: x1, y: y1, z: 0 }, { x: x2, y: y2, z: 0 },
        { x: x2, y: y2, z: wallH }, { x: x1, y: y1, z: wallH }
      ],
      rgb: [196, 181, 253], shade: 0.92, stroke: 'rgba(196,181,253,0.75)', alpha: Math.min(0.6, wallAlpha + 0.12)
    });
  });

  // Columns (K#)
  (state.columns || []).forEach(c => {
    const mx = c.xMm + c.wMm / 2 - cx0;
    const my = c.yMm + c.dMm / 2 - cy0;
    faces.push(...v3dMakeBoxFaces(mx, my, 0, 1, 0, 0, 1, c.wMm, c.dMm, wallH, [148, 163, 184], '#CBD5E1', 0.90));
  });

  // Freestanding Furniture (room.objects[])
  (state.objects || []).forEach(raw => {
    const o = typeof normalizeObjectItem === 'function' ? normalizeObjectItem(raw) : raw;
    const mx = o.x + o.w / 2 - cx0;
    const my = o.y + o.d / 2 - cy0;
    faces.push(...v3dMakeBoxFaces(mx, my, o.bottom || 0, 1, 0, 0, 1, o.w, o.d, o.h, [45, 212, 191], '#5EEAD4', 0.88));
  });

  return faces;
}

function render3DScene() {
  const canvas = $('viewer3dCanvas');
  if (!canvas || typeof canvas.getContext !== 'function') return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { width: 884, height: 1104 };
  const W = Math.max(300, Math.round(rect.width || window.innerWidth || 884));
  const H = Math.max(300, Math.round(rect.height || window.innerHeight || 1104));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#0F141E';
  ctx.fillRect(0, 0, W, H);

  const geo = computeGeometry();
  const faces = v3dBuildFaces(geo);
  if ($('v3dInfoPill')) {
    const wallH = state.ceilingHeightMm || 2400;
    $('v3dInfoPill').textContent = `${state.roomName || '공간'} · ${(geo.areaSqm || 0).toFixed(2)}㎡ · H${fmtNum(wallH)}`;
  }

  const maxSpan = Math.max(geo.bounds ? geo.bounds.width : 4000, geo.bounds ? geo.bounds.height : 4000, state.ceilingHeightMm || 2400, 1200);
  const baseScale = (Math.min(W, H) * 0.56) / maxSpan * v3d.zoom;
  const cosY = Math.cos(v3d.yaw), sinY = Math.sin(v3d.yaw);
  const cosP = Math.cos(v3d.pitch), sinP = Math.sin(v3d.pitch);
  const camDist = maxSpan * 3.2;
  const midZ = (state.ceilingHeightMm || 2400) * 0.42;

  const project = (pt) => {
    const z0 = pt.z - midZ;
    const x1 = pt.x * cosY - pt.y * sinY;
    const y1 = pt.x * sinY + pt.y * cosY;
    const y2 = y1 * sinP - z0 * cosP;
    const depth = -y1 * cosP - z0 * sinP + camDist;
    const persp = camDist / Math.max(200, depth);
    return {
      sx: W / 2 + v3d.panX + x1 * baseScale * persp,
      sy: H / 2 + v3d.panY + y2 * baseScale * persp,
      depth
    };
  };

  const projected = faces.map(f => {
    const pp = f.pts.map(project);
    const avgDepth = pp.reduce((a, b) => a + b.depth, 0) / pp.length;
    return { ...f, pp, avgDepth };
  });
  projected.sort((a, b) => b.avgDepth - a.avgDepth);

  projected.forEach(f => {
    const r = Math.min(255, Math.round(f.rgb[0] * f.shade));
    const g = Math.min(255, Math.round(f.rgb[1] * f.shade));
    const b = Math.min(255, Math.round(f.rgb[2] * f.shade));
    ctx.beginPath();
    f.pp.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.sx, p.sy) : ctx.lineTo(p.sx, p.sy));
    ctx.closePath();
    ctx.fillStyle = `rgba(${r},${g},${b},${f.alpha})`;
    ctx.fill();
    ctx.strokeStyle = f.stroke;
    ctx.lineWidth = 1.05;
    ctx.stroke();
  });
  return projected.length;
}

function bind3DViewerEvents() {
  const canvas = $('viewer3dCanvas');
  if (!canvas) return;
  canvas.addEventListener('pointerdown', (e) => {
    v3d.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (v3d.activePointers.size === 1) {
      v3d.dragging = true;
      v3d.lastX = e.clientX;
      v3d.lastY = e.clientY;
    } else if (v3d.activePointers.size === 2) {
      const pts = [...v3d.activePointers.values()];
      v3d.pinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      v3d.startZoom = v3d.zoom;
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!v3d.activePointers.has(e.pointerId)) return;
    v3d.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (v3d.activePointers.size === 2) {
      const pts = [...v3d.activePointers.values()];
      const d = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      v3d.zoom = v3dClamp(v3d.startZoom * (d / v3d.pinchDist), 0.45, 3.2);
      render3DScene();
    } else if (v3d.dragging) {
      const dx = e.clientX - v3d.lastX;
      const dy = e.clientY - v3d.lastY;
      v3d.lastX = e.clientX;
      v3d.lastY = e.clientY;
      v3d.yaw += dx * 0.008;
      v3d.pitch = v3dClamp(v3d.pitch + dy * 0.007, 12 * Math.PI / 180, 88 * Math.PI / 180);
      render3DScene();
    }
  });
  const endPtr = (e) => {
    v3d.activePointers.delete(e.pointerId);
    if (v3d.activePointers.size === 0) v3d.dragging = false;
  };
  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', endPtr);
  canvas.addEventListener('wheel', (e) => {
    if (e && e.preventDefault) e.preventDefault();
    v3d.zoom = v3dClamp(v3d.zoom * (e.deltaY > 0 ? 0.92 : 1.08), 0.45, 3.2);
    render3DScene();
  }, { passive: false });

  if ($('v3dFitBtn')) $('v3dFitBtn').addEventListener('click', reset3DView);
  if ($('v3dWallBtn')) $('v3dWallBtn').addEventListener('click', toggle3DWallOpacity);
  if ($('v3dPlanBtn')) $('v3dPlanBtn').addEventListener('click', () => close3DViewer('plan'));
}
