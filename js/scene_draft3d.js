// HASIN Measure v2.3.0 — SketchUp-Style 3D Direct Drafting, Axis Snap & Wall-Face Placement
(function (root) {
  'use strict';

  let mode = 'select'; // 'select' | 'wall' | 'place' | 'delete'
  let startPt = null;
  let previewMesh = null;
  let guideLine = null;
  let hudEl = null;
  let initialized = false;

  const MODES = [
    { id: 'select', label: '선택' },
    { id: 'wall', label: '벽 작도' },
    { id: 'place', label: '배치' },
    { id: 'delete', label: '삭제' }
  ];

  function injectStyles() {
    if (document.getElementById('draft3dStyles')) return;
    const st = document.createElement('style');
    st.id = 'draft3dStyles';
    st.textContent = `
      .draft3d-bar {
        position: fixed; bottom: calc(136px + env(safe-area-inset-bottom, 0px)); left: 50%; transform: translateX(-50%);
        z-index: 66; display: flex; align-items: center; gap: 4px; padding: 4px;
        border-radius: 999px; background: rgba(11,16,24,0.92);
        border: 1px solid rgba(148,163,184,0.34); backdrop-filter: blur(10px);
      }
      .draft3d-btn {
        height: 30px; padding: 0 11px; border-radius: 999px; border: 1px solid transparent;
        background: transparent; color: #CBD5E1; font-size: 11px; font-weight: 700;
        cursor: pointer; white-space: nowrap;
      }
      .draft3d-btn.active {
        background: rgba(94,234,212,0.2); border-color: #5EEAD4; color: #CCFBF1;
      }
      .draft3d-btn.danger.active {
        background: rgba(248,113,113,0.22); border-color: #F87171; color: #FEE2E2;
      }
      .draft3d-hud {
        position: fixed; bottom: calc(178px + env(safe-area-inset-bottom, 0px)); left: 50%; transform: translateX(-50%);
        z-index: 66; padding: 4px 10px; border-radius: 8px;
        background: rgba(11,16,24,0.9); border: 1px solid rgba(148,163,184,0.28);
        color: #E2E8F0; font-size: 10.5px; font-weight: 700; font-family: monospace;
        pointer-events: none; display: none; white-space: nowrap;
      }
    `;
    document.head.appendChild(st);
  }

  function clearPreview(scene) {
    if (previewMesh && scene) { scene.remove(previewMesh); previewMesh = null; }
    if (guideLine && scene) { scene.remove(guideLine); guideLine = null; }
  }

  function setMode(nextMode) {
    mode = nextMode;
    startPt = null;
    if (root.HasinScene && root.HasinScene.engine && root.HasinScene.engine.scene) {
      clearPreview(root.HasinScene.engine.scene);
    }
    const bar = document.getElementById('draft3dBar');
    if (bar) {
      bar.querySelectorAll('.draft3d-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.d3Mode === mode);
      });
    }
    updateHud(
      mode === 'wall' ? '바닥 탭: 시작점 → 끝점 (X빨강/Y초록 스냅)'
        : mode === 'place' ? '벽면/바닥 탭: 설비·가구 배치'
        : mode === 'delete' ? '객체 탭: 즉시 삭제'
        : ''
    );
  }

  function updateHud(text) {
    if (!hudEl) return;
    if (!text) {
      hudEl.style.display = 'none';
      return;
    }
    hudEl.textContent = text;
    hudEl.style.display = 'block';
  }

  function ensureBar() {
    const ov = document.getElementById('viewer3dOverlay');
    if (!ov) return;
    injectStyles();
    if (!document.getElementById('draft3dBar')) {
      const bar = document.createElement('div');
      bar.id = 'draft3dBar';
      bar.className = 'draft3d-bar';
      bar.innerHTML = MODES.map(m =>
        `<button type="button" class="draft3d-btn${m.id === 'delete' ? ' danger' : ''}${m.id === mode ? ' active' : ''}" data-d3-mode="${m.id}">${m.label}</button>`
      ).join('');
      bar.addEventListener('click', (e) => {
        const btn = e.target.closest('.draft3d-btn');
        if (!btn) return;
        e.stopPropagation();
        setMode(btn.dataset.d3Mode);
      });
      ov.appendChild(bar);
    }
    if (!document.getElementById('draft3dHud')) {
      hudEl = document.createElement('div');
      hudEl.id = 'draft3dHud';
      hudEl.className = 'draft3d-hud';
      ov.appendChild(hudEl);
    }
  }

  function getCameraAndRay(clientX, clientY) {
    const eng = root.HasinScene && root.HasinScene.engine;
    if (!eng || !eng.canvas || typeof THREE === 'undefined') return null;
    const rect = eng.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    const cam = eng.activeView === '3d' ? eng.perspCam : eng.orthoCam;
    if (!cam) return null;
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(nx, ny), cam);
    return { eng, rc };
  }

  function hitFloor(rc) {
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const out = new THREE.Vector3();
    return rc.ray.intersectPlane(plane, out) ? out : null;
  }

  function snapAxis(anchor, pt) {
    const dx = pt.x - anchor.x;
    const dz = pt.z - anchor.z;
    const ang = Math.abs((Math.atan2(dz, dx) * 180) / Math.PI);
    // Red X axis snap
    if (ang <= 7 || ang >= 173) return { x: Math.round(pt.x), z: Math.round(anchor.z), axis: 'X' };
    // Green Z/Y axis snap
    if (Math.abs(ang - 90) <= 7) return { x: Math.round(anchor.x), z: Math.round(pt.z), axis: 'Y' };
    return { x: Math.round(pt.x), z: Math.round(pt.z), axis: '' };
  }

  function handlePointerMove(clientX, clientY) {
    if (mode !== 'wall' || !startPt) return;
    const hit = getCameraAndRay(clientX, clientY);
    if (!hit) return;
    const pt = hitFloor(hit.rc);
    if (!pt) return;
    const snapped = snapAxis(startPt, pt);
    const lenMm = Math.round(Math.hypot(snapped.x - startPt.x, snapped.z - startPt.z));
    if (lenMm < 50) return;

    const scene = hit.eng.scene;
    clearPreview(scene);

    const wallH = (typeof state !== 'undefined' && state.ceilingHeightMm) ? state.ceilingHeightMm : 2400;
    const geo = new THREE.BoxGeometry(lenMm, wallH, 90);
    const mat = new THREE.MeshStandardMaterial({ color: 0x5eead4, transparent: true, opacity: 0.42 });
    previewMesh = new THREE.Mesh(geo, mat);
    previewMesh.position.set((startPt.x + snapped.x) / 2, wallH / 2, (startPt.z + snapped.z) / 2);
    previewMesh.rotation.y = -Math.atan2(snapped.z - startPt.z, snapped.x - startPt.x);
    scene.add(previewMesh);

    const guideColor = snapped.axis === 'X' ? 0xef4444 : snapped.axis === 'Y' ? 0x22c55e : 0x94a3b8;
    const lGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(startPt.x, 12, startPt.z),
      new THREE.Vector3(snapped.x, 12, snapped.z)
    ]);
    guideLine = new THREE.Line(lGeo, new THREE.LineBasicMaterial({ color: guideColor }));
    scene.add(guideLine);

    const axisTag = snapped.axis ? ` [${snapped.axis}축]` : '';
    updateHud(`길이 ${lenMm.toLocaleString('en-US')}mm${axisTag}`);
  }

  function handleTap(clientX, clientY) {
    if (mode === 'select') return false;
    const hit = getCameraAndRay(clientX, clientY);
    if (!hit) return false;
    const { eng, rc } = hit;

    if (mode === 'wall') {
      const pt = hitFloor(rc);
      if (!pt) return true;
      if (!startPt) {
        startPt = { x: Math.round(pt.x), z: Math.round(pt.z) };
        updateHud(`시작 (${startPt.x}, ${startPt.z}) · 끝점 탭`);
        return true;
      }
      const snapped = snapAxis(startPt, pt);
      const lenMm = Math.round(Math.hypot(snapped.x - startPt.x, snapped.z - startPt.z));
      if (lenMm >= 100 && typeof state !== 'undefined') {
        if (!Array.isArray(state.extraWalls)) state.extraWalls = [];
        if (!Number.isFinite(state.extraWallSeq)) state.extraWallSeq = 1;
        state.extraWalls.push({
          id: 'EW' + (state.extraWallSeq++),
          x1: startPt.x, y1: startPt.z,
          x2: snapped.x, y2: snapped.z,
          lengthMm: lenMm
        });
        if (typeof saveState === 'function') saveState();
        if (typeof renderAll === 'function') renderAll();
        if (root.HasinScene && root.HasinScene.render3DScene) root.HasinScene.render3DScene();
        if (typeof showToast === 'function') showToast(`3D 벽 추가됨 (${lenMm.toLocaleString('en-US')}mm)`);
      }
      startPt = null;
      clearPreview(eng.scene);
      updateHud('바닥 탭: 시작점 → 끝점 (X빨강/Y초록 스냅)');
      return true;
    }

    if (mode === 'place') {
      const meshes = [];
      eng.scene.traverse(obj => { if (obj.isMesh && obj.userData && obj.userData.wallId) meshes.push(obj); });
      const hits = meshes.length ? rc.intersectObjects(meshes, false) : [];
      let px = 1200, pz = 1200;
      if (hits.length) {
        px = Math.round(hits[0].point.x);
        pz = Math.round(hits[0].point.z);
      } else {
        const fpt = hitFloor(rc);
        if (fpt) { px = Math.round(fpt.x); pz = Math.round(fpt.z); }
      }
      if (typeof addFreestandingObject === 'function') {
        addFreestandingObject({ label: '아일랜드', itemKey: 'island', x: px - 600, y: pz - 300, w: 1200, d: 600, h: 850, bottom: 0 });
        if (root.HasinScene && root.HasinScene.render3DScene) root.HasinScene.render3DScene();
      }
      return true;
    }

    if (mode === 'delete') {
      const objs = [];
      eng.scene.traverse(obj => { if (obj.isMesh && obj.userData && obj.userData.objId) objs.push(obj); });
      const hits = objs.length ? rc.intersectObjects(objs, false) : [];
      if (hits.length && typeof deleteObjectById === 'function') {
        deleteObjectById(hits[0].object.userData.objId);
        if (root.HasinScene && root.HasinScene.render3DScene) root.HasinScene.render3DScene();
      }
      return true;
    }

    return false;
  }

  function onSceneRender(scene) {
    ensureBar();
    if (root.HasinZoneView && typeof root.HasinZoneView.syncAllRooms3D === 'function') {
      root.HasinZoneView.syncAllRooms3D(scene);
    }
  }

  function init() {
    if (initialized) return;
    initialized = true;
    ensureBar();
  }

  root.HasinDraft3D = {
    init,
    resetMode: () => setMode('select'),
    onSceneRender,
    handleTap,
    handlePointerMove,
    getMode: () => mode,
    setMode
  };
})(typeof window !== 'undefined' ? window : globalThis);
