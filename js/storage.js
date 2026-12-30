// HASIN Measure v1.1.0 — Local Site -> Room Storage (localStorage, no cloud)
const SITES_STORAGE_KEY = 'hasin_measure_sites_v1';
const ROOM_QUICK_PRESETS = ['거실', '안방', '작은방', '주방', '욕실', '현관', '발코니'];

let sitesStore = null;
let storageSaveTimer = null;

function makeLocalId(prefix) {
  return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
}

function captureRoomSnapshot() {
  return JSON.parse(JSON.stringify({
    schemaVersion: SCHEMA_VERSION,
    roomName: state.roomName,
    mode: state.mode,
    toleranceMode: state.toleranceMode || 'min',
    ceilingHeightMm: state.ceilingHeightMm,
    rect: state.rect,
    nextDir: state.nextDir,
    nextAngleDeg: state.nextAngleDeg,
    showDiagGuide: state.showDiagGuide,
    diagChecks: state.diagChecks || {},
    customDiags: state.customDiags || [],
    customDiagSeq: state.customDiagSeq || 1,
    extraWalls: state.extraWalls || [],
    extraWallSeq: state.extraWallSeq || 1,
    columns: state.columns || [],
    colSeq: state.colSeq || 1,
    objects: state.objects || [],
    objSeq: state.objSeq || 1,
    wallLocks: state.wallLocks || {},
    showPlanSymbols: state.showPlanSymbols !== false,
    showDetailDims: state.showDetailDims !== false,
    showWallDims: state.showWallDims !== false,
    showRgbAxes: state.showRgbAxes !== false,
    elevOriginX: state.elevOriginX || 'L',
    elevOriginY: state.elevOriginY || 'FL',
    segments: state.segments || [],
    elevSeq: state.elevSeq || 1,
    originMode: state.originMode || 'minXY',
    activeView: state.activeView || 'top',
    forceOpen: Boolean(state.forceOpen)
  }));
}

function applyRoomSnapshot(snap, roomNameOverride) {
  const baseState = defaultState();
  const rawSnap = snap && typeof snap === 'object' ? snap : {};
  const s = typeof ensureWorldSchema === 'function' ? ensureWorldSchema(rawSnap) : rawSnap;
  state = Object.assign(baseState, {
    roomName: roomNameOverride || s.roomName || '거실',
    mode: s.mode === 'continuous' ? 'continuous' : 'rect',
    toleranceMode: s.toleranceMode === 'plan' ? 'plan' : 'min',
    ceilingHeightMm: clampInt(s.ceilingHeightMm, 500, 20000, 2400),
    rect: s.rect && Number.isFinite(s.rect.W) && Number.isFinite(s.rect.D)
      ? { W: s.rect.W, D: s.rect.D } : { W: 4200, D: 3600 },
    nextDir: s.nextDir || 'R',
    nextAngleDeg: Number.isFinite(s.nextAngleDeg) ? s.nextAngleDeg : 0,
    showDiagGuide: Boolean(s.showDiagGuide),
    diagChecks: s.diagChecks && typeof s.diagChecks === 'object' ? s.diagChecks : {},
    customDiags: Array.isArray(s.customDiags) ? s.customDiags : [],
    customDiagSeq: clampInt(s.customDiagSeq, 1, 99999, 1),
    extraWalls: Array.isArray(s.extraWalls) ? s.extraWalls : [],
    extraWallSeq: clampInt(s.extraWallSeq, 1, 99999, 1),
    columns: Array.isArray(s.columns) ? s.columns : [],
    colSeq: clampInt(s.colSeq, 1, 99999, 1),
    objects: Array.isArray(s.objects) ? s.objects : [],
    objSeq: clampInt(s.objSeq, 1, 99999, 1),
    wallLocks: s.wallLocks && typeof s.wallLocks === 'object' ? s.wallLocks : {},
    showPlanSymbols: s.showPlanSymbols !== false,
    showDetailDims: s.showDetailDims !== false,
    showWallDims: s.showWallDims !== false,
    showRgbAxes: s.showRgbAxes !== false,
    elevOriginX: s.elevOriginX === 'R' ? 'R' : 'L',
    elevOriginY: s.elevOriginY === 'CL' ? 'CL' : 'FL',
    activeObjId: null,
    segments: Array.isArray(s.segments) ? s.segments : baseState.segments,
    elevSeq: clampInt(s.elevSeq, 1, 99999, 1),
    originMode: s.originMode || 'minXY',
    activeView: s.activeView || 'top',
    forceOpen: Boolean(s.forceOpen),
    selectedWallId: null,
    editingElevId: null,
    editingLenWallId: null,
    activeColId: null,
    colPickTarget: null,
    extraWallMode: false,
    extraWallStartPt: null
  });
}

function persistSitesStore() {
  if (!sitesStore) return;
  try {
    localStorage.setItem(SITES_STORAGE_KEY, JSON.stringify(sitesStore));
  } catch (_) {}
}

function getActiveSite() {
  if (!sitesStore || !sitesStore.sites.length) return null;
  return sitesStore.sites.find(s => s.id === sitesStore.activeSiteId) || sitesStore.sites[0];
}

function getActiveRoom() {
  const site = getActiveSite();
  if (!site || !site.rooms.length) return null;
  return site.rooms.find(r => r.id === sitesStore.activeRoomId) || site.rooms[0];
}

function initSitesStore() {
  try {
    const raw = localStorage.getItem(SITES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.sites) && parsed.sites.length > 0) {
        sitesStore = parsed;
        const site = getActiveSite();
        if (site) sitesStore.activeSiteId = site.id;
        const room = getActiveRoom();
        if (room) {
          sitesStore.activeRoomId = room.id;
          applyRoomSnapshot(room.snapshot, room.name);
        }
        return sitesStore;
      }
    }
  } catch (_) {}

  const roomId = makeLocalId('rm');
  const siteId = makeLocalId('st');
  const now = Date.now();
  sitesStore = {
    activeSiteId: siteId,
    activeRoomId: roomId,
    sites: [{
      id: siteId,
      name: '기본 현장',
      updatedAt: now,
      rooms: [{
        id: roomId,
        name: state.roomName || '거실',
        updatedAt: now,
        snapshot: captureRoomSnapshot()
      }]
    }]
  };
  persistSitesStore();
  return sitesStore;
}

function flushActiveRoomSave() {
  if (storageSaveTimer) {
    clearTimeout(storageSaveTimer);
    storageSaveTimer = null;
  }
  if (!sitesStore) return;
  const site = getActiveSite();
  const room = getActiveRoom();
  if (!site || !room) return;
  const now = Date.now();
  room.name = state.roomName || room.name || '공간';
  room.snapshot = captureRoomSnapshot();
  room.updatedAt = now;
  site.updatedAt = now;
  persistSitesStore();
}

function scheduleStorageSave() {
  if (!sitesStore) return;
  if (storageSaveTimer) clearTimeout(storageSaveTimer);
  storageSaveTimer = setTimeout(() => {
    storageSaveTimer = null;
    flushActiveRoomSave();
  }, 500);
}

function createSite(name) {
  if (!sitesStore) initSitesStore();
  flushActiveRoomSave();
  const clean = String(name || '').trim() || `현장 ${sitesStore.sites.length + 1}`;
  const now = Date.now();
  const roomId = makeLocalId('rm');
  const siteId = makeLocalId('st');
  const blank = defaultState();
  blank.roomName = '거실';
  blank.mode = 'continuous';
  blank.segments = [];
  const site = {
    id: siteId,
    name: clean,
    updatedAt: now,
    rooms: [{ id: roomId, name: '거실', updatedAt: now, snapshot: blank }]
  };
  sitesStore.sites.push(site);
  sitesStore.activeSiteId = siteId;
  sitesStore.activeRoomId = roomId;
  applyRoomSnapshot(blank, '거실');
  persistSitesStore();
  saveState();
  renderAll();
  renderSiteRoomUi();
  return site;
}

function renameActiveSite(name) {
  const site = getActiveSite();
  const clean = String(name || '').trim();
  if (!site || !clean) return false;
  site.name = clean;
  site.updatedAt = Date.now();
  persistSitesStore();
  renderSiteRoomUi();
  return true;
}

function switchSite(siteId) {
  if (!sitesStore) return false;
  const target = sitesStore.sites.find(s => s.id === siteId);
  if (!target) return false;
  flushActiveRoomSave();
  sitesStore.activeSiteId = target.id;
  if (!target.rooms.length) {
    const rid = makeLocalId('rm');
    const blank = defaultState();
    blank.roomName = '거실';
    blank.mode = 'continuous';
    blank.segments = [];
    target.rooms.push({ id: rid, name: '거실', updatedAt: Date.now(), snapshot: blank });
  }
  sitesStore.activeRoomId = target.rooms[0].id;
  applyRoomSnapshot(target.rooms[0].snapshot, target.rooms[0].name);
  persistSitesStore();
  fitCamera(computeGeometry());
  renderAll();
  renderSiteRoomUi();
  return true;
}

function deleteSite(siteId) {
  if (!sitesStore || sitesStore.sites.length <= 1) return false;
  const idx = sitesStore.sites.findIndex(s => s.id === siteId);
  if (idx < 0) return false;
  if (typeof deletePhotosByPrefix === 'function') deletePhotosByPrefix(`${siteId}:`);
  sitesStore.sites.splice(idx, 1);
  if (sitesStore.activeSiteId === siteId) {
    const next = sitesStore.sites[0];
    sitesStore.activeSiteId = next.id;
    sitesStore.activeRoomId = next.rooms[0].id;
    applyRoomSnapshot(next.rooms[0].snapshot, next.rooms[0].name);
  }
  persistSitesStore();
  fitCamera(computeGeometry());
  renderAll();
  renderSiteRoomUi();
  return true;
}

function createRoomInSite(name, useBlank = true) {
  const site = getActiveSite();
  if (!site) return null;
  flushActiveRoomSave();
  const clean = String(name || '').trim() || `공간 ${site.rooms.length + 1}`;
  const rid = makeLocalId('rm');
  const snap = useBlank ? Object.assign(defaultState(), { roomName: clean, mode: 'continuous', segments: [] }) : captureRoomSnapshot();
  snap.roomName = clean;
  const room = { id: rid, name: clean, updatedAt: Date.now(), snapshot: snap };
  site.rooms.push(room);
  sitesStore.activeRoomId = rid;
  applyRoomSnapshot(snap, clean);
  persistSitesStore();
  saveState();
  fitCamera(computeGeometry());
  renderAll();
  renderSiteRoomUi();
  return room;
}

function switchRoom(roomId) {
  const site = getActiveSite();
  if (!site) return false;
  const room = site.rooms.find(r => r.id === roomId);
  if (!room) return false;
  flushActiveRoomSave();
  sitesStore.activeRoomId = room.id;
  applyRoomSnapshot(room.snapshot, room.name);
  persistSitesStore();
  fitCamera(computeGeometry());
  renderAll();
  renderSiteRoomUi();
  return true;
}

function duplicateRoom(roomId) {
  const site = getActiveSite();
  if (!site) return null;
  const src = site.rooms.find(r => r.id === roomId);
  if (!src) return null;
  flushActiveRoomSave();
  const rid = makeLocalId('rm');
  const copyName = `${src.name} 복사`;
  const copySnap = JSON.parse(JSON.stringify(src.snapshot || {}));
  copySnap.roomName = copyName;
  const copy = { id: rid, name: copyName, updatedAt: Date.now(), snapshot: copySnap };
  site.rooms.push(copy);
  sitesStore.activeRoomId = rid;
  applyRoomSnapshot(copySnap, copyName);
  persistSitesStore();
  fitCamera(computeGeometry());
  renderAll();
  renderSiteRoomUi();
  return copy;
}

function renameRoom(roomId, newName) {
  const site = getActiveSite();
  const clean = String(newName || '').trim();
  if (!site || !clean) return false;
  const room = site.rooms.find(r => r.id === roomId);
  if (!room) return false;
  room.name = clean;
  room.updatedAt = Date.now();
  if (room.id === sitesStore.activeRoomId) state.roomName = clean;
  persistSitesStore();
  renderAll();
  renderSiteRoomUi();
  return true;
}

function deleteRoom(roomId) {
  const site = getActiveSite();
  if (!site || site.rooms.length <= 1) return false;
  const idx = site.rooms.findIndex(r => r.id === roomId);
  if (idx < 0) return false;
  if (typeof deletePhotosByPrefix === 'function') deletePhotosByPrefix(`${site.id}:${roomId}:`);
  site.rooms.splice(idx, 1);
  if (sitesStore.activeRoomId === roomId) {
    const next = site.rooms[0];
    sitesStore.activeRoomId = next.id;
    applyRoomSnapshot(next.snapshot, next.name);
  }
  persistSitesStore();
  fitCamera(computeGeometry());
  renderAll();
  renderSiteRoomUi();
  return true;
}

function renderSiteRoomUi() {
  if (window.HasinZoneView && typeof window.HasinZoneView.render === "function") window.HasinZoneView.render();
  if (!sitesStore) return;
  const site = getActiveSite();
  const room = getActiveRoom();
  const selSite = $('siteSelect');
  if (selSite) {
    selSite.innerHTML = sitesStore.sites.map(s => `<option value="${s.id}"${s.id === sitesStore.activeSiteId ? ' selected' : ''}>${escapeHtml(s.name)}</option>`).join('');
  }
  const list = $('roomChipList');
  if (list && site) {
    list.innerHTML = site.rooms.map(r => {
      const act = r.id === sitesStore.activeRoomId ? ' active' : '';
      return `<button type="button" class="rm-chip${act}" data-switch-room="${r.id}">${escapeHtml(r.name)}</button>`;
    }).join('');
    list.querySelectorAll('[data-switch-room]').forEach(btn => {
      btn.addEventListener('click', () => {
        switchRoom(btn.getAttribute('data-switch-room'));
        showToast('공간 전환됨');
      });
    });
  }
  if ($('pillRoomName') && site && room) {
    $('pillRoomName').textContent = `${site.name} · ${room.name}`;
  }
}

function bindStorageEvents() {
  const sSel = $('siteSelect');
  if (sSel) sSel.addEventListener('change', () => switchSite(sSel.value));
  const addSiteBtn = $('addSiteBtn');
  if (addSiteBtn) addSiteBtn.addEventListener('click', () => {
    const n = typeof prompt === 'function' ? prompt('새 현장 이름', `현장 ${(sitesStore ? sitesStore.sites.length : 1) + 1}`) : null;
    if (n) { createSite(n); showToast(`현장 추가됨: ${n}`); }
  });
  const renSiteBtn = $('renSiteBtn');
  if (renSiteBtn) renSiteBtn.addEventListener('click', () => {
    const s = getActiveSite();
    if (!s) return;
    const n = typeof prompt === 'function' ? prompt('현장 이름 변경', s.name) : null;
    if (n) { renameActiveSite(n); showToast('현장 이름 변경됨'); }
  });
  const delSiteBtn = $('delSiteBtn');
  if (delSiteBtn) delSiteBtn.addEventListener('click', () => {
    const s = getActiveSite();
    if (!s) return;
    if (sitesStore.sites.length <= 1) { showToast('최소 1개 현장은 유지됩니다'); return; }
    deleteSite(s.id);
    showToast('현장 삭제됨');
  });
  const addRoomBtn = $('addRoomBtn');
  if (addRoomBtn) addRoomBtn.addEventListener('click', () => {
    const n = typeof prompt === 'function' ? prompt('새 공간 이름', '새 공간') : '새 공간';
    if (n) { createRoomInSite(n, true); showToast(`공간 추가됨: ${n}`); }
  });
  const dupRoomBtn = $('dupRoomBtn');
  if (dupRoomBtn) dupRoomBtn.addEventListener('click', () => {
    const r = getActiveRoom();
    if (r) { duplicateRoom(r.id); showToast('공간 복제됨'); }
  });
  const delRoomBtn = $('delRoomBtn');
  if (delRoomBtn) delRoomBtn.addEventListener('click', () => {
    const r = getActiveRoom();
    if (!r) return;
    if (!deleteRoom(r.id)) showToast('최소 1개 공간은 유지됩니다');
    else showToast('공간 삭제됨');
  });
  document.querySelectorAll('[data-quick-room]').forEach(btn => {
    btn.addEventListener('click', () => {
      const name = btn.getAttribute('data-quick-room');
      createRoomInSite(name, true);
      showToast(`${name} 공간 추가됨`);
    });
  });
}
