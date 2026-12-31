// HASIN Measure v2.3.0 — Monochrome 2D Architectural Plan Symbols (All 24 Catalog Items)
(function (root) {
  'use strict';

  const LABEL_TO_KEY = {
    '방문': 'door',
    '미닫이문': 'slide_door',
    '중문': 'mid_door',
    '창문': 'window',
    '양변기': 'toilet',
    '세면대': 'basin',
    '싱크볼': 'sink_bowl',
    '욕조': 'tub',
    '샤워파티션': 'shower_part',
    '샤워기': 'shower_head',
    '콘센트': 'outlet',
    '스위치': 'switch',
    '분전반': 'panel',
    '붙박이장': 'builtin',
    '소파': 'sofa',
    '신발장': 'shoe',
    '하부장': 'base_cab',
    '상부장': 'upper_cab',
    '키큰장/냉장고장': 'tall_cab',
    '키큰장': 'tall_cab',
    '냉장고장': 'tall_cab',
    '아일랜드': 'island',
    '후드': 'hood',
    '쿡탑': 'cooktop',
    '기둥': 'column',
    '보': 'beam'
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function resolveKey(o) {
    if (o && o.itemKey && typeof o.itemKey === 'string') return o.itemKey;
    const lbl = o && o.label ? String(o.label).trim() : '';
    if (LABEL_TO_KEY[lbl]) return LABEL_TO_KEY[lbl];
    for (const k of Object.keys(LABEL_TO_KEY)) {
      if (lbl && lbl.includes(k)) return LABEL_TO_KEY[k];
    }
    return '';
  }

  function fmtDim(n) {
    return Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '0';
  }

  function drawSymbolGeometry(key, w, h, stroke, sw, fill) {
    const f = fill || 'rgba(255,255,255,0.03)';
    const thin = Math.max(1.0, sw * 0.72).toFixed(2);
    const med = sw.toFixed(2);
    const dim = '#94A3B8';
    const parts = [];

    switch (key) {
      case 'door': {
        const r = Math.max(12, Math.min(w, Math.max(w, h) * 1.1));
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="${f}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<line x1="0" y1="${h}" x2="0" y2="${h + r}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<path d="M ${w} ${h} A ${r} ${r} 0 0 1 0 ${h + r}" fill="none" stroke="${dim}" stroke-width="${thin}" stroke-dasharray="3 2"/>`);
        break;
      }
      case 'slide_door': {
        const hw = w * 0.56;
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="${f}" stroke="${dim}" stroke-width="${thin}" stroke-dasharray="3 2"/>`);
        parts.push(`<rect x="0" y="${(h * 0.16).toFixed(1)}" width="${hw.toFixed(1)}" height="${(h * 0.34).toFixed(1)}" fill="none" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<rect x="${(w - hw).toFixed(1)}" y="${(h * 0.5).toFixed(1)}" width="${hw.toFixed(1)}" height="${(h * 0.34).toFixed(1)}" fill="none" stroke="${stroke}" stroke-width="${med}"/>`);
        break;
      }
      case 'mid_door': {
        const p1 = w / 3;
        const p2 = (w * 2) / 3;
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="${f}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<line x1="${p1.toFixed(1)}" y1="0" x2="${p1.toFixed(1)}" y2="${h}" stroke="${stroke}" stroke-width="${thin}"/>`);
        parts.push(`<line x1="${p2.toFixed(1)}" y1="0" x2="${p2.toFixed(1)}" y2="${h}" stroke="${stroke}" stroke-width="${thin}"/>`);
        parts.push(`<line x1="2" y1="${(h * 0.5).toFixed(1)}" x2="${(w - 2).toFixed(1)}" y2="${(h * 0.5).toFixed(1)}" stroke="${dim}" stroke-width="${thin}" stroke-dasharray="3 2"/>`);
        break;
      }
      case 'window': {
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="none" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<line x1="0" y1="${(h * 0.38).toFixed(1)}" x2="${w}" y2="${(h * 0.38).toFixed(1)}" stroke="${stroke}" stroke-width="${thin}"/>`);
        parts.push(`<line x1="0" y1="${(h * 0.62).toFixed(1)}" x2="${w}" y2="${(h * 0.62).toFixed(1)}" stroke="${stroke}" stroke-width="${thin}"/>`);
        parts.push(`<line x1="${(w * 0.5).toFixed(1)}" y1="0" x2="${(w * 0.5).toFixed(1)}" y2="${h}" stroke="${dim}" stroke-width="${thin}"/>`);
        break;
      }
      case 'toilet': {
        const tankH = Math.max(8, h * 0.28);
        const bowlTop = tankH - 2;
        const bowlH = Math.max(10, h - bowlTop);
        const cx = w * 0.5;
        const cy = bowlTop + bowlH * 0.50;
        const rx = Math.max(6, w * 0.43);
        const ry = bowlH * 0.50;
        const neckW = Math.max(8, w * 0.52);
        parts.push(`<rect x="${(cx - neckW * 0.5).toFixed(1)}" y="${(tankH - 3).toFixed(1)}" width="${neckW.toFixed(1)}" height="8" fill="${f}" stroke="${stroke}" stroke-width="${thin}"/>`);
        parts.push(`<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="${f}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<ellipse cx="${cx.toFixed(1)}" cy="${(cy + ry * 0.08).toFixed(1)}" rx="${(rx * 0.68).toFixed(1)}" ry="${(ry * 0.66).toFixed(1)}" fill="none" stroke="${dim}" stroke-width="${thin}"/>`);
        parts.push(`<rect x="${(w * 0.12).toFixed(1)}" y="0" width="${(w * 0.76).toFixed(1)}" height="${tankH.toFixed(1)}" rx="2.5" fill="rgba(17,23,34,0.92)" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<circle cx="${cx.toFixed(1)}" cy="${(tankH * 0.48).toFixed(1)}" r="${Math.max(1.6, Math.min(w, tankH) * 0.12).toFixed(1)}" fill="none" stroke="${dim}" stroke-width="${thin}"/>`);
        break;
      }
      case 'basin': {
        const r = Math.min(w, h) * 0.18;
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" rx="${r.toFixed(1)}" fill="${f}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<ellipse cx="${(w * 0.5).toFixed(1)}" cy="${(h * 0.58).toFixed(1)}" rx="${(w * 0.36).toFixed(1)}" ry="${(h * 0.30).toFixed(1)}" fill="none" stroke="${dim}" stroke-width="${thin}"/>`);
        parts.push(`<line x1="${(w * 0.5).toFixed(1)}" y1="2" x2="${(w * 0.5).toFixed(1)}" y2="${(h * 0.24).toFixed(1)}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<circle cx="${(w * 0.5).toFixed(1)}" cy="${(h * 0.56).toFixed(1)}" r="${Math.max(1.8, Math.min(w, h) * 0.07).toFixed(1)}" fill="none" stroke="${stroke}" stroke-width="${thin}"/>`);
        break;
      }
      case 'sink_bowl': {
        const padX = w * 0.08;
        const padY = h * 0.14;
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" rx="3" fill="${f}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<rect x="${padX.toFixed(1)}" y="${padY.toFixed(1)}" width="${(w - padX * 2).toFixed(1)}" height="${(h - padY * 2).toFixed(1)}" rx="3" fill="none" stroke="${dim}" stroke-width="${thin}"/>`);
        parts.push(`<line x1="${(w * 0.5).toFixed(1)}" y1="1" x2="${(w * 0.5).toFixed(1)}" y2="${(h * 0.28).toFixed(1)}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<circle cx="${(w * 0.5).toFixed(1)}" cy="${(h * 0.54).toFixed(1)}" r="${Math.max(2, Math.min(w, h) * 0.08).toFixed(1)}" fill="none" stroke="${stroke}" stroke-width="${thin}"/>`);
        break;
      }
      case 'tub': {
        const r = Math.min(w, h) * 0.16;
        const ix = w * 0.07;
        const iy = h * 0.11;
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" rx="${r.toFixed(1)}" fill="${f}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<rect x="${ix.toFixed(1)}" y="${iy.toFixed(1)}" width="${(w - ix * 2).toFixed(1)}" height="${(h - iy * 2).toFixed(1)}" rx="${(r * 0.85).toFixed(1)}" fill="none" stroke="${dim}" stroke-width="${thin}"/>`);
        parts.push(`<circle cx="${(w * 0.82).toFixed(1)}" cy="${(h * 0.5).toFixed(1)}" r="${Math.max(2.2, h * 0.075).toFixed(1)}" fill="none" stroke="${stroke}" stroke-width="${thin}"/>`);
        parts.push(`<line x1="${(w - 2).toFixed(1)}" y1="${(h * 0.5).toFixed(1)}" x2="${(w * 0.90).toFixed(1)}" y2="${(h * 0.5).toFixed(1)}" stroke="${stroke}" stroke-width="${med}"/>`);
        break;
      }
      case 'shower_part': {
        const midY = h * 0.5;
        parts.push(`<rect x="0" y="${(midY - 2).toFixed(1)}" width="${w}" height="4" fill="rgba(255,255,255,0.14)" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<line x1="0" y1="${(midY - 5).toFixed(1)}" x2="0" y2="${(midY + 5).toFixed(1)}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<line x1="${w}" y1="${(midY - 5).toFixed(1)}" x2="${w}" y2="${(midY + 5).toFixed(1)}" stroke="${stroke}" stroke-width="${med}"/>`);
        break;
      }
      case 'shower_head': {
        const cx = w * 0.5;
        const r = Math.max(4, Math.min(w, h) * 0.34);
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" rx="3" fill="${f}" stroke="${dim}" stroke-width="${thin}" stroke-dasharray="2 2"/>`);
        parts.push(`<line x1="${cx.toFixed(1)}" y1="2" x2="${cx.toFixed(1)}" y2="${(h * 0.56).toFixed(1)}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<circle cx="${cx.toFixed(1)}" cy="${(h * 0.62).toFixed(1)}" r="${r.toFixed(1)}" fill="none" stroke="${stroke}" stroke-width="${med}"/>`);
        break;
      }
      case 'outlet': {
        const cx = w * 0.5, cy = h * 0.5;
        const r = Math.max(4.5, Math.min(w, h) * 0.42);
        parts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${f}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<line x1="${(cx - r * 0.35).toFixed(1)}" y1="${(cy - r * 0.3).toFixed(1)}" x2="${(cx - r * 0.35).toFixed(1)}" y2="${(cy + r * 0.3).toFixed(1)}" stroke="${stroke}" stroke-width="${thin}"/>`);
        parts.push(`<line x1="${(cx + r * 0.35).toFixed(1)}" y1="${(cy - r * 0.3).toFixed(1)}" x2="${(cx + r * 0.35).toFixed(1)}" y2="${(cy + r * 0.3).toFixed(1)}" stroke="${stroke}" stroke-width="${thin}"/>`);
        break;
      }
      case 'switch': {
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" rx="2" fill="${f}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<text x="${(w * 0.5).toFixed(1)}" y="${(h * 0.5 + 3).toFixed(1)}" text-anchor="middle" fill="${stroke}" font-size="8.5" font-weight="700" font-family="monospace">S</text>`);
        break;
      }
      case 'panel': {
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" rx="1.5" fill="${f}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<line x1="0" y1="0" x2="${w}" y2="${h}" stroke="${stroke}" stroke-width="${thin}"/>`);
        parts.push(`<line x1="${w}" y1="0" x2="0" y2="${h}" stroke="${stroke}" stroke-width="${thin}"/>`);
        parts.push(`<polygon points="${(w * 0.25).toFixed(1)},${(h * 0.7).toFixed(1)} ${(w * 0.5).toFixed(1)},${(h * 0.25).toFixed(1)} ${(w * 0.75).toFixed(1)},${(h * 0.7).toFixed(1)}" fill="${stroke}" fill-opacity="0.28"/>`);
        break;
      }
      case 'builtin': {
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="${f}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<line x1="0" y1="0" x2="${w}" y2="${h}" stroke="${dim}" stroke-width="${thin}" stroke-dasharray="4 3"/>`);
        parts.push(`<line x1="${w}" y1="0" x2="0" y2="${h}" stroke="${dim}" stroke-width="${thin}" stroke-dasharray="4 3"/>`);
        parts.push(`<line x1="${(w * 0.5).toFixed(1)}" y1="0" x2="${(w * 0.5).toFixed(1)}" y2="${h}" stroke="${stroke}" stroke-width="${thin}"/>`);
        break;
      }
      case 'sofa': {
        const backH = h * 0.26;
        const armW = w * 0.09;
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" rx="4" fill="${f}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<line x1="0" y1="${backH.toFixed(1)}" x2="${w}" y2="${backH.toFixed(1)}" stroke="${stroke}" stroke-width="${thin}"/>`);
        parts.push(`<line x1="${armW.toFixed(1)}" y1="${backH.toFixed(1)}" x2="${armW.toFixed(1)}" y2="${h}" stroke="${stroke}" stroke-width="${thin}"/>`);
        parts.push(`<line x1="${(w - armW).toFixed(1)}" y1="${backH.toFixed(1)}" x2="${(w - armW).toFixed(1)}" y2="${h}" stroke="${stroke}" stroke-width="${thin}"/>`);
        const innerW = w - armW * 2;
        const c1 = armW + innerW / 3;
        const c2 = armW + (innerW * 2) / 3;
        parts.push(`<line x1="${c1.toFixed(1)}" y1="${backH.toFixed(1)}" x2="${c1.toFixed(1)}" y2="${h}" stroke="${dim}" stroke-width="${thin}"/>`);
        parts.push(`<line x1="${c2.toFixed(1)}" y1="${backH.toFixed(1)}" x2="${c2.toFixed(1)}" y2="${h}" stroke="${dim}" stroke-width="${thin}"/>`);
        break;
      }
      case 'shoe': {
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="${f}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<line x1="${(w * 0.5).toFixed(1)}" y1="0" x2="${(w * 0.5).toFixed(1)}" y2="${h}" stroke="${stroke}" stroke-width="${thin}"/>`);
        parts.push(`<line x1="0" y1="${(h * 0.78).toFixed(1)}" x2="${w}" y2="${(h * 0.78).toFixed(1)}" stroke="${dim}" stroke-width="${thin}" stroke-dasharray="3 2"/>`);
        break;
      }
      case 'base_cab': {
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="${f}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<line x1="0" y1="${(h * 0.22).toFixed(1)}" x2="${w}" y2="${(h * 0.22).toFixed(1)}" stroke="${dim}" stroke-width="${thin}"/>`);
        parts.push(`<line x1="${(w * 0.5).toFixed(1)}" y1="${(h * 0.22).toFixed(1)}" x2="${(w * 0.5).toFixed(1)}" y2="${h}" stroke="${dim}" stroke-width="${thin}"/>`);
        break;
      }
      case 'upper_cab': {
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="none" stroke="${stroke}" stroke-width="${med}" stroke-dasharray="5 3"/>`);
        parts.push(`<line x1="${(w * 0.5).toFixed(1)}" y1="0" x2="${(w * 0.5).toFixed(1)}" y2="${h}" stroke="${dim}" stroke-width="${thin}" stroke-dasharray="3 2"/>`);
        break;
      }
      case 'tall_cab': {
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="${f}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<line x1="0" y1="0" x2="${w}" y2="${h}" stroke="${dim}" stroke-width="${thin}"/>`);
        parts.push(`<line x1="${w}" y1="0" x2="0" y2="${h}" stroke="${dim}" stroke-width="${thin}"/>`);
        break;
      }
      case 'island': {
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" rx="3" fill="${f}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<line x1="0" y1="${(h * 0.5).toFixed(1)}" x2="${w}" y2="${(h * 0.5).toFixed(1)}" stroke="${dim}" stroke-width="${thin}" stroke-dasharray="4 3"/>`);
        break;
      }
      case 'hood': {
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="none" stroke="${stroke}" stroke-width="${med}" stroke-dasharray="4 2"/>`);
        parts.push(`<line x1="0" y1="0" x2="${w}" y2="${h}" stroke="${dim}" stroke-width="${thin}"/>`);
        parts.push(`<line x1="${w}" y1="0" x2="0" y2="${h}" stroke="${dim}" stroke-width="${thin}"/>`);
        parts.push(`<circle cx="${(w * 0.5).toFixed(1)}" cy="${(h * 0.5).toFixed(1)}" r="${Math.max(3, Math.min(w, h) * 0.16).toFixed(1)}" fill="none" stroke="${stroke}" stroke-width="${thin}"/>`);
        break;
      }
      case 'cooktop': {
        const r1 = Math.max(3.5, Math.min(w, h) * 0.22);
        const r2 = r1 * 0.78;
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" rx="2" fill="${f}" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<circle cx="${(w * 0.30).toFixed(1)}" cy="${(h * 0.5).toFixed(1)}" r="${r1.toFixed(1)}" fill="none" stroke="${stroke}" stroke-width="${thin}"/>`);
        parts.push(`<circle cx="${(w * 0.70).toFixed(1)}" cy="${(h * 0.36).toFixed(1)}" r="${r2.toFixed(1)}" fill="none" stroke="${stroke}" stroke-width="${thin}"/>`);
        parts.push(`<circle cx="${(w * 0.70).toFixed(1)}" cy="${(h * 0.68).toFixed(1)}" r="${(r2 * 0.78).toFixed(1)}" fill="none" stroke="${dim}" stroke-width="${thin}"/>`);
        break;
      }
      case 'column': {
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="rgba(226,232,240,0.22)" stroke="${stroke}" stroke-width="${med}"/>`);
        parts.push(`<line x1="0" y1="0" x2="${w}" y2="${h}" stroke="${stroke}" stroke-width="${thin}"/>`);
        parts.push(`<line x1="${w}" y1="0" x2="0" y2="${h}" stroke="${stroke}" stroke-width="${thin}"/>`);
        break;
      }
      case 'beam': {
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="none" stroke="${stroke}" stroke-width="${med}" stroke-dasharray="6 3"/>`);
        parts.push(`<line x1="0" y1="${(h * 0.5).toFixed(1)}" x2="${w}" y2="${(h * 0.5).toFixed(1)}" stroke="${dim}" stroke-width="${thin}" stroke-dasharray="8 3 2 3"/>`);
        break;
      }
      default: {
        parts.push(`<rect x="0" y="0" width="${w}" height="${h}" rx="3" fill="${f}" stroke="${stroke}" stroke-width="${med}" stroke-dasharray="6 3"/>`);
        break;
      }
    }
    return parts.join('');
  }

  function renderPlanSymbol(o, sx, sy, sw, sd, isSel) {
    const key = resolveKey(o);
    const stroke = isSel ? '#FFFFFF' : '#E2E8F0';
    const strokeW = isSel ? 2.1 : 1.5;
    const fill = isSel ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.03)';
    const w = Math.max(10, sw);
    const h = Math.max(6, sd);
    const cx = sx + sw / 2;
    const cy = sy + sd / 2;

    // Compact label placement: avoid colliding with small/thin items
    const isTiny = w < 38 || h < 24;
    const isThin = key === 'shower_part' || (h <= 12 && w >= 40);
    const lblText = esc(o.label || '');
    const dimText = `${fmtDim(o.w)}×${fmtDim(o.d)}`;

    let lblSvg = '';
    if (isThin) {
      lblSvg = `<text x="${(sx + sw * 0.5).toFixed(1)}" y="${(sy + sd + 12).toFixed(1)}" text-anchor="middle" fill="#E2E8F0" font-size="9" font-weight="700" paint-order="stroke" stroke="#0B1018" stroke-width="3">${lblText}</text>`;
    } else if (isTiny) {
      const oy = sy + h + 12;
      lblSvg = `<text x="${cx.toFixed(1)}" y="${oy.toFixed(1)}" text-anchor="middle" fill="#E2E8F0" font-size="8.5" font-weight="700" paint-order="stroke" stroke="#0B1018" stroke-width="3">${lblText}</text>`;
    } else {
      const yOff = key === 'tub' ? -14 : (key === 'basin' ? -10 : (key === 'toilet' ? 8 : 0));
      const y1 = cy + yOff + (o.memo && isSel ? -7 : -2);
      const y2 = cy + yOff + (o.memo && isSel ? 4 : 9);
      lblSvg = `<text x="${cx.toFixed(1)}" y="${y1.toFixed(1)}" text-anchor="middle" fill="#F8FAFC" font-size="9.5" font-weight="700" paint-order="stroke" stroke="#0B1018" stroke-width="3">${lblText}</text>`
        + `<text x="${cx.toFixed(1)}" y="${y2.toFixed(1)}" text-anchor="middle" fill="#CBD5E1" font-size="8" font-weight="600" font-family="monospace" paint-order="stroke" stroke="#0B1018" stroke-width="2.5">${dimText}</text>`;
      if (o.memo && isSel) {
        lblSvg += `<text x="${cx.toFixed(1)}" y="${(cy + yOff + 15).toFixed(1)}" text-anchor="middle" fill="#E2E8F0" font-size="8" font-weight="600" paint-order="stroke" stroke="#0B1018" stroke-width="2.5">${esc(o.memo)}</text>`;
      }
    }

    const rot = Number.isFinite(Number(o.rot)) ? Number(o.rot) : 0;
    const isQuarter = Math.abs(Math.round(rot) % 180) === 90;
    const drawW = isQuarter ? h : w;
    const drawH = isQuarter ? w : h;
    const symInner = drawSymbolGeometry(key, drawW, drawH, stroke, strokeW, fill);
    const xf = rot
      ? `translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${rot}) translate(${(-drawW / 2).toFixed(1)},${(-drawH / 2).toFixed(1)})`
      : `translate(${sx.toFixed(1)},${sy.toFixed(1)})`;
    return `<g data-obj-id="${esc(o.id)}" style="cursor:pointer;">`
      + `<g transform="${xf}">${symInner}</g>`
      + lblSvg
      + `</g>`;
  }

  root.HasinCadSymbols = {
    resolveKey,
    renderPlanSymbol,
    drawSymbolGeometry
  };
})(typeof window !== 'undefined' ? window : globalThis);
