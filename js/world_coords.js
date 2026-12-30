// HASIN Measure v2.0.1 — Single Source of Truth World Coordinate Core
// Canonical SketchUp-style right-handed (X, Y, Z) world space:
//   - Units: millimeters (mm)
//   - Origin (0, 0, 0): room bounding minimum corner (minX, minY, Z = 0)
//   - Axes: +X right, +Y back/up in plan, +Z strictly UP
(function (root) {
  'use strict';

  const WORLD_SCHEMA_VERSION = 2;

  function toNum(v, fallback = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function toInt(v, min, max, fallback) {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function getPtXY(pt) {
    if (!pt || typeof pt !== 'object') return { x: 0, y: 0 };
    const x = pt.xMm !== undefined ? pt.xMm : pt.x;
    const y = pt.yMm !== undefined ? pt.yMm : pt.y;
    return { x: toNum(x, 0), y: toNum(y, 0) };
  }

  function getRoomOrigin(source) {
    if (!source) return { minX: 0, minY: 0 };
    if (typeof source.minX === 'number' && typeof source.minY === 'number') {
      return { minX: toNum(source.minX, 0), minY: toNum(source.minY, 0) };
    }
    if (source.bounds && typeof source.bounds.minX === 'number') {
      return { minX: toNum(source.bounds.minX, 0), minY: toNum(source.bounds.minY, 0) };
    }
    const pts = [];
    const list = Array.isArray(source) ? source : (Array.isArray(source.walls) ? source.walls : []);
    list.forEach(item => {
      if (item && item.start && item.end) {
        pts.push(getPtXY(item.start), getPtXY(item.end));
      } else if (item && (item.xMm !== undefined || item.x !== undefined)) {
        pts.push(getPtXY(item));
      }
    });
    if (pts.length === 0) return { minX: 0, minY: 0 };
    let minX = Infinity, minY = Infinity;
    pts.forEach(p => {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
    });
    return { minX, minY };
  }

  function planToWorld(pt, origin) {
    const o = getRoomOrigin(origin);
    const p = getPtXY(pt);
    return {
      x: p.x - o.minX,
      y: p.y - o.minY,
      z: 0
    };
  }

  function worldToPlan(p3, origin) {
    const o = getRoomOrigin(origin);
    const x = p3 && p3.x !== undefined ? toNum(p3.x, 0) : 0;
    const y = p3 && p3.y !== undefined ? toNum(p3.y, 0) : 0;
    return {
      xMm: x + o.minX,
      yMm: y + o.minY
    };
  }

  // Returns signedTwiceArea and winding sign in world XY right-handed coordinates:
  //   winding:  1 (CCW, signedArea > 0) | -1 (CW, signedArea < 0)
  function roomWinding(verts) {
    const raw = Array.isArray(verts) ? verts : [];
    const pts = raw.map(getPtXY);
    if (pts.length >= 2) {
      const f = pts[0], l = pts[pts.length - 1];
      if (Math.hypot(l.x - f.x, l.y - f.y) < 1e-3) pts.pop();
    }
    let signedTwiceArea = 0;
    if (pts.length >= 3) {
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        signedTwiceArea += a.x * b.y - b.x * a.y;
      }
    }
    const isCCW = signedTwiceArea >= 0;
    return {
      signedTwiceArea,
      winding: isCCW ? 1 : -1,
      orientation: isCCW ? 'CCW' : 'CW'
    };
  }

  function wallVerticesFromWalls(walls) {
    const list = Array.isArray(walls) ? walls : [];
    const verts = [];
    list.forEach((w, idx) => {
      if (!w || !w.start) return;
      if (idx === 0) verts.push(w.start);
      if (w.end) verts.push(w.end);
    });
    return verts;
  }

  function wallFrame(wall, wallH, winding, origin) {
    const o = getRoomOrigin(origin);
    const start3 = planToWorld(wall && wall.start, o);
    const end3 = planToWorld(wall && wall.end, o);
    const dx = end3.x - start3.x;
    const dy = end3.y - start3.y;
    const length = Math.hypot(dx, dy);
    const safeLen = length > 1e-9 ? length : 1;
    const dir3 = { x: dx / safeLen, y: dy / safeLen, z: 0 };

    const wSign = (winding && typeof winding === 'object')
      ? (winding.winding >= 0 ? 1 : -1)
      : (typeof winding === 'number' && winding < 0 ? -1 : 1);

    // Right-handed XY with +Z UP:
    //   CCW (+1): inward normal is Z x dir3 = (-dir.y,  dir.x, 0)
    //   CW  (-1): inward normal is dir3 x Z = ( dir.y, -dir.x, 0)
    const inwardNormal3 = wSign >= 0
      ? { x: -dir3.y, y: dir3.x, z: 0 }
      : { x: dir3.y, y: -dir3.x, z: 0 };

    return {
      id: wall && wall.id ? wall.id : '',
      start3,
      end3,
      dir3,
      inwardNormal3,
      length,
      height: toNum(wallH, 2400)
    };
  }

  function buildWorldBounds(corners) {
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    corners.forEach(c => {
      if (c.x < minX) minX = c.x;
      if (c.y < minY) minY = c.y;
      if (c.z < minZ) minZ = c.z;
      if (c.x > maxX) maxX = c.x;
      if (c.y > maxY) maxY = c.y;
      if (c.z > maxZ) maxZ = c.z;
    });
    return {
      min: { x: minX, y: minY, z: minZ },
      max: { x: maxX, y: maxY, z: maxZ },
      center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: (minZ + maxZ) / 2 }
    };
  }

  function columnToWorldBox(col, walls, origin, wallH) {
    const c = col && typeof col === 'object' ? col : {};
    const list = Array.isArray(walls) ? walls : [];
    const o = origin ? getRoomOrigin(origin) : getRoomOrigin(list);
    const verts = wallVerticesFromWalls(list);
    const wInfo = roomWinding(verts);
    const h = toNum(c.h !== undefined ? c.h : (c.hMm !== undefined ? c.hMm : wallH), 2400);
    const bottom = toNum(c.bottom !== undefined ? c.bottom : c.zMm, 0);
    const w = Math.max(1, toNum(c.w !== undefined ? c.w : c.wMm, 400));
    const d = Math.max(1, toNum(c.d !== undefined ? c.d : c.dMm, 400));

    const findFrame = (id) => {
      if (!id) return null;
      const found = list.find(item => item && item.id === id);
      return found ? wallFrame(found, h, wInfo.winding, o) : null;
    };

    const fA = findFrame(c.refWallA);
    const fB = findFrame(c.refWallB);
    let cx = null, cy = null, source = 'offsetXY';

    if (fA && fB) {
      const det = fA.dir3.x * fB.dir3.y - fA.dir3.y * fB.dir3.x;
      if (Math.abs(det) >= 1e-6) {
        const dA = toNum(c.distA, 0);
        const dB = toNum(c.distB, 0);
        const pAx = fA.start3.x + fA.inwardNormal3.x * dA;
        const pAy = fA.start3.y + fA.inwardNormal3.y * dA;
        const pBx = fB.start3.x + fB.inwardNormal3.x * dB;
        const pBy = fB.start3.y + fB.inwardNormal3.y * dB;
        const rx = pBx - pAx;
        const ry = pBy - pAy;
        const t = (rx * fB.dir3.y - ry * fB.dir3.x) / det;
        cx = pAx + t * fA.dir3.x;
        cy = pAy + t * fA.dir3.y;
        source = 'refWalls';
      }
    }

    if (cx === null || cy === null) {
      // Fallback matches v1.7.0 storage: c.xMm / c.yMm are offset from room minX/minY
      const x0 = toNum(c.x !== undefined ? c.x : c.xMm, 0);
      const y0 = toNum(c.y !== undefined ? c.y : c.yMm, 0);
      cx = x0 + w / 2;
      cy = y0 + d / 2;
    }

    const minX = cx - w / 2, maxX = cx + w / 2;
    const minY = cy - d / 2, maxY = cy + d / 2;
    const minZ = bottom, maxZ = bottom + h;
    const corners = [
      { x: minX, y: minY, z: minZ }, { x: maxX, y: minY, z: minZ },
      { x: maxX, y: maxY, z: minZ }, { x: minX, y: maxY, z: minZ },
      { x: minX, y: minY, z: maxZ }, { x: maxX, y: minY, z: maxZ },
      { x: maxX, y: maxY, z: maxZ }, { x: minX, y: maxY, z: maxZ }
    ];

    return {
      id: c.id || '',
      type: 'column',
      source,
      min: { x: minX, y: minY, z: minZ },
      max: { x: maxX, y: maxY, z: maxZ },
      center: { x: cx, y: cy, z: (minZ + maxZ) / 2 },
      size: { w, d, h },
      corners,
      refWallA: c.refWallA || null,
      refWallB: c.refWallB || null,
      distA: Number.isFinite(Number(c.distA)) ? Number(c.distA) : null,
      distB: Number.isFinite(Number(c.distB)) ? Number(c.distB) : null
    };
  }

  function defaultDepthForElevType(type) {
    if (type === 'beam') return 300;
    if (type === 'furniture' || type === 'cabinet') return 500;
    if (type === 'window') return 36;
    if (type === 'outlet') return 28;
    return 50; // door
  }

  function elevItemToWorldBox(item, frame) {
    const e = item && typeof item === 'object' ? item : {};
    const type = e.type === 'cabinet' ? 'furniture' : (e.type || 'door');
    const x = toNum(e.x !== undefined ? e.x : e.xMm, 0);
    const bottom = toNum(e.bottom !== undefined ? e.bottom : e.yMm, 0);
    const w = Math.max(1, toNum(e.w !== undefined ? e.w : e.wMm, 600));
    const h = Math.max(1, toNum(e.h !== undefined ? e.h : e.hMm, 600));
    const rawD = toNum(e.d !== undefined ? e.d : e.dMm, 0);
    const d = rawD > 0 ? rawD : defaultDepthForElevType(type);
    const doorHinge = e.doorHinge === 'R' ? 'R' : 'L';
    const doorSwing = (e.doorSwing === 'out' || e.doorSwing === 'slide') ? e.doorSwing : 'in';

    const u0 = x;
    const u1 = x + w;
    const v0 = (type === 'door' && doorSwing === 'out') ? -d : 0;
    const v1 = (type === 'door' && doorSwing === 'out') ? 0 : d;
    const z0 = bottom;
    const z1 = bottom + h;

    const pt = (u, v, z) => ({
      x: frame.start3.x + frame.dir3.x * u + frame.inwardNormal3.x * v,
      y: frame.start3.y + frame.dir3.y * u + frame.inwardNormal3.y * v,
      z
    });

    const corners = [
      pt(u0, v0, z0), pt(u1, v0, z0), pt(u1, v1, z0), pt(u0, v1, z0),
      pt(u0, v0, z1), pt(u1, v0, z1), pt(u1, v1, z1), pt(u0, v1, z1)
    ];
    const bounds = buildWorldBounds(corners);

    return {
      id: e.id || '',
      wallId: frame.id || '',
      type,
      label: typeof e.label === 'string' ? e.label : '',
      min: bounds.min,
      max: bounds.max,
      center: bounds.center,
      size: { w, d, h },
      corners,
      dir3: frame.dir3,
      inwardNormal3: frame.inwardNormal3,
      doorHinge,
      doorSwing
    };
  }

  function objectToWorldBox(obj, origin) {
    const o = obj && typeof obj === 'object' ? obj : {};
    const w = Math.max(1, toNum(o.w, 1200));
    const d = Math.max(1, toNum(o.d, 600));
    const h = Math.max(1, toNum(o.h, 750));
    const bottom = toNum(o.bottom, 0);
    const x = toNum(o.x, 0);
    const y = toNum(o.y, 0);
    const rotDeg = toNum(o.rot, 0);

    const cxP = x + w / 2;
    const cyP = y + d / 2;
    const rad = rotDeg * (Math.PI / 180);
    const cos = Math.cos(rad), sin = Math.sin(rad);

    const rotPlan = (lx, ly) => ({
      xMm: cxP + lx * cos - ly * sin,
      yMm: cyP + lx * sin + ly * cos
    });

    const hw = w / 2, hd = d / 2;
    const basePts = [
      rotPlan(-hw, -hd),
      rotPlan(hw, -hd),
      rotPlan(hw, hd),
      rotPlan(-hw, hd)
    ].map(p => planToWorld(p, origin));

    const corners = [
      ...basePts.map(p => ({ x: p.x, y: p.y, z: bottom })),
      ...basePts.map(p => ({ x: p.x, y: p.y, z: bottom + h }))
    ];
    const bounds = buildWorldBounds(corners);

    return {
      id: o.id || '',
      type: 'freestanding',
      label: typeof o.label === 'string' && o.label.trim() ? o.label.trim() : '아일랜드',
      min: bounds.min,
      max: bounds.max,
      center: bounds.center,
      size: { w, d, h },
      rot: rotDeg,
      corners
    };
  }

  function migrateElevItem(e, idx, wallH) {
    const raw = e && typeof e === 'object' ? e : {};
    const type = raw.type === 'cabinet' ? 'furniture' : (raw.type || 'door');
    const x = toInt(raw.x !== undefined ? raw.x : raw.xMm, 0, 150000, 0);
    const bottom = toInt(raw.bottom !== undefined ? raw.bottom : raw.yMm, 0, 30000, 0);
    const w = toInt(raw.w !== undefined ? raw.w : raw.wMm, 1, 150000, 600);
    const h = toInt(raw.h !== undefined ? raw.h : raw.hMm, 1, 30000, Math.min(2100, wallH || 2400));
    const d = toInt(raw.d !== undefined ? raw.d : raw.dMm, 0, 30000, 0);
    return Object.assign({}, raw, {
      id: typeof raw.id === 'string' && raw.id ? raw.id : 'E' + (idx + 1),
      type,
      label: typeof raw.label === 'string' ? raw.label : '',
      x, bottom, w, h, d,
      xMm: x, yMm: bottom, wMm: w, hMm: h,
      doorHinge: raw.doorHinge === 'R' ? 'R' : 'L',
      doorSwing: (raw.doorSwing === 'out' || raw.doorSwing === 'slide') ? raw.doorSwing : 'in',
      lockX: raw.lockX === true,
      lockY: raw.lockY === true,
      lockW: raw.lockW === true,
      lockH: raw.lockH === true,
      lockD: raw.lockD === true
    });
  }

  function migrateColumnItem(c, idx) {
    const raw = c && typeof c === 'object' ? c : {};
    return Object.assign({}, raw, {
      id: typeof raw.id === 'string' && raw.id ? raw.id : 'K' + (idx + 1),
      xMm: toInt(raw.xMm, -50000, 150000, 0),
      yMm: toInt(raw.yMm, -50000, 150000, 0),
      wMm: toInt(raw.wMm, 50, 10000, 400),
      dMm: toInt(raw.dMm, 50, 10000, 400),
      lockX: raw.lockX === true,
      lockY: raw.lockY === true,
      lockW: raw.lockW === true,
      lockD: raw.lockD === true,
      lockH: raw.lockH === true
    });
  }

  function migrateObjectItem(o, idx) {
    const raw = o && typeof o === 'object' ? o : {};
    return Object.assign({}, raw, {
      id: typeof raw.id === 'string' && raw.id ? raw.id : 'F' + (idx + 1),
      type: 'freestanding',
      label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : '아일랜드',
      x: toInt(raw.x, -50000, 150000, 1500),
      y: toInt(raw.y, -50000, 150000, 1500),
      w: toInt(raw.w, 50, 30000, 1200),
      d: toInt(raw.d, 5, 30000, 600),
      h: toInt(raw.h, 50, 10000, 750),
      bottom: toInt(raw.bottom, 0, 10000, 0),
      rot: toNum(raw.rot, 0),
      lockX: raw.lockX === true,
      lockY: raw.lockY === true,
      lockW: raw.lockW === true,
      lockD: raw.lockD === true,
      lockH: raw.lockH === true
    });
  }

  // Non-destructive backward-compatible migration from v1.7.0 -> v2.0 schema
  function ensureWorldSchema(room) {
    const src = room && typeof room === 'object' ? room : {};
    const cloned = JSON.parse(JSON.stringify(src));
    const wallH = toInt(cloned.ceilingHeightMm, 500, 20000, 2400);
    const activeView = ['top', 'elev', '3d'].includes(cloned.activeView) ? cloned.activeView : 'top';
    const segments = Array.isArray(cloned.segments)
      ? cloned.segments.map(seg => Object.assign({}, seg, {
          elevations: Array.isArray(seg && seg.elevations)
            ? seg.elevations.map((e, i) => migrateElevItem(e, i, wallH))
            : []
        }))
      : [];
    const columns = Array.isArray(cloned.columns)
      ? cloned.columns.map((c, i) => migrateColumnItem(c, i))
      : [];
    const objects = Array.isArray(cloned.objects)
      ? cloned.objects.map((o, i) => migrateObjectItem(o, i))
      : [];

    const rawOrigin = cloned.worldOriginMm && typeof cloned.worldOriginMm === 'object' ? cloned.worldOriginMm : {};
    const worldOriginMm = {
      x: Number.isFinite(Number(rawOrigin.x)) ? Math.round(Number(rawOrigin.x)) : 0,
      y: Number.isFinite(Number(rawOrigin.y)) ? Math.round(Number(rawOrigin.y)) : 0
    };
    const zoneIds = Array.isArray(cloned.zoneIds)
      ? cloned.zoneIds.map(z => String(z || '').trim()).filter(Boolean)
      : (cloned.roomName ? [String(cloned.roomName).trim()] : []);

    return Object.assign({}, cloned, {
      schemaVersion: WORLD_SCHEMA_VERSION,
      legacySchemaVersion: cloned.schemaVersion !== WORLD_SCHEMA_VERSION ? cloned.schemaVersion : (cloned.legacySchemaVersion || 'hasin-measure/v1'),
      originMode: 'minXY',
      activeView,
      ceilingHeightMm: wallH,
      worldOriginMm,
      zoneIds,
      segments,
      columns,
      objects
    });
  }

  const api = {
    WORLD_SCHEMA_VERSION,
    getRoomOrigin,
    planToWorld,
    worldToPlan,
    roomWinding,
    wallFrame,
    columnToWorldBox,
    elevItemToWorldBox,
    objectToWorldBox,
    ensureWorldSchema
  };

  root.HasinWorld = api;
  root.WORLD_SCHEMA_VERSION = WORLD_SCHEMA_VERSION;
  root.getRoomOrigin = getRoomOrigin;
  root.planToWorld = planToWorld;
  root.worldToPlan = worldToPlan;
  root.roomWinding = roomWinding;
  root.wallFrame = wallFrame;
  root.columnToWorldBox = columnToWorldBox;
  root.elevItemToWorldBox = elevItemToWorldBox;
  root.objectToWorldBox = objectToWorldBox;
  root.ensureWorldSchema = ensureWorldSchema;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
