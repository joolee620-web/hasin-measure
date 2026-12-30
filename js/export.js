// HASIN Measure v1.0.0 — JSON (hasin-measure/v1) & White CAD PNG Export
// ============================================================
// Exports (JSON hasin-measure/v1 & PNG Sheet)
// ============================================================
function buildExportPayload() {
  const geo = computeGeometry();
  return {
    schemaVersion: typeof WORLD_SCHEMA_VERSION !== 'undefined' ? WORLD_SCHEMA_VERSION : SCHEMA_VERSION,
    legacySchemaVersion: SCHEMA_VERSION,
    appVersion: 'v2.1.6',
    app: 'HASHIN Measure',
    roomName: state.roomName || '공간',
    mode: state.mode,
    exportedAt: new Date().toISOString(),
    toleranceMode: state.toleranceMode || 'min',
    ceilingHeightMm: state.ceilingHeightMm,
    closureErrorMm: geo.closureErrorMm,
    areaSqm: Number(geo.areaSqm.toFixed(3)),
    areaPyeong: Number(geo.areaPyeong.toFixed(3)),
    perimeterM: Number(geo.perimeterM.toFixed(3)),
    vertices: geo.vertices,
    extraWalls: (state.extraWalls || []).length > 0
      ? state.extraWalls.map(ew => {
          const rad = normDeg(ew.angleDeg) * (Math.PI / 180);
          return {
            id: ew.id,
            angleDeg: Number(normDeg(ew.angleDeg).toFixed(2)),
            lengthMm: ew.lengthMm,
            start: ew.start,
            end: { xMm: Math.round(ew.start.xMm + Math.cos(rad) * ew.lengthMm), yMm: Math.round(ew.start.yMm + Math.sin(rad) * ew.lengthMm) },
            elevations: ew.elevations || []
          };
        })
      : undefined,
    siteName: (typeof getActiveSite === 'function' && getActiveSite()) ? getActiveSite().name : undefined,
    allRooms: (typeof getActiveSite === 'function' && getActiveSite() && Array.isArray(getActiveSite().rooms)) ? getActiveSite().rooms.map(r => {
      const st = r.snapshot || r.state || r;
      return { id: r.id, name: r.name, mode: st.mode || 'rect', ceilingHeightMm: st.ceilingHeightMm || 2400, globalH: st.ceilingHeightMm || 2400, rect: st.rect || null, rectW: st.rect ? st.rect.W : 0, rectD: st.rect ? st.rect.D : 0, segments: st.segments || [], objects: st.objects || [], columns: st.columns || [], extraWalls: st.extraWalls || [] };
    }) : undefined,
    objects: (state.objects || []).length > 0 ? state.objects : undefined,
    columns: (state.columns || []).length > 0
      ? state.columns.map(c => ({
          id: c.id,
          xMm: c.xMm,
          yMm: c.yMm,
          wMm: c.wMm,
          dMm: c.dMm
        }))
      : undefined,
    diagonals: (state.customDiags || []).length > 0 || Object.keys(state.diagChecks || {}).length > 0
      ? getAllActiveDiagonals(geo).map(d => ({
          id: d.id,
          custom: Boolean(d.isCustom),
          fromIdx: d.fromIdx,
          toIdx: d.toIdx,
          calculatedMm: d.lengthMm,
          actualMm: d.isCustom ? d.actualMm : (state.diagChecks[d.id] || null)
        }))
      : undefined,
    walls: geo.walls.map(w => ({
      id: w.id,
      direction: w.direction,
      directionSymbol: w.directionSymbol,
      angleDeg: w.angleDeg,
      hasPhoto: typeof hasWallPhoto === 'function' ? hasWallPhoto(w.id) : false,
      rawMm: w.rawMm ?? w.lengthMm,
      lengthMm: w.lengthMm,
      start: w.start,
      end: w.end,
      elevations: w.elevations.map((e, eIdx) => {
        const n = typeof normalizeElevItem === 'function' ? normalizeElevItem(e, eIdx, state.ceilingHeightMm) : e;
        return {
          id: n.id,
          type: n.type,
          typeLabel: (ELEV_TYPES[n.type] || ELEV_TYPES.door).label,
          label: n.label || '',
          x: n.x ?? n.xMm,
          bottom: n.bottom ?? n.yMm,
          w: n.w ?? n.wMm,
          h: n.h ?? n.hMm,
          d: n.d ?? n.dMm ?? 0,
          xMm: n.xMm,
          yMm: n.yMm,
          wMm: n.wMm,
          hMm: n.hMm,
          doorHinge: n.doorHinge || 'L',
          doorSwing: n.doorSwing || 'in',
          lockX: n.lockX === true,
          lockY: n.lockY === true,
          lockW: n.lockW === true,
          lockH: n.lockH === true
        };
      })
    }))
  };
}

function safeFilename(name, ext) {
  const clean = (name || 'room').replace(/[^a-zA-Z0-9가-힣_-]/g, '_');
  return `hasin-measure_${clean}_${new Date().toISOString().slice(0, 10)}.${ext}`;
}

function openJsonModal() {
  $('jsonPreview').value = JSON.stringify(buildExportPayload(), null, 2);
  openSheet('jsonModal');
}

function copyJsonText() {
  const text = $('jsonPreview').value;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast('JSON 복사 완료')).catch(() => fallbackCopy());
  } else {
    fallbackCopy();
  }
}

function fallbackCopy() {
  const ta = $('jsonPreview');
  ta.focus(); ta.select();
  try { document.execCommand('copy'); showToast('JSON 복사 완료'); }
  catch (err) { showToast('직접 선택해 복사하세요'); }
}

function downloadJsonFile() {
  const blob = new Blob([$('jsonPreview').value], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = safeFilename(state.roomName, 'json');
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
  showToast('JSON 다운로드 완료');
}

function exportPngSheet() {
  const geo = computeGeometry();
  if (geo.walls.length === 0) {
    showToast('내보낼 벽 데이터가 없습니다.');
    return;
  }
  const CW = 1600, cols = 2;
  const rows = Math.ceil(geo.walls.length / cols);
  const headerH = 120, planH = 540, cardH = 310, footerH = 52;
  const CH = headerH + planH + rows * (cardH + 20) + 40 + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = CW; canvas.height = CH;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, CW, CH);
  ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, CW, headerH);
  ctx.fillStyle = '#ffffff'; ctx.font = '800 32px sans-serif';
  ctx.fillText(`하신 · HASHIN Measure  |  ${state.roomName || '공간'}`, 44, 54);
  ctx.fillStyle = '#cbd5e1'; ctx.font = '600 20px monospace';
  ctx.fillText(
    `날짜: ${new Date().toLocaleDateString('ko-KR')}   면적: ${geo.areaSqm.toFixed(2)}㎡ (${geo.areaPyeong.toFixed(2)}평)   둘레: ${geo.perimeterM.toFixed(2)}m   층고: ${fmtNum(state.ceilingHeightMm)}mm   오차: Δ${fmtNum(geo.closureErrorMm)}mm`,
    44, 92
  );

  const px = 40, py = headerH + 24, pw = CW - 80, ph = planH - 48;
  ctx.fillStyle = '#f8fafc'; ctx.fillRect(px, py, pw, ph);
  ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2; ctx.strokeRect(px, py, pw, ph);

  ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1;
  for (let gx = px + 40; gx < px + pw; gx += 40) { ctx.beginPath(); ctx.moveTo(gx, py); ctx.lineTo(gx, py + ph); ctx.stroke(); }
  for (let gy = py + 40; gy < py + ph; gy += 40) { ctx.beginPath(); ctx.moveTo(px, gy); ctx.lineTo(px + pw, gy); ctx.stroke(); }

  ctx.fillStyle = '#0f172a'; ctx.font = '800 18px sans-serif';
  ctx.fillText('평면도 (FLOOR PLAN · mm)', px + 18, py + 28);

  const pad = 90;
  const bw = Math.max(geo.bounds.width, 100);
  const bh = Math.max(geo.bounds.height, 100);
  const scale = Math.min((pw - pad * 2) / bw, (ph - pad * 2) / bh);
  const ox = px + (pw - bw * scale) / 2 - geo.bounds.minX * scale;
  const oy = py + 12 + (ph - bh * scale) / 2 - geo.bounds.minY * scale;
  const ptx = x => ox + x * scale;
  const pty = y => oy + y * scale;
  const isCW = geo.signedTwiceArea >= 0;

  if (geo.walls.length >= 3) {
    ctx.fillStyle = 'rgba(37, 99, 235, 0.06)';
    ctx.beginPath();
    geo.vertices.forEach((v, i) => i === 0 ? ctx.moveTo(ptx(v.xMm), pty(v.yMm)) : ctx.lineTo(ptx(v.xMm), pty(v.yMm)));
    ctx.closePath(); ctx.fill();
  }

  geo.walls.forEach(w => {
    const x1 = ptx(w.start.xMm), y1 = pty(w.start.yMm);
    const x2 = ptx(w.end.xMm), y2 = pty(w.end.yMm);
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();

    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = isCW ? dy / len : -dy / len;
    const ny = isCW ? -dx / len : dx / len;
    const lx = (x1 + x2) / 2 + nx * 18;
    const ly = (y1 + y2) / 2 + ny * 18;

    ctx.fillStyle = '#0f172a';
    ctx.font = '800 13px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${w.id} ${fmtNum(w.lengthMm)}`, lx, ly + 4);
  });
  // Extra walls in PNG
  (state.extraWalls || []).forEach(ew => {
    const rad = normDeg(ew.angleDeg) * (Math.PI / 180);
    const x1 = ptx(ew.start.xMm), y1 = pty(ew.start.yMm);
    const x2 = ptx(ew.start.xMm + Math.cos(rad) * ew.lengthMm);
    const y2 = pty(ew.start.yMm + Math.sin(rad) * ew.lengthMm);
    ctx.strokeStyle = '#0284c7'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.fillStyle = '#0284c7'; ctx.font = '800 12px monospace'; ctx.textAlign = 'center';
    ctx.fillText(`${ew.id} ${fmtNum(ew.lengthMm)}`, (x1 + x2) / 2, (y1 + y2) / 2 - 8);
  });

  // Columns in PNG
  (state.columns || []).forEach(c => {
    const sx = ptx(geo.bounds.minX + c.xMm), sy = pty(geo.bounds.minY + c.yMm);
    const sw = Math.max(8, c.wMm * scale), sh = Math.max(8, c.dMm * scale);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)'; ctx.fillRect(sx, sy, sw, sh);
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 2; ctx.strokeRect(sx, sy, sw, sh);
    ctx.fillStyle = '#0f172a'; ctx.font = '800 11px monospace'; ctx.textAlign = 'center';
    ctx.fillText(c.id, sx + sw / 2, sy - 5);
  });
  ctx.textAlign = 'left';

  const gridTop = headerH + planH, cardGap = 20, cardW = (CW - 80 - cardGap) / 2;
  geo.walls.forEach((w, idx) => {
    const col = idx % cols, row = Math.floor(idx / cols);
    const cx = 40 + col * (cardW + cardGap);
    const cy = gridTop + row * (cardH + cardGap);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(cx, cy, cardW, cardH);
    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.8; ctx.strokeRect(cx, cy, cardW, cardH);

    ctx.fillStyle = '#f1f5f9'; ctx.fillRect(cx, cy, cardW, 38);
    ctx.fillStyle = '#0f172a'; ctx.font = '800 16px sans-serif';
    ctx.fillText(`${w.id} (${w.directionSymbol}) 입면도`, cx + 14, cy + 25);
    ctx.textAlign = 'right'; ctx.font = '700 14px monospace'; ctx.fillStyle = '#334155';
    ctx.fillText(`${fmtNum(w.lengthMm)} × ${fmtNum(state.ceilingHeightMm)} mm`, cx + cardW - 14, cy + 25);
    ctx.textAlign = 'left';

    const ex0 = cx + 44, ey0 = cy + 56, ew0 = cardW - 88, eh0 = 185;
    const es = Math.min(ew0 / Math.max(w.lengthMm, 100), eh0 / Math.max(state.ceilingHeightMm, 100));
    const dw = w.lengthMm * es, dh = state.ceilingHeightMm * es;
    const oxE = ex0 + (ew0 - dw) / 2, oyE = ey0 + (eh0 - dh) / 2;
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(oxE, oyE, dw, dh);
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 2; ctx.strokeRect(oxE, oyE, dw, dh);

    w.elevations.forEach(item => {
      const meta = ELEV_TYPES[item.type] || ELEV_TYPES.door;
      const ix = oxE + item.xMm * es, iw = Math.max(item.wMm * es, 3);
      const ih = Math.max(item.hMm * es, 3), iy = oyE + dh - (item.yMm + item.hMm) * es;
      ctx.fillStyle = meta.fill; ctx.fillRect(ix, iy, iw, ih);
      ctx.strokeStyle = meta.stroke; ctx.lineWidth = 1.8; ctx.strokeRect(ix, iy, iw, ih);
    });

    ctx.fillStyle = '#475569'; ctx.font = '600 12px sans-serif';
    const summary = w.elevations.length === 0
      ? '입면 요소 없음'
      : w.elevations.map(e => `${(ELEV_TYPES[e.type] || ELEV_TYPES.door).label}(${fmtNum(e.wMm)}×${fmtNum(e.hMm)})`).join(' · ');
    ctx.fillText(summary.slice(0, 72), cx + 14, cy + cardH - 18);
  });

  ctx.fillStyle = '#64748b'; ctx.font = '600 14px monospace'; ctx.textAlign = 'center';
  ctx.fillText('HASHIN Measure · hasin-measure/v1 · Bosch GLM 50-27 CG Prototype', CW / 2, CH - 20);

  canvas.toBlob(blob => {
    if (!blob) { showToast('PNG 생성 실패'); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = safeFilename(state.roomName, 'png');
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    showToast('PNG 도면 저장 완료');
  }, 'image/png');
}
