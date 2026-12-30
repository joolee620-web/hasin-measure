// HASIN Measure v1.5.0 — Interactive Elevation Dimension Badges, 0.5s Long-Press Unlock & Chained BLE Calibration
const ELEV_DIM_CHAIN = ['x', 'w', 'h', 'y'];
const ELEV_DIM_LOCK_MAP = { x: 'lockX', y: 'lockY', w: 'lockW', h: 'lockH' };
let elevDimLongPressTimer = null;
let elevDimLongPressFired = false;

function getElevDimMeta(dimKey) {
  if (dimKey === 'x') return { label: state.elevOriginX === 'R' ? '우측 R 이격' : '좌측 L 이격', lockKey: 'lockX' };
  if (dimKey === 'y') return { label: state.elevOriginY === 'CL' ? '천장 CL-' : '바닥 FL+', lockKey: 'lockY' };
  if (dimKey === 'w') return { label: '폭 W', lockKey: 'lockW' };
  return { label: '높이 H', lockKey: 'lockH' };
}

function getElevDimDisplayValue(item, dimKey, wallW, wallH) {
  const n = normalizeElevItem(item, 0, wallH);
  if (dimKey === 'x') return Math.round(elevDispX(n.x, n.w, wallW));
  if (dimKey === 'y') return Math.round(elevDispY(n.bottom, n.h, wallH));
  if (dimKey === 'w') return Math.round(n.w);
  return Math.round(n.h);
}

function openElevDimPopover(itemId, dimKey) {
  const wall = getSelectedWall();
  if (!wall) return;
  const item = (wall.elevations || []).find(e => e.id === itemId);
  if (!item) return;
  const wallW = wall.lengthMm || 3600;
  const wallH = state.ceilingHeightMm || 2400;
  const meta = getElevDimMeta(dimKey);
  const locked = item[meta.lockKey] === true;

  state.editingElevId = itemId;
  state.activeElevDim = { itemId, dimKey };

  const pop = $('elevDimPopover');
  if (!pop) return;
  if ($('elevDimTitle')) $('elevDimTitle').textContent = `${item.label || (ELEV_TYPES[item.type] || ELEV_TYPES.door).label} · ${meta.label}`;
  if ($('elevDimInput')) {
    $('elevDimInput').value = String(getElevDimDisplayValue(item, dimKey, wallW, wallH));
    if (typeof $('elevDimInput').focus === 'function') $('elevDimInput').focus();
  }
  if ($('elevDimLockBtn')) {
    $('elevDimLockBtn').textContent = locked ? '잠금 해제' : '잠금';
    $('elevDimLockBtn').classList.toggle('locked', locked);
  }
  pop.classList.add('open');
  renderElevationSheet(computeGeometry());
}

function closeElevDimPopover() {
  state.activeElevDim = null;
  const pop = $('elevDimPopover');
  if (pop) pop.classList.remove('open');
}

function commitElevDimValue(itemId, dimKey, valMm, autoAdvance = true, lockAfter = true) {
  const wall = getSelectedWall();
  if (!wall) return false;
  const idx = (wall.elevations || []).findIndex(e => e.id === itemId);
  if (idx < 0) return false;

  const wallW = wall.lengthMm || 3600;
  const wallH = state.ceilingHeightMm || 2400;
  const n = normalizeElevItem(wall.elevations[idx], idx, wallH);
  const v = clampInt(valMm, 0, 150000, 0);

  if (dimKey === 'x') {
    n.x = Math.round(elevCanonX(v, n.w, wallW));
  } else if (dimKey === 'y') {
    n.bottom = Math.round(elevCanonY(v, n.h, wallH));
  } else if (dimKey === 'w') {
    n.w = Math.max(1, v);
  } else if (dimKey === 'h') {
    n.h = Math.max(1, v);
  }

  // Overflow check: <= 10mm soft-clamp cleanly (Δ0), > 10mm warn non-blocking
  let warnMsg = '';
  const overX = (n.x + n.w) - wallW;
  if (overX > 0 && overX <= 10) {
    if (dimKey === 'w') n.w = Math.max(1, wallW - n.x);
    else n.x = Math.max(0, wallW - n.w);
  } else if (overX >= 15 || overX > 10) {
    warnMsg = `⚠ 벽 가로 범위 초과 Δ+${Math.round(overX)}mm`;
  }

  const overY = (n.bottom + n.h) - wallH;
  if (overY > 0 && overY <= 10) {
    if (dimKey === 'h') n.h = Math.max(1, wallH - n.bottom);
    else n.bottom = Math.max(0, wallH - n.h);
  } else if (overY >= 15 || overY > 10) {
    warnMsg = warnMsg ? `${warnMsg} / 세로 Δ+${Math.round(overY)}mm` : `⚠ 벽 세로 범위 초과 Δ+${Math.round(overY)}mm`;
  }

  const lockKey = ELEV_DIM_LOCK_MAP[dimKey];
  if (lockKey) n[lockKey] = Boolean(lockAfter);

  wall.elevations[idx] = normalizeElevItem(n, idx, wallH);
  saveState();

  if (warnMsg) showToast(warnMsg);
  else showToast(`${getElevDimMeta(dimKey).label} ${fmtNum(v)}mm${lockAfter ? ' 잠금' : ''}`);

  if (autoAdvance) {
    const startI = ELEV_DIM_CHAIN.indexOf(dimKey);
    let nextKey = null;
    for (let step = 1; step <= ELEV_DIM_CHAIN.length; step++) {
      const cand = ELEV_DIM_CHAIN[(startI + step) % ELEV_DIM_CHAIN.length];
      if (wall.elevations[idx][ELEV_DIM_LOCK_MAP[cand]] !== true) {
        nextKey = cand;
        break;
      }
    }
    if (nextKey) {
      openElevDimPopover(itemId, nextKey);
    } else {
      closeElevDimPopover();
      showToast('모든 치수 실측 잠금 완료');
    }
  }
  renderAll();
  return true;
}

function handleElevDimBleMeasurement(mm) {
  const pop = $('elevDimPopover');
  if (!pop || !pop.classList.contains('open') || !state.activeElevDim) return false;
  const { itemId, dimKey } = state.activeElevDim;
  if ($('elevDimInput')) $('elevDimInput').value = String(mm);
  commitElevDimValue(itemId, dimKey, mm, true, true);
  playBeep();
  return true;
}

function toggleActiveElevDimLock() {
  if (!state.activeElevDim) return;
  const { itemId, dimKey } = state.activeElevDim;
  const wall = getSelectedWall();
  if (!wall) return;
  const item = (wall.elevations || []).find(e => e.id === itemId);
  if (!item) return;
  const lockKey = ELEV_DIM_LOCK_MAP[dimKey];
  item[lockKey] = !item[lockKey];
  saveState();
  if ($('elevDimLockBtn')) {
    $('elevDimLockBtn').textContent = item[lockKey] ? '잠금 해제' : '잠금';
    $('elevDimLockBtn').classList.toggle('locked', item[lockKey]);
  }
  renderElevationSheet(computeGeometry());
  showToast(item[lockKey] ? '치수 잠금됨' : '치수 잠금 해제됨');
}

function renderElevDimBadgesSvg(wall, wallW, wallH, sx, sy, drawW, drawH, ox, oy) {
  const items = Array.isArray(wall.elevations) ? wall.elevations : [];
  if (items.length === 0) return '';
  const target = items.find(e => e.id === state.editingElevId) || items[0];
  if (!target) return '';

  const n = normalizeElevItem(target, 0, wallH);
  const ex = sx(n.x);
  const ew = Math.max(n.w * (drawW / Math.max(wallW, 1)), 6);
  const eh = Math.max(n.h * (drawH / Math.max(wallH, 1)), 6);
  const ey = sy(n.bottom + n.h);
  const dispX = getElevDimDisplayValue(n, 'x', wallW, wallH);
  const dispY = getElevDimDisplayValue(n, 'y', wallW, wallH);
  const isR = state.elevOriginX === 'R';
  const isCL = state.elevOriginY === 'CL';

  const makeSpec = (dimKey, text, px, py) => {
    const locked = n[ELEV_DIM_LOCK_MAP[dimKey]] === true;
    const pw = Math.max(58, Math.ceil(text.length * 8.2 + (locked ? 26 : 18)));
    return { dimKey, text, locked, pw, ph: 19, px, py };
  };
  const xMid = isR ? ((ex + ew + ox + drawW) / 2) : ((ox + ex) / 2);
  const yMid = isCL ? ((oy + ey) / 2) : ((ey + eh + oy + drawH) / 2);
  const specs = [
    makeSpec('x', `${isR ? 'R' : 'L'} ${fmtNum(dispX)}`, xMid, Math.max(oy + 14, Math.min(oy + drawH - 14, ey + eh / 2))),
    makeSpec('y', `${isCL ? 'CL-' : 'FL+'}${fmtNum(dispY)}`, ex + ew / 2, Math.max(oy + 14, Math.min(oy + drawH - 12, yMid))),
    makeSpec('w', `W ${fmtNum(n.w)}`, ex + ew / 2, Math.max(oy - 14, 16)),
    makeSpec('h', `H ${fmtNum(n.h)}`, ex + ew + (n.lockH ? 68 : 56), ey + eh / 2)
  ];
  for (let i = 0; i < specs.length; i++) {
    specs[i].px = Math.max(specs[i].pw / 2 + 4, Math.min(596 - specs[i].pw / 2, specs[i].px));
    specs[i].py = Math.max(12, Math.min(266, specs[i].py));
  }
  for (let iter = 0; iter < 12; iter++) {
    let moved = false;
    for (let i = 0; i < specs.length; i++) {
      for (let j = i + 1; j < specs.length; j++) {
        const a = specs[i], b = specs[j];
        const oxp = (a.pw / 2 + b.pw / 2 + 5) - Math.abs(a.px - b.px);
        const oyp = (a.ph / 2 + b.ph / 2 + 4) - Math.abs(a.py - b.py);
        if (oxp > 0 && oyp > 0) {
          moved = true;
          const dy = oyp * 0.6;
          if (a.py <= b.py) { a.py -= dy; b.py += dy; } else { a.py += dy; b.py -= dy; }
          a.py = Math.max(12, Math.min(266, a.py));
          b.py = Math.max(12, Math.min(266, b.py));
        }
      }
    }
    if (!moved) break;
  }
  let out = '<g class="elev-dim-badges">';
  specs.forEach(sp => {
    const isAct = state.activeElevDim && state.activeElevDim.itemId === n.id && state.activeElevDim.dimKey === sp.dimKey;
    const fill = sp.locked ? 'rgba(134,239,172,0.18)' : (isAct ? 'rgba(147,197,253,0.28)' : 'rgba(20,26,38,0.90)');
    const stroke = sp.locked ? '#86EFAC' : (isAct ? '#93C5FD' : 'rgba(147,197,253,0.48)');
    const color = sp.locked ? '#86EFAC' : '#E2E8F0';
    out += `<g class="elev-dim-badge${sp.locked ? ' locked' : ''}" data-dim-item="${n.id}" data-dim-key="${sp.dimKey}" data-dim-locked="${sp.locked ? '1' : '0'}" style="cursor:pointer;">`
      + `<rect x="${(sp.px - sp.pw / 2 - 4).toFixed(1)}" y="${(sp.py - 14).toFixed(1)}" width="${(sp.pw + 8).toFixed(1)}" height="28" fill="transparent"/>`
      + `<rect x="${(sp.px - sp.pw / 2).toFixed(1)}" y="${(sp.py - sp.ph / 2).toFixed(1)}" width="${sp.pw.toFixed(1)}" height="${sp.ph}" rx="9.5" fill="${fill}" stroke="${stroke}" stroke-width="${isAct ? 1.8 : 1.15}"/>`
      + `<text x="${sp.px.toFixed(1)}" y="${(sp.py + 3.5).toFixed(1)}" text-anchor="middle" fill="${color}" font-size="9.5" font-weight="700" font-family="monospace">${sp.locked ? '● ' : ''}${escapeHtml(sp.text)}</text>`
      + `</g>`;
  });
  out += '</g>';
  return out;
}

function handleElevDimBadgeAction(itemId, dimKey, isLocked, isLongPress) {
  if (isLocked && !isLongPress) {
    showToast('길게 눌러 수정·잠금 해제');
    return;
  }
  if (isLocked && isLongPress) {
    const wall = getSelectedWall();
    const item = wall && (wall.elevations || []).find(e => e.id === itemId);
    if (item) {
      item[ELEV_DIM_LOCK_MAP[dimKey]] = false;
      saveState();
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(25);
    }
  }
  const wall = getSelectedWall();
  const item = wall && (wall.elevations || []).find(e => e.id === itemId);
  if (item && typeof openCadInlineInput === 'function') {
    const wallW = wall.lengthMm || 3600;
    const wallH = state.ceilingHeightMm || 2400;
    const meta = getElevDimMeta(dimKey);
    const badgeEl = document.querySelector(`[data-dim-item="${itemId}"][data-dim-key="${dimKey}"]`);
    const rect = badgeEl && badgeEl.getBoundingClientRect ? badgeEl.getBoundingClientRect() : { left: 400, top: 200, width: 60, height: 22 };
    state.editingElevId = itemId;
    state.activeElevDim = { itemId, dimKey };
    openCadInlineInput({
      kind: 'elev', itemId, dimKey, tag: meta.label.split(' ')[0],
      value: getElevDimDisplayValue(item, dimKey, wallW, wallH),
      anchorX: rect.left + rect.width / 2, anchorY: rect.top + rect.height / 2
    }, rect.left + rect.width / 2, rect.top + rect.height / 2);
    renderElevationSheet(computeGeometry());
    return;
  }
  openElevDimPopover(itemId, dimKey);
}

function bindElevDimBadgeEvents(svg) {
  if (!svg) return;
  svg.querySelectorAll('[data-dim-key]').forEach(g => {
    const itemId = g.getAttribute('data-dim-item');
    const dimKey = g.getAttribute('data-dim-key');
    const isLocked = g.getAttribute('data-dim-locked') === '1';

    const clearLp = () => {
      if (elevDimLongPressTimer) { clearTimeout(elevDimLongPressTimer); elevDimLongPressTimer = null; }
    };
    g.addEventListener('pointerdown', (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      elevDimLongPressFired = false;
      clearLp();
      if (isLocked) {
        elevDimLongPressTimer = setTimeout(() => {
          elevDimLongPressFired = true;
          handleElevDimBadgeAction(itemId, dimKey, true, true);
        }, 500);
      }
    });
    g.addEventListener('pointerup', (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      clearLp();
      if (!elevDimLongPressFired) handleElevDimBadgeAction(itemId, dimKey, isLocked, false);
    });
    g.addEventListener('pointercancel', clearLp);
    g.addEventListener('click', (e) => { if (e && e.stopPropagation) e.stopPropagation(); });
  });
}
