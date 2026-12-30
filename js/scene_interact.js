// HASIN Measure v2.0.3 — Unified Scene Raycast Selection, 3-State Dim Overlay & W# Photo Tracing
(function (root) {
  'use strict';

  const interact = {
    selected: null, // { kind: 'wall'|'column'|'elev'|'object', id, wallId?, mesh?, box? }
    activeDimKey: null,
    raycaster: null,
    savedHighlight: null,
    downPt: null,
    downAt: 0
  };

  function getOverlay() { return $('viewer3dOverlay'); }

  function ensureLayer(id, className) {
    const ov = getOverlay();
    if (!ov) return null;
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      if (className) el.className = className;
      ov.appendChild(el);
    }
    return el;
  }

  function ensurePhotoBg() {
    const ov = getOverlay();
    if (!ov) return null;
    let img = document.getElementById('v3dPhotoBg');
    if (!img) {
      img = document.createElement('img');
      img.id = 'v3dPhotoBg';
      img.alt = '';
      ov.insertBefore(img, ov.firstChild);
    }
    return img;
  }

  function ensurePhotoStrip() {
    const ov = getOverlay();
    if (!ov) return null;
    let strip = document.getElementById('v3dPhotoStrip');
    if (!strip) {
      strip = document.createElement('div');
      strip.id = 'v3dPhotoStrip';
      strip.setAttribute('aria-label', '입면 배경 사진 트레이싱');
      strip.innerHTML =
        '<button type="button" class="v3d-chip-btn" id="v3dCamBtn">촬영</button>' +
        '<button type="button" class="v3d-chip-btn ghost" id="v3dAlbumBtn">앨범</button>' +
        '<button type="button" class="v3d-chip-btn ghost" id="v3dPhotoClearBtn" style="display:none;">삭제</button>';
      ov.appendChild(strip);

      const camBtn = $('v3dCamBtn');
      const albumBtn = $('v3dAlbumBtn');
      const clearBtn = $('v3dPhotoClearBtn');
      if (camBtn) camBtn.addEventListener('click', () => {
        const eng = root.HasinScene && root.HasinScene.engine;
        if (eng && eng.activeView && eng.activeView !== 'top' && eng.activeView !== '3d') {
          state.selectedWallId = eng.activeView;
        }
        if ($('elevCameraInput')) $('elevCameraInput').click();
      });
      if (albumBtn) albumBtn.addEventListener('click', () => {
        const eng = root.HasinScene && root.HasinScene.engine;
        if (eng && eng.activeView && eng.activeView !== 'top' && eng.activeView !== '3d') {
          state.selectedWallId = eng.activeView;
        }
        if ($('elevPhotoInput')) $('elevPhotoInput').click();
      });
      if (clearBtn) clearBtn.addEventListener('click', () => {
        const eng = root.HasinScene && root.HasinScene.engine;
        const wId = eng && eng.activeView;
        if (wId && typeof deleteWallPhoto === 'function') {
          deleteWallPhoto(wId);
          syncPhotoStrip();
          showToast('배경 사진 삭제됨');
        }
      });
    }
    return strip;
  }

  function clearHighlight() {
    if (!interact.savedHighlight) return;
    const { mesh, colorHex, emissiveHex } = interact.savedHighlight;
    if (mesh && mesh.material) {
      if (mesh.material.color) mesh.material.color.setHex(colorHex);
      if (mesh.material.emissive) mesh.material.emissive.setHex(emissiveHex);
    }
    interact.savedHighlight = null;
  }

  function applyHighlight(mesh) {
    clearHighlight();
    if (!mesh || !mesh.material) return;
    const colorHex = mesh.material.color ? mesh.material.color.getHex() : 0xffffff;
    const emissiveHex = mesh.material.emissive ? mesh.material.emissive.getHex() : 0x000000;
    if (mesh.material.emissive) mesh.material.emissive.setHex(0x1e40af);
    interact.savedHighlight = { mesh, colorHex, emissiveHex };
  }

  function clearSelection() {
    clearHighlight();
    interact.selected = null;
    interact.activeDimKey = null;
    syncOverlays();
  }

  function selectMesh(mesh) {
    if (!mesh || !mesh.userData || !mesh.userData.kind) {
      clearSelection();
      return null;
    }
    const u = mesh.userData;
    const id = u.colId || u.objId || u.itemId || u.wallId || '';
    interact.selected = {
      kind: u.kind,
      id,
      wallId: u.wallId || null,
      box: u.box || null,
      mesh
    };
    interact.activeDimKey = null;
    applyHighlight(mesh);
    if (u.kind === 'wall' && u.wallId) state.selectedWallId = u.wallId;
    if (u.kind === 'column' && u.colId) state.activeColId = u.colId;
    if (u.kind === 'object' && u.objId) state.activeObjId = u.objId;
    syncOverlays();
    if (root.HasinScene && root.HasinScene.engine && root.HasinScene.engine.renderer) {
      root.HasinScene.engine.renderer.render(
        root.HasinScene.engine.scene,
        root.HasinScene.engine.activeCam
      );
    }
    return interact.selected;
  }

  function selectByName(name) {
    const eng = root.HasinScene && root.HasinScene.engine;
    if (!eng || !eng.worldGroup) return null;
    let found = null;
    eng.worldGroup.traverse((o) => {
      if (o.name === name && o.isMesh) found = o;
    });
    return found ? selectMesh(found) : null;
  }

  function pickAtClientPos(clientX, clientY) {
    const eng = root.HasinScene && root.HasinScene.engine;
    const canvas = $('viewer3dCanvas');
    if (!eng || !eng.worldGroup || !eng.activeCam || !canvas || typeof THREE === 'undefined') return null;

    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;

    if (!interact.raycaster) interact.raycaster = new THREE.Raycaster();
    interact.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), eng.activeCam);

    const targets = [];
    eng.worldGroup.traverse((o) => {
      if (o.isMesh && o.userData && o.userData.kind) targets.push(o);
    });
    const hits = interact.raycaster.intersectObjects(targets, false);
    if (!hits.length) {
      clearSelection();
      return null;
    }
    // Prefer foreground items (column / object / elev) over translucent wall behind them
    const priority = { elev: 0, column: 1, object: 2, wall: 3 };
    hits.sort((a, b) => {
      const pa = priority[a.object.userData.kind] ?? 9;
      const pb = priority[b.object.userData.kind] ?? 9;
      if (Math.abs(a.distance - b.distance) < 400 && pa !== pb) return pa - pb;
      return a.distance - b.distance;
    });
    return selectMesh(hits[0].object);
  }

  function projectToScreen(wx, wy, wz) {
    const eng = root.HasinScene && root.HasinScene.engine;
    const canvas = $('viewer3dCanvas');
    if (!eng || !eng.activeCam || !canvas) return null;
    const v = new THREE.Vector3(wx, wy, wz).project(eng.activeCam);
    if (v.z < -1 || v.z > 1) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height
    };
  }

  function buildDimsForSelection() {
    const eng = root.HasinScene && root.HasinScene.engine;
    if (!eng || !eng.meta) return [];
    const showDetail = state.showDetailDims !== false;
    const showWall = state.showWallDims !== false;
    const sel = interact.selected;
    const geo = computeGeometry();
    const list = [];

    // 1. Selected Column (K#): W1/W2 offset + W/D
    if (sel && sel.kind === 'column' && showDetail) {
      const col = (state.columns || []).find(c => c.id === sel.id);
      const b = sel.box || (col && root.HasinWorld.columnToWorldBox(col, geo.walls || [], eng.meta.origin, state.ceilingHeightMm || 2400));
      if (col && b) {
        const cx = b.center.x, cy = b.center.y, cz = b.max.z * 0.55;
        list.push({
          key: 'distA', kind: 'col', colId: col.id, colKey: 'distA',
          tag: col.refWallA || 'A', value: col.distA || 0, locked: col.lockX === true,
          pos: [cx, b.min.y / 2, 160]
        });
        list.push({
          key: 'distB', kind: 'col', colId: col.id, colKey: 'distB',
          tag: col.refWallB || 'B', value: col.distB || 0, locked: col.lockY === true,
          pos: [(b.maxX !== undefined ? b.maxX : (eng.meta.bounds3.maxX + b.max.x) / 2), cy, 160]
        });
        list.push({
          key: 'w', kind: 'col', colId: col.id, colKey: 'w',
          tag: 'W', value: col.wMm || 400, locked: col.lockW === true,
          pos: [cx, b.min.y, b.max.z + 180]
        });
        list.push({
          key: 'd', kind: 'col', colId: col.id, colKey: 'd',
          tag: 'D', value: col.dMm || 400, locked: col.lockD === true,
          pos: [b.max.x, cy, cz + 260]
        });
      }
      return list;
    }

    // 2. Selected Freestanding Object (F#)
    if (sel && sel.kind === 'object' && showDetail) {
      const o = (state.objects || []).find(x => x.id === sel.id);
      const b = sel.box || (o && root.HasinWorld.objectToWorldBox(o, eng.meta.origin));
      if (o && b) {
        list.push({ key: 'w', kind: 'obj', objId: o.id, objKey: 'w', tag: 'W', value: o.w, locked: o.lockW === true, pos: [b.center.x, b.min.y, b.max.z + 160] });
        list.push({ key: 'd', kind: 'obj', objId: o.id, objKey: 'd', tag: 'D', value: o.d, locked: o.lockD === true, pos: [b.max.x + 140, b.center.y, b.max.z + 80] });
        list.push({ key: 'h', kind: 'obj', objId: o.id, objKey: 'h', tag: 'H', value: o.h, locked: o.lockH === true, pos: [b.min.x - 160, b.center.y, b.center.z] });
      }
      return list;
    }

    // 3. Selected Wall-Mounted Elev Item
    if (sel && sel.kind === 'elev' && showDetail) {
      const wObj = (geo.walls || []).find(w => w.id === sel.wallId);
      const item = wObj && (wObj.elevations || []).find(e => e.id === sel.id);
      const b = sel.box;
      if (item && b) {
        const wVal = item.w !== undefined ? item.w : (item.wMm || 600);
        const hVal = item.h !== undefined ? item.h : (item.hMm || 600);
        const xVal = item.x !== undefined ? item.x : (item.xMm || 0);
        list.push({ key: 'x', kind: 'elev', itemId: item.id, dimKey: 'x', tag: 'L', value: xVal, locked: item.lockX === true, pos: [b.min.x, b.min.y, b.center.z] });
        list.push({ key: 'w', kind: 'elev', itemId: item.id, dimKey: 'w', tag: 'W', value: wVal, locked: item.lockW === true, pos: [b.center.x, b.center.y, b.max.z + 160] });
        list.push({ key: 'h', kind: 'elev', itemId: item.id, dimKey: 'h', tag: 'H', value: hVal, locked: item.lockH === true, pos: [b.max.x, b.max.y, b.center.z] });
      }
      return list;
    }

    // 4. Default Wall Length Badges (when showWallDims is ON)
    if (showWall && eng.meta.wallFrames) {
      (geo.walls || []).forEach(w => {
        const f = eng.meta.wallFrames[w.id];
        if (!f) return;
        const locked = Boolean(state.wallLocks && state.wallLocks[w.id]);
        list.push({
          key: `wall_${w.id}`, kind: 'wall', wallId: w.id,
          tag: w.id, value: w.lengthMm || Math.round(f.length), locked,
          pos: [
            (f.start3.x + f.end3.x) / 2 - f.inwardNormal3.x * 240,
            (f.start3.y + f.end3.y) / 2 - f.inwardNormal3.y * 240,
            eng.activeView === 'top' ? 20 : f.height * 0.5
          ]
        });
      });
    }
    return list;
  }

  function syncSelectionChip() {
    const chip = ensureLayer('v3dSelChip', '');
    const eng = root.HasinScene && root.HasinScene.engine;
    if (!chip || !eng) return;

    const isFront = eng.activeView && eng.activeView !== 'top' && eng.activeView !== '3d';
    const sel = interact.selected;
    if (!sel && !isFront) {
      chip.classList.remove('open');
      return;
    }
    chip.classList.add('open');

    const parts = [];
    if (sel) {
      const label = sel.kind === 'wall' ? `${sel.id} 벽`
        : sel.kind === 'column' ? `${sel.id} 기둥`
        : sel.kind === 'object' ? `${sel.id} 가구`
        : `${sel.wallId || ''} ${sel.id}`;
      parts.push(`<span>${escapeHtml(label)}</span>`);
      const targetWall = sel.kind === 'wall' ? sel.id : (sel.kind === 'elev' ? sel.wallId : null);
      if (targetWall && eng.activeView !== targetWall) {
        parts.push(`<button type="button" class="v3d-chip-btn" id="v3dJumpFrontBtn">${targetWall} 입면</button>`);
      }
    } else if (isFront) {
      parts.push(`<span>${eng.activeView} 정면</span>`);
    }

    if (isFront) {
      const ox = state.elevOriginX === 'R' ? 'R' : 'L';
      const oy = state.elevOriginY === 'CL' ? 'CL-' : 'FL+';
      parts.push(`<button type="button" class="v3d-chip-btn ghost" id="v3dOrigXBtn">${ox}</button>`);
      parts.push(`<button type="button" class="v3d-chip-btn ghost" id="v3dOrigYBtn">${oy}</button>`);
    }
    chip.innerHTML = parts.join('');

    const jumpBtn = $('v3dJumpFrontBtn');
    if (jumpBtn && sel) {
      const targetWall = sel.kind === 'wall' ? sel.id : sel.wallId;
      jumpBtn.addEventListener('click', () => root.HasinScene.setSceneView(targetWall, false));
    }
    if ($('v3dOrigXBtn')) {
      $('v3dOrigXBtn').addEventListener('click', () => {
        state.elevOriginX = state.elevOriginX === 'R' ? 'L' : 'R';
        saveState();
        syncOverlays();
      });
    }
    if ($('v3dOrigYBtn')) {
      $('v3dOrigYBtn').addEventListener('click', () => {
        state.elevOriginY = state.elevOriginY === 'CL' ? 'FL' : 'CL';
        saveState();
        syncOverlays();
      });
    }
  }

  function syncPhotoStrip() {
    const eng = root.HasinScene && root.HasinScene.engine;
    const strip = ensurePhotoStrip();
    const bg = ensurePhotoBg();
    if (!strip || !bg || !eng) return;
    const isFront = eng.activeView && eng.activeView !== 'top' && eng.activeView !== '3d';
    strip.classList.toggle('open', Boolean(isFront));
    if (!isFront) {
      bg.classList.remove('visible');
      return;
    }
    const url = typeof getWallPhotoUrl === 'function' ? getWallPhotoUrl(eng.activeView) : null;
    const has = Boolean(url);
    if ($('v3dPhotoClearBtn')) $('v3dPhotoClearBtn').style.display = has ? '' : 'none';
    if (has) {
      bg.src = url;
      bg.classList.add('visible');
    } else {
      bg.classList.remove('visible');
    }
  }

  function syncDimBadges() {
    const layer = ensureLayer('v3dDimLayer', '');
    const ov = getOverlay();
    if (!layer || !ov || !ov.classList.contains('open')) {
      if (layer) layer.innerHTML = '';
      return;
    }
    const dims = buildDimsForSelection();
    if (!dims.length) {
      layer.innerHTML = '';
      return;
    }
    // Determine active (next unlocked) dim
    const firstUnlocked = dims.find(d => !d.locked);
    const activeKey = (interact.activeDimKey && dims.some(d => d.key === interact.activeDimKey && !d.locked))
      ? interact.activeDimKey
      : (firstUnlocked ? firstUnlocked.key : null);
    interact.activeDimKey = activeKey;

    const html = [];
    dims.forEach(d => {
      const sp = projectToScreen(d.pos[0], d.pos[1], d.pos[2]);
      if (!sp) return;
      const cls = d.locked ? 'dim-locked' : (d.key === activeKey ? 'dim-active' : '');
      const stateAttr = d.locked ? 'locked' : (d.key === activeKey ? 'active' : 'pending');
      html.push(
        `<div class="v3d-dim-badge ${cls}" data-v3d-dim="${d.key}" data-dim-state="${stateAttr}" style="left:${Math.round(sp.x)}px;top:${Math.round(sp.y)}px;">` +
        `${d.locked ? '● ' : ''}${escapeHtml(d.tag)} ${fmtNum(d.value)}</div>`
      );
    });
    layer.innerHTML = html.join('');

    layer.querySelectorAll('.v3d-dim-badge').forEach(node => {
      const key = node.getAttribute('data-v3d-dim');
      const d = dims.find(x => x.key === key);
      if (!d) return;
      attachLockedGuard(node, d.locked, () => {
        interact.activeDimKey = d.key;
        const rect = node.getBoundingClientRect();
        openCadInlineInput(
          Object.assign({}, d, { anchorX: rect.left + rect.width / 2, anchorY: rect.top + rect.height / 2 }),
          rect.left + rect.width / 2,
          rect.top + rect.height / 2
        );
        syncDimBadges();
      }, () => {
        if (d.kind === 'wall' && state.wallLocks) state.wallLocks[d.wallId] = false;
        else if (d.kind === 'col') {
          const c = (state.columns || []).find(x => x.id === d.colId);
          if (c) {
            if (d.colKey === 'distA') c.lockX = false;
            else if (d.colKey === 'distB') c.lockY = false;
            else if (d.colKey === 'w') c.lockW = false;
            else if (d.colKey === 'd') c.lockD = false;
          }
        } else if (d.kind === 'obj') {
          const o = (state.objects || []).find(x => x.id === d.objId);
          if (o) {
            if (d.objKey === 'w') o.lockW = false;
            else if (d.objKey === 'd') o.lockD = false;
            else if (d.objKey === 'h') o.lockH = false;
          }
        }
        saveState();
        syncDimBadges();
      });
    });
  }

  function onCommit(prevTarget, autoAdvance) {
    syncOverlays();
    if (!autoAdvance) return null;
    const dims = buildDimsForSelection();
    const next = dims.find(d => !d.locked && d.key !== prevTarget.key);
    if (!next) return null;
    interact.activeDimKey = next.key;
    syncDimBadges();
    const sp = projectToScreen(next.pos[0], next.pos[1], next.pos[2]) || { x: 442, y: 300 };
    return Object.assign({}, next, { anchorX: sp.x, anchorY: sp.y });
  }

  function syncOverlays() {
    syncSelectionChip();
    syncPhotoStrip();
    syncDimBadges();
  }

  root.HasinSceneInteract = {
    interact,
    pickAtClientPos,
    selectByName,
    selectMesh,
    clearSelection,
    syncOverlays,
    syncDimBadges,
    syncPhotoStrip,
    onCommit
  };
})(typeof window !== 'undefined' ? window : globalThis);
