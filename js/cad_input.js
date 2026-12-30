// HASIN Measure v2.0.3 — Unified Two-Tap No-Keyboard CAD Inline Input + 4+1 Display Popover
let cadInlineTarget = null;
let cadLongPressTimer = null;
let cadLongPressFired = false;
let cadManualEditArmed = false;

function getCadInlineEl() { return $('cadInlineFloat'); }
function getCadInputEl() { return $('cadInlineInput'); }

function ensureCadHintEl() {
  const el = getCadInlineEl();
  if (!el) return null;
  let hint = $('cadInlineHint');
  if (!hint) {
    hint = document.createElement('span');
    hint.id = 'cadInlineHint';
    hint.className = 'cad-inline-hint';
    hint.textContent = '보쉬 대기 · 한번 더 탭=직접입력';
    el.appendChild(hint);
  }
  return hint;
}

function positionCadInline(anchorX, anchorY) {
  const el = getCadInlineEl();
  if (!el) return;
  const vw = window.innerWidth || 884;
  const vh = window.innerHeight || 1104;
  const estW = 216;
  const estH = 56;
  const maxTop = Math.max(64, Math.floor(vh * 0.48) - estH);
  const clampedTop = Math.max(64, Math.min(maxTop, Math.round((anchorY || 180) - estH / 2)));
  const clampedLeft = Math.max(12, Math.min(vw - estW - 12, Math.round((anchorX || vw / 2) - estW / 2)));
  el.style.top = `${clampedTop}px`;
  el.style.left = `${clampedLeft}px`;
}

// 1st tap: opens in Bosch-Ready Wait Mode (readonly + inputmode="none") -> NO soft keyboard!
function openCadInlineInput(target, anchorX, anchorY) {
  const el = getCadInlineEl();
  const inp = getCadInputEl();
  if (!el || !inp || !target) return;
  cadInlineTarget = Object.assign({}, target, {
    anchorX: anchorX !== undefined ? anchorX : target.anchorX,
    anchorY: anchorY !== undefined ? anchorY : target.anchorY
  });
  cadManualEditArmed = false;
  if ($('cadInlineTag')) $('cadInlineTag').textContent = target.tag || '';
  inp.value = String(Math.round(Number(target.value) || 0));
  inp.setAttribute('readonly', '');
  inp.setAttribute('inputmode', 'none');
  inp.readOnly = true;
  inp.inputMode = 'none';
  const hint = ensureCadHintEl();
  if (hint) hint.textContent = '보쉬 대기 · 한번 더 탭=직접입력';
  positionCadInline(cadInlineTarget.anchorX, cadInlineTarget.anchorY);
  el.classList.add('open', 'is-bosch-wait');
  el.classList.remove('is-locked-flash');
  // Deliberately DO NOT call inp.focus() here so mobile soft keyboard never pops up.
}

// 2nd tap inside the open inline input: unlock manual keyboard entry!
function unlockCadInlineManualInput() {
  const el = getCadInlineEl();
  const inp = getCadInputEl();
  if (!el || !inp || !el.classList.contains('open')) return;
  if (!inp.readOnly && cadManualEditArmed) return;
  cadManualEditArmed = true;
  inp.removeAttribute('readonly');
  inp.setAttribute('inputmode', 'numeric');
  inp.readOnly = false;
  inp.inputMode = 'numeric';
  el.classList.remove('is-bosch-wait');
  const hint = ensureCadHintEl();
  if (hint) hint.textContent = '직접 입력 모드';
  setTimeout(() => {
    try { inp.focus(); inp.select(); } catch (_) {}
  }, 15);
}

function closeCadInlineInput() {
  cadInlineTarget = null;
  cadManualEditArmed = false;
  const el = getCadInlineEl();
  if (el) el.classList.remove('open', 'is-bosch-wait', 'is-locked-flash');
}

function flashCadLocked() {
  const el = getCadInlineEl();
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(25);
  }
  if (!el) return;
  el.classList.add('is-locked-flash');
  setTimeout(() => el.classList.remove('is-locked-flash'), 420);
}

function commitCadInlineValue(rawVal, autoAdvance = false) {
  if (!cadInlineTarget) return false;
  const val = clampInt(rawVal, 0, 150000, -1);
  if (val < 0) return false;
  const t = cadInlineTarget;

  if (t.kind === 'wall') {
    applyWallLengthEdit(t.wallId, Math.max(1, val), '입력');
    if (state.wallLocks && typeof state.wallLocks === 'object') {
      state.wallLocks[t.wallId] = true;
    } else {
      state.wallLocks = { [t.wallId]: true };
    }
    saveState();
    renderAll();
    flashCadLocked();
    if (autoAdvance && typeof t.onAdvance === 'function') {
      const next = t.onAdvance();
      if (next) { openCadInlineInput(next, next.anchorX, next.anchorY); return true; }
    }
    closeCadInlineInput();
    showToast(`${t.wallId} ${fmtNum(Math.max(1, val))}mm 잠금`);
    return true;
  }

  if (t.kind === 'col') {
    const col = (state.columns || []).find(c => c.id === t.colId);
    if (!col) { closeCadInlineInput(); return false; }
    if (t.colKey === 'distA') { col.distA = val; col.lockX = true; }
    else if (t.colKey === 'distB') { col.distB = val; col.lockY = true; }
    else if (t.colKey === 'w') { col.wMm = Math.max(50, val); col.lockW = true; }
    else if (t.colKey === 'd') { col.dMm = Math.max(50, val); col.lockD = true; }
    saveState();
    renderAll();
    flashCadLocked();
    if (typeof window !== 'undefined' && window.HasinSceneInteract && typeof window.HasinSceneInteract.onCommit === 'function') {
      const next = window.HasinSceneInteract.onCommit(t, autoAdvance);
      if (next) { openCadInlineInput(next, next.anchorX, next.anchorY); return true; }
    }
    closeCadInlineInput();
    showToast(`${col.id} · ${t.tag} ${fmtNum(val)}mm 잠금`);
    return true;
  }

  if (t.kind === 'elev') {
    const ok = commitElevDimValue(t.itemId, t.dimKey, val, autoAdvance, true);
    flashCadLocked();
    if (!autoAdvance || !state.activeElevDim) {
      closeCadInlineInput();
    } else {
      const wall = getSelectedWall();
      const item = wall && (wall.elevations || []).find(e => e.id === state.activeElevDim.itemId);
      if (item && wall) {
        const nextVal = getElevDimDisplayValue(item, state.activeElevDim.dimKey, wall.lengthMm || 3600, state.ceilingHeightMm || 2400);
        const meta = getElevDimMeta(state.activeElevDim.dimKey);
        openCadInlineInput({
          kind: 'elev',
          itemId: item.id,
          dimKey: state.activeElevDim.dimKey,
          tag: meta.label.split(' ')[0],
          value: nextVal
        }, t.anchorX, t.anchorY);
      } else {
        closeCadInlineInput();
      }
    }
    return ok;
  }

  if (t.kind === 'obj') {
    const o = (state.objects || []).find(x => x.id === t.objId);
    if (!o) { closeCadInlineInput(); return false; }
    const geo = computeGeometry();
    const b = geo.bounds || { minX: 0, maxX: 4200, minY: 0, maxY: 3600 };
    if (t.objKey === 'w') { o.w = Math.max(50, val); o.lockW = true; }
    else if (t.objKey === 'd') { o.d = Math.max(50, val); o.lockD = true; }
    else if (t.objKey === 'h') { o.h = Math.max(50, val); o.lockH = true; }
    else if (t.objKey === 'left') { o.x = Math.round(b.minX + val); o.lockX = true; }
    else if (t.objKey === 'right') { o.x = Math.round(b.maxX - o.w - val); o.lockX = true; }
    else if (t.objKey === 'top') { o.y = Math.round(b.minY + val); o.lockY = true; }
    else if (t.objKey === 'bottom') { o.y = Math.round(b.maxY - o.d - val); o.lockY = true; }
    saveState();
    renderAll();
    flashCadLocked();
    if ($('objBottomBar') && $('objBottomBar').classList.contains('open') && state.activeObjId === o.id) {
      openObjectBar(o.id);
    }
    if (autoAdvance && typeof window !== 'undefined' && window.HasinSceneInteract && typeof window.HasinSceneInteract.onCommit === 'function') {
      const next = window.HasinSceneInteract.onCommit(t, true);
      if (next) { openCadInlineInput(next, next.anchorX, next.anchorY); return true; }
    }
    closeCadInlineInput();
    playBeep();
    showToast(`${o.label} · ${t.tag} ${fmtNum(val)}mm 잠금`);
    return true;
  }

  closeCadInlineInput();
  return false;
}

function handleCadInlineBleMeasurement(mm) {
  const el = getCadInlineEl();
  if (!el || !el.classList.contains('open') || !cadInlineTarget) return false;
  const inp = getCadInputEl();
  if (inp) inp.value = String(mm);
  commitCadInlineValue(mm, true);
  playBeep();
  return true;
}

function attachLockedGuard(node, isLocked, onOpen, onUnlock) {
  if (!node) return;
  const clear = () => {
    if (cadLongPressTimer) { clearTimeout(cadLongPressTimer); cadLongPressTimer = null; }
  };
  node.addEventListener('pointerdown', (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    cadLongPressFired = false;
    clear();
    if (isLocked) {
      cadLongPressTimer = setTimeout(() => {
        cadLongPressFired = true;
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(25);
        if (typeof onUnlock === 'function') onUnlock();
        onOpen(e);
      }, 500);
    }
  });
  node.addEventListener('pointerup', (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    clear();
    if (cadLongPressFired) return;
    if (isLocked) {
      showToast('길게 눌러 수정·잠금 해제');
      return;
    }
    onOpen(e);
  });
  node.addEventListener('pointercancel', clear);
  node.addEventListener('click', (e) => { if (e && e.stopPropagation) e.stopPropagation(); });
}

function bindObjDimBadgeEvents(svg) {
  if (!svg) return;
  svg.querySelectorAll('[data-cad-target="obj"]').forEach(g => {
    const objId = g.getAttribute('data-obj-id');
    const objKey = g.getAttribute('data-obj-key');
    const isLocked = g.getAttribute('data-cad-locked') === '1';
    const tagMap = { left: '좌', right: '우', top: '상', bottom: '하', w: 'W', d: 'D' };
    attachLockedGuard(g, isLocked, () => {
      const o = (state.objects || []).find(x => x.id === objId);
      if (!o) return;
      const geo = computeGeometry();
      const b = geo.bounds || { minX: 0, maxX: 4200, minY: 0, maxY: 3600 };
      let val = o.w;
      if (objKey === 'd') val = o.d;
      else if (objKey === 'left') val = Math.max(0, o.x - b.minX);
      else if (objKey === 'right') val = Math.max(0, b.maxX - (o.x + o.w));
      else if (objKey === 'top') val = Math.max(0, o.y - b.minY);
      else if (objKey === 'bottom') val = Math.max(0, b.maxY - (o.y + o.d));
      const rect = g.getBoundingClientRect ? g.getBoundingClientRect() : { left: 400, top: 300, width: 40, height: 20 };
      openCadInlineInput({
        kind: 'obj',
        objId,
        objKey,
        tag: tagMap[objKey] || objKey.toUpperCase(),
        value: val,
        anchorX: rect.left + rect.width / 2,
        anchorY: rect.top + rect.height / 2
      }, rect.left + rect.width / 2, rect.top + rect.height / 2);
    }, () => {
      const o = (state.objects || []).find(x => x.id === objId);
      if (!o) return;
      if (objKey === 'w') o.lockW = false;
      else if (objKey === 'd') o.lockD = false;
      else if (objKey === 'left' || objKey === 'right') o.lockX = false;
      else if (objKey === 'top' || objKey === 'bottom') o.lockY = false;
      saveState();
    });
  });
}

function positionDisplayPillNextToRoom() {
  const pill = $('roomPillBtn');
  const btn = $('displayMenuBtn');
  const pop = $('displayPopover');
  if (!pill || !btn) return;
  const vw = window.innerWidth || 884;
  if (vw <= 520) {
    btn.style.left = '';
    if (pop) pop.style.left = '';
    return;
  }
  const r = pill.getBoundingClientRect();
  if (r.width > 0) {
    btn.style.left = `${Math.round(r.right + 8)}px`;
    if (pop) pop.style.left = `${Math.round(r.right + 8)}px`;
  }
}

function syncDisplayPopoverUi() {
  const map = {
    sym: state.showPlanSymbols !== false,
    diag: state.showDiagGuide === true,
    detail: state.showDetailDims !== false,
    wall: state.showWallDims !== false,
    axes: state.showRgbAxes !== false
  };
  document.querySelectorAll('[data-disp-key]').forEach(b => {
    const k = b.getAttribute('data-disp-key');
    const on = Boolean(map[k]);
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  if (typeof window !== 'undefined' && window.HasinScene && window.HasinScene.engine) {
    window.HasinScene.engine.showAxes = state.showRgbAxes !== false;
  }
  positionDisplayPillNextToRoom();
}

function bindCadInlineAndDisplayEvents() {
  const inp = getCadInputEl();
  const okBtn = $('cadInlineOkBtn');
  ensureCadHintEl();
  if (okBtn) okBtn.addEventListener('click', () => commitCadInlineValue(inp ? inp.value : '', false));
  if (inp) {
    // 2nd tap inside open readonly input arms manual keyboard input!
    inp.addEventListener('pointerup', (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      if (inp.readOnly) unlockCadInlineManualInput();
    });
    inp.addEventListener('click', (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      if (inp.readOnly) unlockCadInlineManualInput();
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commitCadInlineValue(inp.value, false); }
      else if (e.key === 'Escape') closeCadInlineInput();
    });
  }
  document.addEventListener('pointerdown', (e) => {
    const el = getCadInlineEl();
    if (el && el.classList.contains('open') && !el.contains(e.target) && !e.target.closest('[data-dim-key],[data-label-wall],[data-cad-target],.v3d-dim-badge')) {
      closeCadInlineInput();
    }
    const pop = $('displayPopover');
    const btn = $('displayMenuBtn');
    if (pop && pop.classList.contains('open') && !pop.contains(e.target) && btn && !btn.contains(e.target)) {
      pop.classList.remove('open');
      btn.classList.remove('open');
    }
  });
  const dBtn = $('displayMenuBtn');
  const dPop = $('displayPopover');
  if (dBtn && dPop) {
    dBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      positionDisplayPillNextToRoom();
      const open = dPop.classList.toggle('open');
      dBtn.classList.toggle('open', open);
    });
  }
  document.querySelectorAll('[data-disp-key]').forEach(b => {
    b.addEventListener('click', () => {
      const k = b.getAttribute('data-disp-key');
      if (k === 'sym') state.showPlanSymbols = state.showPlanSymbols === false;
      else if (k === 'diag') state.showDiagGuide = !state.showDiagGuide;
      else if (k === 'detail') state.showDetailDims = state.showDetailDims === false;
      else if (k === 'wall') state.showWallDims = state.showWallDims === false;
      else if (k === 'axes') state.showRgbAxes = state.showRgbAxes === false;
      saveState();
      syncDisplayPopoverUi();
      renderAll();
    });
  });
  window.addEventListener('resize', positionDisplayPillNextToRoom);
}
