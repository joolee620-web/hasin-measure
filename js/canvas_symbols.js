// HASIN Measure v1.3.0 — Unified Elevation Schema Normalization & Plan Symbol Renderer
function normalizeElevType(type) {
  if (type === 'cabinet') return 'furniture';
  if (type === 'door' || type === 'window' || type === 'outlet' || type === 'beam' || type === 'furniture') return type;
  return 'door';
}

function getElevTypeDefaults(type, wallH) {
  const hRoom = Number.isFinite(wallH) && wallH > 0 ? wallH : 2400;
  const t = normalizeElevType(type);
  if (t === 'window') return { x: 1200, bottom: 900, w: 1200, h: 1200, d: 0 };
  if (t === 'outlet') return { x: 600, bottom: 300, w: 120, h: 120, d: 0 };
  if (t === 'beam') return { x: 0, bottom: Math.max(0, hRoom - 300), w: 2400, h: Math.min(300, hRoom), d: 300 };
  if (t === 'furniture') return { x: 0, bottom: 0, w: 1800, h: Math.min(2200, hRoom), d: 500 };
  return { x: 300, bottom: 0, w: 900, h: Math.min(2100, hRoom), d: 0 };
}

function normalizeElevItem(raw, idx = 0, wallH = 2400) {
  const e = raw && typeof raw === 'object' ? raw : {};
  const type = normalizeElevType(e.type);
  const defs = getElevTypeDefaults(type, wallH);
  const x = clampInt(e.x !== undefined ? e.x : e.xMm, 0, 150000, defs.x);
  const bottom = clampInt(e.bottom !== undefined ? e.bottom : e.yMm, 0, 30000, defs.bottom);
  const w = clampInt(e.w !== undefined ? e.w : e.wMm, 1, 150000, defs.w);
  const h = clampInt(e.h !== undefined ? e.h : e.hMm, 1, 30000, defs.h);
  const d = clampInt(e.d !== undefined ? e.d : e.dMm, 0, 30000, defs.d);
  const doorHinge = e.doorHinge === 'R' ? 'R' : 'L';
  const doorSwing = (e.doorSwing === 'out' || e.doorSwing === 'slide') ? e.doorSwing : 'in';

  return {
    id: typeof e.id === 'string' && e.id ? e.id : 'E' + (idx + 1),
    type,
    label: typeof e.label === 'string' ? e.label : '',
    x,
    bottom,
    w,
    h,
    d,
    xMm: x,
    yMm: bottom,
    wMm: w,
    hMm: h,
    dMm: d,
    doorHinge,
    doorSwing,
    lockX: e.lockX === true,
    lockY: e.lockY === true,
    lockW: e.lockW === true,
    lockH: e.lockH === true
  };
}

function renderPlanSymbolsSvg(geo, scale, tx, ty, isCW, centX, centY) {
  if (!geo || !Array.isArray(geo.walls) || geo.walls.length === 0) return '';
  let out = '<g class="plan-elev-symbols" aria-hidden="true">';

  geo.walls.forEach(w => {
    const items = Array.isArray(w.elevations) ? w.elevations : [];
    if (items.length === 0) return;

    const x1 = tx(w.start.xMm);
    const y1 = ty(w.start.yMm);
    const x2 = tx(w.end.xMm);
    const y2 = ty(w.end.yMm);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const segLenPx = Math.hypot(dx, dy) || 1;
    const ux = dx / segLenPx;
    const uy = dy / segLenPx;

    // Outward normal matching canvas.js, then invert to get interior normal (ix, iy)
    let nx = isCW ? (dy / segLenPx) : (-dy / segLenPx);
    let ny = isCW ? (-dx / segLenPx) : (dx / segLenPx);
    if (geo.closureErrorMm > 200) {
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const toCentX = centX - mx;
      const toCentY = centY - my;
      if ((nx * toCentX + ny * toCentY) > 0 && Math.hypot(toCentX, toCentY) > 16) {
        nx = -nx;
        ny = -ny;
      }
    }
    const ix = -nx;
    const iy = -ny;

    const wallLenMm = Math.max(1, w.lengthMm || 1);

    items.forEach(raw => {
      const item = normalizeElevItem(raw, 0, state.ceilingHeightMm);
      const t0 = Math.max(0, Math.min(1, item.x / wallLenMm));
      const t1 = Math.max(t0, Math.min(1, (item.x + item.w) / wallLenMm));
      const ax = x1 + dx * t0;
      const ay = y1 + dy * t0;
      const bx = x1 + dx * t1;
      const by = y1 + dy * t1;
      const spanPx = Math.hypot(bx - ax, by - ay);
      if (spanPx < 1) return;

      if (item.type === 'door') {
        const sgn = item.doorSwing === 'out' ? -1 : 1;
        const sx = ix * sgn;
        const sy = iy * sgn;
        out += `<g class="sym-door" data-sym-id="${item.id}" data-wall-id="${w.id}">`;
        out += `<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="#131720" stroke-width="6.5" stroke-linecap="butt"/>`;
        out += `<line x1="${(ax + ix * 3).toFixed(1)}" y1="${(ay + iy * 3).toFixed(1)}" x2="${(ax - ix * 3).toFixed(1)}" y2="${(ay - iy * 3).toFixed(1)}" stroke="#FCD34D" stroke-width="2"/>`;
        out += `<line x1="${(bx + ix * 3).toFixed(1)}" y1="${(by + iy * 3).toFixed(1)}" x2="${(bx - ix * 3).toFixed(1)}" y2="${(by - iy * 3).toFixed(1)}" stroke="#FCD34D" stroke-width="2"/>`;

        if (item.doorSwing === 'slide') {
          const midX = (ax + bx) / 2;
          const midY = (ay + by) / 2;
          out += `<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${(midX + ux * 6).toFixed(1)}" y2="${(midY + uy * 6).toFixed(1)}" stroke="#FCD34D" stroke-width="2.2"/>`;
          out += `<line x1="${(midX - ux * 6 + ix * 4).toFixed(1)}" y1="${(midY - uy * 6 + iy * 4).toFixed(1)}" x2="${(bx + ix * 4).toFixed(1)}" y2="${(by + iy * 4).toFixed(1)}" stroke="#FCD34D" stroke-width="2.2"/>`;
          out += `<text x="${(midX + ix * 12).toFixed(1)}" y="${(midY + iy * 12 + 3).toFixed(1)}" fill="#FCD34D" font-size="10" font-weight="700" text-anchor="middle">⇄</text>`;
        } else {
          const hx = item.doorHinge === 'R' ? bx : ax;
          const hy = item.doorHinge === 'R' ? by : ay;
          const fx = item.doorHinge === 'R' ? ax : bx;
          const fy = item.doorHinge === 'R' ? ay : by;
          const openX = hx + sx * spanPx;
          const openY = hy + sy * spanPx;
          const cross = (fx - hx) * (openY - hy) - (fy - hy) * (openX - hx);
          const sweep = cross >= 0 ? 1 : 0;
          out += `<line x1="${hx.toFixed(1)}" y1="${hy.toFixed(1)}" x2="${openX.toFixed(1)}" y2="${openY.toFixed(1)}" stroke="#FCD34D" stroke-width="2.2" stroke-linecap="round"/>`;
          out += `<path d="M ${fx.toFixed(1)} ${fy.toFixed(1)} A ${spanPx.toFixed(1)} ${spanPx.toFixed(1)} 0 0 ${sweep} ${openX.toFixed(1)} ${openY.toFixed(1)}" fill="rgba(252,211,77,0.08)" stroke="#FCD34D" stroke-width="1.3" stroke-dasharray="4 3"/>`;
        }
        out += '</g>';
      } else if (item.type === 'window') {
        out += `<g class="sym-window" data-sym-id="${item.id}" data-wall-id="${w.id}">`;
        out += `<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="#131720" stroke-width="6.2"/>`;
        out += `<line x1="${(ax + ix * 2.2).toFixed(1)}" y1="${(ay + iy * 2.2).toFixed(1)}" x2="${(bx + ix * 2.2).toFixed(1)}" y2="${(by + iy * 2.2).toFixed(1)}" stroke="#93C5FD" stroke-width="1.8"/>`;
        out += `<line x1="${(ax - ix * 2.2).toFixed(1)}" y1="${(ay - iy * 2.2).toFixed(1)}" x2="${(bx - ix * 2.2).toFixed(1)}" y2="${(by - iy * 2.2).toFixed(1)}" stroke="#93C5FD" stroke-width="1.8"/>`;
        out += '</g>';
      } else if (item.type === 'outlet') {
        const ox = (ax + bx) / 2 + ix * 6.5;
        const oy = (ay + by) / 2 + iy * 6.5;
        out += `<g class="sym-outlet" data-sym-id="${item.id}" data-wall-id="${w.id}">`;
        out += `<circle cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="4.2" fill="#A78BFA" fill-opacity="0.32" stroke="#C4B5FD" stroke-width="1.5"/>`;
        out += `<circle cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="1.4" fill="#E9D5FF"/>`;
        out += '</g>';
      } else if (item.type === 'beam') {
        const depthPx = Math.max(8, item.d * scale);
        const pts = [
          [ax, ay],
          [bx, by],
          [bx + ix * depthPx, by + iy * depthPx],
          [ax + ix * depthPx, ay + iy * depthPx]
        ].map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
        out += `<polygon class="sym-beam" data-sym-id="${item.id}" data-wall-id="${w.id}" points="${pts}" fill="rgba(253,164,175,0.10)" stroke="#FDA4AF" stroke-width="1.3" stroke-dasharray="5 3"/>`;
      } else if (item.type === 'furniture') {
        const depthPx = Math.max(10, item.d * scale);
        const p3x = bx + ix * depthPx;
        const p3y = by + iy * depthPx;
        const p4x = ax + ix * depthPx;
        const p4y = ay + iy * depthPx;
        const pts = `${ax.toFixed(1)},${ay.toFixed(1)} ${bx.toFixed(1)},${by.toFixed(1)} ${p3x.toFixed(1)},${p3y.toFixed(1)} ${p4x.toFixed(1)},${p4y.toFixed(1)}`;
        const cx = (ax + bx + p3x + p4x) / 4;
        const cy = (ay + by + p3y + p4y) / 4;
        const lbl = escapeHtml(item.label || '가구');
        out += `<g class="sym-furniture" data-sym-id="${item.id}" data-wall-id="${w.id}">`;
        out += `<polygon points="${pts}" fill="rgba(45,212,191,0.17)" stroke="#2DD4BF" stroke-width="1.5"/>`;
        if (spanPx >= 28 && depthPx >= 18) {
          out += `<text x="${cx.toFixed(1)}" y="${(cy + 3).toFixed(1)}" fill="#99F6E4" font-size="10" font-weight="600" text-anchor="middle">${lbl}</text>`;
        }
        out += '</g>';
      }
    });
  });

  out += '</g>';
  return out;
}
