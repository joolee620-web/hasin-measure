// HASIN Measure v1.0.0 — Elevation Editor & Wall Length Edit
// ============================================================
// Per-Wall Elevation Editor
// ============================================================
function resetAllToBlank() {
  state.segments = [];
  state.extraWalls = [];
  state.columns = [];
  state.customDiags = [];
  state.diagChecks = {};
  state.diagActuals = {};
  state.undoStack = [];
  state.solveUndoSnapshot = null;
  state.activeDiagId = null;
  state.activeDiagIsCustom = false;
  state.diagPendingVertexIdx = null;
  state.activeColId = null;
  state.selectedWallId = null;
  state.editingElevId = null;
  state.editingLenWallId = null;
  state.extraWallMode = false;
  state.extraWallStartPt = null;
  state.extraWallSeq = 1;
  state.colSeq = 1;
  state.customDiagSeq = 1;
  state.forceOpen = false;
  state.showDiagGuide = false;
  state.nextDir = 'R';
  state.nextAngleDeg = 0;
  state.mode = 'continuous';
  try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
  fitCamera(computeGeometry());
  saveState();
  closeAllSheets();
  renderAll();
  showToast('도면을 초기화했습니다.');
}

function onWallTap(wallId) {
  if (state.viewMode === 'elev') {
    openElevationForWall(wallId);
  } else {
    openWallLenModal(wallId);
  }
}

function openWallLenModal(wallId) {
  const ew = (state.extraWalls || []).find(w => w.id === wallId);
  const seg = state.segments.find(s => s.id === wallId);
  const target = ew || seg;
  if (!target) return;
  state.selectedWallId = wallId;
  state.editingLenWallId = wallId;
  const ang = ew ? normDeg(ew.angleDeg) : normDeg(Number.isFinite(seg.angleDeg) ? seg.angleDeg : dirToDeg(seg.direction));
  $('wallLenTitle').textContent = `${wallId} 치수 수정`;
  $('wallLenSub').textContent = ew ? `독립 벽 · ${Math.round(ang)}° (자동 이동)` : `연결 벽 · ${Math.round(ang)}° (자동 보정)`;
  $('wallLenInput').value = String(Math.round(target.lengthMm));
  $('wallLenDeleteBtn').style.display = 'inline-flex';
  openSheet('wallLenModal');
  renderAll();
}

function applyWallLengthEdit(wallId, newMm, sourceLabel = '') {
  const rawVal = clampInt(newMm, 1, 150000, 0);
  const val = applyToleranceMm(rawVal, state.toleranceMode).lengthMm;
  if (val <= 0) return false;
  const ew = (state.extraWalls || []).find(w => w.id === wallId);
  if (ew) {
    ew.rawMm = rawVal;
    ew.lengthMm = val;
    saveState();
    renderAll();
    playBeep();
    showToast(sourceLabel ? `${sourceLabel} ${fmtNum(val)}mm 적용` : `${wallId}: ${fmtNum(val)}mm 적용`);
    return true;
  }
  const segIdx = state.segments.findIndex(s => s.id === wallId);
  if (segIdx < 0) return false;
  const prevGeo = computeGeometry();
  const lastIdx = state.segments.length - 1;
  const lastSeg = state.segments[lastIdx];
  const hasElasticClose = lastIdx >= 2 && lastSeg && lastSeg.autoClosed === true;
  const wasClosed = prevGeo.walls.length >= 4 && prevGeo.closureErrorMm === 0 && !state.forceOpen;
  state.solveUndoSnapshot = JSON.stringify(state.segments);

  // If user manually edits the autoClosed wall itself, promote it to a rigid wall
  if (segIdx === lastIdx && hasElasticClose) {
    const seg = state.segments[segIdx];
    if (Number.isFinite(seg.customDx) && Number.isFinite(seg.customDy)) {
      seg.angleDeg = normDeg(Math.atan2(seg.customDy, seg.customDx) * (180 / Math.PI));
      delete seg.customDx;
      delete seg.customDy;
    }
    seg.autoClosed = false;
    seg.rawMm = rawVal;
    seg.lengthMm = val;
  } else {
    state.segments[segIdx].rawMm = rawVal;
    state.segments[segIdx].lengthMm = val;
    if (hasElasticClose) {
      // Recompute open chain W1..W(n-1) then snap elastic closing segment straight back to V0 (0,0)
      let ex = 0, ey = 0;
      for (let i = 0; i < lastIdx; i++) {
        const s = state.segments[i];
        if (Number.isFinite(s.customDx) && Number.isFinite(s.customDy)) {
          ex += s.customDx;
          ey += s.customDy;
        } else {
          const deg = Number.isFinite(s.angleDeg) ? s.angleDeg : dirToDeg(s.direction);
          const rad = deg * (Math.PI / 180);
          ex += Math.cos(rad) * s.lengthMm;
          ey += Math.sin(rad) * s.lengthMm;
        }
      }
      const dx = Math.round(-ex);
      const dy = Math.round(-ey);
      const dist = Math.round(Math.hypot(dx, dy));
      const closeDeg = normDeg(Math.atan2(dy, dx) * (180 / Math.PI));
      const dirKey = (Math.abs(closeDeg - 0) < 1 || Math.abs(closeDeg - 360) < 1) ? 'R'
        : (Math.abs(closeDeg - 90) < 1 ? 'D'
        : (Math.abs(closeDeg - 180) < 1 ? 'L'
        : (Math.abs(closeDeg - 270) < 1 ? 'U' : 'A')));
      lastSeg.customDx = dx;
      lastSeg.customDy = dy;
      lastSeg.lengthMm = dist;
      lastSeg.angleDeg = closeDeg;
      lastSeg.direction = dirKey;
      lastSeg.autoClosed = true;
    } else if (wasClosed) {
      const nextGeo = computeGeometry();
      const constraints = [];
      getAllActiveDiagonals(prevGeo).forEach(dg => {
        if (Number.isFinite(dg.actualMm) && dg.actualMm > 0) {
          constraints.push({ fromIdx: dg.fromIdx, toIdx: dg.toIdx, targetMm: dg.actualMm });
        } else {
          constraints.push({ fromIdx: dg.fromIdx, toIdx: dg.toIdx, targetMm: dg.lengthMm });
        }
      });
      const res = solvePolygonWithDiagonals(nextGeo, constraints);
      if (res && res.ok && Array.isArray(res.segments) && res.segments.every(s => Number.isFinite(s.lengthMm) && Number.isFinite(s.angleDeg))) {
        state.segments = res.segments;
      }
    }
  }
  saveState();
  renderAll();
  playBeep();
  showToast(sourceLabel ? `${sourceLabel} ${fmtNum(val)}mm 적용` : `${wallId}: ${fmtNum(val)}mm 적용`);
  return true;
}

function openElevationForWall(wallId) {
  if (!state.segments.some(s => s.id === wallId) && !state.extraWalls.some(w => w.id === wallId)) return;
  state.selectedWallId = wallId;
  state.editingElevId = null;
  openSheet('elevBackdrop');
  if (typeof syncElevPhotoLayer === 'function') syncElevPhotoLayer(wallId);
  saveState();
  renderAll();
}

function getSelectedWall() {
  return state.segments.find(s => s.id === state.selectedWallId)
    || state.extraWalls.find(w => w.id === state.selectedWallId)
    || state.segments[0]
    || null;
}

function renderElevationSheet(geo) {
  const wall = getSelectedWall();
  if (!wall) return;
  const wallGeo = geo.walls.find(w => w.id === wall.id);
  const wallW = wallGeo ? wallGeo.lengthMm : wall.lengthMm;
  const wallH = state.ceilingHeightMm;
  const dirSym = DIRS[wall.direction] ? DIRS[wall.direction].sym : '';

  $('elevTitle').textContent = `${wall.id} (${dirSym}) 입면도`;
  $('elevSpec').textContent = `${fmtNum(wallW)} × ${fmtNum(wallH)} mm`;
  $('elevWallLenInput').value = String(wallW);

  document.querySelectorAll('[data-elev-type]').forEach(btn => {
    const t = btn.dataset.elevType;
    const meta = ELEV_TYPES[t];
    const active = t === state.selectedElevType;
    btn.classList.toggle('active', active);
    btn.style.borderColor = active ? meta.stroke : '';
    btn.style.color = active ? meta.stroke : '';
  });

  const isEditing = Boolean(state.editingElevId);
  $('elSaveBtn').textContent = isEditing ? '저장' : '추가';
  $('elCancelEditBtn').style.display = isEditing ? 'inline-flex' : 'none';

  checkElevBounds(wallW, wallH);
  renderElevationSvg(wall, wallW, wallH);

  const listEl = $('elevList');
  if (!wall.elevations || wall.elevations.length === 0) {
    listEl.innerHTML = '<div style="font-size:12px;color:#94A3B8;text-align:center;padding:12px;border:1px dashed rgba(255,255,255,0.14);border-radius:8px;">등록된 입면 요소가 없습니다.</div>';
    return;
  }

  listEl.innerHTML = wall.elevations.map(item => {
    const meta = ELEV_TYPES[item.type] || ELEV_TYPES.door;
    const sel = item.id === state.editingElevId ? ' selected' : '';
    const title = item.label ? `${meta.label} · ${item.label}` : meta.label;
    return `
      <div class="elev-item${sel}" data-elev-row="${item.id}">
        <div class="elev-swatch" style="background:${meta.stroke};"></div>
        <div class="elev-item-info">
          <div class="elev-item-title">${escapeHtml(title)}</div>
          <div class="elev-item-dims">x:${fmtNum(item.xMm)} · y:${fmtNum(item.yMm)} · ${fmtNum(item.wMm)}×${fmtNum(item.hMm)}</div>
        </div>
        <button type="button" class="btn-del-sm" data-elev-del="${item.id}" aria-label="요소 삭제">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>
          </svg>
        </button>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('[data-elev-row]').forEach(row => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('[data-elev-del]')) return;
      startEditElev(row.getAttribute('data-elev-row'));
    });
  });
  listEl.querySelectorAll('[data-elev-del]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteElev(btn.getAttribute('data-elev-del'));
    });
  });
}

function renderElevationSvg(wall, wallW, wallH) {
  const svg = $('elevSvg');
  const VW = 600, VH = 280;
  const padL = 52, padR = 24, padT = 22, padB = 40;
  const availW = VW - padL - padR;
  const availH = VH - padT - padB;
  const scale = Math.min(availW / Math.max(wallW, 100), availH / Math.max(wallH, 100));
  const drawW = wallW * scale;
  const drawH = wallH * scale;
  const ox = padL + (availW - drawW) / 2;
  const oy = padT + (availH - drawH) / 2;

  const sx = x => ox + x * scale;
  const sy = y => oy + drawH - y * scale;

  let html = `<rect x="${ox.toFixed(1)}" y="${oy.toFixed(1)}" width="${drawW.toFixed(1)}" height="${drawH.toFixed(1)}" fill="#131922" stroke="#E6ECF5" stroke-width="2"/>`;
  html += `<line x1="${(ox - 14).toFixed(1)}" y1="${(oy + drawH).toFixed(1)}" x2="${(ox + drawW + 14).toFixed(1)}" y2="${(oy + drawH).toFixed(1)}" stroke="#E6ECF5" stroke-width="2.6"/>`;
  html += `<text x="${(ox - 7).toFixed(1)}" y="${(oy + drawH + 4).toFixed(1)}" text-anchor="end" fill="#94A3B8" font-size="10" font-weight="600" font-family="monospace">FL ±0</text>`;
  html += `<text x="${(ox - 7).toFixed(1)}" y="${(oy + 5).toFixed(1)}" text-anchor="end" fill="#94A3B8" font-size="10" font-weight="600" font-family="monospace">+${fmtNum(wallH)}</text>`;
  html += `<text x="${(ox + drawW / 2).toFixed(1)}" y="${(oy + drawH + 26).toFixed(1)}" text-anchor="middle" fill="#93C5FD" font-size="11.5" font-weight="600" font-family="monospace">W = ${fmtNum(wallW)} mm</text>`;

  for (let gx = 1000; gx < wallW; gx += 1000) {
    const px = sx(gx);
    html += `<line x1="${px.toFixed(1)}" y1="${oy.toFixed(1)}" x2="${px.toFixed(1)}" y2="${(oy + drawH).toFixed(1)}" stroke="#222E3D" stroke-width="1" stroke-dasharray="3 3"/>`;
  }

  (wall.elevations || []).forEach(item => {
    const meta = ELEV_TYPES[item.type] || ELEV_TYPES.door;
    const isSel = item.id === state.editingElevId;
    const ex = sx(item.xMm);
    const ew = Math.max(item.wMm * scale, 6);
    const eh = Math.max(item.hMm * scale, 6);
    const ey = sy(item.yMm + item.hMm);

    html += `<g data-elev-svg="${item.id}" style="cursor:pointer;">`;
    html += `<rect x="${ex.toFixed(1)}" y="${ey.toFixed(1)}" width="${ew.toFixed(1)}" height="${eh.toFixed(1)}" fill="${meta.fill}" stroke="${isSel ? '#F1F5F9' : meta.stroke}" stroke-width="${isSel ? 2.6 : 1.8}"/>`;
    if (ew > 28 && eh > 20) {
      const lbl = item.label || meta.label;
      html += `<text x="${(ex + ew / 2).toFixed(1)}" y="${(ey + eh / 2 - 1).toFixed(1)}" text-anchor="middle" fill="${meta.stroke}" font-size="10.5" font-weight="600">${escapeHtml(lbl.slice(0, 8))}</text>`;
      html += `<text x="${(ex + ew / 2).toFixed(1)}" y="${(ey + eh / 2 + 11).toFixed(1)}" text-anchor="middle" fill="#CBD5E1" font-size="8.5" font-weight="700" font-family="monospace">${fmtNum(item.wMm)}×${fmtNum(item.hMm)}</text>`;
    } else {
      html += `<text x="${(ex + ew / 2).toFixed(1)}" y="${(ey - 5).toFixed(1)}" text-anchor="middle" fill="${meta.stroke}" font-size="9.5" font-weight="600">${escapeHtml(item.label || meta.label)}</text>`;
    }
    html += `</g>`;
  });

  svg.innerHTML = html;
  svg.querySelectorAll('[data-elev-svg]').forEach(g => {
    g.addEventListener('click', () => startEditElev(g.getAttribute('data-elev-svg')));
  });
}

function checkElevBounds(wallW, wallH) {
  const x = Number($('elX').value) || 0;
  const y = Number($('elY').value) || 0;
  const w = Number($('elW').value) || 0;
  const h = Number($('elH').value) || 0;
  $('elevBoundsWarn').classList.toggle('show', x < 0 || y < 0 || (x + w) > wallW || (y + h) > wallH);
}

function applyElevTypeDefaults(type) {
  const wall = getSelectedWall();
  const wallW = wall ? wall.lengthMm : 3600;
  const wallH = state.ceilingHeightMm;
  const meta = ELEV_TYPES[type] || ELEV_TYPES.door;
  state.selectedElevType = type;

  if (!state.editingElevId) {
    let defW = Math.min(meta.defW, wallW);
    let defH = Math.min(meta.defH, wallH);
    let defX = Math.min(meta.defX, Math.max(0, wallW - defW));
    let defY = Math.min(meta.defY, Math.max(0, wallH - defH));
    if (type === 'beam') {
      defX = 0; defW = wallW; defY = Math.max(0, wallH - 300); defH = Math.min(300, wallH);
    }
    $('elX').value = String(Math.round(defX));
    $('elY').value = String(Math.round(defY));
    $('elW').value = String(Math.round(defW));
    $('elH').value = String(Math.round(defH));
  }
  renderElevationSheet(computeGeometry());
}

function saveElevItem() {
  const wall = getSelectedWall();
  if (!wall) return;
  const xMm = clampInt($('elX').value, 0, 150000, 0);
  const yMm = clampInt($('elY').value, 0, 30000, 0);
  const wMm = clampInt($('elW').value, 1, 150000, 100);
  const hMm = clampInt($('elH').value, 1, 30000, 100);
  const label = $('elLabel').value.trim();
  const type = state.selectedElevType;

  if (state.editingElevId) {
    const t = wall.elevations.find(e => e.id === state.editingElevId);
    if (t) {
      t.type = type; t.label = label; t.xMm = xMm; t.yMm = yMm; t.wMm = wMm; t.hMm = hMm;
      showToast('입면 요소 수정됨');
    }
    state.editingElevId = null;
  } else {
    wall.elevations.push({ id: 'E' + (state.elevSeq++), type, label, xMm, yMm, wMm, hMm });
    showToast(`${wall.id} · ${ELEV_TYPES[type].label} 추가됨`);
  }

  $('elLabel').value = '';
  playBeep();
  saveState();
  renderAll();
}

function startEditElev(elevId) {
  const wall = getSelectedWall();
  if (!wall) return;
  const item = wall.elevations.find(e => e.id === elevId);
  if (!item) return;
  state.editingElevId = item.id;
  state.selectedElevType = item.type;
  $('elX').value = String(item.xMm);
  $('elY').value = String(item.yMm);
  $('elW').value = String(item.wMm);
  $('elH').value = String(item.hMm);
  $('elLabel').value = item.label || '';
  renderElevationSheet(computeGeometry());
}

function deleteElev(elevId) {
  const wall = getSelectedWall();
  if (!wall) return;
  wall.elevations = wall.elevations.filter(e => e.id !== elevId);
  if (state.editingElevId === elevId) {
    state.editingElevId = null;
    $('elLabel').value = '';
  }
  saveState();
  renderAll();
  showToast('요소 삭제됨');
}
