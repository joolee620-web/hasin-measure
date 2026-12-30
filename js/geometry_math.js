// HASIN Measure v1.1.0 — Geometry Engine & Tolerance Math
// ============================================================
// Geometry Engine & Outward Normal Calculation
// ============================================================
function computeGeometry() {
  const vertices = [{ index: 0, xMm: 0, yMm: 0 }];
  const walls = [];
  let cx = 0, cy = 0, perimeterMm = 0;

  state.segments.forEach((seg, idx) => {
    const angleDeg = segAngleDeg(seg);
    let nx, ny;
    if (seg.direction === 'C' && Number.isFinite(seg.customDx) && Number.isFinite(seg.customDy)) {
      nx = cx + seg.customDx;
      ny = cy + seg.customDy;
    } else if (Number.isFinite(seg.angleDeg)) {
      const rad = angleDeg * (Math.PI / 180);
      nx = cx + Math.cos(rad) * seg.lengthMm;
      ny = cy + Math.sin(rad) * seg.lengthMm;
    } else {
      const dir = DIRS[seg.direction] || DIRS.R;
      nx = cx + dir.dx * seg.lengthMm;
      ny = cy + dir.dy * seg.lengthMm;
    }
    const len = seg.direction === 'C'
      ? Math.round(Math.hypot(nx - cx, ny - cy))
      : seg.lengthMm;

    walls.push({
      id: seg.id,
      index: idx,
      direction: seg.direction,
      directionSymbol: Number.isFinite(seg.angleDeg) ? angleToSymbol(angleDeg) : (DIRS[seg.direction] || DIRS.R).sym,
      angleDeg: Number(angleDeg.toFixed(2)),
      lengthMm: len,
      start: { xMm: cx, yMm: cy },
      end: { xMm: nx, yMm: ny },
      elevations: seg.elevations || []
    });

    cx = nx;
    cy = ny;
    perimeterMm += len;
    vertices.push({ index: idx + 1, xMm: cx, yMm: cy });
  });

  const closureErrorMm = walls.length > 0 ? Math.round(Math.hypot(cx, cy)) : 0;

  // Signed area (screen coords Y-down: >0 means clockwise)
  let signedTwiceArea = 0;
  for (let i = 0; i < vertices.length - 1; i++) {
    signedTwiceArea += vertices[i].xMm * vertices[i + 1].yMm - vertices[i + 1].xMm * vertices[i].yMm;
  }
  if (vertices.length >= 3) {
    const last = vertices[vertices.length - 1];
    signedTwiceArea += last.xMm * vertices[0].yMm - vertices[0].xMm * last.yMm;
  }

  const areaSqm = walls.length >= 3 ? Math.abs(signedTwiceArea) / 2 / 1000000 : 0;
  const areaPyeong = areaSqm / 3.3058;
  const perimeterM = perimeterMm / 1000;

  let minX = 0, maxX = 0, minY = 0, maxY = 0;
  let sumX = 0, sumY = 0;
  vertices.forEach(v => {
    if (v.xMm < minX) minX = v.xMm;
    if (v.xMm > maxX) maxX = v.xMm;
    if (v.yMm < minY) minY = v.yMm;
    if (v.yMm > maxY) maxY = v.yMm;
    sumX += v.xMm;
    sumY += v.yMm;
  });

  const centroid = {
    xMm: vertices.length ? sumX / vertices.length : 0,
    yMm: vertices.length ? sumY / vertices.length : 0
  };

  const totalElevCount = walls.reduce((acc, w) => acc + w.elevations.length, 0);

  return {
    vertices,
    walls,
    closureErrorMm,
    signedTwiceArea,
    areaSqm,
    areaPyeong,
    perimeterM,
    totalElevCount,
    centroid,
    bounds: { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY }
  };
}

function pointInPolygon(px, py, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].xMm, yi = ring[i].yMm;
    const xj = ring[j].xMm, yj = ring[j].yMm;
    const intersect = ((yi > py) !== (yj > py)) &&
      (px < (xj - xi) * (py - yi) / ((yj - yi) || 1e-9) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function getCleanRing(geo) {
  if (!geo.vertices || geo.vertices.length < 4) return [];
  const ring = geo.vertices.slice();
  const first = ring[0], last = ring[ring.length - 1];
  if (Math.hypot(last.xMm - first.xMm, last.yMm - first.yMm) < 50) {
    ring.pop();
  }
  return ring;
}

function findSafeLabelPoint(geo) {
  const ring = getCleanRing(geo);
  if (ring.length < 3) return geo.centroid;
  const { minX, minY, width, height } = geo.bounds;
  if (width < 10 || height < 10) return geo.centroid;
  const steps = 14;
  let bestX = geo.centroid.xMm;
  let bestY = geo.centroid.yMm;
  let bestDist = -1;
  for (let ix = 1; ix < steps; ix++) {
    const px = minX + (width * ix) / steps;
    for (let iy = 1; iy < steps; iy++) {
      const py = minY + (height * iy) / steps;
      if (!pointInPolygon(px, py, ring)) continue;
      let minD = Infinity;
      for (let k = 0; k < ring.length; k++) {
        const a = ring[k];
        const b = ring[(k + 1) % ring.length];
        const d = distToSegment(px, py, a.xMm, a.yMm, b.xMm, b.yMm);
        if (d < minD) minD = d;
      }
      if (minD > bestDist) {
        bestDist = minD;
        bestX = px;
        bestY = py;
      }
    }
  }
  return { xMm: bestX, yMm: bestY };
}

function computeTriangulationDiagonals(geo) {
  const ring = getCleanRing(geo);
  const n = ring.length;
  if (n < 4) return [];

  let signed2 = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    signed2 += a.xMm * b.yMm - b.xMm * a.yMm;
  }
  const indices = ring.map((_, i) => i);
  if (signed2 < 0) indices.reverse();

  const cross = (o, a, b) => (a.xMm - o.xMm) * (b.yMm - o.yMm) - (a.yMm - o.yMm) * (b.xMm - o.xMm);
  const ptInTri = (p, a, b, c) => {
    const c1 = cross(a, b, p);
    const c2 = cross(b, c, p);
    const c3 = cross(c, a, p);
    return c1 >= -1e-4 && c2 >= -1e-4 && c3 >= -1e-4;
  };

  const diagonals = [];
  let guard = 0;
  while (indices.length > 3 && guard < 200) {
    guard++;
    let clipped = false;
    for (let i = 0; i < indices.length; i++) {
      const prevIdx = indices[(i - 1 + indices.length) % indices.length];
      const currIdx = indices[i];
      const nextIdx = indices[(i + 1) % indices.length];
      const a = ring[prevIdx], b = ring[currIdx], c = ring[nextIdx];
      if (cross(a, b, c) <= 1e-4) continue;
      let hasInside = false;
      for (let k = 0; k < indices.length; k++) {
        const testIdx = indices[k];
        if (testIdx === prevIdx || testIdx === currIdx || testIdx === nextIdx) continue;
        if (ptInTri(ring[testIdx], a, b, c)) {
          hasInside = true;
          break;
        }
      }
      if (!hasInside) {
        const lenMm = Math.round(Math.hypot(c.xMm - a.xMm, c.yMm - a.yMm));
        diagonals.push({
          id: 'D' + (diagonals.length + 1),
          fromIdx: prevIdx,
          toIdx: nextIdx,
          start: a,
          end: c,
          lengthMm: lenMm
        });
        indices.splice(i, 1);
        clipped = true;
        break;
      }
    }
    if (!clipped) break;
  }
  return diagonals;
}

function getAllActiveDiagonals(geo) {
  const autoDiags = state.showDiagGuide ? computeTriangulationDiagonals(geo) : [];
  const ring = getCleanRing(geo);
  const customMapped = (state.customDiags || []).map(cd => {
    const a = ring[cd.fromIdx];
    const b = ring[cd.toIdx];
    if (!a || !b) return null;
    return {
      id: cd.id,
      isCustom: true,
      fromIdx: cd.fromIdx,
      toIdx: cd.toIdx,
      start: a,
      end: b,
      lengthMm: Math.round(Math.hypot(b.xMm - a.xMm, b.yMm - a.yMm)),
      actualMm: Number.isFinite(cd.actualMm) && cd.actualMm > 0 ? cd.actualMm : null
    };
  }).filter(Boolean);
  return autoDiags.concat(customMapped);
}

// ============================================================
// v1.0.0: 1mm Tolerance Strategy (Dual-store rawMm & lengthMm)
// ============================================================
function applyToleranceMm(rawMm, mode) {
  const raw = Math.round(Number(rawMm) || 0);
  if (raw <= 0) return { rawMm: 0, lengthMm: 0 };
  const m = mode || (typeof state !== 'undefined' && state.toleranceMode) || 'min';
  if (m === 'plan') {
    return { rawMm: raw, lengthMm: Math.max(5, Math.round(raw / 5) * 5) };
  }
  return { rawMm: raw, lengthMm: raw };
}

function evaluateClosureTolerance(geo) {
  const err = Math.round((geo && geo.closureErrorMm) || 0);
  if (err <= 0) return { status: 'closed', errMm: 0, snapAllowed: false, warped: false };
  if (err <= 10) return { status: 'snap', errMm: err, snapAllowed: true, warped: false };
  if (err >= 15) return { status: 'warped', errMm: err, snapAllowed: false, warped: true };
  return { status: 'minor', errMm: err, snapAllowed: false, warped: false };
}
