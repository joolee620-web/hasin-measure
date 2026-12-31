// HASIN Measure v2.3.0 — Built-in Saved Plans Loader (저장 도면)
// Loads completed multi-room JSON drawings offline from ./data/*.json (precached by sw.js).
(function (root) {
  'use strict';

  const SAVED_PLANS = [
    { id: 'apt32', label: '32평 아파트 (8공간)', meta: '73.39㎡ · 객체 37 · 기둥 1', url: './data/HASIN_Measure_32pyeong_Apartment.json' },
    { id: 'lshape', label: 'L자 다중기둥', meta: '16.56㎡ · 6벽 · 기둥 2', url: './data/HASIN_Measure_LShape_MultiCol.json' },
    { id: 'bath', label: '욕실 1500×2000', meta: '3.00㎡ · 설비 5 · d=10mm', url: './data/HASIN_Measure_Bathroom_1500x2000.json' },
    { id: 'apt24', label: '24평 아파트 (6공간)', meta: '48.75㎡ · 객체 23', url: './data/HASIN_Measure_24pyeong_Compact.json' }
  ];

  function toRoomSnapshot(raw, fallbackPayload) {
    const src = raw.snapshot && typeof raw.snapshot === 'object' ? raw.snapshot : raw;
    const isCont = src.mode === 'continuous';
    const rectW = (src.rect && src.rect.W) || raw.rectW || (fallbackPayload && fallbackPayload.rect && fallbackPayload.rect.W) || 4200;
    const rectD = (src.rect && src.rect.D) || raw.rectD || (fallbackPayload && fallbackPayload.rect && fallbackPayload.rect.D) || 3600;
    const ceilingH = src.ceilingHeightMm || raw.ceilingHeightMm || raw.globalH || (fallbackPayload && fallbackPayload.ceilingHeightMm) || 2400;
    let segs = Array.isArray(src.segments) && src.segments.length
      ? src.segments
      : (Array.isArray(raw.segments) && raw.segments.length ? raw.segments : []);
    if (!isCont && segs.length === 0) {
      segs = [
        { id: 'W1', dir: 'R', angleDeg: 0, lengthMm: rectW, rawMm: rectW, elevations: [] },
        { id: 'W2', dir: 'D', angleDeg: 90, lengthMm: rectD, rawMm: rectD, elevations: [] },
        { id: 'W3', dir: 'L', angleDeg: 180, lengthMm: rectW, rawMm: rectW, elevations: [] },
        { id: 'W4', dir: 'U', angleDeg: 270, lengthMm: rectD, rawMm: rectD, elevations: [] }
      ];
    }

    return {
      schemaVersion: 2,
      roomName: raw.name || src.roomName || '공간',
      mode: isCont ? 'continuous' : 'rect',
      toleranceMode: src.toleranceMode || 'min',
      ceilingHeightMm: ceilingH,
      rect: { W: rectW, D: rectD },
      worldOriginMm: (src.worldOriginMm || raw.worldOriginMm || { x: 0, y: 0 }),
      zoneIds: Array.isArray(src.zoneIds) ? src.zoneIds.slice() : (Array.isArray(raw.zoneIds) ? raw.zoneIds.slice() : [raw.name || src.roomName || '공간']),
      segments: JSON.parse(JSON.stringify(segs)),
      objects: (function (list) {
        const seen = new Set();
        return list.filter(o => {
          if (!o || typeof o !== 'object') return false;
          const k = `${o.id || ''}|${o.label || ''}|${o.x}|${o.y}|${o.w}|${o.d}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      })(JSON.parse(JSON.stringify(Array.isArray(src.objects) ? src.objects : (Array.isArray(raw.objects) ? raw.objects : [])))),
      columns: JSON.parse(JSON.stringify(Array.isArray(src.columns) ? src.columns : (Array.isArray(raw.columns) ? raw.columns : []))),
      extraWalls: JSON.parse(JSON.stringify(Array.isArray(src.extraWalls) ? src.extraWalls : [])),
      customDiags: JSON.parse(JSON.stringify(Array.isArray(src.customDiags) ? src.customDiags : [])),
      diagChecks: JSON.parse(JSON.stringify(src.diagChecks && typeof src.diagChecks === 'object' ? src.diagChecks : {})),
      showPlanSymbols: src.showPlanSymbols !== false,
      showDetailDims: src.showDetailDims !== false,
      showWallDims: src.showWallDims !== false,
      showRgbAxes: src.showRgbAxes !== false,
      objSeq: Math.max(1, (Array.isArray(src.objects) ? src.objects.length : 0) + 1),
      colSeq: Math.max(1, (Array.isArray(src.columns) ? src.columns.length : 0) + 1)
    };
  }

  function importJsonPayload(data, toastTitle) {
    if (!data || typeof data !== 'object') {
      showToast('도면 데이터를 읽을 수 없습니다');
      return false;
    }

    const now = Date.now();
    const siteName = data.siteName || toastTitle || data.roomName || '불러온 현장';
    let rooms = [];

    if (Array.isArray(data.allRooms) && data.allRooms.length > 0) {
      rooms = data.allRooms.map((r, idx) => ({
        id: r.id || ('rm_imp_' + now + '_' + idx),
        name: r.name || ('공간 ' + (idx + 1)),
        updatedAt: now,
        snapshot: toRoomSnapshot(r, data)
      }));
    } else {
      const segs = Array.isArray(data.walls) && data.mode === 'continuous'
        ? data.walls.map(w => ({
            id: w.id,
            dir: w.direction || 'R',
            angleDeg: w.angleDeg || 0,
            lengthMm: w.lengthMm || 1000,
            rawMm: w.rawMm || w.lengthMm || 1000,
            elevations: w.elevations || []
          }))
        : [];
      rooms = [{
        id: 'rm_imp_' + now + '_0',
        name: data.roomName || '공간',
        updatedAt: now,
        snapshot: toRoomSnapshot({
          name: data.roomName || '공간',
          mode: data.mode || 'rect',
          ceilingHeightMm: data.ceilingHeightMm || 2400,
          segments: segs,
          objects: data.objects || [],
          columns: data.columns || []
        }, data)
      }];
    }

    const siteId = 'site_saved_' + now;
    const newSite = { id: siteId, name: siteName, updatedAt: now, rooms };

    if (typeof sitesStore !== 'undefined' && sitesStore && Array.isArray(sitesStore.sites)) {
      const existingIdx = sitesStore.sites.findIndex(s => s.name === siteName);
      if (existingIdx >= 0) {
        sitesStore.sites[existingIdx] = Object.assign({}, newSite, { id: sitesStore.sites[existingIdx].id });
        sitesStore.activeSiteId = sitesStore.sites[existingIdx].id;
      } else {
        sitesStore.sites.push(newSite);
        sitesStore.activeSiteId = siteId;
      }
      sitesStore.activeRoomId = rooms[0].id;
    }

    if (typeof applyRoomSnapshot === 'function') {
      applyRoomSnapshot(rooms[0].snapshot, rooms[0].name);
    }
    if (typeof saveState === 'function') saveState();
    if (typeof persistSitesStore === 'function') persistSitesStore();
    if (typeof renderSiteRoomUi === 'function') renderSiteRoomUi();
    if (typeof renderAll === 'function') renderAll();

    const backdrop = $('deviceSheetBackdrop');
    if (backdrop) backdrop.classList.remove('open');
    const ov3d = $('viewer3dOverlay');
    if (ov3d && ov3d.classList.contains('open') && typeof render3DScene === 'function') render3DScene();

    if (typeof playBeep === 'function') playBeep();
    showToast(`${toastTitle || siteName} 열림`);
    return true;
  }

  async function openSavedPlan(planId) {
    const plan = SAVED_PLANS.find(p => p.id === planId);
    if (!plan) return false;
    try {
      const res = await fetch(plan.url, { cache: 'default' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      return importJsonPayload(json, plan.label);
    } catch (err) {
      console.error('HASIN saved plan load error:', err);
      showToast('저장 도면을 불러오지 못했습니다');
      return false;
    }
  }

  function injectSavedPlansUI() {
    const card = $('deviceSheetCard');
    if (!card || $('savedPlansSection')) return;

    const section = document.createElement('div');
    section.id = 'savedPlansSection';
    section.style.cssText = 'margin-top:10px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.12);';

    const title = document.createElement('div');
    title.textContent = '저장 도면';
    title.style.cssText = 'font-size:11.5px;font-weight:700;color:#CBD5E1;margin-bottom:6px;letter-spacing:-0.01em;';
    section.appendChild(title);

    const grid = document.createElement('div');
    grid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:6px;';
    grid.innerHTML = SAVED_PLANS.map(p =>
      `<button type="button" class="saved-plan-btn" data-plan-id="${p.id}" `
      + `style="text-align:left;padding:8px 10px;border-radius:10px;border:1px solid rgba(255,255,255,0.16);background:rgba(255,255,255,0.05);color:#F8FAFC;cursor:pointer;display:flex;flex-direction:column;gap:2px;">`
      + `<span style="font-size:11.5px;font-weight:700;line-height:1.25;">${p.label}</span>`
      + `<span style="font-size:9.5px;color:#94A3B8;line-height:1.2;">${p.meta}</span>`
      + `</button>`
    ).join('');
    section.appendChild(grid);

    const openBtn = $('openJsonBtn');
    if (openBtn && !$('importJsonBtn')) {
      const impBtn = document.createElement('button');
      impBtn.id = 'importJsonBtn';
      impBtn.type = 'button';
      impBtn.className = 'menu-item';
      impBtn.innerHTML = '<span>JSON 불러오기</span><span class="menu-badge">열기</span>';
      const fileInput = document.createElement('input');
      fileInput.id = 'importJsonFileInput';
      fileInput.type = 'file';
      fileInput.accept = '.json,application/json';
      fileInput.style.display = 'none';
      openBtn.parentElement.insertBefore(impBtn, openBtn.nextSibling);
      openBtn.parentElement.insertBefore(fileInput, impBtn.nextSibling);
      impBtn.addEventListener('click', () => { fileInput.value = ''; fileInput.click(); });
      fileInput.addEventListener('change', (ev) => {
        const file = ev.target.files && ev.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const parsed = JSON.parse(String(reader.result || '{}'));
            importJsonPayload(parsed, file.name.replace(/\.json$/i, ''));
          } catch (err) {
            showToast('유효한 JSON 도면 파일이 아닙니다');
          }
        };
        reader.readAsText(file, 'utf-8');
      });
    }

    const anchor = openBtn ? openBtn.parentElement : null;
    if (anchor && anchor.parentElement === card) {
      card.insertBefore(section, anchor);
    } else {
      card.appendChild(section);
    }

    grid.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-plan-id]');
      if (!btn) return;
      openSavedPlan(btn.getAttribute('data-plan-id'));
    });
  }

  root.HasinSavedPlans = {
    SAVED_PLANS,
    openSavedPlan,
    importJsonPayload
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectSavedPlansUI);
  } else {
    setTimeout(injectSavedPlansUI, 0);
  }
})(typeof window !== 'undefined' ? window : globalThis);
