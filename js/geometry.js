// ============================================================
// Constants & Bosch GLM 50-27 CG Hardware Spec
// ============================================================
const STORAGE_KEY = 'hasin_measure_v1_state';
const SCHEMA_VERSION = 'hasin-measure/v1';

const BLE_SERVICE_UUID = '02a6c0d0-0451-4000-b000-fb3210111989';
const BLE_CHAR_PRIMARY = '02a6c0d1-0451-4000-b000-fb3210111989';
const BLE_CHAR_FALLBACK = '00005301-0000-0041-5253-534f46540000';
const BLE_AUTOSYNC_CMD = new Uint8Array([0xC0, 0x55, 0x02, 0x01, 0x00, 0x1A]);

const DIRS = {
  R: { dx: 1, dy: 0, sym: '→', next: 'D', deg: 0 },
  D: { dx: 0, dy: 1, sym: '↓', next: 'L', deg: 90 },
  L: { dx: -1, dy: 0, sym: '←', next: 'U', deg: 180 },
  U: { dx: 0, dy: -1, sym: '↑', next: 'R', deg: 270 },
  C: { dx: 0, dy: 0, sym: '↘', next: 'R', deg: 0 },
  A: { dx: 1, dy: 0, sym: '∠', next: 'R', deg: 0 }
};

const ANGLE_SYMS = {
  0: '→', 45: '↘', 90: '↓', 135: '↙',
  180: '←', 225: '↖', 270: '↑', 315: '↗'
};

function normDeg(deg) {
  const d = Number(deg) % 360;
  if (!Number.isFinite(d)) return 0;
  return d < 0 ? d + 360 : d;
}

function angleToSymbol(deg) {
  const d = normDeg(deg);
  const snap = Math.round(d / 45) * 45 % 360;
  return ANGLE_SYMS[snap] || '∠';
}

function snap8WayDeg(dx, dy) {
  const raw = normDeg(Math.atan2(dy, dx) * (180 / Math.PI));
  // Magnetic hysteresis: orthogonal (0/90/180/270) = ±27°, diagonals (45/135/225/315) = ±18°
  for (const ortho of [0, 90, 180, 270]) {
    let diff = Math.abs(raw - ortho);
    if (diff > 180) diff = 360 - diff;
    if (diff <= 27) return ortho;
  }
  for (const diag of [45, 135, 225, 315]) {
    let diff = Math.abs(raw - diag);
    if (diff > 180) diff = 360 - diff;
    if (diff <= 18) return diag;
  }
  return Math.round(raw / 45) * 45 % 360;
}

function segAngleDeg(seg) {
  if (Number.isFinite(seg.angleDeg)) return normDeg(seg.angleDeg);
  if (seg.direction === 'C' && Number.isFinite(seg.customDx) && Number.isFinite(seg.customDy)) {
    return normDeg(Math.atan2(seg.customDy, seg.customDx) * (180 / Math.PI));
  }
  return DIRS[seg.direction] ? DIRS[seg.direction].deg : 0;
}

function solveTrilateration(a, b, d, prevAngleDeg, turnRight) {
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(d) || a <= 0 || b <= 0 || d <= 0) {
    return { valid: false, reason: '양수 값을 입력하세요' };
  }
  if (d <= Math.abs(a - b) || d >= (a + b)) {
    return { valid: false, reason: '삼각형 조건 불일치' };
  }
  const rawCos = (a * a + b * b - d * d) / (2 * a * b);
  const clampedCos = Math.max(-1, Math.min(1, rawCos));
  const interiorDeg = Math.acos(clampedCos) * (180 / Math.PI);
  const turnDelta = turnRight ? (180 - interiorDeg) : -(180 - interiorDeg);
  const nextAngleDeg = normDeg(prevAngleDeg + turnDelta);
  return {
    valid: true,
    interiorDeg,
    nextAngleDeg
  };
}

const ELEV_TYPES = {
  door: { label: '문', stroke: '#FCD34D', fill: 'rgba(245, 158, 11, 0.20)', defX: 300, defY: 0, defW: 900, defH: 2100, defD: 0 },
  window: { label: '창문', stroke: '#93C5FD', fill: 'rgba(56, 189, 248, 0.20)', defX: 1200, defY: 900, defW: 1200, defH: 1200, defD: 0 },
  outlet: { label: '콘센트', stroke: '#A78BFA', fill: 'rgba(167, 139, 250, 0.24)', defX: 600, defY: 300, defW: 120, defH: 120, defD: 0 },
  beam: { label: '보/단차', stroke: '#FDA4AF', fill: 'rgba(248, 113, 113, 0.20)', defX: 0, defY: 2100, defW: 2400, defH: 300, defD: 300 },
  furniture: { label: '가구/장', stroke: '#2DD4BF', fill: 'rgba(45, 212, 191, 0.18)', defX: 0, defY: 0, defW: 1800, defH: 2200, defD: 500 },
  cabinet: { label: '가구/장', stroke: '#2DD4BF', fill: 'rgba(45, 212, 191, 0.18)', defX: 0, defY: 0, defW: 1800, defH: 2200, defD: 500 }
};

// ============================================================
// State
// ============================================================
const defaultState = () => ({
  schemaVersion: SCHEMA_VERSION,
  roomName: '거실',
  mode: 'rect',
  soundEnabled: true,
  ceilingHeightMm: 2400,
  rect: { W: 4200, D: 3600 },
  rectTarget: 'W',
  nextDir: 'R',
  nextAngleDeg: 0,
  triTurnRight: true,
  showDiagGuide: false,
  showPlanSymbols: true,
  showDetailDims: true,
  showWallDims: true,
  showRgbAxes: true,
  objects: [],
  objSeq: 1,
  activeObjId: null,
  wallLocks: {},
  selectedDoorHinge: 'L',
  selectedDoorSwing: 'in',
  diagChecks: {},
  customDiags: [],
  activeDiagId: null,
  activeDiagIsCustom: false,
  diagPendingVertexIdx: null,
  customDiagSeq: 1,
  solveUndoSnapshot: null,
  forceOpen: false,
  extraWalls: [],
  extraWallMode: false,
  extraWallStartPt: null,
  extraWallSeq: 1,
  columns: [],
  colSeq: 1,
  viewMode: 'plan',
  editingLenWallId: null,
  toleranceMode: 'min',
  colPickTarget: null,
  activeColId: null,
  segments: [
    { id: 'W1', direction: 'R', lengthMm: 4200, elevations: [] },
    { id: 'W2', direction: 'D', lengthMm: 3600, elevations: [] },
    { id: 'W3', direction: 'L', lengthMm: 4200, elevations: [] },
    { id: 'W4', direction: 'U', lengthMm: 3600, elevations: [] }
  ],
  selectedWallId: 'W1',
  selectedElevType: 'door',
  editingElevId: null,
  elevSeq: 1,
  elevOriginX: 'L',
  elevOriginY: 'FL',
  elevDrawer: null,
  elevPureCanvas: false,
  activeElevDim: null
});

let state = defaultState();
let audioCtx = null;
let bleDevice = null;
let bleStatus = ''; // '', 'connected', 'connecting', 'unsupported', 'error'
let toastTimer = null;
let hexLogs = [];

// Camera & finger-drag direction state (world mm -> screen px)
let cam = { scale: 0.1, tx: 0, ty: 0, userMoved: false };
let pointers = new Map();
let lastPinchDist = 0;
let lastPinchMid = null;
let lastTapTime = 0;
let dragMoved = false;
let dragStartPt = null;
let dragDirPreview = null; // null | { dir: 'R'|'D'|'L'|'U', distPx: number }
let lastDirDragEndAt = 0;

function resetGestureState() {
  pointers.clear();
  dragStartPt = null;
  dragDirPreview = null;
  lastPinchDist = 0;
  lastPinchMid = null;
  dragMoved = false;
}

function isEffectivelyClosed(geo) {
  return geo.walls.length >= 3 && geo.closureErrorMm === 0 && !state.forceOpen;
}

function isContinuousOpen(geo) {
  if (state.extraWallMode) return true;
  if (state.mode !== 'continuous') return false;
  if (geo.walls.length === 0) return true;
  if (state.forceOpen) return true;
  return geo.closureErrorMm > 0;
}

function playDirTick() {
  if (!state.soundEnabled) return;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, audioCtx.currentTime);
    gain.gain.setValueAtTime(0.05, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.045);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.05);
  } catch (err) {
    // Audio blocked
  }
}

// ============================================================
// Utilities
// ============================================================
function $(id) {
  return document.getElementById(id);
}

function fmtNum(n) {
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('ko-KR');
}

function clampInt(val, min, max, fallback) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2100);
}

function playBeep() {
  if (!state.soundEnabled) return;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1046, audioCtx.currentTime);
    gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.09);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.095);
  } catch (err) {
    // Audio blocked
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      schemaVersion: SCHEMA_VERSION,
      roomName: state.roomName,
      mode: state.mode,
      soundEnabled: state.soundEnabled,
      ceilingHeightMm: state.ceilingHeightMm,
      rect: state.rect,
      rectTarget: state.rectTarget,
      nextDir: state.nextDir,
      nextAngleDeg: state.nextAngleDeg,
      showDiagGuide: state.showDiagGuide,
      showPlanSymbols: state.showPlanSymbols !== false,
      showDetailDims: state.showDetailDims !== false,
      showWallDims: state.showWallDims !== false,
      showRgbAxes: state.showRgbAxes !== false,
      elevOriginX: state.elevOriginX || 'L',
      elevOriginY: state.elevOriginY || 'FL',
      objects: Array.isArray(state.objects) ? state.objects : [],
      objSeq: state.objSeq || 1,
      wallLocks: state.wallLocks && typeof state.wallLocks === 'object' ? state.wallLocks : {},
      diagChecks: state.diagChecks,
      customDiags: state.customDiags,
      customDiagSeq: state.customDiagSeq,
      extraWalls: state.extraWalls,
      extraWallSeq: state.extraWallSeq,
      columns: state.columns,
      colSeq: state.colSeq,
      segments: state.segments,
      selectedWallId: state.selectedWallId,
      elevSeq: state.elevSeq
    }));
    if (typeof flushActiveRoomSave === 'function' && typeof sitesStore !== 'undefined' && sitesStore) flushActiveRoomSave();
  } catch (err) {
    // Storage unavailable
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const p = JSON.parse(raw);
    if (!p || p.schemaVersion !== SCHEMA_VERSION) return false;
    state.roomName = typeof p.roomName === 'string' ? p.roomName : '거실';
    state.mode = p.mode === 'continuous' ? 'continuous' : 'rect';
    state.soundEnabled = p.soundEnabled !== false;
    state.ceilingHeightMm = clampInt(p.ceilingHeightMm, 500, 20000, 2400);
    if (p.rect) {
      state.rect = {
        W: clampInt(p.rect.W, 100, 150000, 4200),
        D: clampInt(p.rect.D, 100, 150000, 3600)
      };
    }
    state.rectTarget = ['W', 'D', 'H'].includes(p.rectTarget) ? p.rectTarget : 'W';
    state.nextDir = ['R', 'D', 'L', 'U', 'A'].includes(p.nextDir) ? p.nextDir : 'R';
    state.nextAngleDeg = Number.isFinite(p.nextAngleDeg) ? normDeg(p.nextAngleDeg) : (DIRS[state.nextDir] ? DIRS[state.nextDir].deg : 0);
    state.showDiagGuide = p.showDiagGuide === true;
    state.showPlanSymbols = p.showPlanSymbols !== false;
    state.showDetailDims = p.showDetailDims !== false;
    state.showWallDims = p.showWallDims !== false;
    state.showRgbAxes = p.showRgbAxes !== false;
    state.elevOriginX = p.elevOriginX === 'R' ? 'R' : 'L';
    state.elevOriginY = p.elevOriginY === 'CL' ? 'CL' : 'FL';
    state.objects = Array.isArray(p.objects) ? p.objects : [];
    state.objSeq = clampInt(p.objSeq, 1, 99999, 1);
    state.wallLocks = (p.wallLocks && typeof p.wallLocks === 'object') ? p.wallLocks : {};
    state.diagChecks = (p.diagChecks && typeof p.diagChecks === 'object') ? p.diagChecks : {};
    state.customDiags = Array.isArray(p.customDiags) ? p.customDiags : [];
    state.customDiagSeq = clampInt(p.customDiagSeq, 1, 9999, 1);
    state.extraWalls = Array.isArray(p.extraWalls) ? p.extraWalls : [];
    state.extraWallSeq = clampInt(p.extraWallSeq, 1, 9999, 1);
    state.columns = Array.isArray(p.columns) ? p.columns : [];
    state.colSeq = clampInt(p.colSeq, 1, 9999, 1);
    if (Array.isArray(p.segments)) {
      state.segments = p.segments.map((s, idx) => ({
        id: typeof s.id === 'string' ? s.id : 'W' + (idx + 1),
        direction: DIRS[s.direction] ? s.direction : 'R',
        angleDeg: Number.isFinite(s.angleDeg) ? normDeg(s.angleDeg) : undefined,
        autoClosed: s.autoClosed === true ? true : undefined,
        rawMm: clampInt(s.rawMm ?? s.lengthMm, 1, 150000, 1000),
        lengthMm: clampInt(s.lengthMm, 1, 150000, 1000),
        customDx: Number.isFinite(s.customDx) ? s.customDx : undefined,
        customDy: Number.isFinite(s.customDy) ? s.customDy : undefined,
        elevations: Array.isArray(s.elevations) ? s.elevations.map((e, eIdx) => (
          typeof normalizeElevItem === 'function'
            ? normalizeElevItem(e, eIdx, state.ceilingHeightMm)
            : {
                id: typeof e.id === 'string' ? e.id : 'E' + (eIdx + 1),
                type: e.type === 'cabinet' ? 'furniture' : (ELEV_TYPES[e.type] ? e.type : 'door'),
                label: typeof e.label === 'string' ? e.label : '',
                x: clampInt(e.x ?? e.xMm, 0, 150000, 0),
                bottom: clampInt(e.bottom ?? e.yMm, 0, 30000, 0),
                w: clampInt(e.w ?? e.wMm, 1, 150000, 600),
                h: clampInt(e.h ?? e.hMm, 1, 30000, 600),
                d: clampInt(e.d ?? e.dMm, 0, 30000, 0),
                xMm: clampInt(e.x ?? e.xMm, 0, 150000, 0),
                yMm: clampInt(e.bottom ?? e.yMm, 0, 30000, 0),
                wMm: clampInt(e.w ?? e.wMm, 1, 150000, 600),
                hMm: clampInt(e.h ?? e.hMm, 1, 30000, 600),
                doorHinge: e.doorHinge === 'R' ? 'R' : 'L',
                doorSwing: (e.doorSwing === 'out' || e.doorSwing === 'slide') ? e.doorSwing : 'in',
                lockX: e.lockX === true, lockY: e.lockY === true, lockW: e.lockW === true, lockH: e.lockH === true
              }
        )) : []
      }));
    }
    state.selectedWallId = p.selectedWallId || (state.segments[0] ? state.segments[0].id : null);
    state.elevSeq = clampInt(p.elevSeq, 1, 999999, 1);
    return true;
  } catch (err) {
    return false;
  }
}
