// HASIN Measure v1.0.0 — PBD 2D Solver
// 2D Position-Based Distance Constraint (PBD) Solver
// Keeps all measured wall lengths W1..Wn locked while bending corners to match diagonal measurements
function solvePolygonWithDiagonals(geo, constraints) {
  const ring = getCleanRing(geo);
  const n = ring.length;
  if (n < 4 || geo.walls.length !== n) {
    return { ok: false, reason: '닫힌 다각형(4변 이상)에서만 보정할 수 있습니다.' };
  }

  const pts = ring.map(v => ({ x: v.xMm, y: v.yMm }));
  const wallLens = geo.walls.map(w => w.lengthMm);
  const w0Angle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
  const u0x = Math.cos(w0Angle), u0y = Math.sin(w0Angle);

  // Quick sanity check: no diagonal constraint may exceed half-perimeter or be <= 0
  const maxPossible = wallLens.reduce((a, b) => a + b, 0) / 2;
  for (const c of constraints) {
    if (!Number.isFinite(c.targetMm) || c.targetMm <= 10 || c.targetMm >= maxPossible) {
      return { ok: false, reason: `불가능한 대각선 치수 (${fmtNum(c.targetMm)}mm)` };
    }
  }

  const satisfyDist = (i, j, target, stiffness) => {
    const a = pts[i], b = pts[j];
    const dx = b.x - a.x, dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-3) return;
    const diff = (dist - target) / dist;
    const invA = i === 0 ? 0 : (i === 1 ? 0.15 : 1);
    const invB = j === 0 ? 0 : (j === 1 ? 0.15 : 1);
    const invSum = invA + invB;
    if (invSum < 1e-6) return;
    const corrX = dx * diff * stiffness;
    const corrY = dy * diff * stiffness;
    a.x += corrX * (invA / invSum);
    a.y += corrY * (invA / invSum);
    b.x -= corrX * (invB / invSum);
    b.y -= corrY * (invB / invSum);
  };

  const ITERS = 400;
  for (let it = 0; it < ITERS; it++) {
    // Hard wall length constraints
    for (let i = 0; i < n; i++) {
      satisfyDist(i, (i + 1) % n, wallLens[i], 1.0);
    }
    // Diagonal distance constraints
    for (const c of constraints) {
      satisfyDist(c.fromIdx, c.toIdx, c.targetMm, c.stiffness || 0.85);
    }
    // Pin V0 at (0,0) and lock W1 direction so plan never drifts or rotates
    pts[0].x = 0;
    pts[0].y = 0;
    pts[1].x = u0x * wallLens[0];
    pts[1].y = u0y * wallLens[0];
  }

  // Validate zero NaN and wall-length preservation
  let maxWallErr = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    if (!Number.isFinite(a.x) || !Number.isFinite(a.y)) {
      return { ok: false, reason: '수치 발산 — 대각선 치수를 확인하세요.' };
    }
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    maxWallErr = Math.max(maxWallErr, Math.abs(d - wallLens[i]));
  }
  if (maxWallErr > 60) {
    return { ok: false, reason: `모순된 치수 (벽 오차 ${Math.round(maxWallErr)}mm)` };
  }

  let maxDiagErr = 0;
  for (const c of constraints) {
    const a = pts[c.fromIdx], b = pts[c.toIdx];
    maxDiagErr = Math.max(maxDiagErr, Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - c.targetMm));
  }

  return { ok: true, pts, maxWallErr, maxDiagErr };
}

function applySolvedPolygon(pts) {
  const n = pts.length;
  state.segments = state.segments.map((seg, i) => {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const deg = normDeg(Math.atan2(dy, dx) * (180 / Math.PI));
    return {
      id: seg.id,
      direction: 'C',
      customDx: dx,
      customDy: dy,
      angleDeg: Number(deg.toFixed(2)),
      lengthMm: seg.lengthMm,
      elevations: seg.elevations || []
    };
  });
}

function fitCamera(geo) {
  const vw = window.innerWidth || 884;
  const vh = window.innerHeight || 1104;
  const isCompactCover = vw < 520;
  const padX = isCompactCover ? Math.max(46, vw * 0.12) : Math.max(84, vw * 0.15);
  const padTop = isCompactCover ? 86 : 104;
  const padBottom = isCompactCover ? 96 : 114;
  const bw = Math.max(geo.bounds.width, 800);
  const bh = Math.max(geo.bounds.height, 800);
  if (geo.walls.length === 0) {
    cam.scale = isCompactCover ? 0.08 : 0.10;
    cam.tx = vw / 2;
    cam.ty = vh / 2;
    cam.userMoved = false;
    return;
  }
  const scale = Math.min((vw - padX * 2) / bw, (vh - padTop - padBottom) / bh);
  const cxWorld = geo.bounds.minX + geo.bounds.width / 2;
  const cyWorld = geo.bounds.minY + geo.bounds.height / 2;
  cam.scale = Math.max(0.015, Math.min(0.6, scale));
  cam.tx = vw / 2 - cxWorld * cam.scale;
  cam.ty = padTop + (vh - padTop - padBottom) / 2 - cyWorld * cam.scale;
  cam.userMoved = false;
}

function rebuildRectSegments(preserveElevations = true) {
  const oldMap = {};
  if (preserveElevations) {
    state.segments.forEach(s => { oldMap[s.id] = s.elevations || []; });
  }
  const { W, D } = state.rect;
  state.segments = [
    { id: 'W1', direction: 'R', lengthMm: W, elevations: oldMap.W1 || [] },
    { id: 'W2', direction: 'D', lengthMm: D, elevations: oldMap.W2 || [] },
    { id: 'W3', direction: 'L', lengthMm: W, elevations: oldMap.W3 || [] },
    { id: 'W4', direction: 'U', lengthMm: D, elevations: oldMap.W4 || [] }
  ];
  if (!state.segments.some(s => s.id === state.selectedWallId)) {
    state.selectedWallId = 'W1';
  }
}
