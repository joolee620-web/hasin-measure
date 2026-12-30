// HASIN Measure v1.0.2 — Canvas Geometry & Snap Helpers
// ============================================================
// Rendering (Full-Screen CAD + Anti-Collision Dimension Labels)
// ============================================================
function getWallLineInfo(geo, wallId) {
  const w = (geo.walls || []).find(item => item.id === wallId);
  if (!w) return null;
  const dx = w.end.xMm - w.start.xMm;
  const dy = w.end.yMm - w.start.yMm;
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) return null;
  const ux = dx / len, uy = dy / len;
  let nx = -uy, ny = ux;
  const center = findSafeLabelPoint(geo);
  const mx = (w.start.xMm + w.end.xMm) / 2;
  const my = (w.start.yMm + w.end.yMm) / 2;
  if ((center.xMm - mx) * nx + (center.yMm - my) * ny < 0) {
    nx = -nx; ny = -ny;
  }
  return { wall: w, ux, uy, nx, ny };
}

function solveColumnFromRefWalls(geo, col) {
  const infoA = col.refWallA ? getWallLineInfo(geo, col.refWallA) : null;
  const infoB = col.refWallB ? getWallLineInfo(geo, col.refWallB) : null;
  if (!infoA || !infoB) {
    return {
      xMm: (geo.bounds.minX || 0) + (col.xMm || 0),
      yMm: (geo.bounds.minY || 0) + (col.yMm || 0),
      parallelFallback: false,
      footA: null, footB: null
    };
  }
  const dA = Number.isFinite(col.distA) ? col.distA : 0;
  const dB = Number.isFinite(col.distB) ? col.distB : 0;
  const pAx = infoA.wall.start.xMm + infoA.nx * dA;
  const pAy = infoA.wall.start.yMm + infoA.ny * dA;
  const pBx = infoB.wall.start.xMm + infoB.nx * dB;
  const pBy = infoB.wall.start.yMm + infoB.ny * dB;
  const det = infoA.ux * infoB.uy - infoA.uy * infoB.ux;
  if (Math.abs(det) < 1e-4) {
    return {
      xMm: (geo.bounds.minX || 0) + (col.xMm || 0),
      yMm: (geo.bounds.minY || 0) + (col.yMm || 0),
      parallelFallback: true,
      footA: null, footB: null
    };
  }
  const rx = pBx - pAx, ry = pBy - pAy;
  const t = (rx * infoB.uy - ry * infoB.ux) / det;
  const ix = pAx + t * infoA.ux;
  const iy = pAy + t * infoA.uy;
  // Center column around intersection? No: place reference corner at intersection offset inward nicely
  const cx = ix - col.wMm / 2;
  const cy = iy - col.dMm / 2;
  const footAt = (info, px, py) => {
    const s = (px - info.wall.start.xMm) * info.ux + (py - info.wall.start.yMm) * info.uy;
    return {
      xMm: info.wall.start.xMm + info.ux * s,
      yMm: info.wall.start.yMm + info.uy * s
    };
  };
  return {
    xMm: cx,
    yMm: cy,
    refPt: { xMm: ix, yMm: iy },
    parallelFallback: false,
    footA: footAt(infoA, ix, iy),
    footB: footAt(infoB, ix, iy),
    distA: dA,
    distB: dB
  };
}

function snapExtraWallStartPoint(screenX, screenY, geo) {
  const ring = getCleanRing(geo);
  let bestV = null, bestVd = 28;
  ring.forEach(v => {
    const sx = v.xMm * cam.scale + cam.tx;
    const sy = v.yMm * cam.scale + cam.ty;
    const d = Math.hypot(screenX - sx, screenY - sy);
    if (d < bestVd) { bestVd = d; bestV = { xMm: Math.round(v.xMm), yMm: Math.round(v.yMm), kind: 'vertex' }; }
  });
  if (bestV) return bestV;

  let bestW = null, bestWd = 20;
  (geo.walls || []).forEach(w => {
    const x1 = w.start.xMm * cam.scale + cam.tx;
    const y1 = w.start.yMm * cam.scale + cam.ty;
    const x2 = w.end.xMm * cam.scale + cam.tx;
    const y2 = w.end.yMm * cam.scale + cam.ty;
    const dx = x2 - x1, dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1) return;
    let t = ((screenX - x1) * dx + (screenY - y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    if (Math.abs(t - 0.5) < 0.08) t = 0.5;
    const px = x1 + t * dx, py = y1 + t * dy;
    const d = Math.hypot(screenX - px, screenY - py);
    if (d < bestWd) {
      bestWd = d;
      bestW = {
        xMm: Math.round(w.start.xMm + t * (w.end.xMm - w.start.xMm)),
        yMm: Math.round(w.start.yMm + t * (w.end.yMm - w.start.yMm)),
        kind: 'wall'
      };
    }
  });
  if (bestW) return bestW;

  const rawX = (screenX - cam.tx) / cam.scale;
  const rawY = (screenY - cam.ty) / cam.scale;
  return {
    xMm: Math.round(rawX / 50) * 50,
    yMm: Math.round(rawY / 50) * 50,
    kind: 'grid'
  };
}
