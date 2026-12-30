// HASIN Measure v1.7.0 — Freestanding / Detached Furniture (Room-Level objects[])
function normalizeObjectItem(raw, idx = 0) {
  const o = raw && typeof raw === 'object' ? raw : {};
  return {
    id: typeof o.id === 'string' && o.id ? o.id : 'F' + (idx + 1),
    type: 'freestanding',
    label: typeof o.label === 'string' && o.label.trim() ? o.label.trim() : '아일랜드',
    cat: typeof o.cat === 'string' && o.cat ? o.cat : '가구',
    itemKey: typeof o.itemKey === 'string' ? o.itemKey : '',
    memo: typeof o.memo === 'string' ? o.memo.trim() : '',
    x: clampInt(o.x, -50000, 150000, 1500),
    y: clampInt(o.y, -50000, 150000, 1500),
    w: clampInt(o.w, 50, 30000, 1200),
    d: clampInt(o.d, 5, 30000, 600),
    h: clampInt(o.h, 50, 10000, 750),
    bottom: clampInt(o.bottom, 0, 10000, 0),
    rot: Number.isFinite(Number(o.rot)) ? Number(o.rot) : 0,
    lockX: o.lockX === true,
    lockY: o.lockY === true,
    lockW: o.lockW === true,
    lockD: o.lockD === true,
    lockH: o.lockH === true
  };
}

function getSelectedObject() {
  if (!state.activeObjId) return null;
  return (state.objects || []).find(o => o.id === state.activeObjId) || null;
}

function addFreestandingObject(custom = {}) {
  if (!Array.isArray(state.objects)) state.objects = [];
  if (!Number.isFinite(state.objSeq)) state.objSeq = 1;
  const geo = computeGeometry();
  const w = clampInt(custom.w, 50, 30000, 1200);
  const d = clampInt(custom.d, 5, 30000, 600);
  const h = clampInt(custom.h, 50, 10000, 750);
  const bottom = clampInt(custom.bottom, 0, 10000, 0);
  const hasBounds = geo && geo.bounds && isFinite(geo.bounds.minX);
  const cx = hasBounds ? (geo.bounds.minX + geo.bounds.width / 2) : 2100;
  const cy = hasBounds ? (geo.bounds.minY + geo.bounds.height / 2) : 1800;
  const x = custom.x !== undefined ? clampInt(custom.x, -50000, 150000, 0) : Math.round(cx - w / 2);
  const y = custom.y !== undefined ? clampInt(custom.y, -50000, 150000, 0) : Math.round(cy - d / 2);
  const obj = normalizeObjectItem({
    id: 'F' + (state.objSeq++),
    type: 'freestanding',
    label: custom.label || '아일랜드',
    cat: custom.cat || '가구',
    itemKey: custom.itemKey || '',
    memo: custom.memo || '',
    x, y, w, d, h, bottom, rot: Number.isFinite(Number(custom.rot)) ? Number(custom.rot) : 0
  }, state.objects.length);
  state.objects.push(obj);
  openObjectBar(obj.id);
  saveState();
  renderAll();
  playBeep();
  showToast(`독립 가구 ${obj.label} (${fmtNum(obj.w)}×${fmtNum(obj.d)}×${fmtNum(obj.h)}) 추가됨`);
  return obj;
}

function openObjectBar(objId) {
  const obj = (state.objects || []).find(o => o.id === objId);
  if (!obj) return;
  state.activeObjId = obj.id;
  if ($('colBottomBar')) $('colBottomBar').classList.remove('open');
  const bar = $('objBottomBar');
  if (!bar) return;
  if ($('objBarTitle')) $('objBarTitle').textContent = obj.id;
  if ($('objLabelInput')) $('objLabelInput').value = obj.label || '아일랜드';
  if ($('objWInput')) $('objWInput').value = String(obj.w);
  if ($('objDInput')) $('objDInput').value = String(obj.d);
  if ($('objHInput')) $('objHInput').value = String(obj.h);
  if ($('objBottomInput')) $('objBottomInput').value = String(obj.bottom);
  bar.classList.add('open');
  if (window.HasinTradeRail && window.HasinTradeRail.renderQuickTagsForObj) window.HasinTradeRail.renderQuickTagsForObj(obj);
  renderFloorSvg(computeGeometry());
}

function closeObjectBar() {
  state.activeObjId = null;
  if ($('objBottomBar')) $('objBottomBar').classList.remove('open');
  renderFloorSvg(computeGeometry());
}

function deleteObjectById(objId) {
  state.objects = (state.objects || []).filter(o => o.id !== objId);
  if (state.activeObjId === objId) closeObjectBar();
  saveState();
  renderAll();
  showToast('독립 가구 삭제됨');
}

function renderObjectsSvg(geo, scale, tx, ty) {
  const list = Array.isArray(state.objects) ? state.objects : [];
  if (list.length === 0) return '';
  const showDetail = state.showDetailDims !== false;
  let out = '<g class="plan-freestanding-objects">';

  list.forEach(raw => {
    const o = normalizeObjectItem(raw);
    const sx = tx(o.x), sy = ty(o.y);
    const sw = Math.max(18, o.w * scale);
    const sd = Math.max(14, o.d * scale);
    const isSel = o.id === state.activeObjId;
    if (window.HasinCadSymbols && typeof window.HasinCadSymbols.renderPlanSymbol === 'function') {
      out += window.HasinCadSymbols.renderPlanSymbol(o, sx, sy, sw, sd, isSel);
    } else {
      const stroke = isSel ? '#FFFFFF' : '#CBD5E1';
      const fill = isSel ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.04)';
      out += `<g data-obj-id="${o.id}" style="cursor:pointer;">`;
      out += `<rect x="${sx.toFixed(1)}" y="${sy.toFixed(1)}" width="${sw.toFixed(1)}" height="${sd.toFixed(1)}" rx="5" fill="${fill}" stroke="${stroke}" stroke-width="${isSel ? 2.4 : 1.7}" stroke-dasharray="${isSel ? 'none' : '6 3'}"/>`;
      out += `<text x="${(sx + sw / 2).toFixed(1)}" y="${(sy + sd / 2 - (o.memo ? 6 : 2)).toFixed(1)}" text-anchor="middle" fill="#F8FAFC" font-size="10.5" font-weight="700">${escapeHtml(o.label)}</text>`;
      out += `<text x="${(sx + sw / 2).toFixed(1)}" y="${(sy + sd / 2 + (o.memo ? 6 : 10)).toFixed(1)}" text-anchor="middle" fill="#94A3B8" font-size="9" font-weight="600" font-family="monospace">${fmtNum(o.w)}×${fmtNum(o.d)}</text>`;
      if (o.memo) out += `<text x="${(sx + sw / 2).toFixed(1)}" y="${(sy + sd / 2 + 17).toFixed(1)}" text-anchor="middle" fill="#E2E8F0" font-size="8.5" font-weight="600" opacity="0.88">${escapeHtml(o.memo)}</text>`;
      out += `</g>`;
    }

    if (isSel && showDetail && geo && geo.bounds && isFinite(geo.bounds.minX)) {
      const b = geo.bounds;
      const distL = Math.max(0, Math.round(o.x - b.minX));
      const distR = Math.max(0, Math.round(b.maxX - (o.x + o.w)));
      const distT = Math.max(0, Math.round(o.y - b.minY));
      const distB = Math.max(0, Math.round(b.maxY - (o.y + o.d)));
      const bx1 = tx(b.minX), bx2 = tx(b.maxX);
      const by1 = ty(b.minY), by2 = ty(b.maxY);
      const cy = sy + sd / 2;
      const cx = sx + sw / 2;

      const dimLine = (x1, y1, x2, y2, key, text, locked, lx, ly) => {
        const col = locked ? '#86EFAC' : '#93C5FD';
        const bg = locked ? 'rgba(134,239,172,0.18)' : 'rgba(16,22,34,0.92)';
        const pw = Math.max(46, Math.ceil(text.length * 7.4 + (locked ? 24 : 16)));
        return `<g class="obj-dim-badge" data-cad-target="obj" data-obj-id="${o.id}" data-obj-key="${key}" data-cad-locked="${locked ? '1' : '0'}" style="cursor:pointer;">`
          + `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="transparent" stroke-width="28"/>`
          + `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${col}" stroke-width="1.3" stroke-dasharray="4 3" opacity="0.88"/>`
          + `<rect x="${(lx - pw / 2).toFixed(1)}" y="${(ly - 9.5).toFixed(1)}" width="${pw}" height="19" rx="9.5" fill="${bg}" stroke="${col}" stroke-width="1.15"/>`
          + `<text x="${lx.toFixed(1)}" y="${(ly + 3.5).toFixed(1)}" text-anchor="middle" fill="${locked ? '#86EFAC' : '#E2E8F0'}" font-size="9.5" font-weight="700" font-family="monospace">${locked ? '● ' : ''}${escapeHtml(text)}</text>`
          + `</g>`;
      };

      out += dimLine(bx1, cy, sx, cy, 'left', fmtNum(distL), o.lockX, (bx1 + sx) / 2, cy);
      out += dimLine(sx + sw, cy, bx2, cy, 'right', fmtNum(distR), o.lockX, (sx + sw + bx2) / 2, cy);
      out += dimLine(cx, by1, cx, sy, 'top', fmtNum(distT), o.lockY, cx, (by1 + sy) / 2);
      out += dimLine(cx, sy + sd, cx, by2, 'bottom', fmtNum(distB), o.lockY, cx, (sy + sd + by2) / 2);

      // Clickable W & D pill badges
      const wdPill = (key, text, locked, px, py) => {
        const col = locked ? '#86EFAC' : '#5EEAD4';
        const bg = locked ? 'rgba(134,239,172,0.18)' : 'rgba(16,22,34,0.92)';
        const pw = Math.max(52, Math.ceil(text.length * 7.6 + (locked ? 24 : 16)));
        return `<g class="obj-dim-badge" data-cad-target="obj" data-obj-id="${o.id}" data-obj-key="${key}" data-cad-locked="${locked ? '1' : '0'}" style="cursor:pointer;">`
          + `<rect x="${(px - pw / 2).toFixed(1)}" y="${(py - 9.5).toFixed(1)}" width="${pw}" height="19" rx="9.5" fill="${bg}" stroke="${col}" stroke-width="1.2"/>`
          + `<text x="${px.toFixed(1)}" y="${(py + 3.5).toFixed(1)}" text-anchor="middle" fill="${locked ? '#86EFAC' : '#CCFBF1'}" font-size="9.5" font-weight="700" font-family="monospace">${locked ? '● ' : ''}${escapeHtml(text)}</text>`
          + `</g>`;
      };
      out += wdPill('w', `W ${fmtNum(o.w)}`, o.lockW, cx, Math.max(by1 + 14, sy - 14));
      out += wdPill('d', `D ${fmtNum(o.d)}`, o.lockD, sx + sw + 34, cy - 18);
    }
  });

  out += '</g>';
  return out;
}

function bindObjectEvents() {
  if ($('rectAddObjBtn')) $('rectAddObjBtn').addEventListener('click', () => addFreestandingObject());
  if ($('addObjectBtn')) $('addObjectBtn').addEventListener('click', () => addFreestandingObject());
  if ($('objBarClose')) $('objBarClose').addEventListener('click', closeObjectBar);
  if ($('objDeleteBtn')) {
    $('objDeleteBtn').addEventListener('click', () => {
      if (state.activeObjId) deleteObjectById(state.activeObjId);
    });
  }
  if ($('objApplyBtn')) {
    $('objApplyBtn').addEventListener('click', () => {
      const o = getSelectedObject();
      if (!o) return;
      o.label = ($('objLabelInput').value || '').trim() || '아일랜드';
      o.w = clampInt($('objWInput').value, 50, 30000, o.w);
      o.d = clampInt($('objDInput').value, 5, 30000, o.d);
      o.h = clampInt($('objHInput').value, 50, 10000, o.h);
      o.bottom = clampInt($('objBottomInput').value, 0, 10000, o.bottom);
      if ($('objMemoInput')) o.memo = $('objMemoInput').value.trim();
      saveState();
      renderAll();
      playBeep();
      showToast(`${o.label} 수정됨`);
    });
  }
}
