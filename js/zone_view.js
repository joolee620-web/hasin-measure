// HASIN Measure v2.3.0 — Combined Site View ('전체'), Zone Filter & Ghost Overlay (2D + 3D)
(function (root) {
  'use strict';

  const M2_PER_PYEONG = 3.305785;
  let allMode = false;
  let ghostMode = false;
  let activeZoneTag = '';
  let site3dGroup = null;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getRoomsList() {
    if (typeof getActiveSite !== 'function') return [];
    const site = getActiveSite();
    return site && Array.isArray(site.rooms) ? site.rooms : [];
  }

  function getRoomBounds(room) {
    const snap = room && room.snapshot ? room.snapshot : {};
    const org = snap.worldOriginMm && typeof snap.worldOriginMm === 'object'
      ? { x: Number(snap.worldOriginMm.x) || 0, y: Number(snap.worldOriginMm.y) || 0 }
      : { x: 0, y: 0 };
    const r = snap.rect && Number.isFinite(Number(snap.rect.W)) && Number.isFinite(Number(snap.rect.D))
      ? { w: Math.max(300, Number(snap.rect.W)), d: Math.max(300, Number(snap.rect.D)) }
      : { w: 3600, d: 3000 };
    let minX = org.x, minY = org.y, maxX = org.x + r.w, maxY = org.y + r.d;
    let poly = [
      { x: org.x, y: org.y },
      { x: org.x + r.w, y: org.y },
      { x: org.x + r.w, y: org.y + r.d },
      { x: org.x, y: org.y + r.d }
    ];
    let areaM2 = (r.w * r.d) / 1e6;

    if (snap.mode === 'continuous' && Array.isArray(snap.segments) && snap.segments.length >= 2) {
      let cx = 0, cy = 0;
      const pts = [{ x: 0, y: 0 }];
      snap.segments.forEach(seg => {
        const len = Number(seg.lenMm) || 0;
        const rad = ((Number(seg.angleDeg) || 0) * Math.PI) / 180;
        cx += Math.cos(rad) * len;
        cy += Math.sin(rad) * len;
        pts.push({ x: cx, y: cy });
      });
      const lxMin = Math.min(...pts.map(p => p.x));
      const lyMin = Math.min(...pts.map(p => p.y));
      poly = pts.map(p => ({ x: org.x + (p.x - lxMin), y: org.y + (p.y - lyMin) }));
      minX = Math.min(...poly.map(p => p.x));
      minY = Math.min(...poly.map(p => p.y));
      maxX = Math.max(...poly.map(p => p.x));
      maxY = Math.max(...poly.map(p => p.y));
      let shoelace = 0;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        shoelace += a.x * b.y - b.x * a.y;
      }
      areaM2 = Math.abs(shoelace) / 2e6 || ((maxX - minX) * (maxY - minY)) / 1e6;
    }

    const zoneIds = Array.isArray(snap.zoneIds)
      ? snap.zoneIds.map(z => String(z || '').trim()).filter(Boolean)
      : [String(room.name || snap.roomName || '공간').trim()];

    return {
      id: room.id,
      name: room.name || snap.roomName || '공간',
      origin: org,
      minX, minY, maxX, maxY,
      w: Math.max(300, maxX - minX),
      d: Math.max(300, maxY - minY),
      h: Number(snap.ceilingHeightMm) || 2400,
      poly,
      areaM2,
      zoneIds,
      objects: Array.isArray(snap.objects) ? snap.objects : []
    };
  }

  function injectBarStyles() {
    if (document.getElementById('zoneViewStyles')) return;
    const st = document.createElement('style');
    st.id = 'zoneViewStyles';
    st.textContent = `
      .zone-chip-bar {
        position: absolute; top: 62px; left: 104px; right: 12px; z-index: 22;
        display: flex; align-items: center; gap: 6px; overflow-x: auto;
        scrollbar-width: none; pointer-events: auto; padding: 2px 0;
      }
      @media (max-width: 600px) {
        .zone-chip-bar {
          top: 108px; left: 10px; right: 10px;
        }
      }
      .zone-chip-bar::-webkit-scrollbar { display: none; }
      .zone-chip {
        flex: 0 0 auto; height: 28px; padding: 0 10px; border-radius: 999px;
        border: 1px solid rgba(148,163,184,0.34); background: rgba(13,18,28,0.88);
        color: #CBD5E1; font-size: 11px; font-weight: 700; cursor: pointer;
        white-space: nowrap; backdrop-filter: blur(8px);
      }
      .zone-chip.active {
        background: rgba(94,234,212,0.18); border-color: #5EEAD4; color: #CCFBF1;
      }
      .zone-chip.ghost-on {
        background: rgba(147,197,253,0.16); border-color: #93C5FD; color: #DBEAFE;
      }
      .zone-all-overlay {
        position: absolute; inset: 0; z-index: 18;
        background: radial-gradient(circle at 50% 45%, rgba(19,27,40,0.98), rgba(10,14,22,0.99));
        display: none; flex-direction: column;
      }
      .zone-all-overlay.open { display: flex; }
      .zone-all-hud {
        position: absolute; bottom: 14px; left: 14px; z-index: 24;
        padding: 6px 12px; border-radius: 10px;
        background: rgba(13,18,28,0.9); border: 1px solid rgba(148,163,184,0.3);
        color: #E2E8F0; font-size: 11px; font-weight: 700; font-family: monospace;
        pointer-events: none;
      }
    `;
    document.head.appendChild(st);
  }

  function ensureDom() {
    const stage = document.getElementById('canvasStage');
    if (!stage) return null;
    injectBarStyles();

    let bar = document.getElementById('zoneChipBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'zoneChipBar';
      bar.className = 'zone-chip-bar';
      stage.appendChild(bar);
    }
    let ov = document.getElementById('zoneAllOverlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'zoneAllOverlay';
      ov.className = 'zone-all-overlay';
      ov.innerHTML = `<svg id="zoneAllSvg" style="width:100%;height:100%;display:block;" aria-label="전체 현장 평면도"></svg><div id="zoneAllHud" class="zone-all-hud"></div>`;
      stage.appendChild(ov);
    }
    return { bar, ov };
  }

  function renderChipBar() {
    const dom = ensureDom();
    if (!dom) return;
    const rooms = getRoomsList();
    if (!rooms.length) {
      dom.bar.style.display = 'none';
      return;
    }
    dom.bar.style.display = 'flex';
    const activeRoom = typeof getActiveRoom === 'function' ? getActiveRoom() : null;
    const activeId = activeRoom ? activeRoom.id : '';

    let html = `<button type="button" class="zone-chip${allMode ? ' active' : ''}" data-zone-action="all">전체</button>`;
    if (rooms.length > 1) {
      html += `<button type="button" class="zone-chip${ghostMode ? ' ghost-on' : ''}" data-zone-action="ghost">고스트</button>`;
    }
    rooms.forEach(r => {
      const isAct = !allMode && r.id === activeId;
      const isFiltered = activeZoneTag && activeZoneTag !== r.name;
      const style = isFiltered && allMode ? 'opacity:0.45;' : '';
      html += `<button type="button" class="zone-chip${isAct ? ' active' : ''}" data-room-id="${esc(r.id)}" style="${style}">${esc(r.name)}</button>`;
    });
    dom.bar.innerHTML = html;

    dom.bar.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const act = btn.dataset.zoneAction;
        if (act === 'all') {
          allMode = !allMode;
          activeZoneTag = '';
          render();
          if (typeof renderAll === 'function') renderAll();
          return;
        }
        if (act === 'ghost') {
          ghostMode = !ghostMode;
          render();
          if (typeof renderAll === 'function') renderAll();
          return;
        }
        const rid = btn.dataset.roomId;
        if (rid && typeof switchRoom === 'function') {
          allMode = false;
          activeZoneTag = '';
          switchRoom(rid);
          render();
        }
      });
    });
  }

  function renderAllSiteSvg() {
    const dom = ensureDom();
    if (!dom) return;
    const svg = document.getElementById('zoneAllSvg');
    const hud = document.getElementById('zoneAllHud');
    if (!svg || !hud) return;

    const rooms = getRoomsList().map(getRoomBounds);
    if (!rooms.length) return;

    const minX = Math.min(...rooms.map(r => r.minX));
    const minY = Math.min(...rooms.map(r => r.minY));
    const maxX = Math.max(...rooms.map(r => r.maxX));
    const maxY = Math.max(...rooms.map(r => r.maxY));
    const spanX = Math.max(1000, maxX - minX);
    const spanY = Math.max(1000, maxY - minY);

    const vw = dom.ov.clientWidth || 840;
    const vh = dom.ov.clientHeight || 680;
    const pad = 90;
    const scale = Math.min((vw - pad * 2) / spanX, (vh - pad * 2) / spanY);
    const tx = (x) => (vw - spanX * scale) / 2 + (x - minX) * scale;
    const ty = (y) => (vh - spanY * scale) / 2 + (y - minY) * scale;

    svg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
    let out = '';

    // Subtle reference grid
    const gridMm = 1000;
    const gx0 = Math.floor(minX / gridMm) * gridMm;
    const gy0 = Math.floor(minY / gridMm) * gridMm;
    for (let x = gx0; x <= maxX + gridMm; x += gridMm) {
      out += `<line x1="${tx(x).toFixed(1)}" y1="0" x2="${tx(x).toFixed(1)}" y2="${vh}" stroke="rgba(148,163,184,0.08)" stroke-width="1"/>`;
    }
    for (let y = gy0; y <= maxY + gridMm; y += gridMm) {
      out += `<line x1="0" y1="${ty(y).toFixed(1)}" x2="${vw}" y2="${ty(y).toFixed(1)}" stroke="rgba(148,163,184,0.08)" stroke-width="1"/>`;
    }

    let totalM2 = 0;
    rooms.forEach(r => {
      totalM2 += r.areaM2;
      const faded = activeZoneTag && !r.zoneIds.includes(activeZoneTag);
      const opacity = faded ? '0.2' : '1';
      const pts = r.poly.map(p => `${tx(p.x).toFixed(1)},${ty(p.y).toFixed(1)}`).join(' ');
      const cx = tx((r.minX + r.maxX) / 2);
      const cy = ty((r.minY + r.maxY) / 2);
      out += `<g class="zone-room-group" data-room-id="${esc(r.id)}" opacity="${opacity}" style="cursor:pointer;">`;
      out += `<polygon points="${pts}" fill="rgba(94,234,212,0.08)" stroke="#E2E8F0" stroke-width="2.2" stroke-linejoin="round"/>`;
      r.objects.forEach(o => {
        const ox = tx(r.origin.x + (Number(o.x) || 0));
        const oy = ty(r.origin.y + (Number(o.y) || 0));
        const ow = Math.max(4, (Number(o.w) || 200) * scale);
        const od = Math.max(4, (Number(o.d) || 200) * scale);
        out += `<rect x="${ox.toFixed(1)}" y="${oy.toFixed(1)}" width="${ow.toFixed(1)}" height="${od.toFixed(1)}" fill="rgba(255,255,255,0.08)" stroke="rgba(226,232,240,0.65)" stroke-width="1"/>`;
      });
      out += `<text x="${cx.toFixed(1)}" y="${(cy - 6).toFixed(1)}" text-anchor="middle" fill="#F8FAFC" font-size="13" font-weight="700" paint-order="stroke" stroke="#0B1018" stroke-width="3">${esc(r.name)}</text>`;
      out += `<text x="${cx.toFixed(1)}" y="${(cy + 10).toFixed(1)}" text-anchor="middle" fill="#94A3B8" font-size="10.5" font-weight="600" font-family="monospace">${r.areaM2.toFixed(2)}㎡ (${(r.areaM2 / M2_PER_PYEONG).toFixed(1)}평)</text>`;
      out += `</g>`;
    });

    svg.innerHTML = out;
    hud.textContent = `전체 ${rooms.length}개 공간 · ${totalM2.toFixed(2)}㎡ (${(totalM2 / M2_PER_PYEONG).toFixed(1)}평)`;

    svg.querySelectorAll('.zone-room-group').forEach(g => {
      g.addEventListener('click', (e) => {
        e.stopPropagation();
        const rid = g.dataset.roomId;
        if (rid && typeof switchRoom === 'function') {
          allMode = false;
          switchRoom(rid);
          render();
        }
      });
    });
  }

  function renderGhostIntoPlanSvg(geo, scale, tx, ty) {
    if (!ghostMode || allMode) return '';
    const activeRoom = typeof getActiveRoom === 'function' ? getActiveRoom() : null;
    const rooms = getRoomsList();
    if (!activeRoom || rooms.length < 2) return '';
    const actB = getRoomBounds(activeRoom);
    let out = '<g class="zone-ghost-layer" opacity="0.16" pointer-events="none">';
    rooms.forEach(rm => {
      if (rm.id === activeRoom.id) return;
      const b = getRoomBounds(rm);
      const dx = b.origin.x - actB.origin.x;
      const dy = b.origin.y - actB.origin.y;
      const pts = b.poly.map(p => `${tx(p.x - actB.origin.x).toFixed(1)},${ty(p.y - actB.origin.y).toFixed(1)}`).join(' ');
      const cx = tx((b.minX + b.maxX) / 2 - actB.origin.x);
      const cy = ty((b.minY + b.maxY) / 2 - actB.origin.y);
      out += `<polygon points="${pts}" fill="none" stroke="#94A3B8" stroke-width="1.6" stroke-dasharray="5 4"/>`;
      out += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" text-anchor="middle" fill="#CBD5E1" font-size="11" font-weight="600">${esc(b.name)}</text>`;
    });
    out += '</g>';
    return out;
  }

  function syncAllRooms3D(scene) {
    if (!scene || typeof THREE === 'undefined') return;
    if (site3dGroup) {
      scene.remove(site3dGroup);
      site3dGroup = null;
    }
    if (!allMode) return;
    const rooms = getRoomsList().map(getRoomBounds);
    if (rooms.length < 2) return;

    const activeRoom = typeof getActiveRoom === 'function' ? getActiveRoom() : null;
    const actOrg = activeRoom ? getRoomBounds(activeRoom).origin : { x: 0, y: 0 };
    const grp = new THREE.Group();
    grp.name = 'hasinSiteAllRooms';

    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      transparent: true,
      opacity: 0.42,
      roughness: 0.85,
      side: THREE.DoubleSide
    });
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.95,
      transparent: true,
      opacity: 0.55
    });
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.65 });

    rooms.forEach(r => {
      if (activeRoom && r.id === activeRoom.id) return;
      const ox = r.minX - actOrg.x;
      const oy = r.minY - actOrg.y;
      const cx = ox + r.w / 2;
      const cz = oy + r.d / 2;

      const fGeo = new THREE.PlaneGeometry(r.w, r.d);
      fGeo.rotateX(-Math.PI / 2);
      const floor = new THREE.Mesh(fGeo, floorMat);
      floor.position.set(cx, 2, cz);
      grp.add(floor);

      const boxGeo = new THREE.BoxGeometry(r.w, r.h, r.d);
      const walls = new THREE.Mesh(boxGeo, wallMat);
      walls.position.set(cx, r.h / 2, cz);
      grp.add(walls);

      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(boxGeo), edgeMat);
      edges.position.copy(walls.position);
      grp.add(edges);
    });

    site3dGroup = grp;
    scene.add(grp);
  }

  function render() {
    const dom = ensureDom();
    if (!dom) return;
    renderChipBar();
    dom.ov.classList.toggle('open', allMode);
    if (allMode) renderAllSiteSvg();
  }

  function init() {
    render();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', render, { once: true });
    }
  }

  root.HasinZoneView = {
    init,
    render,
    isAllMode: () => allMode,
    setAllMode: (v) => { allMode = Boolean(v); render(); },
    isGhostMode: () => ghostMode,
    setGhostMode: (v) => { ghostMode = Boolean(v); render(); },
    renderGhostIntoPlanSvg,
    syncAllRooms3D,
    getRoomBounds
  };
  if (typeof document !== 'undefined') init();
})(typeof window !== 'undefined' ? window : globalThis);
