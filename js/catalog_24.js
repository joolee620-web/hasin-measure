// HASIN Measure v2.1.3 — 24 Korean Remodeling Library Catalog (Monochrome Line-Art)
(function (root) {
  'use strict';

  const TRADE_CATS = ['창호', '설비', '전기', '가구', '구조'];

  const QUICK_TAGS = {
    전기: ['1구', '2구', '3구', '4구', '방수', 'USB', 'LAN', 'TV', '이설', '신설'],
    창호: ['교체', '필름', '철거', '불투명'],
    설비: ['교체', '이설', '철거', '벽배수', '바닥배수'],
    가구: ['제작', '필름', '철거', '기존유지'],
    구조: ['내력', '비내력', '철거가능', '단열']
  };

  // All 24 exact Korean remodeling items with standard W x D x H + FL+ (bottom) in mm
  const CATALOG_24 = [
    // 창호 (4)
    { key: 'door', cat: '창호', label: '방문', w: 900, d: 120, h: 2100, bottom: 0, snap: 'wall', elevType: 'door', icon: 'door' },
    { key: 'slide_door', cat: '창호', label: '미닫이문', w: 900, d: 80, h: 2100, bottom: 0, snap: 'wall', elevType: 'door', icon: 'slide' },
    { key: 'mid_door', cat: '창호', label: '중문', w: 1100, d: 80, h: 2200, bottom: 0, snap: 'wall', elevType: 'door', icon: 'mid_door' },
    { key: 'window', cat: '창호', label: '창문', w: 1800, d: 150, h: 1200, bottom: 900, snap: 'wall', elevType: 'window', icon: 'window' },

    // 설비 (6)
    { key: 'toilet', cat: '설비', label: '양변기', w: 400, d: 700, h: 750, bottom: 0, snap: 'wall', elevType: 'furniture', icon: 'toilet' },
    { key: 'basin', cat: '설비', label: '세면대', w: 600, d: 480, h: 820, bottom: 0, snap: 'wall', elevType: 'furniture', icon: 'basin' },
    { key: 'sink_bowl', cat: '설비', label: '싱크볼', w: 850, d: 500, h: 200, bottom: 650, snap: 'wall', elevType: 'furniture', icon: 'sink' },
    { key: 'tub', cat: '설비', label: '욕조', w: 1500, d: 700, h: 550, bottom: 0, snap: 'wall', elevType: 'furniture', icon: 'tub' },
    { key: 'shower_part', cat: '설비', label: '샤워파티션', w: 900, d: 10, h: 1900, bottom: 0, snap: 'free', elevType: 'furniture', icon: 'partition' },
    { key: 'shower_head', cat: '설비', label: '샤워기', w: 150, d: 200, h: 1100, bottom: 900, snap: 'wall', elevType: 'outlet', icon: 'shower' },

    // 전기 (3)
    { key: 'outlet', cat: '전기', label: '콘센트', w: 120, d: 40, h: 70, bottom: 300, snap: 'wall', elevType: 'outlet', icon: 'outlet' },
    { key: 'switch', cat: '전기', label: '스위치', w: 120, d: 40, h: 120, bottom: 1200, snap: 'wall', elevType: 'outlet', icon: 'switch' },
    { key: 'panel', cat: '전기', label: '분전반', w: 450, d: 100, h: 350, bottom: 1500, snap: 'wall', elevType: 'outlet', icon: 'panel' },

    // 가구 (9)
    { key: 'builtin', cat: '가구', label: '붙박이장', w: 1800, d: 600, h: 2300, bottom: 0, snap: 'wall', elevType: 'furniture', icon: 'wardrobe' },
    { key: 'sofa', cat: '가구', label: '소파', w: 2400, d: 950, h: 820, bottom: 0, snap: 'free', elevType: 'furniture', icon: 'sofa' },
    { key: 'shoe', cat: '가구', label: '신발장', w: 1200, d: 350, h: 2300, bottom: 150, snap: 'wall', elevType: 'furniture', icon: 'shoe' },
    { key: 'base_cab', cat: '가구', label: '하부장', w: 600, d: 600, h: 850, bottom: 0, snap: 'wall', elevType: 'furniture', icon: 'base_cab' },
    { key: 'upper_cab', cat: '가구', label: '상부장', w: 600, d: 350, h: 700, bottom: 1500, snap: 'wall', elevType: 'furniture', icon: 'upper_cab' },
    { key: 'tall_cab', cat: '가구', label: '키큰장/냉장고장', w: 600, d: 650, h: 2300, bottom: 0, snap: 'wall', elevType: 'furniture', icon: 'tall_cab' },
    { key: 'island', cat: '가구', label: '아일랜드', w: 1200, d: 600, h: 850, bottom: 0, snap: 'free', elevType: 'furniture', icon: 'island' },
    { key: 'hood', cat: '가구', label: '후드', w: 600, d: 500, h: 600, bottom: 1600, snap: 'wall', elevType: 'furniture', icon: 'hood' },
    { key: 'cooktop', cat: '가구', label: '쿡탑', w: 600, d: 500, h: 50, bottom: 850, snap: 'wall', elevType: 'furniture', icon: 'cooktop' },

    // 구조 (2)
    { key: 'column', cat: '구조', label: '기둥', w: 300, d: 300, h: 2400, bottom: 0, snap: 'col', elevType: 'beam', icon: 'column' },
    { key: 'beam', cat: '구조', label: '보', w: 1200, d: 250, h: 300, bottom: 2100, snap: 'wall', elevType: 'beam', icon: 'beam' }
  ];

  const ICONS = {
    door: '<rect x="5" y="2" width="12" height="20"/><path d="M17 22 A12 12 0 0 1 29 10" stroke-dasharray="2 2"/>',
    slide: '<rect x="2" y="8" width="14" height="8"/><rect x="12" y="6" width="14" height="8"/><line x1="6" y1="12" x2="12" y2="12"/>',
    mid_door: '<rect x="3" y="3" width="22" height="18"/><line x1="10" y1="3" x2="10" y2="21"/><line x1="18" y1="3" x2="18" y2="21"/>',
    window: '<rect x="2" y="6" width="24" height="12"/><line x1="2" y1="12" x2="26" y2="12"/><line x1="14" y1="6" x2="14" y2="18"/>',
    toilet: '<rect x="8" y="3" width="12" height="6" rx="1"/><ellipse cx="14" cy="15" rx="6" ry="7"/>',
    basin: '<rect x="4" y="4" width="20" height="16" rx="3"/><circle cx="14" cy="11" r="2.2"/><line x1="14" y1="4" x2="14" y2="8"/>',
    sink: '<rect x="3" y="5" width="22" height="14" rx="2"/><circle cx="14" cy="12" r="2"/><line x1="14" y1="5" x2="14" y2="9"/>',
    tub: '<rect x="2" y="5" width="24" height="14" rx="4"/><rect x="5" y="8" width="18" height="8" rx="2.5"/>',
    partition: '<line x1="4" y1="12" x2="24" y2="12" stroke-width="2"/><line x1="7" y1="6" x2="7" y2="18" stroke-dasharray="2 2"/>',
    shower: '<line x1="14" y1="3" x2="14" y2="21"/><line x1="9" y1="6" x2="19" y2="6"/><circle cx="14" cy="14" r="2"/>',
    outlet: '<rect x="6" y="6" width="16" height="12" rx="2"/><circle cx="11" cy="12" r="1.4"/><circle cx="17" cy="12" r="1.4"/>',
    switch: '<rect x="8" y="4" width="12" height="16" rx="1.5"/><rect x="11" y="7" width="6" height="10"/>',
    panel: '<rect x="4" y="5" width="20" height="14" rx="1"/><line x1="9" y1="9" x2="9" y2="15"/><line x1="14" y1="9" x2="14" y2="15"/><line x1="19" y1="9" x2="19" y2="15"/>',
    wardrobe: '<rect x="3" y="4" width="22" height="16"/><line x1="14" y1="4" x2="14" y2="20"/><line x1="4" y1="6" x2="24" y2="18" stroke-dasharray="2 2"/>',
    sofa: '<rect x="3" y="7" width="22" height="11" rx="2"/><line x1="3" y1="11" x2="25" y2="11"/><line x1="8" y1="11" x2="8" y2="18"/><line x1="20" y1="11" x2="20" y2="18"/>',
    shoe: '<rect x="4" y="4" width="20" height="14"/><line x1="14" y1="4" x2="14" y2="18"/><line x1="4" y1="20" x2="24" y2="20"/>',
    base_cab: '<rect x="4" y="6" width="20" height="14"/><line x1="4" y1="10" x2="24" y2="10"/><line x1="14" y1="10" x2="14" y2="20"/>',
    upper_cab: '<rect x="4" y="4" width="20" height="12"/><line x1="14" y1="4" x2="14" y2="16"/>',
    tall_cab: '<rect x="7" y="2" width="14" height="20"/><line x1="7" y1="10" x2="21" y2="10"/><circle cx="10" cy="7" r="1"/>',
    island: '<rect x="3" y="6" width="22" height="12" rx="1"/><line x1="3" y1="12" x2="25" y2="12" stroke-dasharray="3 2"/>',
    hood: '<polygon points="10,4 18,4 23,16 5,16"/><line x1="5" y1="16" x2="23" y2="16"/>',
    cooktop: '<rect x="3" y="6" width="22" height="12" rx="1"/><circle cx="9" cy="12" r="2.6"/><circle cx="19" cy="12" r="2.6"/>',
    column: '<rect x="7" y="5" width="14" height="14"/><line x1="7" y1="5" x2="21" y2="19"/><line x1="21" y1="5" x2="7" y2="19"/>',
    beam: '<rect x="2" y="8" width="24" height="8" stroke-dasharray="4 2"/><line x1="2" y1="12" x2="26" y2="12"/>'
  };

  function iconSvg(name) {
    const inner = ICONS[name] || '<rect x="5" y="5" width="18" height="14"/>';
    return `<svg viewBox="0 0 28 24" aria-hidden="true">${inner}</svg>`;
  }

  function getCatalogItem(key) {
    return CATALOG_24.find(x => x.key === key) || null;
  }

  root.HASIN_TRADE_CATS = TRADE_CATS;
  root.HASIN_QUICK_TAGS = QUICK_TAGS;
  root.HASIN_CATALOG_24 = CATALOG_24;
  root.HASIN_ICON_SVG = iconSvg;
  root.HASIN_GET_CATALOG_ITEM = getCatalogItem;
})(typeof window !== 'undefined' ? window : globalThis);
