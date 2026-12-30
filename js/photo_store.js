// HASIN Measure v1.2.0 — Per-Wall Elevation Photo Tracing Store (IndexedDB)
const PHOTO_DB_NAME = 'hasin-measure-photos';
const PHOTO_STORE_NAME = 'wallPhotos';
const PHOTO_MAX_DIM = 1280;
const PHOTO_JPEG_QUALITY = 0.72;

let photoDbPromise = null;
const photoMemCache = new Map();
const photoKeyIndex = new Set();
let photoAdjustMode = false;
let photoDragState = null;

function getPhotoKey(wallId, siteIdOverride, roomIdOverride) {
  const sId = siteIdOverride || (typeof getActiveSite === 'function' && getActiveSite() ? getActiveSite().id : 'default');
  const rId = roomIdOverride || (typeof getActiveRoom === 'function' && getActiveRoom() ? getActiveRoom().id : 'room');
  return `${sId}:${rId}:${wallId || 'W1'}`;
}

function hasWallPhoto(wallId) {
  return photoKeyIndex.has(getPhotoKey(wallId));
}

function openPhotoDb() {
  if (photoDbPromise) return photoDbPromise;
  photoDbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined' || !indexedDB) {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(PHOTO_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(PHOTO_STORE_NAME)) {
          db.createObjectStore(PHOTO_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (_) {
      resolve(null);
    }
  });
  return photoDbPromise;
}

async function initPhotoStore() {
  const db = await openPhotoDb();
  if (!db) return;
  try {
    const tx = db.transaction(PHOTO_STORE_NAME, 'readonly');
    const st = tx.objectStore(PHOTO_STORE_NAME);
    const req = st.getAllKeys();
    req.onsuccess = () => {
      (req.result || []).forEach(k => photoKeyIndex.add(String(k)));
    };
  } catch (_) {}
}

async function getWallPhoto(wallId) {
  const key = getPhotoKey(wallId);
  if (photoMemCache.has(key)) return photoMemCache.get(key);
  const db = await openPhotoDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PHOTO_STORE_NAME, 'readonly');
      const req = tx.objectStore(PHOTO_STORE_NAME).get(key);
      req.onsuccess = () => {
        const rec = req.result || null;
        if (rec) {
          photoMemCache.set(key, rec);
          photoKeyIndex.add(key);
        }
        resolve(rec);
      };
      req.onerror = () => resolve(null);
    } catch (_) {
      resolve(null);
    }
  });
}

async function saveWallPhoto(wallId, record) {
  const key = getPhotoKey(wallId);
  const rec = Object.assign({
    dataUrl: '',
    opacity: 0.45,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    updatedAt: Date.now()
  }, record || {});
  photoMemCache.set(key, rec);
  photoKeyIndex.add(key);
  const db = await openPhotoDb();
  if (!db) return rec;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PHOTO_STORE_NAME, 'readwrite');
      tx.objectStore(PHOTO_STORE_NAME).put(rec, key);
      tx.oncomplete = () => resolve(rec);
      tx.onerror = () => resolve(rec);
    } catch (_) {
      resolve(rec);
    }
  });
}

async function deleteWallPhoto(wallId) {
  const key = getPhotoKey(wallId);
  photoMemCache.delete(key);
  photoKeyIndex.delete(key);
  const db = await openPhotoDb();
  if (!db) return;
  try {
    const tx = db.transaction(PHOTO_STORE_NAME, 'readwrite');
    tx.objectStore(PHOTO_STORE_NAME).delete(key);
  } catch (_) {}
}

async function deletePhotosByPrefix(prefix) {
  if (!prefix) return;
  for (const k of Array.from(photoMemCache.keys())) {
    if (k.startsWith(prefix)) photoMemCache.delete(k);
  }
  for (const k of Array.from(photoKeyIndex.values())) {
    if (k.startsWith(prefix)) photoKeyIndex.delete(k);
  }
  const db = await openPhotoDb();
  if (!db) return;
  try {
    const tx = db.transaction(PHOTO_STORE_NAME, 'readwrite');
    const st = tx.objectStore(PHOTO_STORE_NAME);
    const req = st.getAllKeys();
    req.onsuccess = () => {
      (req.result || []).forEach(k => {
        if (String(k).startsWith(prefix)) st.delete(k);
      });
    };
  } catch (_) {}
}

function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('이미지 읽기 실패'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('이미지 로드 실패'));
      img.onload = () => {
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        const maxSide = Math.max(w, h);
        if (maxSide > PHOTO_MAX_DIM) {
          const ratio = PHOTO_MAX_DIM / maxSide;
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, w);
        cv.height = Math.max(1, h);
        const ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0, cv.width, cv.height);
        resolve(cv.toDataURL('image/jpeg', PHOTO_JPEG_QUALITY));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function applyPhotoDomTransform(rec) {
  const img = $('elevPhotoBg');
  const wrap = $('elevCanvasWrap');
  const slider = $('elevPhotoOpacity');
  const pct = $('elevPhotoOpacityVal');
  const adjBtn = $('elevPhotoAdjustBtn');
  const has = Boolean(rec && rec.dataUrl);

  if (wrap) wrap.classList.toggle('photo-adjust-on', has && photoAdjustMode);
  if (adjBtn) adjBtn.classList.toggle('active', has && photoAdjustMode);

  ['elevPhotoOpacity', 'elevPhotoAdjustBtn', 'elevPhotoZoomOut', 'elevPhotoZoomIn', 'elevPhotoFitBtn', 'elevPhotoDelBtn'].forEach(id => {
    const el = $(id);
    if (el) el.disabled = !has;
  });

  if (!img) return;
  if (!has) {
    img.style.display = 'none';
    img.removeAttribute('src');
    if (pct) pct.textContent = '45%';
    if (slider) slider.value = '45';
    return;
  }
  const op = Number.isFinite(rec.opacity) ? rec.opacity : 0.45;
  const sc = Number.isFinite(rec.scale) ? rec.scale : 1;
  const ox = Number.isFinite(rec.offsetX) ? rec.offsetX : 0;
  const oy = Number.isFinite(rec.offsetY) ? rec.offsetY : 0;
  img.src = rec.dataUrl;
  img.style.display = 'block';
  img.style.opacity = String(op);
  img.style.transform = `translate(${ox}px, ${oy}px) scale(${sc})`;
  if (slider) slider.value = String(Math.round(op * 100));
  if (pct) pct.textContent = `${Math.round(op * 100)}%`;
}

async function syncElevPhotoLayer(wallId) {
  if (!wallId) {
    applyPhotoDomTransform(null);
    return;
  }
  const rec = await getWallPhoto(wallId);
  applyPhotoDomTransform(rec);
}

function bindPhotoStripEvents() {
  const camBtn = $('elevPhotoCamBtn');
  const camInput = $('elevCameraInput');
  const pickBtn = $('elevPhotoPickBtn');
  const input = $('elevPhotoInput');
  const slider = $('elevPhotoOpacity');
  const adjBtn = $('elevPhotoAdjustBtn');
  const zOut = $('elevPhotoZoomOut');
  const zIn = $('elevPhotoZoomIn');
  const fitBtn = $('elevPhotoFitBtn');
  const delBtn = $('elevPhotoDelBtn');
  const wrap = $('elevCanvasWrap');

  const handlePhotoFile = async (file) => {
    const wall = typeof getSelectedWall === 'function' ? getSelectedWall() : null;
    if (!file || !wall) return;
    try {
      const dataUrl = await compressImageFile(file);
      const rec = await saveWallPhoto(wall.id, {
        dataUrl, opacity: 0.45, scale: 1, offsetX: 0, offsetY: 0
      });
      photoAdjustMode = false;
      applyPhotoDomTransform(rec);
      showToast(`${wall.id} 배경 사진 적용됨`);
    } catch (err) {
      showToast('사진을 불러오지 못했습니다');
    }
  };

  if (camBtn && camInput) {
    camBtn.addEventListener('click', () => {
      camInput.value = '';
      camInput.click();
    });
    camInput.addEventListener('change', () => {
      handlePhotoFile(camInput.files && camInput.files[0]);
    });
  }

  if (pickBtn && input) {
    pickBtn.addEventListener('click', () => {
      input.value = '';
      input.click();
    });
    input.addEventListener('change', () => {
      handlePhotoFile(input.files && input.files[0]);
    });
  }

  if (slider) {
    slider.addEventListener('input', async () => {
      const wall = typeof getSelectedWall === 'function' ? getSelectedWall() : null;
      if (!wall) return;
      const rec = await getWallPhoto(wall.id);
      if (!rec) return;
      rec.opacity = Math.max(0.1, Math.min(1, Number(slider.value) / 100));
      applyPhotoDomTransform(rec);
      await saveWallPhoto(wall.id, rec);
    });
  }

  if (adjBtn) {
    adjBtn.addEventListener('click', async () => {
      const wall = typeof getSelectedWall === 'function' ? getSelectedWall() : null;
      if (!wall) return;
      const rec = await getWallPhoto(wall.id);
      if (!rec) return;
      photoAdjustMode = !photoAdjustMode;
      applyPhotoDomTransform(rec);
      showToast(photoAdjustMode ? '사진 드래그로 위치 조정' : '위치 고정됨');
    });
  }

  const bumpScale = async (delta) => {
    const wall = typeof getSelectedWall === 'function' ? getSelectedWall() : null;
    if (!wall) return;
    const rec = await getWallPhoto(wall.id);
    if (!rec) return;
    rec.scale = Math.max(0.4, Math.min(4, Number(((rec.scale || 1) + delta).toFixed(2))));
    applyPhotoDomTransform(rec);
    await saveWallPhoto(wall.id, rec);
  };
  if (zOut) zOut.addEventListener('click', () => bumpScale(-0.15));
  if (zIn) zIn.addEventListener('click', () => bumpScale(0.15));

  if (fitBtn) {
    fitBtn.addEventListener('click', async () => {
      const wall = typeof getSelectedWall === 'function' ? getSelectedWall() : null;
      if (!wall) return;
      const rec = await getWallPhoto(wall.id);
      if (!rec) return;
      rec.scale = 1;
      rec.offsetX = 0;
      rec.offsetY = 0;
      applyPhotoDomTransform(rec);
      await saveWallPhoto(wall.id, rec);
      showToast('사진 위치 초기화됨');
    });
  }

  if (delBtn) {
    delBtn.addEventListener('click', async () => {
      const wall = typeof getSelectedWall === 'function' ? getSelectedWall() : null;
      if (!wall) return;
      await deleteWallPhoto(wall.id);
      photoAdjustMode = false;
      applyPhotoDomTransform(null);
      showToast(`${wall.id} 배경 사진 삭제됨`);
    });
  }

  if (wrap) {
    wrap.addEventListener('pointerdown', async (e) => {
      if (!photoAdjustMode) return;
      const wall = typeof getSelectedWall === 'function' ? getSelectedWall() : null;
      if (!wall) return;
      const rec = await getWallPhoto(wall.id);
      if (!rec) return;
      photoDragState = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        baseX: rec.offsetX || 0,
        baseY: rec.offsetY || 0,
        wallId: wall.id
      };
      try { wrap.setPointerCapture(e.pointerId); } catch (_) {}
    });
    wrap.addEventListener('pointermove', async (e) => {
      if (!photoDragState || photoDragState.id !== e.pointerId) return;
      const rec = photoMemCache.get(getPhotoKey(photoDragState.wallId));
      if (!rec) return;
      rec.offsetX = Math.round(photoDragState.baseX + (e.clientX - photoDragState.startX));
      rec.offsetY = Math.round(photoDragState.baseY + (e.clientY - photoDragState.startY));
      applyPhotoDomTransform(rec);
    });
    const endDrag = async (e) => {
      if (!photoDragState || photoDragState.id !== e.pointerId) return;
      const rec = photoMemCache.get(getPhotoKey(photoDragState.wallId));
      const wId = photoDragState.wallId;
      photoDragState = null;
      if (rec) await saveWallPhoto(wId, rec);
    };
    wrap.addEventListener('pointerup', endDrag);
    wrap.addEventListener('pointercancel', endDrag);
  }
}
