// HASIN Measure v1.0.0 — UI Sheets, Presets, Column Bottom Bar & Tolerance
// ============================================================
// Sheet Helpers
// ============================================================
function closeAllSheets() {
  $('roomSheetBackdrop').classList.remove('open');
  $('deviceSheetBackdrop').classList.remove('open');
  $('measureSheetBackdrop').classList.remove('open');
  $('elevBackdrop').classList.remove('open');
  $('jsonModal').classList.remove('open');
  $('diagModal').classList.remove('open');
  if ($('colModal')) $('colModal').classList.remove('open');
  if ($('wallLenModal')) $('wallLenModal').classList.remove('open');
  if ($('colBottomBar')) $('colBottomBar').classList.remove('open');
  state.colPickTarget = null;
  if ($('measureSheet')) $('measureSheet').style.transform = '';
  if ($('elevSheet')) $('elevSheet').style.transform = '';
  $('bottomDock').classList.remove('hidden');
  $('bottomDock').style.visibility = '';
  $('bottomDock').style.pointerEvents = '';
}

function openSheet(backdropId) {
  closeAllSheets();
  resetGestureState();
  $(backdropId).classList.add('open');
  if (backdropId === 'measureSheetBackdrop' || backdropId === 'elevBackdrop') {
    $('bottomDock').classList.add('hidden');
  }
}

// Drag down on handle to collapse bottom sheets
function bindSheetSwipeDown(handleId, sheetId, closeFn) {
  let startY = null;
  const handle = $(handleId);
  const sheet = $(sheetId);
  handle.addEventListener('pointerdown', (e) => {
    startY = e.clientY;
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener('pointermove', (e) => {
    if (startY === null) return;
    const dy = Math.max(0, e.clientY - startY);
    sheet.style.transform = `translateY(${dy}px)`;
  });
  const finish = (e) => {
    if (startY === null) return;
    const dy = e.clientY - startY;
    startY = null;
    sheet.style.transform = '';
    if (dy > 64) closeFn();
  };
  handle.addEventListener('pointerup', finish);
  handle.addEventListener('pointercancel', finish);
}

// ============================================================
// Presets
// ============================================================
function loadPresetLiving() {
  state.roomName = '거실';
  state.mode = 'rect';
  state.rect = { W: 4200, D: 3600 };
  state.ceilingHeightMm = 2400;
  state.segments = [
    {
      id: 'W1', direction: 'R', lengthMm: 4200,
      elevations: [
        { id: 'E1', type: 'window', label: '거실 창', xMm: 900, yMm: 900, wMm: 2400, hMm: 1200 },
        { id: 'E2', type: 'outlet', label: '콘센트', xMm: 3600, yMm: 300, wMm: 120, hMm: 120 }
      ]
    },
    {
      id: 'W2', direction: 'D', lengthMm: 3600,
      elevations: [
        { id: 'E3', type: 'cabinet', label: '붙박이장', xMm: 1200, yMm: 0, wMm: 2100, hMm: 2200 }
      ]
    },
    { id: 'W3', direction: 'L', lengthMm: 4200, elevations: [] },
    {
      id: 'W4', direction: 'U', lengthMm: 3600,
      elevations: [
        { id: 'E4', type: 'door', label: '방문', xMm: 400, yMm: 0, wMm: 900, hMm: 2100 }
      ]
    }
  ];
  state.elevSeq = 5;
  state.selectedWallId = 'W1';
  state.editingElevId = null;
  fitCamera(computeGeometry());
  saveState();
  closeAllSheets();
  renderAll();
  showToast('거실 샘플 4,200×3,600');
}

function loadPresetHeptagon() {
  state.roomName = '사선 7각형';
  state.mode = 'continuous';
  state.ceilingHeightMm = 2400;
  state.forceOpen = false;
  state.showDiagGuide = true;
  state.diagChecks = {};
  state.customDiags = [];
  state.diagPendingVertexIdx = null;
  state.customDiagSeq = 1;
  state.nextDir = 'R';
  state.nextAngleDeg = 0;

  const w1x = 3000, w1y = 0;
  const w2x = w1x + Math.cos(45 * Math.PI / 180) * 1000;
  const w2y = w1y + Math.sin(45 * Math.PI / 180) * 1000;
  const w3x = w2x, w3y = w2y + 2000;
  const w4x = w3x + Math.cos(207 * Math.PI / 180) * 2000;
  const w4y = w3y + Math.sin(207 * Math.PI / 180) * 2000;
  const w5x = w4x, w5y = w4y + 1000;
  const w6x = w5x - 1200, w6y = w5y;
  const w7dx = -w6x, w7dy = -w6y;
  const w7len = Math.round(Math.hypot(w7dx, w7dy));

  state.segments = [
    { id: 'W1', direction: 'R', angleDeg: 0, lengthMm: 3000, elevations: [] },
    { id: 'W2', direction: 'A', angleDeg: 45, lengthMm: 1000, elevations: [] },
    { id: 'W3', direction: 'D', angleDeg: 90, lengthMm: 2000, elevations: [] },
    { id: 'W4', direction: 'A', angleDeg: 207, lengthMm: 2000, elevations: [] },
    { id: 'W5', direction: 'D', angleDeg: 90, lengthMm: 1000, elevations: [] },
    { id: 'W6', direction: 'L', angleDeg: 180, lengthMm: 1200, elevations: [] },
    { id: 'W7', direction: 'C', customDx: w7dx, customDy: w7dy, lengthMm: w7len, elevations: [] }
  ];
  state.elevSeq = 1;
  state.selectedWallId = 'W1';
  state.editingElevId = null;
  fitCamera(computeGeometry());
  saveState();
  closeAllSheets();
  renderAll();
  showToast('사선 7각형 · 대각선 가이드 ON (D1~D4)');
}

function handleVertexTap(idx) {
  const geo = computeGeometry();
  const ring = getCleanRing(geo);
  const n = ring.length;
  if (n < 4) return;

  if (state.diagPendingVertexIdx === null) {
    state.diagPendingVertexIdx = idx;
    renderFloorSvg(geo);
    showToast(`V${idx} 선택 — 연결할 반대쪽 꼭짓점을 탭하세요`);
    return;
  }
  if (state.diagPendingVertexIdx === idx) {
    state.diagPendingVertexIdx = null;
    renderFloorSvg(geo);
    showToast('선택 취소');
    return;
  }
  const a = state.diagPendingVertexIdx;
  const b = idx;
  state.diagPendingVertexIdx = null;
  const isAdjacent = (b === (a + 1) % n) || (a === (b + 1) % n);
  if (isAdjacent) {
    renderFloorSvg(geo);
    showToast('인접한 벽은 대각선이 아닙니다.');
    return;
  }
  const existing = state.customDiags.find(cd =>
    (cd.fromIdx === a && cd.toIdx === b) || (cd.fromIdx === b && cd.toIdx === a)
  );
  if (existing) {
    openDiagModal(existing.id);
    return;
  }
  const newId = 'C' + (state.customDiagSeq++);
  state.customDiags.push({ id: newId, fromIdx: a, toIdx: b, actualMm: null });
  saveState();
  renderAll();
  openDiagModal(newId);
}

function openDiagModal(diagId) {
  const geo = computeGeometry();
  const dg = getAllActiveDiagonals(geo).find(d => d.id === diagId);
  if (!dg) return;
  state.activeDiagId = diagId;
  state.activeDiagIsCustom = Boolean(dg.isCustom);
  $('diagModalTitle').textContent = `${dg.id} 대각선 ${dg.isCustom ? '(사용자)' : '검증'}`;
  $('diagModalMeta').textContent = `V${dg.fromIdx} ↔ V${dg.toIdx} · 도면 계산값: ${fmtNum(dg.lengthMm)} mm`;
  const saved = dg.isCustom ? dg.actualMm : state.diagChecks[diagId];
  $('diagActualInput').value = saved ? String(saved) : '';
  $('diagClearBtn').textContent = dg.isCustom ? '선 삭제' : '값 삭제';
  updateDiagDiffPill(dg.lengthMm);
  openSheet('diagModal');
}

function updateDiagDiffPill(calcLenMm) {
  const val = Number($('diagActualInput').value);
  const pill = $('diagDiffPill');
  if (!Number.isFinite(val) || val <= 0) {
    pill.className = 'angle-result-pill';
    pill.style.borderColor = 'rgba(245,158,11,0.35)';
    pill.style.background = 'rgba(245,158,11,0.10)';
    pill.style.color = '#FCD34D';
    pill.innerHTML = '<span>실측 - 도면</span><span>—</span>';
    return;
  }
  const diff = Math.round(val - calcLenMm);
  const absDiff = Math.abs(diff);
  if (absDiff <= 5) {
    pill.style.borderColor = 'rgba(16,185,129,0.45)';
    pill.style.background = 'rgba(16,185,129,0.14)';
    pill.style.color = '#6EE7B7';
  } else if (absDiff <= 15) {
    pill.style.borderColor = 'rgba(245,158,11,0.45)';
    pill.style.background = 'rgba(245,158,11,0.14)';
    pill.style.color = '#FCD34D';
  } else {
    pill.style.borderColor = 'rgba(248,113,113,0.45)';
    pill.style.background = 'rgba(248,113,113,0.14)';
    pill.style.color = '#FCA5A5';
  }
  const sign = diff > 0 ? '+' : '';
  pill.innerHTML = `<span>실측 - 도면</span><span>${sign}${diff} mm</span>`;
}

function loadPresetLShape() {
  state.roomName = 'L자 거실';
  state.mode = 'continuous';
  state.ceilingHeightMm = 2400;
  state.nextDir = 'R';
  state.segments = [
    {
      id: 'W1', direction: 'R', lengthMm: 4800,
      elevations: [
        { id: 'E1', type: 'window', label: '메인 창', xMm: 1200, yMm: 900, wMm: 2400, hMm: 1200 }
      ]
    },
    { id: 'W2', direction: 'D', lengthMm: 2400, elevations: [] },
    { id: 'W3', direction: 'L', lengthMm: 2000, elevations: [] },
    { id: 'W4', direction: 'D', lengthMm: 1800, elevations: [] },
    { id: 'W5', direction: 'L', lengthMm: 2800, elevations: [] },
    {
      id: 'W6', direction: 'U', lengthMm: 4200,
      elevations: [
        { id: 'E2', type: 'door', label: '출입문', xMm: 300, yMm: 0, wMm: 900, hMm: 2100 },
        { id: 'E3', type: 'beam', label: '천장 보', xMm: 0, yMm: 2100, wMm: 4200, hMm: 300 }
      ]
    }
  ];
  state.elevSeq = 4;
  state.selectedWallId = 'W1';
  state.editingElevId = null;
  fitCamera(computeGeometry());
  saveState();
  closeAllSheets();
  renderAll();
  showToast('L자 샘플 로드');
}

function syncColBarChips(col) {
  if (!col) return;
  if ($('colBarTitle')) $('colBarTitle').textContent = col.id;
  if ($('colRefALabel')) $('colRefALabel').textContent = col.refWallA || '벽 1';
  if ($('colRefBLabel')) $('colRefBLabel').textContent = col.refWallB || '벽 2';
  const btnA = $('colPickABtn'), btnB = $('colPickBBtn');
  if (btnA) {
    btnA.classList.toggle('set', Boolean(col.refWallA));
    btnA.classList.toggle('picking', state.colPickTarget === 'A');
  }
  if (btnB) {
    btnB.classList.toggle('set', Boolean(col.refWallB));
    btnB.classList.toggle('picking', state.colPickTarget === 'B');
  }
}

function pickColumnRefWall(wallId) {
  const col = (state.columns || []).find(c => c.id === state.activeColId);
  if (!col || !wallId) return;
  if (state.colPickTarget === 'A') {
    col.refWallA = wallId;
    if ($('colRefWallA')) $('colRefWallA').value = wallId;
    state.colPickTarget = 'B';
    showToast(`기준 벽 1: ${wallId} → 벽 2 탭`);
  } else if (state.colPickTarget === 'B') {
    col.refWallB = wallId;
    if ($('colRefWallB')) $('colRefWallB').value = wallId;
    state.colPickTarget = null;
    showToast(`기준 벽 2: ${wallId} 지정됨`);
  }
  const geo = computeGeometry();
  const solved = solveColumnFromRefWalls(geo, col);
  if (!solved.parallelFallback) {
    col.xMm = Math.round(solved.xMm - (geo.bounds.minX || 0));
    col.yMm = Math.round(solved.yMm - (geo.bounds.minY || 0));
  }
  if ($('colRefHint')) $('colRefHint').style.display = solved.parallelFallback ? 'inline' : 'none';
  syncColBarChips(col);
  saveState();
  renderFloorSvg(geo);
}
