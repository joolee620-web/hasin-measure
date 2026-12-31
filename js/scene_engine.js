// HASIN Measure v2.0.2 — Offline Three.js Single-World Engine & Camera Controller
// One model (HasinWorld), multiple cameras: Top (Ortho -Z), W# (Ortho Front), 3D (Perspective Orbit).
(function (root) {
  'use strict';

  const PITCH_MIN = (8 * Math.PI) / 180;
  const PITCH_MAX = (88 * Math.PI) / 180;
  const DEFAULT_YAW = -0.78;   // 3/4 corner looking across room toward +X/+Y origin
  const DEFAULT_PITCH = (38 * Math.PI) / 180;
  const TRANSITION_MS = 380;

  const engine = {
    renderer: null,
    scene: null,
    worldGroup: null,
    perspCam: null,
    orthoCam: null,
    activeCam: null,
    activeView: '3d', // 'top' | 'W1'..'Wn' | '3d'
    wallTranslucent: true,
    showAxes: true,
    meta: null,
    canvasW: 884,
    canvasH: 1104,
    // Perspective orbit state
    yaw: DEFAULT_YAW,
    pitch: DEFAULT_PITCH,
    distance: 12000,
    target: { x: 2100, y: 1800, z: 1200 },
    // Orthographic state
    orthoZoom: 1,
    orthoPan: { x: 0, y: 0 },
    orthoFrustumH: 9000,
    // Animation state
    animId: null,
    anim: null,
    // Pointer state
    pointers: new Map(),
    lastDrag: null,
    lastPinchDist: 0,
    lastPinchMid: null,
    eventsBound: false
  };

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

  function initThreeIfNeeded() {
    if (engine.renderer) return true;
    const canvas = $('viewer3dCanvas');
    if (!canvas || typeof THREE === 'undefined') return false;

    try {
      const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true
      });
      renderer.setClearColor(0x0f141e, 1);
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));

      const scene = new THREE.Scene();
      scene.add(new THREE.AmbientLight(0xdbeafe, 0.72));
      const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x1e293b, 0.55);
      hemi.position.set(0, 0, 12000);
      scene.add(hemi);
      const key = new THREE.DirectionalLight(0xffffff, 0.78);
      key.position.set(-6000, -8000, 14000);
      scene.add(key);
      const fill = new THREE.DirectionalLight(0x93c5fd, 0.35);
      fill.position.set(10000, 8000, 7000);
      scene.add(fill);

      const worldGroup = new THREE.Group();
      worldGroup.name = 'hasinWorldRoot';
      scene.add(worldGroup);

      const perspCam = new THREE.PerspectiveCamera(42, 1, 50, 200000);
      perspCam.up.set(0, 0, 1);

      const orthoCam = new THREE.OrthographicCamera(-5000, 5000, 5000, -5000, -100000, 200000);
      orthoCam.up.set(0, 1, 0);

      engine.renderer = renderer;
      engine.scene = scene;
      engine.worldGroup = worldGroup;
      engine.perspCam = perspCam;
      engine.orthoCam = orthoCam;
      engine.activeCam = perspCam;
      return true;
    } catch (err) {
      console.error('HASIN 3D init error:', err);
      engine.renderer = null;
      return false;
    }
  }

  function resizeRenderer() {
    if (!engine.renderer) return;
    const canvas = $('viewer3dCanvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
    const W = Math.max(300, Math.round((rect && rect.width) || window.innerWidth || 884));
    const H = Math.max(300, Math.round((rect && rect.height) || window.innerHeight || 1104));
    engine.canvasW = W;
    engine.canvasH = H;
    engine.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    engine.renderer.setSize(W, H, false);
    engine.perspCam.aspect = W / H;
    engine.perspCam.updateProjectionMatrix();
    updateOrthoFrustum();
  }

  function updateOrthoFrustum() {
    if (!engine.orthoCam) return;
    const aspect = engine.canvasW / Math.max(1, engine.canvasH);
    const halfH = (engine.orthoFrustumH / Math.max(0.15, engine.orthoZoom)) / 2;
    const halfW = halfH * aspect;
    engine.orthoCam.left = -halfW;
    engine.orthoCam.right = halfW;
    engine.orthoCam.top = halfH;
    engine.orthoCam.bottom = -halfH;
    engine.orthoCam.updateProjectionMatrix();
  }

  function computeFitForView(viewId) {
    const b = (engine.meta && engine.meta.bounds3) || {
      minX: 0, maxX: 4200, minY: 0, maxY: 3600, minZ: 0, maxZ: 2400,
      centerX: 2100, centerY: 1800, centerZ: 1200
    };
    const wX = Math.max(400, b.maxX - b.minX);
    const wY = Math.max(400, b.maxY - b.minY);
    const wZ = Math.max(400, b.maxZ - b.minZ);
    const aspect = engine.canvasW / Math.max(1, engine.canvasH);

    if (viewId === 'top') {
      const frustH = Math.max(wY * 1.32, (wX * 1.32) / aspect);
      return {
        isOrtho: true,
        pos: new THREE.Vector3(b.centerX, b.centerY, b.maxZ + 20000),
        target: new THREE.Vector3(b.centerX, b.centerY, 0),
        up: new THREE.Vector3(0, 1, 0),
        frustumH: frustH
      };
    }

    if (viewId !== '3d' && engine.meta && engine.meta.wallFrames && engine.meta.wallFrames[viewId]) {
      const f = engine.meta.wallFrames[viewId];
      const midX = (f.start3.x + f.end3.x) / 2;
      const midY = (f.start3.y + f.end3.y) / 2;
      const midZ = f.height / 2;
      const wallSpan = Math.max(400, f.length);
      const frustH = Math.max(f.height * 1.65, (wallSpan * 1.30) / aspect);
      // Stand inside the room along inwardNormal3, looking perpendicularly AT the wall face
      const camDist = Math.max(wX, wY, f.length) * 1.5 + 8000;
      return {
        isOrtho: true,
        pos: new THREE.Vector3(midX + f.inwardNormal3.x * camDist, midY + f.inwardNormal3.y * camDist, midZ),
        target: new THREE.Vector3(midX, midY, midZ),
        up: new THREE.Vector3(0, 0, 1),
        frustumH: frustH
      };
    }

    // 3D isometric perspective
    const diag = Math.hypot(wX, wY, wZ);
    const dist = Math.max(3600, (diag * 1.24) / Math.min(1, aspect * 0.96));
    const cx = b.centerX, cy = b.centerY, cz = b.centerZ * 0.85;
    const cosP = Math.cos(DEFAULT_PITCH);
    return {
      isOrtho: false,
      yaw: DEFAULT_YAW,
      pitch: DEFAULT_PITCH,
      distance: dist,
      target: new THREE.Vector3(cx, cy, cz),
      pos: new THREE.Vector3(
        cx + dist * cosP * Math.cos(DEFAULT_YAW),
        cy + dist * cosP * Math.sin(DEFAULT_YAW),
        cz + dist * Math.sin(DEFAULT_PITCH)
      ),
      up: new THREE.Vector3(0, 0, 1)
    };
  }

  function applyPerspFromOrbit() {
    const p = clamp(engine.pitch, PITCH_MIN, PITCH_MAX);
    engine.pitch = p;
    const cosP = Math.cos(p);
    engine.perspCam.up.set(0, 0, 1);
    engine.perspCam.position.set(
      engine.target.x + engine.distance * cosP * Math.cos(engine.yaw),
      engine.target.y + engine.distance * cosP * Math.sin(engine.yaw),
      engine.target.z + engine.distance * Math.sin(p)
    );
    engine.perspCam.lookAt(engine.target.x, engine.target.y, engine.target.z);
  }

  function applyOrthoWithPan() {
    const fit = computeFitForView(engine.activeView);
    if (!fit.isOrtho) return;
    engine.orthoFrustumH = fit.frustumH;
    updateOrthoFrustum();

    const forward = new THREE.Vector3().subVectors(fit.target, fit.pos).normalize();
    const right = new THREE.Vector3().crossVectors(forward, fit.up).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();

    const pxOff = right.clone().multiplyScalar(-engine.orthoPan.x);
    const pyOff = up.clone().multiplyScalar(engine.orthoPan.y);
    engine.orthoCam.up.copy(up);
    engine.orthoCam.position.copy(fit.pos).add(pxOff).add(pyOff);
    engine.orthoCam.lookAt(fit.target.clone().add(pxOff).add(pyOff));
  }

  function drawFrame() {
    if (!engine.renderer || !engine.scene || !engine.activeCam) return;
    engine.renderer.render(engine.scene, engine.activeCam);
    if (root.HasinSceneInteract) root.HasinSceneInteract.syncOverlays(); if (root.HasinDraft3D && root.HasinDraft3D.resetMode) root.HasinDraft3D.resetMode();
  }

  function rebuildScene() {
    if (!initThreeIfNeeded()) return;
    resizeRenderer();
    const geo = computeGeometry();
    engine.meta = root.HasinSceneMeshes.populateWorldScene(
      engine.worldGroup,
      geo,
      state,
      { wallTranslucent: engine.wallTranslucent, showAxes: (state.showRgbAxes !== false) && engine.showAxes }
    );
    syncViewButtons(geo);
    if ($('v3dInfoPill')) {
      const wallH = state.ceilingHeightMm || 2400;
      const viewTag = engine.activeView === 'top' ? '평면' : (engine.activeView === '3d' ? '3D' : `${engine.activeView} 입면`);
      $('v3dInfoPill').textContent = `${state.roomName || '공간'} · ${viewTag} · ${(geo.areaSqm || 0).toFixed(2)}㎡ · H${fmtNum(wallH)}`;
    }
    const hint = document.querySelector('#viewer3dOverlay .v3d-hint');
    if (hint) {
      hint.textContent = engine.activeView === '3d'
        ? '드래그: 회전 · 우클릭/두손: 이동 · 휠/핀치: 확대'
        : '드래그: 이동 · 휠/핀치: 확대 (정투상)';
    }
  }

  function syncViewButtons(geo) {
    const bar = document.querySelector('#viewer3dOverlay .v3d-bottom-bar');
    if (!bar) return;
    let camStrip = document.getElementById('v3dCamStrip');
    if (!camStrip) {
      camStrip = document.createElement('div');
      camStrip.id = 'v3dCamStrip';
      camStrip.className = 'v3d-cam-strip';
      camStrip.setAttribute('role', 'tablist');
      camStrip.setAttribute('aria-label', '시점 전환');
      bar.parentNode.insertBefore(camStrip, bar);
    }
    const walls = (geo && geo.walls) || [];
    const views = [{ id: 'top', label: 'Top' }]
      .concat(walls.slice(0, 8).map(w => ({ id: w.id, label: w.id })))
      .concat([{ id: '3d', label: '3D' }]);

    camStrip.innerHTML = views.map(v => {
      const act = engine.activeView === v.id ? ' active' : '';
      return `<button type="button" class="v3d-cam-btn${act}" data-scene-view="${v.id}" role="tab" aria-selected="${engine.activeView === v.id}">${v.label}</button>`;
    }).join('');
    camStrip.querySelectorAll('[data-scene-view]').forEach(btn => {
      btn.addEventListener('click', () => setSceneView(btn.getAttribute('data-scene-view'), false));
    });

    if ($('v3dWallBtn')) {
      $('v3dWallBtn').textContent = engine.wallTranslucent ? '벽 투명' : '벽 불투명';
      $('v3dWallBtn').classList.toggle('active', engine.wallTranslucent);
    }
  }

  function stopAnim() {
    if (engine.animId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(engine.animId);
    }
    engine.animId = null;
    engine.anim = null;
  }

  function setSceneView(viewId, instant) {
    if (!initThreeIfNeeded()) return;
    stopAnim();
    const prevCam = engine.activeCam;
    const prevPos = prevCam ? prevCam.position.clone() : new THREE.Vector3(0, -10000, 8000);
    const prevUp = prevCam ? prevCam.up.clone() : new THREE.Vector3(0, 0, 1);

    engine.activeView = viewId || '3d';
    engine.orthoZoom = 1;
    engine.orthoPan = { x: 0, y: 0 };

    if (!engine.meta) rebuildScene();
    else {
      syncViewButtons(computeGeometry());
      if ($('v3dInfoPill')) {
        const geo = computeGeometry();
        const wallH = state.ceilingHeightMm || 2400;
        const viewTag = engine.activeView === 'top' ? '평면' : (engine.activeView === '3d' ? '3D' : `${engine.activeView} 입면`);
        $('v3dInfoPill').textContent = `${state.roomName || '공간'} · ${viewTag} · ${(geo.areaSqm || 0).toFixed(2)}㎡ · H${fmtNum(wallH)}`;
      }
      const hint = document.querySelector('#viewer3dOverlay .v3d-hint');
      if (hint) {
        hint.textContent = engine.activeView === '3d'
          ? '드래그: 회전 · 우클릭/두손: 이동 · 휠/핀치: 확대'
          : '드래그: 이동 · 휠/핀치: 확대 (정투상)';
      }
    }

    const fit = computeFitForView(engine.activeView);
    const targetCam = fit.isOrtho ? engine.orthoCam : engine.perspCam;

    if (!fit.isOrtho) {
      engine.yaw = fit.yaw;
      engine.pitch = fit.pitch;
      engine.distance = fit.distance;
      engine.target = { x: fit.target.x, y: fit.target.y, z: fit.target.z };
    } else {
      engine.orthoFrustumH = fit.frustumH;
      updateOrthoFrustum();
    }

    if (instant || typeof requestAnimationFrame !== 'function') {
      engine.activeCam = targetCam;
      if (fit.isOrtho) applyOrthoWithPan();
      else applyPerspFromOrbit();
      drawFrame();
      return;
    }

    // Smooth ~380ms camera transition on the target camera
    const startTarget = new THREE.Vector3(engine.target.x, engine.target.y, engine.target.z);
    const t0 = Date.now();
    engine.activeCam = targetCam;

    const step = () => {
      const u = Math.min(1, (Date.now() - t0) / TRANSITION_MS);
      const e = easeOutCubic(u);
      targetCam.position.lerpVectors(prevPos, fit.pos, e);
      targetCam.up.lerpVectors(prevUp, fit.up, e).normalize();
      const look = startTarget.clone().lerp(fit.target, e);
      targetCam.lookAt(look);
      drawFrame();
      if (u < 1) {
        engine.animId = requestAnimationFrame(step);
      } else {
        engine.animId = null;
        if (fit.isOrtho) applyOrthoWithPan();
        else applyPerspFromOrbit();
        drawFrame();
      }
    };
    engine.animId = requestAnimationFrame(step);
  }

  function render3DScene() {
    if (!initThreeIfNeeded()) return;
    rebuildScene(); if (root.HasinDraft3D) root.HasinDraft3D.onSceneRender(engine.scene);
    if (engine.activeView === '3d') applyPerspFromOrbit();
    else applyOrthoWithPan();
    drawFrame();
  }

  function reset3DView() {
    setSceneView(engine.activeView || '3d', false);
  }

  function toggle3DWallOpacity() {
    engine.wallTranslucent = !engine.wallTranslucent;
    rebuildScene();
    if (engine.activeView === '3d') applyPerspFromOrbit();
    else applyOrthoWithPan();
    drawFrame();
  }

  function toggleSceneAxes() {
    engine.showAxes = !engine.showAxes;
    rebuildScene();
    if (engine.activeView === '3d') applyPerspFromOrbit();
    else applyOrthoWithPan();
    drawFrame();
  }

  function open3DViewer(initialView) {
    const ov = $('viewer3dOverlay');
    if (!ov) return;
    ov.classList.add('open');
    if ($('vmPlanBtn')) { $('vmPlanBtn').classList.remove('active'); $('vmPlanBtn').setAttribute('aria-selected', 'false'); }
    if ($('vmElevBtn')) { $('vmElevBtn').classList.remove('active'); $('vmElevBtn').setAttribute('aria-selected', 'false'); }
    if ($('vm3dBtn')) { $('vm3dBtn').classList.add('active'); $('vm3dBtn').setAttribute('aria-selected', 'true'); }
    if (!initThreeIfNeeded()) {
      showToast(typeof THREE === 'undefined' ? '3D 엔진 스크립트(THREE) 로드 실패' : 'WebGL 3D 엔진을 초기화할 수 없습니다');
      return;
    }
    engine.activeView = initialView || '3d';
    rebuildScene(); if (root.HasinDraft3D) root.HasinDraft3D.onSceneRender(engine.scene);
    setSceneView(engine.activeView, false);
  }

  function close3DViewer(returnMode) {
    const ov = $('viewer3dOverlay');
    if (ov) ov.classList.remove('open');
    if (root.HasinSceneInteract) root.HasinSceneInteract.syncOverlays(); if (root.HasinDraft3D && root.HasinDraft3D.resetMode) root.HasinDraft3D.resetMode();
    stopAnim();
    if ($('vm3dBtn')) { $('vm3dBtn').classList.remove('active'); $('vm3dBtn').setAttribute('aria-selected', 'false'); }
    if (returnMode !== 'elev' && $('vmPlanBtn')) {
      $('vmPlanBtn').classList.add('active');
      $('vmPlanBtn').setAttribute('aria-selected', 'true');
    }
  }

  function bind3DViewerEvents() {
    if (engine.eventsBound) return;
    engine.eventsBound = true;
    const canvas = $('viewer3dCanvas');
    if (!canvas) return;

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('pointerdown', (e) => {
      stopAnim();
      if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
      engine.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, btn: e.button });
      if (engine.pointers.size === 1) {
        engine.lastDrag = { x: e.clientX, y: e.clientY, btn: e.button };
        engine.tapStart = { x: e.clientX, y: e.clientY, t: Date.now() };
      } else if (engine.pointers.size === 2) {
        const pts = [...engine.pointers.values()];
        engine.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        engine.lastPinchMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!engine.pointers.has(e.pointerId)) return;
      engine.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, btn: e.button });

      if (engine.pointers.size === 2) {
        const pts = [...engine.pointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        const ratio = dist / (engine.lastPinchDist || 1);
        engine.lastPinchDist = dist;

        if (engine.activeView === '3d') {
          engine.distance = clamp(engine.distance / ratio, 1200, 80000);
          applyPerspFromOrbit();
        } else {
          engine.orthoZoom = clamp(engine.orthoZoom * ratio, 0.25, 6.0);
          if (engine.lastPinchMid) {
            const mmPerPx = (engine.orthoFrustumH / engine.orthoZoom) / Math.max(1, engine.canvasH);
            engine.orthoPan.x += (mid.x - engine.lastPinchMid.x) * mmPerPx;
            engine.orthoPan.y += (mid.y - engine.lastPinchMid.y) * mmPerPx;
          }
          applyOrthoWithPan();
        }
        engine.lastPinchMid = mid;
        drawFrame();
        return;
      }

      if (root.HasinDraft3D && root.HasinDraft3D.getMode() === "wall") root.HasinDraft3D.handlePointerMove(e.clientX, e.clientY);
      if (!engine.lastDrag) return;
      const dx = e.clientX - engine.lastDrag.x;
      const dy = e.clientY - engine.lastDrag.y;
      engine.lastDrag = { x: e.clientX, y: e.clientY, btn: engine.lastDrag.btn };

      if (engine.activeView === '3d' && engine.lastDrag.btn !== 2) {
        engine.yaw -= dx * 0.008;
        engine.pitch = clamp(engine.pitch + dy * 0.007, PITCH_MIN, PITCH_MAX);
        applyPerspFromOrbit();
      } else if (engine.activeView === '3d' && engine.lastDrag.btn === 2) {
        const mmPerPx = engine.distance * 0.0012;
        const right = new THREE.Vector3().setFromMatrixColumn(engine.perspCam.matrixWorld, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(engine.perspCam.matrixWorld, 1);
        engine.target.x += (-right.x * dx + up.x * dy) * mmPerPx;
        engine.target.y += (-right.y * dx + up.y * dy) * mmPerPx;
        engine.target.z += (-right.z * dx + up.z * dy) * mmPerPx;
        applyPerspFromOrbit();
      } else {
        const mmPerPx = (engine.orthoFrustumH / engine.orthoZoom) / Math.max(1, engine.canvasH);
        engine.orthoPan.x += dx * mmPerPx;
        engine.orthoPan.y += dy * mmPerPx;
        applyOrthoWithPan();
      }
      drawFrame();
    });

    const endPtr = (e) => {
      const wasTap = engine.tapStart && engine.pointers.size === 1 && Math.hypot(e.clientX - engine.tapStart.x, e.clientY - engine.tapStart.y) < 8 && (Date.now() - engine.tapStart.t) < 450;
      engine.pointers.delete(e.pointerId);
      if (engine.pointers.size === 0) { engine.lastDrag = null; engine.tapStart = null; }
      if (wasTap) { if (root.HasinDraft3D && root.HasinDraft3D.handleTap(e.clientX, e.clientY)) return; if (root.HasinSceneInteract) root.HasinSceneInteract.pickAtClientPos(e.clientX, e.clientY); }
    };
    canvas.addEventListener('pointerup', endPtr);
    canvas.addEventListener('pointercancel', endPtr);

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      stopAnim();
      const factor = e.deltaY > 0 ? 1.1 : 0.9;
      if (engine.activeView === '3d') {
        engine.distance = clamp(engine.distance * factor, 1200, 80000);
        applyPerspFromOrbit();
      } else {
        engine.orthoZoom = clamp(engine.orthoZoom / factor, 0.25, 6.0);
        applyOrthoWithPan();
      }
      drawFrame();
    }, { passive: false });

    window.addEventListener('resize', () => {
      const ov = $('viewer3dOverlay');
      if (ov && ov.classList.contains('open')) render3DScene();
    });

    if ($('vm3dBtn')) $('vm3dBtn').addEventListener('click', () => open3DViewer('3d'));
    if ($('v3dFitBtn')) $('v3dFitBtn').addEventListener('click', reset3DView);
    if ($('v3dWallBtn')) $('v3dWallBtn').addEventListener('click', toggle3DWallOpacity);
    if ($('v3dPlanBtn')) $('v3dPlanBtn').addEventListener('click', () => close3DViewer('plan'));
  }

  root.HasinScene = {
    engine,
    setSceneView,
    toggleSceneAxes,
    reset3DView,
    render3DScene,
    open3DViewer,
    close3DViewer
  };
  root.open3DViewer = open3DViewer;
  root.close3DViewer = close3DViewer;
  root.render3DScene = render3DScene;
  root.reset3DView = reset3DView;
  root.toggle3DWallOpacity = toggle3DWallOpacity;
  root.bind3DViewerEvents = bind3DViewerEvents;
  root.setSceneView = setSceneView;
})(typeof window !== 'undefined' ? window : globalThis);
