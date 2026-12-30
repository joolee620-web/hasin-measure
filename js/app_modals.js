// HASIN Measure v1.0.2 — Column Bar, Wall Length & Extra Wall Events
function bindModalAndColumnEvents() {
  const addColumnAtSafeCenter = () => {
    const geo = computeGeometry();
    const safe = findSafeLabelPoint(geo);
    const wMm = 400, dMm = 400;
    const xMm = Math.round(safe.xMm - geo.bounds.minX - wMm / 2);
    const yMm = Math.round(safe.yMm - geo.bounds.minY - dMm / 2);
    const id = 'K' + (state.colSeq++);
    state.columns.push({ id, xMm, yMm, wMm, dMm });
    playBeep();
    saveState();
    renderAll();
    openColModal(id);
    showToast(`기둥 ${id} 추가됨 (400×400)`);
  };

  window.openColModal = function (colId) {
    const col = state.columns.find(c => c.id === colId);
    if (!col) return;
    const geo = computeGeometry();
    const walls = geo.walls || [];
    state.activeColId = colId;
    if ($('colBarTitle')) $('colBarTitle').textContent = `${col.id}`;
    $('colWInput').value = String(col.wMm);
    $('colDInput').value = String(col.dMm);
    const selA = $('colRefWallA');
    const selB = $('colRefWallB');
    const opts = walls.map(w => `<option value="${w.id}">${w.id} (${fmtNum(w.lengthMm)})</option>`).join('');
    if (selA) selA.innerHTML = opts;
    if (selB) selB.innerHTML = opts;
    const defA = col.refWallA && walls.some(w => w.id === col.refWallA) ? col.refWallA : (walls[0] ? walls[0].id : '');
    const defB = col.refWallB && walls.some(w => w.id === col.refWallB) ? col.refWallB : (walls[1] ? walls[1].id : defA);
    col.refWallA = defA;
    col.refWallB = defB;
    if (!Number.isFinite(col.distA)) col.distA = Math.max(0, Math.round(col.xMm || 300));
    if (!Number.isFinite(col.distB)) col.distB = Math.max(0, Math.round(col.yMm || 300));
    if (selA) selA.value = defA;
    if (selB) selB.value = defB;
    $('colDistA').value = String(col.distA);
    $('colDistB').value = String(col.distB);
    const solved = solveColumnFromRefWalls(geo, col);
    if ($('colRefHint')) $('colRefHint').style.display = solved.parallelFallback ? 'block' : 'none';
    closeAllSheets();
    if ($('colBottomBar')) $('colBottomBar').classList.add('open');
    if ($('bottomDock')) $('bottomDock').classList.add('hidden');
    syncColBarChips(col);
    renderFloorSvg(geo);
  };

  // 평면 | 입면 mode toggle
  const setViewMode = (mode) => {
    state.viewMode = mode;
    saveState();
    renderAll();
  };
  if ($('vmPlanBtn')) $('vmPlanBtn').addEventListener('click', () => {
    if (typeof close3DViewer === 'function' && state.viewMode === '3d') { close3DViewer('plan'); return; }
    setViewMode('plan');
  });
  if ($('vmElevBtn')) $('vmElevBtn').addEventListener('click', () => {
    if (typeof close3DViewer === 'function' && state.viewMode === '3d') close3DViewer('elev');
    setViewMode('elev');
  });
  if ($('vm3dBtn')) $('vm3dBtn').addEventListener('click', () => {
    if (typeof open3DViewer === 'function') open3DViewer();
  });

  // Wall length edit popover events
  if ($('wallLenClose')) $('wallLenClose').addEventListener('click', closeAllSheets);
  if ($('wallLenModal')) $('wallLenModal').addEventListener('click', (e) => {
    if (e.target === $('wallLenModal')) closeAllSheets();
  });
  if ($('wallLenApplyBtn')) $('wallLenApplyBtn').addEventListener('click', () => {
    const val = parseInt($('wallLenInput').value, 10);
    if (state.editingLenWallId && Number.isFinite(val) && val > 0) {
      applyWallLengthEdit(state.editingLenWallId, val);
      closeAllSheets();
    }
  });
  if ($('wallLenInput')) $('wallLenInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('wallLenApplyBtn').click();
  });
  if ($('wallLenElevBtn')) $('wallLenElevBtn').addEventListener('click', () => {
    if (state.editingLenWallId) openElevationForWall(state.editingLenWallId);
  });
  if ($('wallLenDeleteBtn')) $('wallLenDeleteBtn').addEventListener('click', () => {
    const id = state.editingLenWallId;
    if (!id) return;
    const isExtra = (state.extraWalls || []).some(w => w.id === id);
    if (isExtra) {
      state.extraWalls = state.extraWalls.filter(w => w.id !== id);
    } else {
      const idx = state.segments.findIndex(s => s.id === id);
      if (idx >= 0) {
        state.solveUndoSnapshot = JSON.stringify(state.segments);
        const removed = state.segments[idx];
        state.segments.splice(idx, 1);
        // Re-index remaining W1..Wn cleanly
        state.segments.forEach((s, i) => { s.id = 'W' + (i + 1); });
        if (removed && removed.autoClosed) {
          state.forceOpen = true;
        }
        if (state.segments.length < 3) {
          state.segments.forEach(s => { if (s.autoClosed) delete s.autoClosed; });
          state.forceOpen = false;
        }
      }
    }
    state.editingLenWallId = null;
    state.selectedWallId = null;
    saveState();
    closeAllSheets();
    renderAll();
    showToast(`${id} 삭제됨`);
  });

  if ($('extraWallCancelBtn')) {
    $('extraWallCancelBtn').addEventListener('click', () => {
      state.extraWallMode = false;
      state.extraWallStartPt = null;
      dragDirPreview = null;
      resetGestureState();
      saveState();
      renderAll();
      showToast('추가 벽 취소');
    });
  }

  // Single-tap on canvas sets/cancels snapped start point in 추가 벽 mode
  const floorSvgEl = $('floorSvg');
  if (floorSvgEl) floorSvgEl.addEventListener('click', (e) => {
    if (!state.extraWallMode || dragMoved || (Date.now() - lastDirDragEndAt < 220)) return;
    const geo = computeGeometry();
    const snapped = snapExtraWallStartPoint(e.clientX, e.clientY, geo);
    if (state.extraWallStartPt) {
      const psx = state.extraWallStartPt.xMm * cam.scale + cam.tx;
      const psy = state.extraWallStartPt.yMm * cam.scale + cam.ty;
      if (Math.hypot(e.clientX - psx, e.clientY - psy) < 24) {
        state.extraWallStartPt = null;
        saveState();
        renderAll();
        showToast('시작점 취소');
        return;
      }
    }
    state.extraWallStartPt = { xMm: snapped.xMm, yMm: snapped.yMm };
    saveState();
    renderAll();
    showToast(snapped.kind === 'vertex' ? '꼭짓점에 스냅됨' : (snapped.kind === 'wall' ? '벽에 스냅됨' : '시작점 지정됨'));
  });

  $('extraWallToggleBtn').addEventListener('click', () => {
    state.extraWallMode = !state.extraWallMode;
    state.extraWallStartPt = null;
    resetGestureState();
    saveState();
    renderAll();
    showToast(state.extraWallMode ? '추가 벽 모드 — 원하는 위치에서 드래그' : '추가 벽 모드 종료');
  });

  $('addColumnBtn').addEventListener('click', addColumnAtSafeCenter);
  $('rectAddColumnBtn').addEventListener('click', addColumnAtSafeCenter);

  $('colModalClose').addEventListener('click', closeAllSheets);
  if ($('colPickABtn')) $('colPickABtn').addEventListener('click', () => {
    const col = (state.columns || []).find(c => c.id === state.activeColId);
    state.colPickTarget = (state.colPickTarget === 'A') ? null : 'A';
    syncColBarChips(col);
    if (state.colPickTarget === 'A') showToast('캔버스에서 기준 벽 1을 탭하세요');
  });
  if ($('colPickBBtn')) $('colPickBBtn').addEventListener('click', () => {
    const col = (state.columns || []).find(c => c.id === state.activeColId);
    state.colPickTarget = (state.colPickTarget === 'B') ? null : 'B';
    syncColBarChips(col);
    if (state.colPickTarget === 'B') showToast('캔버스에서 기준 벽 2를 탭하세요');
  });
  ['colWInput','colDInput','colDistA','colDistB'].forEach(id => {
    const el = $(id);
    if (el) el.addEventListener('input', () => {
      const col = (state.columns || []).find(c => c.id === state.activeColId);
      if (!col) return;
      col.wMm = clampInt($('colWInput').value, 50, 10000, col.wMm);
      col.dMm = clampInt($('colDInput').value, 50, 10000, col.dMm);
      col.distA = clampInt($('colDistA').value, 0, 100000, col.distA || 0);
      col.distB = clampInt($('colDistB').value, 0, 100000, col.distB || 0);
      const geoCol = computeGeometry();
      const solvedCol = solveColumnFromRefWalls(geoCol, col);
      if (!solvedCol.parallelFallback) {
        col.xMm = Math.round(solvedCol.xMm - (geoCol.bounds.minX || 0));
        col.yMm = Math.round(solvedCol.yMm - (geoCol.bounds.minY || 0));
      }
      if ($('colRefHint')) $('colRefHint').style.display = solvedCol.parallelFallback ? 'inline' : 'none';
      renderFloorSvg(geoCol);
    });
  });
  if ($('tolMinBtn')) $('tolMinBtn').addEventListener('click', () => {
    state.toleranceMode = 'min';
    saveState();
    renderAll();
    showToast('가구·목공 모드 (1mm 정밀)');
  });
  if ($('tolPlanBtn')) $('tolPlanBtn').addEventListener('click', () => {
    state.toleranceMode = 'plan';
    saveState();
    renderAll();
    showToast('평면·견적 모드 (5mm 반올림 + 직각 스냅)');
  });
  $('colApplyBtn').addEventListener('click', () => {
    const col = state.columns.find(c => c.id === state.activeColId);
    if (!col) return;
    col.wMm = clampInt($('colWInput').value, 50, 10000, col.wMm);
    col.dMm = clampInt($('colDInput').value, 50, 10000, col.dMm);
    col.refWallA = $('colRefWallA') ? $('colRefWallA').value : col.refWallA;
    col.refWallB = $('colRefWallB') ? $('colRefWallB').value : col.refWallB;
    col.distA = clampInt($('colDistA').value, 0, 100000, col.distA || 0);
    col.distB = clampInt($('colDistB').value, 0, 100000, col.distB || 0);
    const geoCol = computeGeometry();
    const solvedCol = solveColumnFromRefWalls(geoCol, col);
    if (!solvedCol.parallelFallback) {
      col.xMm = Math.round(solvedCol.xMm - (geoCol.bounds.minX || 0));
      col.yMm = Math.round(solvedCol.yMm - (geoCol.bounds.minY || 0));
    }
    playBeep();
    saveState();
    closeAllSheets();
    renderAll();
    showToast(`${col.id} 기둥 수정됨`);
  });
  ['colRefWallA', 'colRefWallB'].forEach(selId => {
    const el = $(selId);
    if (el) el.addEventListener('change', () => {
      const col = state.columns.find(c => c.id === state.activeColId);
      if (!col) return;
      col.refWallA = $('colRefWallA').value;
      col.refWallB = $('colRefWallB').value;
      col.distA = clampInt($('colDistA').value, 0, 100000, col.distA || 0);
      col.distB = clampInt($('colDistB').value, 0, 100000, col.distB || 0);
      const geoCol = computeGeometry();
      const solvedCol = solveColumnFromRefWalls(geoCol, col);
      if ($('colRefHint')) $('colRefHint').style.display = solvedCol.parallelFallback ? 'block' : 'none';
      renderFloorSvg(geoCol);
    });
  });

  $('colDeleteBtn').addEventListener('click', () => {
    if (state.activeColId) {
      state.columns = state.columns.filter(c => c.id !== state.activeColId);
      state.activeColId = null;
    }
    saveState();
    closeAllSheets();
    renderAll();
    showToast('기둥 삭제됨');
  });

          // JSON modal buttons
  $('jsonCopyBtn').addEventListener('click', copyJsonText);
  $('jsonDownloadBtn').addEventListener('click', downloadJsonFile);
}
