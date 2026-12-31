// HASIN Measure v2.0.2 — Three.js Scene Mesh Builder (Consumes HasinWorld Exclusively)
// Zero duplicate coordinate math: all geometry derives directly from js/world_coords.js.
(function (root) {
  'use strict';

  const MAT_COLORS = {
    floor: 0x111722,
    wall: 0x1e293b,
    wallEdge: 0x94a3b8,
    extraWall: 0x334155,
    extraWallEdge: 0xcbd5e1,
    column: 0x475569,
    columnEdge: 0xe2e8f0,
    door: 0x64748b,
    doorEdge: 0xf1f5f9,
    window: 0x334155,
    windowEdge: 0xcbd5e1,
    outlet: 0x94a3b8,
    outletEdge: 0xf8fafc,
    beam: 0x334155,
    beamEdge: 0xe2e8f0,
    furniture: 0x475569,
    furnitureEdge: 0xe2e8f0,
    axisX: 0xf87171,
    axisY: 0x4ade80,
    axisZ: 0x60a5fa
  };

  function disposeGroup(group) {
    if (!group) return;
    group.traverse((obj) => {
      if (obj.geometry && typeof obj.geometry.dispose === 'function') {
        obj.geometry.dispose();
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (m && typeof m.dispose === 'function') m.dispose();
        });
      }
    });
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }

  function makeEdges(geom, color, opacity) {
    const eGeo = new THREE.EdgesGeometry(geom);
    const eMat = new THREE.LineBasicMaterial({
      color,
      transparent: opacity < 1,
      opacity
    });
    return new THREE.LineSegments(eGeo, eMat);
  }

  // Builds a box mesh whose 8 corners match a HasinWorld world-box result exactly.
  function buildMeshFromWorldBox(box, color, edgeColor, opacity, name, meta) {
    const c = box.corners;
    const w = Math.max(1, Math.hypot(c[1].x - c[0].x, c[1].y - c[0].y));
    const d = Math.max(1, Math.hypot(c[3].x - c[0].x, c[3].y - c[0].y));
    const h = Math.max(1, Math.abs(c[4].z - c[0].z));

    const geom = new THREE.BoxGeometry(w, d, h);
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.72,
      metalness: 0.08,
      transparent: opacity < 1,
      opacity,
      depthWrite: opacity >= 0.85,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(box.center.x, box.center.y, box.center.z);

    // Orient box strictly to the corner basis vectors (u = c1-c0, v = c3-c0, +Z)
    const ux = (c[1].x - c[0].x) / w;
    const uy = (c[1].y - c[0].y) / w;
    const vx = (c[3].x - c[0].x) / d;
    const vy = (c[3].y - c[0].y) / d;
    const basis = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(ux, uy, 0),
      new THREE.Vector3(vx, vy, 0),
      new THREE.Vector3(0, 0, 1)
    );
    mesh.quaternion.setFromRotationMatrix(basis);

    const edges = makeEdges(geom, edgeColor, Math.min(1, opacity + 0.25));
    mesh.add(edges);
    mesh.name = name || 'box';
    mesh.userData = meta || {};
    return mesh;
  }

  function buildWallQuad(frame, color, edgeColor, opacity, name, wallObj) {
    const { start3, end3, height } = frame;
    const thick = 24; // thin architectural plane visual thickness (mm)
    const len = Math.max(1, frame.length);
    const geom = new THREE.BoxGeometry(len, thick, Math.max(1, height));
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.68,
      metalness: 0.05,
      transparent: opacity < 1,
      opacity,
      depthWrite: opacity >= 0.85,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(geom, mat);

    const midX = (start3.x + end3.x) / 2 - frame.inwardNormal3.x * (thick / 2);
    const midY = (start3.y + end3.y) / 2 - frame.inwardNormal3.y * (thick / 2);
    mesh.position.set(midX, midY, height / 2);

    const basis = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(frame.dir3.x, frame.dir3.y, 0),
      new THREE.Vector3(frame.inwardNormal3.x, frame.inwardNormal3.y, 0),
      new THREE.Vector3(0, 0, 1)
    );
    mesh.quaternion.setFromRotationMatrix(basis);

    mesh.add(makeEdges(geom, edgeColor, opacity < 0.5 ? 0.58 : 0.72));
    mesh.name = name;
    mesh.userData = { kind: 'wall', wallId: frame.id, wall: wallObj, frame };
    return mesh;
  }

  function buildFloorAndGrid(geo, origin, W) {
    const group = new THREE.Group();
    group.name = 'floorAndGrid';
    const walls = geo.walls || [];
    const verts = walls.map(w => w.start);

    if (verts.length >= 3) {
      const shape = new THREE.Shape();
      verts.forEach((v, i) => {
        const p3 = W.planToWorld(v, origin);
        if (i === 0) shape.moveTo(p3.x, p3.y);
        else shape.lineTo(p3.x, p3.y);
      });
      shape.closePath();

      const fGeo = new THREE.ShapeGeometry(shape);
      const fMat = new THREE.MeshStandardMaterial({
        color: MAT_COLORS.floor,
        roughness: 0.92,
        metalness: 0.04,
        side: THREE.DoubleSide
      });
      const floorMesh = new THREE.Mesh(fGeo, fMat);
      floorMesh.position.z = -1; // Z=0 is exact finished floor plane
      floorMesh.name = 'floorSlab';
      group.add(floorMesh);

      const outlinePts = verts.map(v => {
        const p = W.planToWorld(v, origin);
        return new THREE.Vector3(p.x, p.y, 0);
      });
      outlinePts.push(outlinePts[0].clone());
      const outGeo = new THREE.BufferGeometry().setFromPoints(outlinePts);
      const outMat = new THREE.LineBasicMaterial({ color: 0x475569, transparent: true, opacity: 0.75 });
      group.add(new THREE.Line(outGeo, outMat));
    }

    // Subtle mm grid on Z = 0 covering room bounding area
    const b = geo.bounds || { width: 4000, height: 4000 };
    const span = Math.max(b.width || 4000, b.height || 4000, 4000);
    const step = span > 10000 ? 1000 : 500;
    const gridSize = Math.ceil((span * 1.45) / step) * step;
    const divisions = Math.max(2, Math.round(gridSize / step));
    const grid = new THREE.GridHelper(gridSize, divisions, 0x334155, 0x1e293b);
    grid.rotation.x = Math.PI / 2; // GridHelper defaults to XZ; rotate into XY (Z=0)
    grid.position.set((b.width || 0) / 2, (b.height || 0) / 2, -2);
    group.add(grid);

    return group;
  }

  function buildOriginAxes(axisLen) {
    const group = new THREE.Group();
    group.name = 'originAxes';
    const len = Math.max(1200, axisLen || 2400);
    const negLen = Math.round(len * 0.25);

    const makeAxis = (dirVec, color) => {
      const posGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        dirVec.clone().multiplyScalar(len)
      ]);
      const posMat = new THREE.LineBasicMaterial({ color, linewidth: 1 });
      group.add(new THREE.Line(posGeo, posMat));

      const negGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        dirVec.clone().multiplyScalar(-negLen)
      ]);
      const negMat = new THREE.LineDashedMaterial({
        color,
        dashSize: 120,
        gapSize: 80,
        transparent: true,
        opacity: 0.45
      });
      const negLine = new THREE.Line(negGeo, negMat);
      negLine.computeLineDistances();
      group.add(negLine);
    };

    makeAxis(new THREE.Vector3(1, 0, 0), MAT_COLORS.axisX); // +X Red
    makeAxis(new THREE.Vector3(0, 1, 0), MAT_COLORS.axisY); // +Y Green
    makeAxis(new THREE.Vector3(0, 0, 1), MAT_COLORS.axisZ); // +Z Blue (UP)

    // Small crisp origin dot at (0, 0, 0)
    const dotGeo = new THREE.SphereGeometry(48, 12, 12);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const dot = new THREE.Mesh(dotGeo, dotMat);
    dot.name = 'originDot';
    group.add(dot);

    return group;
  }

  function styleForElevType(type) {
    if (type === 'window') return { color: MAT_COLORS.window, edge: MAT_COLORS.windowEdge, opacity: 0.42 };
    if (type === 'outlet') return { color: MAT_COLORS.outlet, edge: MAT_COLORS.outletEdge, opacity: 0.94 };
    if (type === 'beam') return { color: MAT_COLORS.beam, edge: MAT_COLORS.beamEdge, opacity: 0.62 };
    if (type === 'furniture' || type === 'cabinet') return { color: MAT_COLORS.furniture, edge: MAT_COLORS.furnitureEdge, opacity: 0.78 };
    return { color: MAT_COLORS.door, edge: MAT_COLORS.doorEdge, opacity: 0.84 }; // door
  }

  function populateWorldScene(worldGroup, geo, appState, opts) {
    disposeGroup(worldGroup);
    const W = root.HasinWorld;
    if (!W || !geo) return { origin: { minX: 0, minY: 0 }, wallFrames: {}, bounds3: null };

    const wallH = Number(appState && appState.ceilingHeightMm) || 2400;
    const wallTranslucent = !opts || opts.wallTranslucent !== false;
    const showAxes = !opts || opts.showAxes !== false;
    const wallOpacity = wallTranslucent ? 0.24 : 0.88;

    const walls = geo.walls || [];
    const origin = W.getRoomOrigin(geo);
    const verts = walls.map(w => w.start);
    const winding = W.roomWinding(verts);

    // 1. Floor slab & mm grid
    worldGroup.add(buildFloorAndGrid(geo, origin, W));

    // 2. Origin RGB Axes at (0, 0, 0)
    if (showAxes) {
      const span = Math.max(geo.bounds ? geo.bounds.width : 4000, geo.bounds ? geo.bounds.height : 4000, wallH);
      worldGroup.add(buildOriginAxes(Math.max(wallH * 1.15, span * 0.42)));
    }

    // 3. Outer walls + wall-mounted elevation items
    const wallFrames = {};
    walls.forEach((w) => {
      const frame = W.wallFrame(w, wallH, winding.winding, origin);
      wallFrames[w.id] = frame;
      worldGroup.add(buildWallQuad(frame, MAT_COLORS.wall, MAT_COLORS.wallEdge, wallOpacity, `wall_${w.id}`, w));

      if (!appState || appState.showPlanSymbols !== false) {
        (w.elevations || []).forEach((item) => {
          const box = W.elevItemToWorldBox(item, frame);
          const st = styleForElevType(box.type);
          worldGroup.add(buildMeshFromWorldBox(
            box, st.color, st.edge, st.opacity,
            `elev_${w.id}_${box.id}`,
            { kind: 'elev', wallId: w.id, itemId: box.id, type: box.type, box }
          ));
        });
      }
    });

    // 4. Extra / partition walls (P#)
    ((appState && appState.extraWalls) || []).forEach((ew) => {
      const rad = ((Number(ew.angleDeg) || 0) * Math.PI) / 180;
      const start = ew.start || { xMm: 0, yMm: 0 };
      const end = {
        xMm: start.xMm + Math.cos(rad) * (ew.lengthMm || 1000),
        yMm: start.yMm + Math.sin(rad) * (ew.lengthMm || 1000)
      };
      const frame = W.wallFrame({ id: ew.id, start, end }, wallH, winding.winding, origin);
      worldGroup.add(buildWallQuad(
        frame, MAT_COLORS.extraWall, MAT_COLORS.extraWallEdge,
        Math.min(0.86, wallOpacity + 0.14), `extraWall_${ew.id}`, ew
      ));
    });

    // 4b. Diagonals guide on Z=2 (when showDiagGuide is ON)
    if (appState && appState.showDiagGuide === true && verts.length >= 4) {
      const diagGroup = new THREE.Group();
      diagGroup.name = 'diagGuides';
      const p0 = W.planToWorld(verts[0], origin);
      const p2 = W.planToWorld(verts[2], origin);
      const p1 = W.planToWorld(verts[1], origin);
      const p3 = W.planToWorld(verts[3], origin);
      [[p0, p2], [p1, p3]].forEach(([a, b]) => {
        const dg = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(a.x, a.y, 4), new THREE.Vector3(b.x, b.y, 4)
        ]);
        const dm = new THREE.LineDashedMaterial({ color: 0xf59e0b, dashSize: 220, gapSize: 160, transparent: true, opacity: 0.72 });
        const ln = new THREE.Line(dg, dm);
        ln.computeLineDistances();
        diagGroup.add(ln);
      });
      worldGroup.add(diagGroup);
    }

    // 5. Columns (K#) strictly from HasinWorld.columnToWorldBox()
    ((appState && appState.columns) || []).forEach((col) => {
      const box = W.columnToWorldBox(col, walls, origin, wallH);
      worldGroup.add(buildMeshFromWorldBox(
        box, MAT_COLORS.column, MAT_COLORS.columnEdge, 0.92,
        `col_${box.id}`,
        { kind: 'column', colId: box.id, box }
      ));
    });

    // 6. Freestanding objects (objects[]) clamped inside room bounds so nothing spills outside W1..W4
    const roomW = (geo.bounds && geo.bounds.width) || 4000;
    const roomD = (geo.bounds && geo.bounds.height) || 4000;
    ((appState && appState.objects) || []).forEach((obj) => {
      const safeW = Math.min(Math.max(50, Number(obj.w) || 300), roomW);
      const safeD = Math.min(Math.max(5, Number(obj.d) || 300), roomD);
      const safeObj = Object.assign({}, obj, {
        w: safeW,
        d: safeD,
        x: Math.max(0, Math.min(roomW - safeW, Number(obj.x) || 0)),
        y: Math.max(0, Math.min(roomD - safeD, Number(obj.y) || 0)),
        h: Math.min(Math.max(50, Number(obj.h) || 500), wallH)
      });
      const box = W.objectToWorldBox(safeObj, origin);
      const objOpacity = (safeObj.itemKey === 'shower_part' || (safeObj.label || '').includes('파티션')) ? 0.38 : 0.76;
      worldGroup.add(buildMeshFromWorldBox(
        box, MAT_COLORS.furniture, MAT_COLORS.furnitureEdge, objOpacity,
        `obj_${box.id}`,
        { kind: 'object', objId: box.id, box }
      ));
    });

    const b = geo.bounds || { width: 4000, height: 4000 };
    return {
      origin,
      winding,
      wallFrames,
      bounds3: {
        minX: 0, maxX: b.width || 4000,
        minY: 0, maxY: b.height || 4000,
        minZ: 0, maxZ: wallH,
        centerX: (b.width || 4000) / 2,
        centerY: (b.height || 4000) / 2,
        centerZ: wallH / 2
      }
    };
  }

  root.HasinSceneMeshes = {
    MAT_COLORS,
    disposeGroup,
    populateWorldScene
  };
})(typeof window !== 'undefined' ? window : globalThis);
