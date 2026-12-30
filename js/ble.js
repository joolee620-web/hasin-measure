// HASIN Measure v1.0.0 — Bosch GLM 50-27 CG Web Bluetooth (Verbatim UUIDs)
// ============================================================
// Bosch GLM 50-27 CG Web Bluetooth Integration
// ============================================================
function addHexLog(message, kind = 'info') {
  const ts = new Date().toTimeString().slice(0, 8);
  hexLogs.unshift({ ts, message, kind });
  if (hexLogs.length > 40) hexLogs.pop();
  renderHexLog();
}

function renderHexLog() {
  const el = $('hexLogEntries');
  if (hexLogs.length === 0) {
    el.innerHTML = '<div style="color:#64748b;">로그 없음</div>';
    return;
  }
  el.innerHTML = hexLogs.map(item =>
    `<div class="hex-log-line ${item.kind}">[${item.ts}] ${escapeHtml(item.message)}</div>`
  ).join('');
}

function bytesToHex(dv) {
  const out = [];
  for (let i = 0; i < dv.byteLength; i++) {
    out.push(dv.getUint8(i).toString(16).padStart(2, '0').toUpperCase());
  }
  return out.join(' ');
}

function setBleState(status, badgeText) {
  bleStatus = status;
  $('bleDot').className = 'ble-dot' + (status ? ' ' + status : '');
  const badge = $('bleMenuBadge');
  badge.textContent = badgeText;
  badge.className = 'menu-badge' + (status === 'connected' ? ' on' : (status === 'unsupported' ? ' warn' : ''));
}

async function connectBoschBle() {
  if (!navigator.bluetooth) {
    setBleState('unsupported', '미지원');
    $('bleHintBar').classList.add('show');
    addHexLog('navigator.bluetooth 없음 (Android Chrome + HTTPS 필요)', 'err');
    showToast('Web Bluetooth 미지원 — 시뮬레이션 사용');
    return;
  }

  if (bleDevice && bleDevice.gatt && bleDevice.gatt.connected) {
    bleDevice.gatt.disconnect();
    setBleState('', '연결');
    addHexLog('연결 해제됨', 'info');
    showToast('BLE 연결을 해제했습니다.');
    return;
  }

  try {
    setBleState('connecting', '연결중');
    addHexLog('스캔: GLM / Bosch / BOSCH / PLR', 'info');

    const device = await navigator.bluetooth.requestDevice({
      filters: [
        { namePrefix: 'GLM' },
        { namePrefix: 'Bosch' },
        { namePrefix: 'BOSCH' },
        { namePrefix: 'PLR' }
      ],
      optionalServices: [BLE_SERVICE_UUID]
    });

    bleDevice = device;
    device.addEventListener('gattserverdisconnected', () => {
      setBleState('', '연결');
      addHexLog('연결 해제됨', 'err');
      showToast('BLE 연결 해제');
    });

    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(BLE_SERVICE_UUID);

    let char = null;
    try {
      char = await service.getCharacteristic(BLE_CHAR_PRIMARY);
      addHexLog(`Primary: ${BLE_CHAR_PRIMARY}`, 'info');
    } catch (primaryErr) {
      addHexLog(`Primary 실패 (${primaryErr.name}), Fallback: ${BLE_CHAR_FALLBACK}`, 'info');
      char = await service.getCharacteristic(BLE_CHAR_FALLBACK);
    }

    await char.startNotifications();
    char.addEventListener('characteristicvaluechanged', handleBlePacket);

    try {
      if (typeof char.writeValueWithoutResponse === 'function') {
        await char.writeValueWithoutResponse(BLE_AUTOSYNC_CMD);
      } else {
        await char.writeValue(BLE_AUTOSYNC_CMD);
      }
      addHexLog('TX AutoSync: C0 55 02 01 00 1A', 'tx');
    } catch (writeErr) {
      addHexLog(`TX 경고: ${writeErr.name}: ${writeErr.message}`, 'err');
    }

    setBleState('connected', device.name ? device.name.slice(0, 10) : '연결됨');
    showToast(`${device.name || 'Bosch GLM'} 연결 완료`);
  } catch (err) {
    setBleState('error', '재연결');
    const msg = `${err.name || 'Error'}: ${err.message || String(err)}`;
    addHexLog(msg, 'err');
    showToast(msg);
  }
}

function handleBlePacket(event) {
  const dv = event.target.value;
  if (!dv) return;
  addHexLog(`RX (${dv.byteLength}B): ${bytesToHex(dv)}`, 'rx');
  if (dv.byteLength < 11) return;
  const meters = dv.getFloat32(7, true);
  if (!Number.isFinite(meters) || meters <= 0 || meters > 200) return;
  const mm = Math.round(meters * 1000);
  addHexLog(`파싱: ${meters.toFixed(3)}m → ${mm}mm`, 'info');
  // v1.7.0: If unified CAD inline floating input is open, auto-fill, commit & lock!
  if (typeof handleCadInlineBleMeasurement === 'function' && handleCadInlineBleMeasurement(mm)) {
    return;
  }
  // v1.5.0: If elevation dimension popover is open, auto-fill, lock & advance!
  if (typeof handleElevDimBleMeasurement === 'function' && handleElevDimBleMeasurement(mm)) {
    return;
  }
  // If wall length edit popover is open, auto-fill & auto-commit immediately!
  if ($('wallLenModal') && $('wallLenModal').classList.contains('open') && state.editingLenWallId) {
    $('wallLenInput').value = String(mm);
    applyWallLengthEdit(state.editingLenWallId, mm, '레이저');
    closeAllSheets();
    return;
  }
  // If diagonal check modal is open, auto-fill the diagonal reading directly!
  if ($('colBottomBar') && $('colBottomBar').classList.contains('open') && state.activeColId) {
    const activeEl = document.activeElement;
    if (activeEl && ['colWInput','colDInput','colDistA','colDistB'].includes(activeEl.id)) {
      activeEl.value = String(mm);
      activeEl.dispatchEvent(new Event('input', { bubbles: true }));
      playBeep();
      showToast(`BLE ${activeEl.id.replace('col','').replace('Input','')}: ${fmtNum(mm)}mm`);
      return;
    }
  }
  if ($('diagModal').classList.contains('open') && state.activeDiagId) {
    $('diagActualInput').value = String(mm);
    const dg = getAllActiveDiagonals(computeGeometry()).find(d => d.id === state.activeDiagId);
    if (dg) updateDiagDiffPill(dg.lengthMm);
    playBeep();
    showToast(`BLE ${state.activeDiagId}: ${fmtNum(mm)}mm 입력됨`);
    return;
  }
  const mmInp = $('measureMmInput');
  if (mmInp) mmInp.value = String(mm);
  applyIncomingMeasurement(mm, '레이저');
}

function applyIncomingMeasurement(mm, sourceLabel = '측정') {
  const rawVal = clampInt(mm, 1, 150000, 0);
  const val = applyToleranceMm(rawVal, state.toleranceMode).lengthMm;
  if (val <= 0) return;

  if (state.mode === 'rect') {
    if (state.rectTarget === 'W') {
      state.rect.W = val;
      state.rectTarget = 'D';
    } else if (state.rectTarget === 'D') {
      state.rect.D = val;
      state.rectTarget = 'H';
    } else {
      state.ceilingHeightMm = clampInt(val, 500, 20000, state.ceilingHeightMm);
      state.rectTarget = 'W';
    }
    rebuildRectSegments(true);
    playBeep();
    showToast(`${sourceLabel} ${fmtNum(val)}mm 적용`);
  } else if (state.extraWallMode) {
    const geo = computeGeometry();
    const start = state.extraWallStartPt || findSafeLabelPoint(geo);
    const deg = Number.isFinite(state.nextAngleDeg) ? normDeg(state.nextAngleDeg) : 0;
    const id = 'P' + (state.extraWallSeq++);
    state.extraWalls.push({
      id,
      start: { xMm: Math.round(start.xMm), yMm: Math.round(start.yMm) },
      angleDeg: deg,
      rawMm: rawVal,
      lengthMm: val,
      elevations: []
    });
    // Advance start point along the drawn extra wall so consecutive partitions chain smoothly
    const rad = deg * (Math.PI / 180);
    state.extraWallStartPt = {
      xMm: Math.round(start.xMm + Math.cos(rad) * val),
      yMm: Math.round(start.yMm + Math.sin(rad) * val)
    };
    state.selectedWallId = id;
    playBeep();
    showToast(`추가 벽 ${id} (${fmtNum(val)}mm)`);
  } else {
    addContinuousWall(val, state.nextDir, state.nextAngleDeg);
    showToast(`${state.segments[state.segments.length - 1].id} · ${fmtNum(val)} mm`);
  }

  if (!cam.userMoved) fitCamera(computeGeometry());
  saveState();
  renderAll();
}

function addContinuousWall(lengthMm, dirKey, explicitAngleDeg) {
  const len = clampInt(lengthMm, 1, 150000, 1000);
  const newId = 'W' + (state.segments.length + 1);
  if (Number.isFinite(explicitAngleDeg)) {
    const deg = normDeg(explicitAngleDeg);
    const orthoMap = { 0: 'R', 90: 'D', 180: 'L', 270: 'U' };
    const dir = orthoMap[deg] || 'A';
    state.segments.push({ id: newId, direction: dir, angleDeg: deg, lengthMm: len, elevations: [] });
    state.nextDir = dir;
    state.nextAngleDeg = normDeg(deg + 90);
  } else {
    const dir = DIRS[dirKey] ? dirKey : 'R';
    const deg = DIRS[dir].deg;
    state.segments.push({ id: newId, direction: dir, angleDeg: deg, lengthMm: len, elevations: [] });
    state.nextDir = DIRS[dir].next;
    state.nextAngleDeg = DIRS[state.nextDir].deg;
  }
  state.forceOpen = false;
  state.selectedWallId = newId;
  resetGestureState();
  playBeep();
}

function closeContinuousPolygon() {
  const geo = computeGeometry();
  if (geo.walls.length < 2) {
    showToast('최소 2개 이상의 벽이 필요합니다.');
    return;
  }
  const last = geo.vertices[geo.vertices.length - 1];
  const dx = -last.xMm;
  const dy = -last.yMm;
  const dist = Math.round(Math.hypot(dx, dy));
  if (dist <= 1) {
    showToast('이미 폐합되어 있습니다 (Δ0).');
    return;
  }
  let dirKey = 'C';
  let customDx = dx;
  let customDy = dy;
  if (Math.abs(dy) <= 1) {
    dirKey = dx > 0 ? 'R' : 'L';
    customDx = undefined;
    customDy = undefined;
  } else if (Math.abs(dx) <= 1) {
    dirKey = dy > 0 ? 'D' : 'U';
    customDx = undefined;
    customDy = undefined;
  }
  const newId = 'W' + (state.segments.length + 1);
  state.segments.push({ id: newId, direction: dirKey, lengthMm: dist, customDx, customDy, autoClosed: true, elevations: [] });
  state.forceOpen = false;
  state.selectedWallId = newId;
  resetGestureState();
  playBeep();
  if (!cam.userMoved) fitCamera(computeGeometry());
  saveState();
  renderAll();
  showToast(`${newId} 자동 폐합 (${fmtNum(dist)}mm)`);
}

function reopenContinuousPolygon() {
  const last = state.segments[state.segments.length - 1];
  if (last && last.autoClosed) {
    state.segments.pop();
    state.customDiags = (state.customDiags || []).filter(cd =>
      cd.fromIdx < state.segments.length && cd.toIdx < state.segments.length
    );
    state.selectedWallId = state.segments[state.segments.length - 1] ? state.segments[state.segments.length - 1].id : null;
    state.forceOpen = false;
    showToast('마지막 자동 폐합 벽을 열어 이어 그립니다.');
  } else {
    state.forceOpen = true;
    showToast('이어 그리기 — 손가락으로 방향 선택');
  }
  state.diagPendingVertexIdx = null;
  resetGestureState();
  playDirTick();
  saveState();
  renderAll();
}
