// HASIN Measure v1.0.0 — Full-Screen CAD SVG Renderer
// ============================================================
// Rendering (Full-Screen CAD + Anti-Collision Dimension Labels)
// ============================================================
function getWallLineInfo(geo, wallId) {
  const w = (geo.walls || []).find(item => item.id === wallId);
  if (!w) return null;
  const dx = w.end.xMm - w.start.xMm;
  const dy = w.end.yMm - w.start.yMm;
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) return null;
  const ux = dx / len, uy = dy / len;
  let nx = -uy, ny = ux;
  const center = findSafeLabelPoint(geo);
  const mx = (w.start.xMm + w.end.xMm) / 2;
  const my = (w.start.yMm + w.end.yMm) / 2;
  if ((center.xMm - mx) * nx + (center.yMm - my) * ny < 0) {
    nx = -nx; ny = -ny;
  }
  return { wall: w, ux, uy, nx, ny };
}

function solveColumnFromRefWalls(geo, col) {
  const infoA = col.refWallA ? getWallLineInfo(geo, col.refWallA) : null;
  const infoB = col.refWallB ? getWallLineInfo(geo, col.refWallB) : null;
  if (!infoA || !infoB) {
    return {
      xMm: (geo.bounds.minX || 0) + (col.xMm || 0),
      yMm: (geo.bounds.minY || 0) + (col.yMm || 0),
      parallelFallback: false,
      footA: null, footB: null
    };
  }
  const dA = Number.isFinite(col.distA) ? col.distA : 0;
  const dB = Number.isFinite(col.distB) ? col.distB : 0;
  const pAx = infoA.wall.start.xMm + infoA.nx * dA;
  const pAy = infoA.wall.start.yMm + infoA.ny * dA;
  const pBx = infoB.wall.start.xMm + infoB.nx * dB;
  const pBy = infoB.wall.start.yMm + infoB.ny * dB;
  const det = infoA.ux * infoB.uy - infoA.uy * infoB.ux;
  if (Math.abs(det) < 1e-4) {
    return {
      xMm: (geo.bounds.minX || 0) + (col.xMm || 0),
      yMm: (geo.bounds.minY || 0) + (col.yMm || 0),
      parallelFallback: true,
      footA: null, footB: null
    };
  }
  const rx = pBx - pAx, ry = pBy - pAy;
  const t = (rx * infoB.uy - ry * infoB.ux) / det;
  const ix = pAx + t * infoA.ux;
  const iy = pAy + t * infoA.uy;
  // Center column around intersection? No: place reference corner at intersection offset inward nicely
  const cx = ix - col.wMm / 2;
  const cy = iy - col.dMm / 2;
  const footAt = (info, px, py) => {
    const s = (px - info.wall.start.xMm) * info.ux + (py - info.wall.start.yMm) * info.uy;
    return {
      xMm: info.wall.start.xMm + info.ux * s,
      yMm: info.wall.start.yMm + info.uy * s
    };
  };
  return {
    xMm: cx,
    yMm: cy,
    refPt: { xMm: ix, yMm: iy },
    parallelFallback: false,
    footA: footAt(infoA, ix, iy),
    footB: footAt(infoB, ix, iy),
    distA: dA,
    distB: dB
  };
}

function snapExtraWallStartPoint(screenX, screenY, geo) {
  const ring = getCleanRing(geo);
  let bestV = null, bestVd = 28;
  ring.forEach(v => {
    const sx = v.xMm * cam.scale + cam.tx;
    const sy = v.yMm * cam.scale + cam.ty;
    const d = Math.hypot(screenX - sx, screenY - sy);
    if (d < bestVd) { bestVd = d; bestV = { xMm: Math.round(v.xMm), yMm: Math.round(v.yMm), kind: 'vertex' }; }
  });
  if (bestV) return bestV;

  let bestW = null, bestWd = 20;
  (geo.walls || []).forEach(w => {
    const x1 = w.start.xMm * cam.scale + cam.tx;
    const y1 = w.start.yMm * cam.scale + cam.ty;
    const x2 = w.end.xMm * cam.scale + cam.tx;
    const y2 = w.end.yMm * cam.scale + cam.ty;
    const dx = x2 - x1, dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1) return;
    let t = ((screenX - x1) * dx + (screenY - y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    if (Math.abs(t - 0.5) < 0.08) t = 0.5;
    const px = x1 + t * dx, py = y1 + t * dy;
    const d = Math.hypot(screenX - px, screenY - py);
    if (d < bestWd) {
      bestWd = d;
      bestW = {
        xMm: Math.round(w.start.xMm + t * (w.end.xMm - w.start.xMm)),
        yMm: Math.round(w.start.yMm + t * (w.end.yMm - w.start.yMm)),
        kind: 'wall'
      };
    }
  });
  if (bestW) return bestW;

  const rawX = (screenX - cam.tx) / cam.scale;
  const rawY = (screenY - cam.ty) / cam.scale;
  return {
    xMm: Math.round(rawX / 50) * 50,
    yMm: Math.round(rawY / 50) * 50,
    kind: 'grid'
  };
}

function renderAll() {
  const geo = computeGeometry();
  renderPillsAndSheets(geo);
  renderFloorSvg(geo);
  if ($('elevBackdrop').classList.contains('open')) {
    renderElevationSheet(geo);
  }
}

function renderPillsAndSheets(geo) {
  $('pillRoomName').textContent = state.roomName || '공간';
  $('pillAreaMetric').textContent = `${geo.areaSqm.toFixed(2)}㎡`;

  // Bottom dock contextual tiny icons
  const isCont = state.mode === 'continuous';
  $('dockUndoBtn').style.display = isCont && geo.walls.length > 0 ? 'inline-flex' : 'none';
  $('dockClosePolyBtn').style.display = isCont && geo.walls.length >= 2 && geo.closureErrorMm > 0 ? 'inline-flex' : 'none';
  const ewBtn = $('extraWallToggleBtn');
  const ewHintPill = $('extraWallHintPill');
  if (ewHintPill) {
    ewHintPill.classList.toggle('show', Boolean(state.extraWallMode));
    const ht = $('extraWallHintText');
    if (ht) ht.textContent = state.extraWallStartPt ? '드래그로 방향 → mm 입력' : '시작점 탭';
  }
  if (ewBtn) {
    ewBtn.classList.toggle('active-mode', state.extraWallMode);
    ewBtn.setAttribute('aria-label', state.extraWallMode ? '추가 벽 그리는 중 (탭해서 종료)' : '추가 벽');
    ewBtn.title = state.extraWallMode ? '추가 벽 그리는 중' : '추가 벽';
  }
  const vmPlan = $('vmPlanBtn');
  const vmElev = $('vmElevBtn');
  const elevHint = $('elevModeHint');
  if (vmPlan && vmElev) {
    const isElev = state.viewMode === 'elev';
    vmPlan.classList.toggle('active', !isElev);
    vmElev.classList.toggle('active', isElev);
    vmPlan.setAttribute('aria-selected', String(!isElev));
    vmElev.setAttribute('aria-selected', String(isElev));
    if (elevHint) elevHint.classList.toggle('show', isElev);
  }
  const closeBtn = $('contCloseBtn');
  if (closeBtn) {
    const closedNow = isCont && isEffectivelyClosed(geo);
    closeBtn.textContent = closedNow ? '이어 그리기' : '닫기';
    closeBtn.className = closedNow ? 'slim-btn angle-act action-wrap' : 'slim-btn action-wrap';
  }

  // Room Sheet
  $('roomNameInput').value = state.roomName;
  $('globalHInput').value = String(state.ceilingHeightMm);
  $('statArea').textContent = `${geo.areaSqm.toFixed(2)}㎡ / ${geo.areaPyeong.toFixed(2)}평`;
  $('statPerim').textContent = `${geo.perimeterM.toFixed(2)}m · ${geo.walls.length}개`;
  const clEl = $('statClosure');
  clEl.textContent = `Δ${fmtNum(geo.closureErrorMm)} mm`;
  clEl.className = 'stat-v ' + (geo.closureErrorMm === 0 ? 'ok' : (geo.closureErrorMm <= 30 ? 'warn' : 'err'));
  $('statElev').textContent = `${geo.totalElevCount}개`;

  const isRect = state.mode === 'rect';
  $('modeRectBtn').classList.toggle('active', isRect);
  $('modeContBtn').classList.toggle('active', !isRect);
  $('rectDrawerControls').style.display = isRect ? 'grid' : 'none';
  $('contDrawerControls').style.display = isRect ? 'none' : 'flex';

  $('rectW').value = String(state.rect.W);
  $('rectD').value = String(state.rect.D);
  $('rectH').value = String(state.ceilingHeightMm);

  document.querySelectorAll('[data-rect-box]').forEach(box => {
    box.classList.toggle('active', box.dataset.rectBox === state.rectTarget);
  });

  // Sound badge
  const sb = $('soundBadge');
  sb.textContent = state.soundEnabled ? 'ON' : 'OFF';
  sb.className = 'menu-badge' + (state.soundEnabled ? ' on' : '');

  const db = $('diagGuideBadge');
  if (db) {
    db.textContent = state.showDiagGuide ? 'ON' : 'OFF';
    db.className = 'menu-badge' + (state.showDiagGuide ? ' cyan' : '');
  }
  const tMin = $('tolMinBtn'), tPlan = $('tolPlanBtn');
  if (tMin && tPlan) {
    const isPlan = state.toleranceMode === 'plan';
    tMin.classList.toggle('active', !isPlan);
    tPlan.classList.toggle('active', isPlan);
  }
  const ww = $('warpWarnPill');
  if (ww) {
    const tolEval = evaluateClosureTolerance(geo);
    ww.classList.toggle('show', tolEval.warped && geo.walls.length >= 3);
    if (tolEval.warped && $('warpWarnText')) {
      $('warpWarnText').textContent = `⚠ 벽 틀어짐 Δ${fmtNum(tolEval.errMm)}mm`;
    }
  }
  const qp = $('diagQuickPill');
  if (qp) {
    qp.style.display = geo.walls.length >= 4 ? 'inline-flex' : 'none';
    qp.style.background = state.showDiagGuide ? 'rgba(252, 211, 77, 0.18)' : 'var(--surface)';
    $('diagQuickLabel').textContent = state.showDiagGuide ? '대각선 ON' : '대각선';
  }
}

function renderFloorSvg(geo) {
  if ($('pillAreaMetric') && geo && Number.isFinite(geo.areaSqm)) {
    $('pillAreaMetric').textContent = `${geo.areaSqm.toFixed(2)}㎡`;
  }
  const svg = $('floorSvg');
  const vw = window.innerWidth || 884;
  const vh = window.innerHeight || 900;
  svg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);

  const tx = x => x * cam.scale + cam.tx;
  const ty = y => y * cam.scale + cam.ty;

  if (geo.walls.length === 0) {
    const ox = tx(0);
    const oy = ty(0);
    let emptyHtml = `
      <circle cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="22" fill="rgba(56, 189, 248, 0.14)"/>
      <circle cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="10" fill="rgba(56, 189, 248, 0.30)"/>
      <circle cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="5.5" fill="#93C5FD" stroke="#131720" stroke-width="2"/>
    `;
    if (dragDirPreview && Number.isFinite(dragDirPreview.deg)) {
      const rad = dragDirPreview.deg * (Math.PI / 180);
      const dx = Math.cos(rad), dy = Math.sin(rad);
      const sym = angleToSymbol(dragDirPreview.deg);
      const rayLen = Math.max(72, Math.min(220, dragDirPreview.distPx * 1.4));
      const ex = ox + dx * rayLen;
      const ey = oy + dy * rayLen;
      const lx = ex + dx * 30;
      const ly = ey + dy * 30;
      emptyHtml += `
        <line x1="${ox.toFixed(1)}" y1="${oy.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="#93C5FD" stroke-width="3" stroke-dasharray="8 6" stroke-linecap="round"/>
        <circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="4.5" fill="#93C5FD"/>
        <text x="${lx.toFixed(1)}" y="${(ly + 5).toFixed(1)}" text-anchor="middle" fill="#93C5FD" font-size="14" font-weight="600" class="cad-dim-text">${sym} ${dragDirPreview.deg}°</text>
      `;
    } else {
      emptyHtml += `
        <text x="${ox.toFixed(1)}" y="${(oy + 42).toFixed(1)}" text-anchor="middle" fill="#94A3B8" font-size="13.5" font-weight="700" opacity="0.72">손가락을 밀어 첫 벽 방향 선택</text>
      `;
    }
    svg.innerHTML = emptyHtml;
    return;
  }

  // Determine consistent outward orientation sign
  const isCW = geo.signedTwiceArea >= 0;
  const centX = tx(geo.centroid.xMm);
  const centY = ty(geo.centroid.yMm);

  let html = '';

  // Subtle polygon fill
  if (geo.walls.length >= 3) {
    const pts = geo.vertices.map(v => `${tx(v.xMm).toFixed(1)},${ty(v.yMm).toFixed(1)}`).join(' ');
    html += `<polygon points="${pts}" fill="rgba(165, 180, 252, 0.08)" stroke="none"/>`;

    // Subtle center label only if bounding box is big enough
    const boxW = geo.bounds.width * cam.scale;
    const boxH = geo.bounds.height * cam.scale;
    if (boxW > 110 && boxH > 80) {
      const safePt = findSafeLabelPoint(geo);
      const labelX = tx(safePt.xMm);
      const labelY = ty(safePt.yMm);
      html += `<text x="${labelX.toFixed(1)}" y="${(labelY - 4).toFixed(1)}" text-anchor="middle" fill="#CBD5E1" font-size="13.5" font-weight="600" opacity="0.60" class="cad-dim-id">${escapeHtml(state.roomName || '공간')}</text>`;
      html += `<text x="${labelX.toFixed(1)}" y="${(labelY + 12).toFixed(1)}" text-anchor="middle" fill="#94A3B8" font-size="11" font-weight="600" opacity="0.70" class="cad-dim-text">${geo.areaSqm.toFixed(2)}㎡ (${geo.areaPyeong.toFixed(2)}평)</text>`;
    }

    const allDiags = getAllActiveDiagonals(geo);
    if (allDiags.length > 0) {
      allDiags.forEach(dg => {
        const x1 = tx(dg.start.xMm), y1 = ty(dg.start.yMm);
        const x2 = tx(dg.end.xMm), y2 = ty(dg.end.yMm);
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        const recorded = dg.isCustom ? Number(dg.actualMm) : Number(state.diagChecks[dg.id]);
        const hasRec = Number.isFinite(recorded) && recorded > 0;
        const diff = hasRec ? recorded - dg.lengthMm : 0;
        const baseCol = dg.isCustom ? '#93C5FD' : '#FCD34D';
        const strokeCol = hasRec ? (Math.abs(diff) <= 5 ? '#86EFAC' : (Math.abs(diff) <= 15 ? '#FCD34D' : '#FDA4AF')) : baseCol;
        const lblText = hasRec
          ? `${dg.id} ${fmtNum(dg.lengthMm)} (${diff >= 0 ? '+' : ''}${diff})`
          : `${dg.id} ${fmtNum(dg.lengthMm)}`;

        html += `<g data-diag-id="${dg.id}" style="cursor:pointer;">`;
        html += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="transparent" stroke-width="24"/>`;
        html += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${strokeCol}" stroke-width="${dg.isCustom ? '2.1' : '1.8'}" stroke-dasharray="6 4" opacity="0.90"/>`;
        html += `<text x="${mx.toFixed(1)}" y="${(my + 4).toFixed(1)}" text-anchor="middle" font-size="10.5" fill="${strokeCol}" class="cad-dim-text">${lblText}</text>`;
        html += `</g>`;
      });
    }
  }

  // Collect all labels for collision avoidance pass
  const labels = [];

  // Subtle near-closed gap indicator ONLY when walls >= 3 and endpoint is within 500mm of origin
  // (avoids distracting red line crossing the room during active drawing; full Δmm stays in top-left sheet)
  if (geo.walls.length >= 3 && geo.closureErrorMm > 0 && geo.closureErrorMm <= 500) {
    const last = geo.vertices[geo.vertices.length - 1];
    const x1 = tx(last.xMm), y1 = ty(last.yMm);
    const x2 = tx(0), y2 = ty(0);
    html += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#FDA4AF" stroke-width="1.5" stroke-dasharray="4 4" opacity="0.65"/>`;
    labels.push({
      kind: 'closure',
      text: `Δ${fmtNum(geo.closureErrorMm)}`,
      x: (x1 + x2) / 2,
      y: (y1 + y2) / 2 - 14,
      nx: 0,
      ny: -1,
      w: 54,
      h: 16,
      angle: 0,
      color: '#FDA4AF'
    });
  }

  // Wall lines + label descriptors
  geo.walls.forEach(w => {
    const x1 = tx(w.start.xMm), y1 = ty(w.start.yMm);
    const x2 = tx(w.end.xMm), y2 = ty(w.end.yMm);
    const isSel = w.id === state.selectedWallId;
    const stroke = isSel ? '#93C5FD' : '#E6ECF5';
    const sw = isSel ? 5.2 : 3.4;

    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const segLenPx = Math.hypot(dx, dy) || 1;

    // Outward unit normal based on polygon winding
    let nx = isCW ? (dy / segLenPx) : (-dy / segLenPx);
    let ny = isCW ? (-dx / segLenPx) : (dx / segLenPx);

    // For open/degenerate shapes, flip if pointing directly into centroid
    if (geo.closureErrorMm > 200) {
      const toCentX = centX - mx;
      const toCentY = centY - my;
      if ((nx * toCentX + ny * toCentY) > 0 && Math.hypot(toCentX, toCentY) > 16) {
        nx = -nx;
        ny = -ny;
      }
    }

    // Compute upright rotation angle along wall
    let angleDeg = Math.atan2(dy, dx) * (180 / Math.PI);
    if (angleDeg > 90) angleDeg -= 180;
    if (angleDeg < -90) angleDeg += 180;
    // Snap tiny rounding noise for crisp CAD look
    if (Math.abs(angleDeg) < 2) angleDeg = 0;
    if (Math.abs(Math.abs(angleDeg) - 90) < 2) angleDeg = angleDeg < 0 ? -90 : 90;

    const offsetPx = 15;
    const isVert = Math.abs(angleDeg) > 45;
    const labelStr = fmtNum(w.lengthMm);
    const showId = false;
    const textW = Math.max(38, labelStr.length * 7.2 + (showId ? 24 : 8));
    const textH = 16;

    labels.push({
      kind: 'wall',
      id: w.id,
      text: labelStr,
      showId,
      x: mx + nx * offsetPx,
      y: my + ny * offsetPx,
      nx,
      ny,
      w: isVert ? textH : textW,
      h: isVert ? textW : textH,
      angle: angleDeg,
      color: isSel ? '#93C5FD' : '#CBD5E1',
      isSel
    });

    html += `<g data-wall-id="${w.id}" style="cursor:pointer;">`;
    html += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="transparent" stroke-width="38"/>`;
    html += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;

    // Clean tiny orange dot indicator if wall has elevation items
    if (w.elevations.length > 0) {
      const dotX = mx - nx * 9;
      const dotY = my - ny * 9;
      html += `<circle cx="${dotX.toFixed(1)}" cy="${dotY.toFixed(1)}" r="4.5" fill="#FCD34D" stroke="#131720" stroke-width="1.5"/>`;
    }
    html += `</g>`;
  });

  // Iterative collision avoidance pass in screen px
  for (let iter = 0; iter < 14; iter++) {
    let moved = false;
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i];
        const b = labels[j];
        const pad = 4;
        const overlapX = (a.w / 2 + b.w / 2 + pad) - Math.abs(a.x - b.x);
        const overlapY = (a.h / 2 + b.h / 2 + pad) - Math.abs(a.y - b.y);
        if (overlapX > 0 && overlapY > 0) {
          moved = true;
          // Prefer pushing along the smaller overlap axis
          if (overlapX < overlapY) {
            const dir = a.x <= b.x ? -1 : 1;
            const shift = overlapX * 0.55;
            a.x += dir * shift;
            b.x -= dir * shift;
          } else {
            const dir = a.y <= b.y ? -1 : 1;
            const shift = overlapY * 0.55;
            a.y += dir * shift;
            b.y -= dir * shift;
          }
        }
      }
    }
    if (!moved) break;
  }

  // Render de-collided single-line CAD labels
  labels.forEach(lb => {
    if (lb.kind === 'closure') {
      html += `<text x="${lb.x.toFixed(1)}" y="${(lb.y + 4).toFixed(1)}" text-anchor="middle" font-size="11.5" fill="${lb.color}" class="cad-dim-text">${lb.text}</text>`;
    } else {
      const tr = lb.angle !== 0 ? ` transform="rotate(${lb.angle.toFixed(1)} ${lb.x.toFixed(1)} ${lb.y.toFixed(1)})"` : '';
      const fullText = lb.showId ? `${lb.id} ${lb.text}` : lb.text;
      const idAlpha = lb.isSel ? '0.92' : '0.58';
      html += `<g data-label-wall="${lb.id}"${tr}>`;
      html += `<text x="${lb.x.toFixed(1)}" y="${(lb.y - 10.5).toFixed(1)}" text-anchor="middle" fill="rgba(253, 164, 175, ${idAlpha})" class="cad-wall-id-tag">${lb.id}</text>`;
      html += `<text x="${lb.x.toFixed(1)}" y="${(lb.y + 4).toFixed(1)}" text-anchor="middle" font-size="${lb.isSel ? '12.5' : '11.5'}" fill="${lb.color}" class="cad-dim-text">${lb.text}</text>`;
      html += `</g>`;
    }
  });

  // Interactive corner vertex dots (tap 2 non-adjacent corners to add custom diagonal C#)
  const ringVerts = getCleanRing(geo);
  geo.vertices.forEach((v, idx) => {
    const vx = tx(v.xMm), vy = ty(v.yMm);
    const isDupEnd = ringVerts.length >= 4 && idx === geo.vertices.length - 1;
    if (isDupEnd) return;
    const isPending = state.diagPendingVertexIdx === idx;
    if (isPending) {
      html += `<circle cx="${vx.toFixed(1)}" cy="${vy.toFixed(1)}" r="15" fill="rgba(165, 180, 252, 0.22)" stroke="#93C5FD" stroke-width="2" pointer-events="none"/>`;
    }
    if (idx === 0) {
      html += `<circle cx="${vx.toFixed(1)}" cy="${vy.toFixed(1)}" r="6" fill="#86EFAC" stroke="#131720" stroke-width="2" pointer-events="none"/>`;
    } else {
      html += `<circle cx="${vx.toFixed(1)}" cy="${vy.toFixed(1)}" r="4" fill="#131720" stroke="${isPending ? '#93C5FD' : '#E6ECF5'}" stroke-width="1.8" pointer-events="none"/>`;
    }
    if (ringVerts.length >= 4) {
      html += `<circle cx="${vx.toFixed(1)}" cy="${vy.toFixed(1)}" r="22" fill="transparent" data-vertex-idx="${idx}" style="cursor:pointer;"/>`;
    }
  });

  // Independent Extra Walls (P1, P2...)
  (state.extraWalls || []).forEach(ew => {
    const rad = normDeg(ew.angleDeg) * (Math.PI / 180);
    const exMm = ew.start.xMm + Math.cos(rad) * ew.lengthMm;
    const eyMm = ew.start.yMm + Math.sin(rad) * ew.lengthMm;
    const x1 = tx(ew.start.xMm), y1 = ty(ew.start.yMm);
    const x2 = tx(exMm), y2 = ty(eyMm);
    const isSel = ew.id === state.selectedWallId;
    const col = isSel ? '#93C5FD' : '#7DD3FC';
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    let ang = Math.atan2(y2 - y1, x2 - x1) * (180 / Math.PI);
    if (ang > 90) ang -= 180;
    if (ang < -90) ang += 180;
    const tr = Math.abs(ang) > 2 ? ` transform="rotate(${ang.toFixed(1)} ${mx.toFixed(1)} ${(my - 10).toFixed(1)})"` : '';
    html += `<g data-extra-wall-id="${ew.id}" style="cursor:pointer;">`;
    html += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="transparent" stroke-width="34"/>`;
    html += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${col}" stroke-width="${isSel ? '5' : '3.5'}" stroke-linecap="round"/>`;
    html += `<circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="3.5" fill="#131720" stroke="${col}" stroke-width="1.8"/>`;
    html += `<circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="3.5" fill="#131720" stroke="${col}" stroke-width="1.8"/>`;
    html += `<text x="${mx.toFixed(1)}" y="${(my - 21).toFixed(1)}" text-anchor="middle" fill="rgba(253, 164, 175, ${isSel ? '0.92' : '0.58'})" class="cad-wall-id-tag">${ew.id}</text>`;
    html += `<text x="${mx.toFixed(1)}" y="${(my - 8).toFixed(1)}" text-anchor="middle" font-size="11" fill="${col}" class="cad-dim-text"${tr}>${fmtNum(ew.lengthMm)}</text>`;
    html += `</g>`;
  });

  // Freestanding Columns (K1, K2...)
  (state.columns || []).forEach(c => {
    const solved = solveColumnFromRefWalls(geo, c);
    const cx0 = solved.xMm;
    const cy0 = solved.yMm;
    const sx = tx(cx0), sy = ty(cy0);
    const sw = Math.max(10, c.wMm * cam.scale);
    const sh = Math.max(10, c.dMm * cam.scale);
    const isSel = c.id === state.activeColId && ($('colBottomBar') && $('colBottomBar').classList.contains('open'));
    const stroke = isSel ? '#93C5FD' : '#CBD5E1';
    html += `<g data-col-id="${c.id}" style="cursor:pointer;">`;
    if (isSel && solved.footA && solved.footB && solved.refPt) {
      const rx = tx(solved.refPt.xMm), ry = ty(solved.refPt.yMm);
      const fAx = tx(solved.footA.xMm), fAy = ty(solved.footA.yMm);
      const fBx = tx(solved.footB.xMm), fBy = ty(solved.footB.yMm);
      html += `<line x1="${fAx.toFixed(1)}" y1="${fAy.toFixed(1)}" x2="${rx.toFixed(1)}" y2="${ry.toFixed(1)}" stroke="#86EFAC" stroke-width="1.3" stroke-dasharray="4 3" opacity="0.82"/>`;
      html += `<text x="${((fAx + rx) / 2).toFixed(1)}" y="${(((fAy + ry) / 2) - 4).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#86EFAC" class="cad-dim-text">${fmtNum(solved.distA)}</text>`;
      html += `<line x1="${fBx.toFixed(1)}" y1="${fBy.toFixed(1)}" x2="${rx.toFixed(1)}" y2="${ry.toFixed(1)}" stroke="#FCD34D" stroke-width="1.3" stroke-dasharray="4 3" opacity="0.82"/>`;
      html += `<text x="${((fBx + rx) / 2).toFixed(1)}" y="${(((fBy + ry) / 2) - 4).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#FCD34D" class="cad-dim-text">${fmtNum(solved.distB)}</text>`;
    } else if (isSel) {
      const bx = tx(geo.bounds.minX), by = ty(geo.bounds.minY);
      html += `<line x1="${bx.toFixed(1)}" y1="${(sy + sh / 2).toFixed(1)}" x2="${sx.toFixed(1)}" y2="${(sy + sh / 2).toFixed(1)}" stroke="#93C5FD" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.7"/>`;
      html += `<line x1="${(sx + sw / 2).toFixed(1)}" y1="${by.toFixed(1)}" x2="${(sx + sw / 2).toFixed(1)}" y2="${sy.toFixed(1)}" stroke="#93C5FD" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.7"/>`;
    }
    html += `<rect x="${sx.toFixed(1)}" y="${sy.toFixed(1)}" width="${sw.toFixed(1)}" height="${sh.toFixed(1)}" rx="3" fill="rgba(148, 163, 184, 0.28)" stroke="${stroke}" stroke-width="${isSel ? '2.2' : '1.6'}"/>`;
    html += `<line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${(sx + sw).toFixed(1)}" y2="${(sy + sh).toFixed(1)}" stroke="${stroke}" stroke-width="1" opacity="0.5"/>`;
    html += `<line x1="${(sx + sw).toFixed(1)}" y1="${sy.toFixed(1)}" x2="${sx.toFixed(1)}" y2="${(sy + sh).toFixed(1)}" stroke="${stroke}" stroke-width="1" opacity="0.5"/>`;
    html += `<text x="${(sx + sw / 2).toFixed(1)}" y="${(sy - 5).toFixed(1)}" text-anchor="middle" font-size="10" fill="${stroke}" class="cad-dim-text">${c.id}</text>`;
    html += `</g>`;
  });

  // Glowing pastel-mint start crosshair for 추가 벽 mode
  if (state.extraWallMode && state.extraWallStartPt) {
    const px = tx(state.extraWallStartPt.xMm);
    const py = ty(state.extraWallStartPt.yMm);
    html += `<g pointer-events="none">`;
    html += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="14" fill="rgba(134, 239, 172, 0.16)" stroke="#86EFAC" stroke-width="1.5" stroke-dasharray="3 3"/>`;
    html += `<line x1="${(px - 18).toFixed(1)}" y1="${py.toFixed(1)}" x2="${(px + 18).toFixed(1)}" y2="${py.toFixed(1)}" stroke="#86EFAC" stroke-width="1.2" opacity="0.7"/>`;
    html += `<line x1="${px.toFixed(1)}" y1="${(py - 18).toFixed(1)}" x2="${px.toFixed(1)}" y2="${(py + 18).toFixed(1)}" stroke="#86EFAC" stroke-width="1.2" opacity="0.7"/>`;
    html += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.5" fill="#86EFAC"/>`;
    html += `</g>`;
  }

  // Live finger-drag cyan dashed direction preview ray from active endpoint
  if (dragDirPreview && isContinuousOpen(geo) && Number.isFinite(dragDirPreview.deg)) {
    const anchorPt = state.extraWallMode && state.extraWallStartPt
      ? state.extraWallStartPt
      : geo.vertices[geo.vertices.length - 1];
    const sx = tx(anchorPt.xMm);
    const sy = ty(anchorPt.yMm);
    const rad = dragDirPreview.deg * (Math.PI / 180);
    const dx = Math.cos(rad), dy = Math.sin(rad);
    const sym = angleToSymbol(dragDirPreview.deg);
    const rayLen = Math.max(68, Math.min(220, dragDirPreview.distPx * 1.4));
    const ex = sx + dx * rayLen;
    const ey = sy + dy * rayLen;
    const lx = ex + dx * 30;
    const ly = ey + dy * 30;
    html += `
      <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="10" fill="rgba(165, 180, 252, 0.24)" pointer-events="none"/>
      <line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="#93C5FD" stroke-width="3" stroke-dasharray="8 6" stroke-linecap="round" pointer-events="none"/>
      <circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="4.5" fill="#93C5FD" pointer-events="none"/>
      <text x="${lx.toFixed(1)}" y="${(ly + 5).toFixed(1)}" text-anchor="middle" fill="#93C5FD" font-size="14" font-weight="600" class="cad-dim-text">${sym} ${dragDirPreview.deg}°</text>
    `;
  } else if (isContinuousOpen(geo)) {
    const last = geo.vertices[geo.vertices.length - 1];
    const sx = tx(last.xMm);
    const sy = ty(last.yMm);
    html += `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="8" fill="rgba(165, 180, 252, 0.22)" pointer-events="none"/>`;
    html += `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="4" fill="#93C5FD" pointer-events="none"/>`;
  }

  svg.innerHTML = html;

  svg.querySelectorAll('[data-vertex-idx]').forEach(c => {
    c.addEventListener('click', (e) => {
      if (dragMoved || (Date.now() - lastDirDragEndAt < 240)) return;
      e.stopPropagation();
      handleVertexTap(Number(c.getAttribute('data-vertex-idx')));
    });
  });

  svg.querySelectorAll('[data-diag-id]').forEach(g => {
    g.addEventListener('click', (e) => {
      if (dragMoved || (Date.now() - lastDirDragEndAt < 240)) return;
      e.stopPropagation();
      openDiagModal(g.getAttribute('data-diag-id'));
    });
  });

  svg.querySelectorAll('[data-col-id]').forEach(g => {
    g.addEventListener('click', (e) => {
      if (dragMoved || (Date.now() - lastDirDragEndAt < 240)) return;
      e.stopPropagation();
      if (window.openColModal) window.openColModal(g.getAttribute('data-col-id'));
    });
  });

  svg.querySelectorAll('[data-extra-wall-id]').forEach(g => {
    g.addEventListener('click', (e) => {
      if (dragMoved || (Date.now() - lastDirDragEndAt < 240)) return;
      e.stopPropagation();
      onWallTap(g.getAttribute('data-extra-wall-id'));
    });
  });

  svg.querySelectorAll('[data-wall-id]').forEach(g => {
    g.addEventListener('click', (e) => {
      if (dragMoved || (Date.now() - lastDirDragEndAt < 240)) return;
      e.stopPropagation();
      const tappedWId = g.getAttribute('data-wall-id');
      if (state.colPickTarget && state.activeColId && $('colBottomBar') && $('colBottomBar').classList.contains('open')) {
        pickColumnRefWall(tappedWId);
      } else {
        onWallTap(tappedWId);
      }
    });
  });
}
