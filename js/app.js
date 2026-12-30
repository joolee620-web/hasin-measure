// HASIN Measure v1.0.0 — App Bootstrap, Events, Gestures & SW Update
// ============================================================
// Canvas Pan / Pinch-Zoom / Double-Tap Fit
// ============================================================
function bindCanvasGestures() {
  const stage = $('canvasStage');

  stage.addEventListener('pointerdown', (e) => {
    if (stage.setPointerCapture) {
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      dragMoved = false;
      dragStartPt = { x: e.clientX, y: e.clientY };
      dragDirPreview = null;
      const now = Date.now();
      if (now - lastTapTime < 280) {
        fitCamera(computeGeometry());
        renderFloorSvg(computeGeometry());
        showToast('화면 맞춤');
      }
      lastTapTime = now;
    } else if (pointers.size === 2) {
      dragDirPreview = null;
      dragStartPt = null;
      const pts = Array.from(pointers.values());
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      lastPinchMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    }
  });

  stage.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    const cur = { x: e.clientX, y: e.clientY };

    if (pointers.size === 1) {
      const geo = computeGeometry();
      if (isContinuousOpen(geo) && dragStartPt) {
        if (state.extraWallMode && !state.extraWallStartPt) {
          state.extraWallStartPt = snapExtraWallStartPoint(dragStartPt.x, dragStartPt.y, geo);
        }
        const totalDx = cur.x - dragStartPt.x;
        const totalDy = cur.y - dragStartPt.y;
        const dist = Math.hypot(totalDx, totalDy);
        // Hysteresis threshold (~24px) so taps don't accidentally pick a direction
        if (dist >= 24) {
          dragMoved = true;
          const deg = snap8WayDeg(totalDx, totalDy);
          const orthoMap = { 0: 'R', 90: 'D', 180: 'L', 270: 'U' };
          dragDirPreview = { dir: orthoMap[deg] || 'A', deg, distPx: dist };
          renderFloorSvg(geo);
        }
      } else {
        const dx = cur.x - prev.x;
        const dy = cur.y - prev.y;
        if (Math.hypot(dx, dy) > 2) {
          dragMoved = true;
          cam.userMoved = true;
          cam.tx += dx;
          cam.ty += dy;
          renderFloorSvg(geo);
        }
      }
    } else if (pointers.size === 2) {
      pointers.set(e.pointerId, cur);
      const pts = Array.from(pointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      if (lastPinchDist > 10 && dist > 10 && lastPinchMid) {
        dragMoved = true;
        cam.userMoved = true;
        const factor = dist / lastPinchDist;
        const newScale = Math.max(0.012, Math.min(0.85, cam.scale * factor));
        cam.tx = mid.x - (lastPinchMid.x - cam.tx) * (newScale / cam.scale);
        cam.ty = mid.y - (lastPinchMid.y - cam.ty) * (newScale / cam.scale);
        cam.scale = newScale;
        renderFloorSvg(computeGeometry());
      }
      lastPinchDist = dist;
      lastPinchMid = mid;
      return;
    }
    pointers.set(e.pointerId, cur);
  });

  const cancelGesture = (e) => {
    if (e && e.pointerId !== undefined) {
      pointers.delete(e.pointerId);
      if (stage.releasePointerCapture) {
        try { stage.releasePointerCapture(e.pointerId); } catch (_) {}
      }
    } else {
      pointers.clear();
    }
    if (pointers.size === 0) {
      dragStartPt = null;
      dragDirPreview = null;
      dragMoved = false;
    }
    if (pointers.size < 2) {
      lastPinchDist = 0;
      lastPinchMid = null;
    }
    renderFloorSvg(computeGeometry());
  };

  const endPtr = (e) => {
    if (e && e.pointerId !== undefined && stage.releasePointerCapture) {
      try { stage.releasePointerCapture(e.pointerId); } catch (_) {}
    }
    pointers.delete(e.pointerId);
    if (pointers.size === 0 && dragDirPreview) {
      const committedDir = dragDirPreview.dir;
      const committedDeg = dragDirPreview.deg;
      dragDirPreview = null;
      dragStartPt = null;
      dragMoved = false;
      lastDirDragEndAt = Date.now();
      state.nextDir = committedDir;
      state.nextAngleDeg = committedDeg;
      playDirTick();
      saveState();
      renderAll();
      openSheet('measureSheetBackdrop');
      showToast(`다음 방향: ${angleToSymbol(committedDeg)} ${committedDeg}°`);
    } else if (pointers.size === 0) {
      dragStartPt = null;
      dragDirPreview = null;
    }
    if (pointers.size < 2) {
      lastPinchDist = 0;
      lastPinchMid = null;
    }
  };
  stage.addEventListener('pointerup', endPtr);
  stage.addEventListener('pointercancel', cancelGesture);
  stage.addEventListener('lostpointercapture', cancelGesture);
  window.addEventListener('blur', () => resetGestureState());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetGestureState();
  });

  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const newScale = Math.max(0.012, Math.min(0.85, cam.scale * factor));
    cam.tx = e.clientX - (e.clientX - cam.tx) * (newScale / cam.scale);
    cam.ty = e.clientY - (e.clientY - cam.ty) * (newScale / cam.scale);
    cam.scale = newScale;
    cam.userMoved = true;
    renderFloorSvg(computeGeometry());
  }, { passive: false });

  let lastVw = window.innerWidth || 884;
  let lastVh = window.innerHeight || 1104;
  const handleViewportChange = () => {
    const nw = window.innerWidth || 884;
    const nh = window.innerHeight || 1104;
    const majorChange = Math.abs(nw - lastVw) > 120 || Math.abs(nh - lastVh) > 120;
    lastVw = nw;
    lastVh = nh;
    if (!cam.userMoved || majorChange) {
      fitCamera(computeGeometry());
    }
    renderFloorSvg(computeGeometry());
  };
  window.addEventListener('resize', handleViewportChange);
  window.addEventListener('orientationchange', () => setTimeout(handleViewportChange, 120));
}

// ============================================================
// Events
// ============================================================
function bindEvents() {
  // Floating pill triggers
  $('roomPillBtn').addEventListener('click', () => {
    if ($('roomSheetBackdrop').classList.contains('open')) closeAllSheets();
    else openSheet('roomSheetBackdrop');
  });
  $('roomSheetClose').addEventListener('click', closeAllSheets);
  $('roomSheetBackdrop').addEventListener('click', (e) => {
    if (e.target === $('roomSheetBackdrop')) closeAllSheets();
  });

  $('devicePillBtn').addEventListener('click', () => {
    if ($('deviceSheetBackdrop').classList.contains('open')) closeAllSheets();
    else openSheet('deviceSheetBackdrop');
  });
  $('deviceSheetClose').addEventListener('click', closeAllSheets);
  $('deviceSheetBackdrop').addEventListener('click', (e) => {
    if (e.target === $('deviceSheetBackdrop')) closeAllSheets();
  });

  $('dockOpenBtn').addEventListener('click', () => openSheet('measureSheetBackdrop'));
  $('measureSheetClose').addEventListener('click', closeAllSheets);
  $('measureSheetBackdrop').addEventListener('click', (e) => {
    if (e.target === $('measureSheetBackdrop')) closeAllSheets();
  });

  $('elevCloseBtn').addEventListener('click', closeAllSheets);
  $('elevBackdrop').addEventListener('click', (e) => {
    if (e.target === $('elevBackdrop')) closeAllSheets();
  });

  $('jsonModalClose').addEventListener('click', closeAllSheets);
  $('jsonModal').addEventListener('click', (e) => {
    if (e.target === $('jsonModal')) closeAllSheets();
  });


  bindSheetSwipeDown('elevHandleZone', 'elevSheet', closeAllSheets);

  // Quick dock buttons
  $('dockUndoBtn').addEventListener('click', () => {
    if (state.solveUndoSnapshot) {
      try {
        state.segments = JSON.parse(state.solveUndoSnapshot);
        state.solveUndoSnapshot = null;
        saveState();
        renderAll();
        showToast('도면 보정 되돌리기 완료');
        return;
      } catch (_) {
        state.solveUndoSnapshot = null;
      }
    }
    if (state.segments.length === 0) return;
    const popped = state.segments.pop();
    state.forceOpen = false;
    state.nextDir = DIRS[popped.direction] && popped.direction !== 'C' ? popped.direction : 'R';
    state.selectedWallId = state.segments[state.segments.length - 1] ? state.segments[state.segments.length - 1].id : null;
    state.editingElevId = null;
    if (!cam.userMoved) fitCamera(computeGeometry());
    saveState();
    renderAll();
    showToast(`${popped.id} 실행 취소`);
  });
  $('dockClosePolyBtn').addEventListener('click', closeContinuousPolygon);

  // Room & mode controls
  $('roomNameInput').addEventListener('input', (e) => {
    state.roomName = e.target.value;
    saveState();
    renderAll();
  });
  $('globalHInput').addEventListener('change', () => {
    state.ceilingHeightMm = clampInt($('globalHInput').value, 500, 20000, state.ceilingHeightMm);
    saveState();
    renderAll();
  });
  $('canvasStage').addEventListener('click', () => {
    if (state.diagPendingVertexIdx !== null && !dragMoved) {
      state.diagPendingVertexIdx = null;
      renderFloorSvg(computeGeometry());
    }
  });

  $('modeRectBtn').addEventListener('click', () => {
    if (state.mode === 'rect') return;
    state.mode = 'rect';
    rebuildRectSegments(true);
    fitCamera(computeGeometry());
    saveState();
    renderAll();
  });
  $('modeContBtn').addEventListener('click', () => {
    state.mode = 'continuous';
    state.segments = [];
    state.extraWalls = [];
    state.extraWallMode = false;
    state.extraWallStartPt = null;
    state.columns = [];
    state.forceOpen = false;
    state.nextDir = 'R';
    state.selectedWallId = null;
    state.editingElevId = null;
    resetGestureState();
    fitCamera(computeGeometry());
    saveState();
    closeAllSheets();
    renderAll();
    showToast('빈 캔버스 시작 — 손가락으로 방향 선택');
  });

  $('presetLivingBtn').addEventListener('click', loadPresetLiving);
  $('presetLShapeBtn').addEventListener('click', loadPresetLShape);
  $('presetHeptBtn').addEventListener('click', loadPresetHeptagon);

  const toggleDiagGuide = () => {
    state.showDiagGuide = !state.showDiagGuide;
    saveState();
    renderAll();
    showToast(state.showDiagGuide ? '대각선 가이드 ON' : '대각선 가이드 OFF');
  };
  $('diagGuideToggleBtn').addEventListener('click', toggleDiagGuide);
  $('diagQuickPill').addEventListener('click', toggleDiagGuide);

  $('diagModalClose').addEventListener('click', closeAllSheets);
  $('diagModal').addEventListener('click', (e) => {
    if (e.target === $('diagModal')) closeAllSheets();
  });
  $('diagActualInput').addEventListener('input', () => {
    const geo = computeGeometry();
    const dg = getAllActiveDiagonals(geo).find(d => d.id === state.activeDiagId);
    if (dg) updateDiagDiffPill(dg.lengthMm);
  });
  $('diagClearBtn').addEventListener('click', () => {
    if (state.activeDiagId) {
      if (state.activeDiagIsCustom) {
        state.customDiags = state.customDiags.filter(cd => cd.id !== state.activeDiagId);
      } else {
        delete state.diagChecks[state.activeDiagId];
      }
    }
    $('diagActualInput').value = '';
    saveState();
    renderAll();
    closeAllSheets();
    showToast(state.activeDiagIsCustom ? '사용자 대각선 삭제됨' : '대각선 실측값 삭제');
  });
  $('diagSaveBtn').addEventListener('click', () => {
    const val = Math.round(Number($('diagActualInput').value));
    if (!Number.isFinite(val) || val <= 0) {
      showToast('실측값(mm)을 입력하세요.');
      return;
    }
    if (state.activeDiagId) {
      if (state.activeDiagIsCustom) {
        const cd = state.customDiags.find(d => d.id === state.activeDiagId);
        if (cd) cd.actualMm = val;
      } else {
        state.diagChecks[state.activeDiagId] = val;
      }
    }
    playBeep();
    saveState();
    renderAll();
    closeAllSheets();
    showToast(`${state.activeDiagId} 실측 저장 (${fmtNum(val)}mm)`);
  });
  $('diagAutoFixBtn').addEventListener('click', () => {
    const val = Math.round(Number($('diagActualInput').value));
    if (!Number.isFinite(val) || val <= 0) {
      showToast('실측값(mm)을 입력하세요.');
      return;
    }
    const geo = computeGeometry();
    const allDiags = getAllActiveDiagonals(geo);
    const targetDg = allDiags.find(d => d.id === state.activeDiagId);
    if (!targetDg) return;

    // Build active constraints (edited diagonal gets highest priority stiffness)
    const constraints = [];
    allDiags.forEach(d => {
      if (d.id === targetDg.id) {
        constraints.push({ fromIdx: d.fromIdx, toIdx: d.toIdx, targetMm: val, stiffness: 0.98 });
      } else {
        const rec = d.isCustom ? Number(d.actualMm) : Number(state.diagChecks[d.id]);
        if (Number.isFinite(rec) && rec > 0) {
          constraints.push({ fromIdx: d.fromIdx, toIdx: d.toIdx, targetMm: rec, stiffness: 0.72 });
        }
      }
    });

    const res = solvePolygonWithDiagonals(geo, constraints);
    if (!res.ok) {
      showToast(res.reason);
      return;
    }

    // Save 1-tap undo snapshot before mutating segments
    state.solveUndoSnapshot = JSON.stringify(state.segments);
    if (targetDg.isCustom) {
      const cd = state.customDiags.find(d => d.id === targetDg.id);
      if (cd) cd.actualMm = val;
    } else {
      state.diagChecks[targetDg.id] = val;
    }
    applySolvedPolygon(res.pts);
    playBeep();
    saveState();
    renderAll();
    closeAllSheets();
    showToast(`자동 보정 완료 (벽 오차 ${res.maxWallErr.toFixed(1)}mm)`);
  });

  // Device & Export menu
  $('bleConnectBtn').addEventListener('click', connectBoschBle);
  $('soundToggleBtn').addEventListener('click', () => {
    state.soundEnabled = !state.soundEnabled;
    if (state.soundEnabled) playBeep();
    saveState();
    renderAll();
  });
  const getFsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  const syncFullscreenUi = () => {
    const active = Boolean(getFsEl());
    document.body.classList.toggle('is-fullscreen', active);
    $('fullscreenToggleBtn').classList.toggle('active-cyan', active);
    $('fullscreenLabel').textContent = active ? '전체화면 나가기' : '전체화면 켜기';
    const badge = $('fullscreenBadge');
    badge.textContent = active ? 'ON' : 'OFF';
    badge.className = 'menu-badge' + (active ? ' cyan' : '');
  };
  document.addEventListener('fullscreenchange', syncFullscreenUi);
  document.addEventListener('webkitfullscreenchange', syncFullscreenUi);
  $('fullscreenToggleBtn').addEventListener('click', async () => {
    const el = document.documentElement;
    try {
      if (getFsEl()) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
      } else {
        if (el.requestFullscreen) {
          try {
            await el.requestFullscreen({ navigationUI: 'hide' });
          } catch (_) {
            await el.requestFullscreen();
          }
        } else if (el.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen();
        } else {
          showToast('이 환경에서는 전체화면을 지원하지 않습니다.');
          return;
        }
      }
      syncFullscreenUi();
    } catch (err) {
      showToast('전체화면 전환이 차단되었습니다.');
    }
  });
  syncFullscreenUi();

  $('fitViewBtn').addEventListener('click', () => {
    fitCamera(computeGeometry());
    renderFloorSvg(computeGeometry());
    closeAllSheets();
    showToast('화면 맞춤');
  });
  $('openJsonBtn').addEventListener('click', openJsonModal);
  $('exportPngBtn').addEventListener('click', () => {
    closeAllSheets();
    exportPngSheet();
  });
  $('hexLogToggleBtn').addEventListener('click', () => {
    const shown = $('hexLogBox').classList.toggle('show');
    $('hexBadge').textContent = shown ? '숨기기' : '보기';
    renderHexLog();
  });
  $('hexLogClearBtn').addEventListener('click', () => {
    hexLogs = [];
    renderHexLog();
  });
  $('clearAllBtn').addEventListener('click', resetAllToBlank);

  // Measure drawer inputs
  $('rectCollapseBtn').addEventListener('click', closeAllSheets);
  $('rectApplyBtn').addEventListener('click', () => {
    updateRect();
    showToast('사각형 치수 적용');
  });
  document.querySelectorAll('[data-rect-box]').forEach(box => {
    box.addEventListener('click', () => {
      state.rectTarget = box.dataset.rectBox;
      saveState();
      renderAll();
    });
  });
  const updateRect = () => {
    state.rect.W = clampInt($('rectW').value, 100, 150000, state.rect.W);
    state.rect.D = clampInt($('rectD').value, 100, 150000, state.rect.D);
    state.ceilingHeightMm = clampInt($('rectH').value, 500, 20000, state.ceilingHeightMm);
    rebuildRectSegments(true);
    if (!cam.userMoved) fitCamera(computeGeometry());
    saveState();
    renderAll();
  };
  ['rectW', 'rectD', 'rectH'].forEach(id => $(id).addEventListener('change', updateRect));

  document.querySelectorAll('[data-sim-mm]').forEach(chip => {
    chip.addEventListener('click', () => {
      $('measureMmInput').value = chip.dataset.simMm;
      applyIncomingMeasurement(Number(chip.dataset.simMm), '테스트');
      $('deviceSheetBackdrop').classList.remove('open');
    });
  });
  $('measureSubmitBtn').addEventListener('click', () => {
    const val = Number($('measureMmInput').value);
    if (!Number.isFinite(val) || val <= 0) {
      showToast('길이(mm)를 입력하세요.');
      return;
    }
    applyIncomingMeasurement(val, '입력');
    $('measureMmInput').value = '';
  });
  $('measureMmInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') applyIncomingMeasurement(Number($('measureMmInput').value), '측정');
  });
  $('contCloseBtn').addEventListener('click', () => {
    const geo = computeGeometry();
    if (isEffectivelyClosed(geo)) reopenContinuousPolygon();
    else closeContinuousPolygon();
  });
  $('contUndoBtn').addEventListener('click', () => $('dockUndoBtn').click());
  $('contClearBtn').addEventListener('click', () => $('clearAllBtn').click());

  // Elevation sheet events
  $('elevWallLenApply').addEventListener('click', () => {
    const wall = getSelectedWall();
    if (!wall) return;
    const newLen = clampInt($('elevWallLenInput').value, 100, 150000, wall.lengthMm);
    wall.lengthMm = newLen;
    if (state.mode === 'rect') {
      if (wall.id === 'W1' || wall.id === 'W3') state.rect.W = newLen;
      if (wall.id === 'W2' || wall.id === 'W4') state.rect.D = newLen;
      rebuildRectSegments(true);
    }
    playBeep();
    if (!cam.userMoved) fitCamera(computeGeometry());
    saveState();
    renderAll();
    showToast(`${wall.id} 길이 ${fmtNum(newLen)}mm 수정`);
  });
  document.querySelectorAll('[data-elev-type]').forEach(btn => {
    btn.addEventListener('click', () => applyElevTypeDefaults(btn.dataset.elevType));
  });
  ['elX', 'elY', 'elW', 'elH'].forEach(id => {
    $(id).addEventListener('input', () => {
      const wall = getSelectedWall();
      if (wall) checkElevBounds(wall.lengthMm, state.ceilingHeightMm);
    });
  });
  $('elSaveBtn').addEventListener('click', saveElevItem);
  $('elCancelEditBtn').addEventListener('click', () => {
    state.editingElevId = null;
    $('elLabel').value = '';
    renderElevationSheet(computeGeometry());
  });

  // Extra Wall Mode & Freestanding Column Helpers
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
  if ($('vmPlanBtn')) $('vmPlanBtn').addEventListener('click', () => setViewMode('plan'));
  if ($('vmElevBtn')) $('vmElevBtn').addEventListener('click', () => setViewMode('elev'));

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

// ============================================================
// Init
// ============================================================
function init() {
  if (!loadState()) {
    rebuildRectSegments(false);
  }
  if (!navigator.bluetooth) {
    setBleState('unsupported', '미지원');
    $('bleHintBar').classList.add('show');
  }
  fitCamera(computeGeometry());
  bindCanvasGestures();
  bindEvents();
  renderAll();
  renderHexLog();
}

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'activated' && navigator.serviceWorker.controller) {
            showToast('새 버전이 적용되었습니다');
          }
        });
      });
    }).catch(() => {});
  });
}

init();
