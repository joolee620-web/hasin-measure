// HASIN Measure v1.0.2 — App Bootstrap & Core Events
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
  if ($('elevBleDot')) $('elevBleDot').addEventListener('click', () => { if (typeof connectBoschBle === 'function') connectBoschBle(); });
  if ($('elevDimCloseBtn')) $('elevDimCloseBtn').addEventListener('click', closeElevDimPopover);
  if ($('elevDimLockBtn')) $('elevDimLockBtn').addEventListener('click', toggleActiveElevDimLock);
  if ($('elevDimApplyBtn')) {
    $('elevDimApplyBtn').addEventListener('click', () => {
      if (!state.activeElevDim) return;
      commitElevDimValue(state.activeElevDim.itemId, state.activeElevDim.dimKey, $('elevDimInput').value, true, true);
    });
  }
  if ($('elevDimInput')) {
    $('elevDimInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && state.activeElevDim) {
        commitElevDimValue(state.activeElevDim.itemId, state.activeElevDim.dimKey, $('elevDimInput').value, true, true);
      }
    });
  }
  if ($('elevOrigXBtn')) $('elevOrigXBtn').addEventListener('click', toggleElevOriginX);
  if ($('elevOrigYBtn')) $('elevOrigYBtn').addEventListener('click', toggleElevOriginY);
  if ($('elevEyeBtn')) $('elevEyeBtn').addEventListener('click', toggleElevPureCanvas);
  if ($('elevPureRestoreBtn')) $('elevPureRestoreBtn').addEventListener('click', toggleElevPureCanvas);
  if ($('elevDockPhotoBtn')) $('elevDockPhotoBtn').addEventListener('click', () => setElevDrawer('photo'));
  if ($('elevDockAddBtn')) $('elevDockAddBtn').addEventListener('click', () => setElevDrawer('add'));
  if ($('elevDockListBtn')) $('elevDockListBtn').addEventListener('click', () => setElevDrawer('list'));
  const symToggle = $('planSymToggleBtn');
  if (symToggle) {
    symToggle.addEventListener('click', () => {
      state.showPlanSymbols = state.showPlanSymbols === false;
      saveState();
      renderAll();
      showToast(state.showPlanSymbols ? '평면 기호 표시 ON' : '평면 기호 숨김 OFF');
    });
  }
  document.querySelectorAll('[data-door-hinge]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.selectedDoorHinge = btn.dataset.doorHinge === 'R' ? 'R' : 'L';
      renderElevationSheet(computeGeometry());
    });
  });
  document.querySelectorAll('[data-door-swing]').forEach(btn => {
    btn.addEventListener('click', () => {
      const sw = btn.dataset.doorSwing;
      state.selectedDoorSwing = (sw === 'out' || sw === 'slide') ? sw : 'in';
      renderElevationSheet(computeGeometry());
    });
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
  bindModalAndColumnEvents();
}

// ============================================================
// Init
// ============================================================
function init() {
  if (!loadState()) {
    rebuildRectSegments(false);
  }
  if (typeof initSitesStore === 'function') initSitesStore();
  if (typeof initPhotoStore === 'function') initPhotoStore();
  if (!navigator.bluetooth) {
    setBleState('unsupported', '미지원');
    $('bleHintBar').classList.add('show');
  }
  fitCamera(computeGeometry());
  bindCanvasGestures();
  bindEvents();
  if (typeof bindStorageEvents === 'function') bindStorageEvents();
  if (typeof bindPhotoStripEvents === 'function') bindPhotoStripEvents();
  if (typeof bind3DViewerEvents === 'function') bind3DViewerEvents();
  renderAll();
  if (typeof renderSiteRoomUi === 'function') renderSiteRoomUi();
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
