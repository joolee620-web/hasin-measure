// HASIN Measure v2.1.3 — Left Slim Rail (삽입·선택·표시·측정), 5-Trade Tray & Continuous Tap Placement
(function (root) {
  'use strict';

  const RECENT_KEY = 'hasin_recent_items_v1';
  const MAX_RECENT = 3;

  let activeTool = 'select'; // 'insert' | 'select' | 'display' | 'measure'
  let activeCat = '창호';
  let armedKey = null;
  let lastGeoBounds = null;

  function loadRecent() {
    try {
      const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      if (Array.isArray(raw)) return raw.filter(k => Boolean(root.HASIN_GET_CATALOG_ITEM(k))).slice(0, MAX_RECENT);
    } catch (_) {}
    return [];
  }

  function pushRecent(key) {
    const list = [key, ...loadRecent().filter(k => k !== key)].slice(0, MAX_RECENT);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch (_) {}
  }

  function injectMarkup() {
    if ($('leftSlimRail')) return;

    const rail = document.createElement('nav');
    rail.id = 'leftSlimRail';
    rail.setAttribute('aria-label', '작업 도구');
    rail.innerHTML = [
      { id: 'insert', label: '삽입', d: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>' },
      { id: 'select', label: '선택', d: '<path d="M5 4l13 7-6 2-2 6z"/>' },
      { id: 'display', label: '표시', d: '<path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.6"/>' },
      { id: 'measure', label: '측정', d: '<rect x="3" y="8" width="18" height="8" rx="1"/><line x1="7" y1="8" x2="7" y2="12"/><line x1="12" y1="8" x2="12" y2="11"/><line x1="17" y1="8" x2="17" y2="12"/>' }
    ].map(b =>
      `<button type="button" class="rail-btn${b.id === activeTool ? ' active' : ''}" data-rail-tool="${b.id}" aria-label="${b.label}">`
      + `<svg viewBox="0 0 24 24" aria-hidden="true">${b.d}</svg><span>${b.label}</span></button>`
    ).join('');
    document.body.appendChild(rail);

    const wrap = document.createElement('div');
    wrap.id = 'tradeTrayWrap';
    wrap.innerHTML = '<div id="tradeCatBar" role="tablist" aria-label="공종 분류"></div><div id="tradeTray" aria-label="항목 트레이"></div>';
    document.body.appendChild(wrap);

    const pill = document.createElement('div');
    pill.id = 'placeModePill';
    pill.innerHTML = '<span id="placeModeText"></span><button type="button" id="placeModeCancelBtn">취소</button>';
    document.body.appendChild(pill);

    // Inject universal memo & trade quick-tag chips into #objBottomBar
    const objBar = $('objBottomBar');
    if (objBar && !$('objMemoWrap')) {
      const mWrap = document.createElement('div');
      mWrap.id = 'objMemoWrap';
      mWrap.className = 'memo-quick-wrap';
      mWrap.innerHTML = '<div class="memo-input-row">'
        + '<input id="objMemoInput" type="text" maxlength="40" placeholder="메모 / 태그 (예: 2구·방수·교체)">'
        + '</div><div id="objQuickTagRow" class="quick-tag-row"></div>';
      objBar.appendChild(mWrap);
    }
  }

  function renderCatAndTray() {
    const catBar = $('tradeCatBar');
    const tray = $('tradeTray');
    if (!catBar || !tray) return;

    catBar.innerHTML = (root.HASIN_TRADE_CATS || []).map(c =>
      `<button type="button" class="trade-cat-btn${c === activeCat ? ' active' : ''}" data-trade-cat="${c}">${c}</button>`
    ).join('');

    const recentKeys = loadRecent();
    const recentItems = recentKeys.map(k => root.HASIN_GET_CATALOG_ITEM(k)).filter(Boolean);
    const catItems = (root.HASIN_CATALOG_24 || []).filter(it => it.cat === activeCat);

    const btnHtml = (it, isRecent) =>
      `<button type="button" class="tray-item-btn${it.key === armedKey ? ' active' : ''}${isRecent ? ' recent' : ''}" data-item-key="${it.key}" title="${it.label} (${it.w}×${it.d}×${it.h} FL+${it.bottom})">`
      + `${root.HASIN_ICON_SVG(it.icon)}<span>${escapeHtml(it.label)}</span></button>`;

    let html = '';
    if (recentItems.length) {
      html += recentItems.map(it => btnHtml(it, true)).join('');
      html += '<div class="tray-sep" aria-hidden="true"></div>';
    }
    html += catItems.map(it => btnHtml(it, false)).join('');
    tray.innerHTML = html;
  }

  function syncUI() {
    document.querySelectorAll('#leftSlimRail .rail-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-rail-tool') === activeTool);
    });
    const wrap = $('tradeTrayWrap');
    if (wrap) wrap.classList.toggle('open', activeTool === 'insert');

    const pill = $('placeModePill');
    const it = armedKey ? root.HASIN_GET_CATALOG_ITEM(armedKey) : null;
    if (pill) {
      pill.classList.toggle('open', Boolean(it));
      if (it && $('placeModeText')) {
        $('placeModeText').textContent = `${it.label} 배치 중 · 탭하여 추가`;
      }
    }
    renderCatAndTray();
  }

  function setTool(tool) {
    if (tool === 'display') {
      const btn = $('displayMenuBtn');
      if (btn) btn.click();
      return;
    }
    if (tool === 'measure') {
      const btn = $('dockOpenBtn');
      if (btn) btn.click();
      return;
    }
    activeTool = tool;
    if (tool === 'insert' && typeof closeObjectBar === 'function') closeObjectBar();
    if (tool !== 'insert') armedKey = null;
    syncUI();
  }

  function armItem(key) {
    const it = root.HASIN_GET_CATALOG_ITEM(key);
    if (!it) return;
    armedKey = (armedKey === key) ? null : key;
    if (armedKey) {
      pushRecent(armedKey);
      showToast(`${it.label} (${it.w}×${it.d}×${it.h}) — 도면을 탭해 배치`);
    }
    syncUI();
  }

  function clientToWorldMm(clientX, clientY) {
    const svg = $('floorSvg');
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const vb = (svg.getAttribute('viewBox') || '').split(/\s+/).map(Number);
    if (vb.length !== 4 || !vb[2] || !vb[3]) return null;
    const sx = vb[0] + ((clientX - rect.left) / Math.max(1, rect.width)) * vb[2];
    const sy = vb[1] + ((clientY - rect.top) / Math.max(1, rect.height)) * vb[3];
    const geo = computeGeometry();
    if (!geo || !geo.bounds || !isFinite(geo.bounds.minX)) return null;
    const pad = 76;
    const scale = Math.min((vb[2] - pad * 2) / Math.max(100, geo.bounds.width), (vb[3] - pad * 2) / Math.max(100, geo.bounds.height));
    const ox = (vb[2] - geo.bounds.width * scale) / 2 - geo.bounds.minX * scale;
    const oy = (vb[3] - geo.bounds.height * scale) / 2 - geo.bounds.minY * scale;
    return { x: (sx - ox) / scale, y: (sy - oy) / scale, geo };
  }

  function placeItemAtWorld(it, wx, wy, geo) {
    const b = geo.bounds;
    if (it.snap === 'col') {
      if (!Array.isArray(state.columns)) state.columns = [];
      if (!Number.isFinite(state.colSeq)) state.colSeq = 1;
      const cx = clampInt(wx, b.minX + it.w / 2, b.maxX - it.w / 2, (b.minX + b.maxX) / 2);
      const cy = clampInt(wy, b.minY + it.d / 2, b.maxY - it.d / 2, (b.minY + b.maxY) / 2);
      const col = { id: 'K' + (state.colSeq++), xMm: cx, yMm: cy, wMm: it.w, dMm: it.d };
      state.columns.push(col);
      saveState();
      renderAll();
      playBeep();
      showToast(`기둥 ${col.id} 배치됨`);
      return col;
    }

    let x = Math.round(wx - it.w / 2);
    let y = Math.round(wy - it.d / 2);
    let rot = 0;

    if (it.snap === 'wall' && Array.isArray(geo.walls) && geo.walls.length) {
      let best = null;
      let bestDist = Infinity;
      geo.walls.forEach(w => {
        const x1 = w.start ? w.start.xMm : (w.x1 || 0);
        const y1 = w.start ? w.start.yMm : (w.y1 || 0);
        const x2 = w.end ? w.end.xMm : (w.x2 || 0);
        const y2 = w.end ? w.end.yMm : (w.y2 || 0);
        const dx = x2 - x1, dy = y2 - y1;
        const lenSq = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((wx - x1) * dx + (wy - y1) * dy) / lenSq));
        const px = x1 + t * dx, py = y1 + t * dy;
        const dist = Math.hypot(wx - px, wy - py);
        if (dist < bestDist) {
          bestDist = dist;
          const len = Math.sqrt(lenSq) || 1;
          const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
          let nx = -dy / len, ny = dx / len;
          if ((cx - px) * nx + (cy - py) * ny < 0) { nx = -nx; ny = -ny; }
          best = { x1, y1, x2, y2, px, py, nx, ny, dist };
        }
      });
      if (best) {
        x = Math.round(best.px + best.nx * (it.d / 2) - it.w / 2);
        y = Math.round(best.py + best.ny * (it.d / 2) - it.d / 2);
        rot = Math.round(Math.atan2(best.y2 - best.y1, best.x2 - best.x1) * 180 / Math.PI);
      }
    }

    // Always keep strictly inside room bounds
    x = clampInt(x, b.minX, Math.max(b.minX, b.maxX - it.w), b.minX);
    y = clampInt(y, b.minY, Math.max(b.minY, b.maxY - it.d), b.minY);

    const obj = addFreestandingObject({
      label: it.label,
      cat: it.cat,
      itemKey: it.key,
      w: it.w,
      d: it.d,
      h: it.h,
      bottom: it.bottom,
      x,
      y,
      rot,
      memo: ''
    });
    pushRecent(it.key);
    syncUI();
    return obj;
  }

  function renderQuickTagsForObj(obj) {
    const row = $('objQuickTagRow');
    const input = $('objMemoInput');
    if (!row || !input) return;
    input.value = obj && obj.memo ? obj.memo : '';
    const cat = (obj && obj.cat) || '가구';
    const tags = (root.HASIN_QUICK_TAGS && root.HASIN_QUICK_TAGS[cat]) || root.HASIN_QUICK_TAGS.가구 || [];
    const current = (obj && obj.memo ? obj.memo : '').split(/[·,\s]+/).filter(Boolean);
    row.innerHTML = tags.map(t =>
      `<button type="button" class="quick-tag-chip${current.includes(t) ? ' active' : ''}" data-quick-tag="${t}">${t}</button>`
    ).join('');
  }

  function toggleQuickTag(tag) {
    const o = typeof getSelectedObject === 'function' ? getSelectedObject() : null;
    if (!o) return;
    const parts = (o.memo || '').split(/[·,]+/).map(s => s.trim()).filter(Boolean);
    const idx = parts.indexOf(tag);
    if (idx >= 0) parts.splice(idx, 1);
    else parts.push(tag);
    o.memo = parts.join('·');
    if ($('objMemoInput')) $('objMemoInput').value = o.memo;
    saveState();
    renderAll();
    renderQuickTagsForObj(o);
  }

  function bindEvents() {
    injectMarkup();

    $('leftSlimRail').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rail-tool]');
      if (!btn) return;
      setTool(btn.getAttribute('data-rail-tool'));
    });

    $('tradeCatBar').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-trade-cat]');
      if (!btn) return;
      activeCat = btn.getAttribute('data-trade-cat');
      renderCatAndTray();
    });

    $('tradeTray').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-item-key]');
      if (!btn) return;
      armItem(btn.getAttribute('data-item-key'));
    });

    if ($('placeModeCancelBtn')) {
      $('placeModeCancelBtn').addEventListener('click', () => {
        armedKey = null;
        if (typeof closeObjectBar === 'function') closeObjectBar();
        syncUI();
      });
    }

    // Continuous tap placement on #canvasStage (capture pointerdown/pointerup — works even when canvasStage uses setPointerCapture!)
    const stage = $('canvasStage') || $('floorSvg');
    if (stage) {
      let ptrDownPos = null;
      const IGNORE_SEL = '#leftSlimRail, #tradeTrayWrap, #placeModePill, #roomPillBtn, #displayMenuBtn, #displayPopover, #devicePillBtn, #viewModeToggle, #bottomDock, #objBottomBar, #colBottomBar';
      stage.addEventListener('pointerdown', (e) => {
        if (!armedKey) return;
        if (e.target.closest && e.target.closest(IGNORE_SEL)) return;
        ptrDownPos = { x: e.clientX, y: e.clientY, t: Date.now() };
      }, true);
      stage.addEventListener('pointerup', (e) => {
        if (!armedKey || !ptrDownPos) return;
        const dist = Math.hypot(e.clientX - ptrDownPos.x, e.clientY - ptrDownPos.y);
        const dt = Date.now() - ptrDownPos.t;
        ptrDownPos = null;
        if (dist > 12 || dt > 600) return;
        const it = root.HASIN_GET_CATALOG_ITEM(armedKey);
        if (!it) return;
        const pt = clientToWorldMm(e.clientX, e.clientY);
        if (!pt) return;
        e.stopPropagation();
        e.preventDefault();
        placeItemAtWorld(it, pt.x, pt.y, pt.geo);
      }, true);
    }

    // Quick-tag chips & memo input inside #objBottomBar
    if ($('objQuickTagRow')) {
      $('objQuickTagRow').addEventListener('click', (e) => {
        const chip = e.target.closest('[data-quick-tag]');
        if (!chip) return;
        toggleQuickTag(chip.getAttribute('data-quick-tag'));
      });
    }
    if ($('objMemoInput')) {
      $('objMemoInput').addEventListener('change', () => {
        const o = typeof getSelectedObject === 'function' ? getSelectedObject() : null;
        if (!o) return;
        o.memo = $('objMemoInput').value.trim();
        saveState();
        renderAll();
        renderQuickTagsForObj(o);
      });
    }

    // Dogfooding fix: auto-collapse measure sheet after #rectApplyBtn so canvas & #dockOpenBtn are immediately reachable
    const rectApply = $('rectApplyBtn');
    if (rectApply) {
      rectApply.addEventListener('click', () => {
        setTimeout(() => {
          const mb = $('measureSheetBackdrop');
          if (mb && mb.classList.contains('open')) mb.classList.remove('open');
        }, 60);
      });
    }

    syncUI();
  }

  root.HasinTradeRail = {
    setTool,
    armItem,
    placeItemAtWorld,
    renderQuickTagsForObj,
    toggleQuickTag,
    loadRecent,
    getState: () => ({ activeTool, activeCat, armedKey, recent: loadRecent() })
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindEvents);
  } else {
    setTimeout(bindEvents, 0);
  }
})(typeof window !== 'undefined' ? window : globalThis);
