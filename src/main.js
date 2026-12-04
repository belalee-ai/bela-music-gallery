import * as THREE from 'three';
import { ALBUMS as DEFAULT_ALBUMS } from './albums.js';
import { createPolycarbonateMaps } from './materials/cdTextures.js';
import { createSharedCaseResources, createCdCase } from './geometry/jewelCase.js';
import { computeLayoutTransform } from './layouts.js';
import {
  STUDIO_THEMES,
  createStudioEnvironment,
  createListeningStage,
} from './studioEnv.js';
import { CdAudioEngine } from './audio/cdAudioEngine.js';

const STORAGE_KEY = 'bela-2026-cd-recap-v1';

// Deep-clone defaults and overlay any saved user customizations from localStorage
function loadAlbumsState() {
  const cloned = DEFAULT_ALBUMS.map((a) => ({
    ...a,
    music: { ...a.music },
  }));
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return cloned;
    const saved = JSON.parse(raw);
    if (!Array.isArray(saved)) return cloned;
    saved.forEach((patch, idx) => {
      if (cloned[idx] && patch && typeof patch === 'object') {
        ['title', 'artist', 'moodTag', 'playCount', 'peakHour', 'memoryQuote', 'chorusStartSec'].forEach(
          (key) => {
            if (patch[key] !== undefined) cloned[idx][key] = patch[key];
          }
        );
      }
    });
  } catch {
    // ignore corrupt localStorage
  }
  return cloned;
}

const albums = loadAlbumsState();

function saveAlbumsToStorage() {
  try {
    const minimal = albums.map((a) => ({
      id: a.id,
      monthNum: a.monthNum,
      monthShort: a.monthShort,
      monthZh: a.monthZh,
      title: a.title,
      artist: a.artist,
      moodTag: a.moodTag,
      playCount: a.playCount,
      peakHour: a.peakHour,
      memoryQuote: a.memoryQuote,
      chorusStartSec: a.chorusStartSec,
    }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(minimal));
  } catch {
    // ignore quota errors
  }
}

// =========================================================
// 1. SCENE, CAMERA, RENDERER & 3D LISTENING-ROOM LIGHTING
// =========================================================
const container = document.getElementById('canvas-container');

const scene = new THREE.Scene();
scene.background = new THREE.Color(STUDIO_THEMES['warm-oak'].bgColor);
scene.fog = new THREE.Fog(STUDIO_THEMES['warm-oak'].fogColor, 10, 24);

const camera = new THREE.PerspectiveCamera(
  38,
  window.innerWidth / window.innerHeight,
  0.1,
  100
);
camera.position.set(0, 0.22, 6.2);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = STUDIO_THEMES['warm-oak'].exposure;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const keyLight = new THREE.DirectionalLight('#fff7eb', 2.35);
keyLight.position.set(3.4, 6.2, 4.8);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 22;
keyLight.shadow.camera.left = -7.5;
keyLight.shadow.camera.right = 7.5;
keyLight.shadow.camera.top = 5.0;
keyLight.shadow.camera.bottom = -5.0;
keyLight.shadow.bias = -0.0005;
keyLight.shadow.radius = 4;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight('#d9e6ff', 1.25);
rimLight.position.set(-5.2, 2.4, 3.6);
scene.add(rimLight);

const backLight = new THREE.DirectionalLight('#ffe7cc', 1.1);
backLight.position.set(1.2, 3.8, -5.5);
scene.add(backLight);

const ambientLight = new THREE.AmbientLight('#d6cfc4', 0.95);
scene.add(ambientLight);

const listeningStage = createListeningStage(scene);

const envCache = {};
function getEnvForTheme(themeId) {
  if (!envCache[themeId]) {
    envCache[themeId] = createStudioEnvironment(renderer, themeId);
  }
  return envCache[themeId];
}

// =========================================================
// 2. BUILD THE 12-MONTH 3D CD COLLECTION
// =========================================================
const polyMaps = createPolycarbonateMaps();
const sharedResources = createSharedCaseResources(polyMaps);

const casesGroup = new THREE.Group();
casesGroup.position.y = 0.08;
scene.add(casesGroup);

const cdCases = albums.map((album, idx) => {
  const cd = createCdCase(album, idx, sharedResources);
  casesGroup.add(cd.root);
  return cd;
});

const initialScroll = 5.2; // Start near mid-year (June/July) so all seasons fan gracefully on both sides
cdCases.forEach((cd, idx) => {
  const t = computeLayoutTransform('skewed', idx, cdCases.length, initialScroll, 0, 0, cd.album.playCount);
  cd.currentPos.copy(t.pos);
  cd.targetPos.copy(t.pos);
  cd.currentRot.copy(t.rot);
  cd.targetRot.copy(t.rot);
  cd.currentScale = t.scale;
  cd.targetScale = t.scale;
  cd.root.position.copy(t.pos);
  cd.root.rotation.copy(t.rot);
  cd.root.scale.setScalar(t.scale);
});

// =========================================================
// 3. INTERACTION STATE & AUDIO ENGINE
// =========================================================
const audioEngine = new CdAudioEngine();

const state = {
  studioTheme: 'warm-oak',
  mode: 'browse',
  layout: 'skewed',
  scrollOffset: initialScroll,
  targetScrollOffset: initialScroll,
  hoveredIndex: -1,

  selectedIndex: -1,
  isLidOpen: false,

  // Auto Recap Tour state
  isTourRunning: false,
  tourTimer: null,

  // Customization Drawer state
  isEditorOpen: false,
  editorMonthIndex: 0,

  // 360° free inspection rotation
  inspectRotX: 0,
  inspectRotY: 0,
  targetInspectRotX: 0.04,
  targetInspectRotY: -0.08,

  // Pointer tracking
  isPointerDown: false,
  pointerMoved: false,
  downX: 0,
  downY: 0,
  lastX: 0,
  lastY: 0,
  hasInteracted: false,
};

// =========================================================
// 4. UI REFERENCES & HELPERS
// =========================================================
const browseTopbar = document.getElementById('browse-topbar');
const btnTour = document.getElementById('btn-tour');
const btnTourStop = document.getElementById('btn-tour-stop');

const layoutDock = document.getElementById('layout-dock');
const monthStrip = document.getElementById('month-strip');
const inspectDock = document.getElementById('inspect-dock');
const inspectHeader = document.getElementById('inspect-header');
const playerBar = document.getElementById('player-bar');
const hintToast = document.getElementById('hint-toast');
const dropOverlay = document.getElementById('drop-overlay');

const btnSidePrev = document.getElementById('btn-side-prev');
const btnSideNext = document.getElementById('btn-side-next');
const btnPrevTrack = document.getElementById('btn-prev-track');
const btnNextTrack = document.getElementById('btn-next-track');

const metaCatalog = document.getElementById('meta-catalog');
const metaTitle = document.getElementById('meta-title');
const metaArtist = document.getElementById('meta-artist');

const btnBack = document.getElementById('btn-back');
const btnToggleLid = document.getElementById('btn-toggle-lid');
const lidBtnLabel = document.getElementById('lid-btn-label');
const btnFlip = document.getElementById('btn-flip');

const btnPlayPause = document.getElementById('btn-play-pause');
const iconPause = document.getElementById('icon-pause');
const iconPlay = document.getElementById('icon-play');
const trackNameEl = document.getElementById('track-name');
const trackTimeEl = document.getElementById('track-time');
const progressTrack = document.getElementById('progress-track');
const progressFill = document.getElementById('progress-fill');
const inputAudio = document.getElementById('input-audio');
const inputCover = document.getElementById('input-cover');

// Drawer DOM
const btnOpenEditor = document.getElementById('btn-open-editor');
const btnCloseEditor = document.getElementById('btn-close-editor');
const editorDrawer = document.getElementById('editor-drawer');
const drawerMonthsEl = document.getElementById('drawer-months');
const editTitle = document.getElementById('edit-title');
const editArtist = document.getElementById('edit-artist');
const editMood = document.getElementById('edit-mood');
const editPlays = document.getElementById('edit-plays');
const editPeak = document.getElementById('edit-peak');
const editQuote = document.getElementById('edit-quote');
const editChorus = document.getElementById('edit-chorus');
const drawerInputAudio = document.getElementById('drawer-input-audio');
const drawerInputCover = document.getElementById('drawer-input-cover');
const btnExportJson = document.getElementById('btn-export-json');
const inputImportJson = document.getElementById('input-import-json');
const btnResetData = document.getElementById('btn-reset-data');

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

function pad2(n) {
  return n < 10 ? `0${n}` : `${n}`;
}

function showHint(text, autoFadeMs = 3600) {
  hintToast.textContent = text;
  hintToast.classList.remove('fade');
  clearTimeout(showHint._timer);
  showHint._timer = setTimeout(() => {
    hintToast.classList.add('fade');
  }, autoFadeMs);
}

// Build 12-Month Quick Timeline buttons in Browse Mode
const monthDotButtons = albums.map((album, idx) => {
  const btn = document.createElement('button');
  btn.className = 'month-dot-btn';
  btn.textContent = album.monthNum;
  btn.title = `${album.monthZh} · ${album.title}`;
  btn.addEventListener('click', () => {
    if (Math.abs(state.targetScrollOffset - idx) < 0.35) {
      enterInspectMode(idx);
    } else {
      state.targetScrollOffset = idx;
    }
  });
  monthStrip.appendChild(btn);
  return btn;
});

function syncMonthStripActive(activeIdx) {
  monthDotButtons.forEach((btn, idx) => {
    btn.classList.toggle('active', idx === activeIdx);
  });
}

function applyStudioTheme(themeId) {
  const cfg = STUDIO_THEMES[themeId] || STUDIO_THEMES['warm-oak'];
  state.studioTheme = cfg.id;

  document.body.dataset.theme = cfg.isLight ? 'light' : 'dark';
  document.querySelectorAll('.theme-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.studio === cfg.id);
  });

  scene.background.set(cfg.bgColor);
  scene.fog.color.set(cfg.fogColor);
  scene.environment = getEnvForTheme(cfg.id);

  keyLight.color.set(cfg.keyLightColor);
  keyLight.intensity = cfg.keyLightIntensity;
  rimLight.color.set(cfg.rimLightColor);
  rimLight.intensity = cfg.rimLightIntensity;
  backLight.color.set(cfg.fillLightColor);
  backLight.intensity = cfg.fillLightIntensity;
  ambientLight.color.set(cfg.ambientColor);
  ambientLight.intensity = cfg.ambientIntensity;
  renderer.toneMappingExposure = cfg.exposure;

  sharedResources.applyTheme(cfg.isLight);
  listeningStage.applyTheme(cfg.id);
}

applyStudioTheme('warm-oak');

function updatePlayPauseIcons() {
  if (audioEngine.isPlaying) {
    iconPause.classList.remove('hidden');
    iconPlay.classList.add('hidden');
  } else {
    iconPause.classList.add('hidden');
    iconPlay.classList.remove('hidden');
  }
}

function updateLidButtonUI() {
  if (state.isLidOpen) {
    lidBtnLabel.textContent = 'Close Case';
    btnToggleLid.classList.add('is-open');
  } else {
    lidBtnLabel.textContent = 'Open Case';
    btnToggleLid.classList.remove('is-open');
  }
}

function updateInspectMetadata(index) {
  const cd = cdCases[index];
  const a = cd.album;
  metaCatalog.textContent = `${a.monthNum} · ${a.monthShort} · ${a.monthZh}  ·  ${pad2(index + 1)} / ${pad2(cdCases.length)}`;
  metaTitle.textContent = a.title;
  metaArtist.textContent = `${a.artist}  ·  #${a.moodTag}`;
  trackNameEl.textContent = audioEngine.getTrackDisplayName(a);
  listeningStage.setMoodAccent(a.accent, state.isLidOpen ? 1.4 : 1.0);
}

function setLayout(newLayout) {
  state.layout = newLayout;
  document.querySelectorAll('.pill-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.layout === newLayout);
  });
}

function enterInspectMode(index, autoOpen = false) {
  state.mode = 'inspect';
  state.selectedIndex = index;
  state.targetScrollOffset = index;
  state.isLidOpen = false;
  state.hoveredIndex = -1;

  state.inspectRotX = 0.04;
  state.inspectRotY = -0.06;
  state.targetInspectRotX = 0.04;
  state.targetInspectRotY = -0.06;

  const cd = cdCases[index];
  cd.targetLidAngle = 0;

  updateInspectMetadata(index);

  browseTopbar.classList.add('hidden');
  layoutDock.classList.add('hidden');
  inspectDock.classList.remove('hidden');
  inspectHeader.classList.remove('hidden');
  btnSidePrev.classList.remove('hidden');
  btnSideNext.classList.remove('hidden');
  playerBar.classList.add('hidden');
  updateLidButtonUI();

  if (autoOpen) {
    setLidOpen(true);
  } else {
    showHint('点击盒盖 180° 掀开读当月回忆 & 听歌 · 按 ← / → 切换月份', 4400);
  }
}

function switchInspectAlbum(delta, forceOpen = null) {
  if (state.mode !== 'inspect' || state.selectedIndex < 0) return;

  const prevIdx = state.selectedIndex;
  const nextIdx = (prevIdx + delta + cdCases.length) % cdCases.length;
  if (nextIdx === prevIdx) return;

  const shouldStayOpen = forceOpen !== null ? forceOpen : state.isLidOpen;
  const wasPlaying = audioEngine.isPlaying;

  const oldCd = cdCases[prevIdx];
  oldCd.targetLidAngle = 0;

  const newCd = cdCases[nextIdx];
  newCd.currentPos.set(delta * 4.2, 0.08, -0.6);
  newCd.currentRot.set(0.06, -delta * 0.35, 0, 'YXZ');
  newCd.currentScale = 0.92;
  newCd.lidAngle = 0;
  newCd.targetLidAngle = 0;

  state.selectedIndex = nextIdx;
  state.targetScrollOffset = nextIdx;

  state.targetInspectRotX = 0.03;
  state.targetInspectRotY = shouldStayOpen ? 0 : -0.06;

  updateInspectMetadata(nextIdx);
  if (state.isEditorOpen) {
    loadMonthIntoEditor(nextIdx, false);
  }

  if (shouldStayOpen) {
    state.isLidOpen = true;
    newCd.targetLidAngle = -Math.PI;
    audioEngine.playCaseClick(true);
    if (wasPlaying || forceOpen === true) {
      audioEngine.playAlbum(newCd.album);
    } else {
      audioEngine.currentAlbum = newCd.album;
    }
    playerBar.classList.remove('hidden');
  } else {
    state.isLidOpen = false;
    playerBar.classList.add('hidden');
  }

  updateLidButtonUI();
  updatePlayPauseIcons();
}

function exitInspectMode() {
  stopRecapTour(false);
  if (state.mode !== 'inspect') return;

  if (state.isLidOpen) {
    audioEngine.playCaseClick(false);
    audioEngine.stopSmooth(0.45);
  }

  const cd = cdCases[state.selectedIndex];
  if (cd) {
    cd.targetLidAngle = 0;
  }

  state.mode = 'browse';
  state.isLidOpen = false;
  state.selectedIndex = -1;

  inspectDock.classList.add('hidden');
  inspectHeader.classList.add('hidden');
  btnSidePrev.classList.add('hidden');
  btnSideNext.classList.add('hidden');
  playerBar.classList.add('hidden');
  browseTopbar.classList.remove('hidden');
  layoutDock.classList.remove('hidden');
  updateLidButtonUI();
}

function setLidOpen(open) {
  if (state.mode !== 'inspect' || state.selectedIndex < 0) return;
  const cd = cdCases[state.selectedIndex];
  state.isLidOpen = open;

  if (open) {
    cd.targetLidAngle = -Math.PI;
    audioEngine.playCaseClick(true);
    audioEngine.playAlbum(cd.album);
    trackNameEl.textContent = audioEngine.getTrackDisplayName(cd.album);
    playerBar.classList.remove('hidden');
    listeningStage.setMoodAccent(cd.album.accent, 1.45);

    if (Math.abs(state.targetInspectRotY) > Math.PI * 0.5) {
      state.targetInspectRotY = 0;
    } else {
      state.targetInspectRotY *= 0.35;
    }
    state.targetInspectRotX = 0.03;
  } else {
    cd.targetLidAngle = 0;
    audioEngine.playCaseClick(false);
    audioEngine.stopSmooth(0.55);
    playerBar.classList.add('hidden');
    listeningStage.setMoodAccent(cd.album.accent, 1.0);
  }

  updateLidButtonUI();
  updatePlayPauseIcons();
}

// =========================================================
// 5. ONE-CLICK 2026 AUTO RECAP TOUR (JAN -> DEC FINALE)
// =========================================================
function stopRecapTour(showToast = false) {
  if (!state.isTourRunning) return;
  state.isTourRunning = false;
  clearTimeout(state.tourTimer);
  state.tourTimer = null;
  btnTourStop.classList.add('hidden');
  if (showToast) {
    showHint('已退出年度巡演，可自由翻阅', 2400);
  }
}

function scheduleNextTourMonth() {
  clearTimeout(state.tourTimer);
  if (!state.isTourRunning) return;

  state.tourTimer = setTimeout(() => {
    if (!state.isTourRunning) return;

    if (state.selectedIndex < cdCases.length - 1) {
      switchInspectAlbum(1, true);
      btnTourStop.textContent = `■ 停止巡演 (${pad2(state.selectedIndex + 1)} / 12)`;
      scheduleNextTourMonth();
    } else {
      // Finale: close Dec, glide out into 12-month Wave panoramic showcase!
      state.isTourRunning = false;
      btnTourStop.classList.add('hidden');
      setLayout('wave');
      state.targetScrollOffset = 5.5;
      exitInspectMode();
      showHint('✨ 2026 年度 12 月音乐巡演放映完毕', 4800);
    }
  }, 5600);
}

function startRecapTour() {
  closeEditorDrawer();
  state.isTourRunning = true;
  btnTourStop.classList.remove('hidden');
  btnTourStop.textContent = '■ 停止巡演 (01 / 12)';
  enterInspectMode(0, true);
  showHint('▶ 正在放映 2026 年度音乐巡演（1月 → 12月）', 3600);
  scheduleNextTourMonth();
}

// =========================================================
// 6. LIVE 12-MONTH CUSTOMIZATION DRAWER + JSON EXPORT/IMPORT
// =========================================================
const drawerMonthButtons = albums.map((album, idx) => {
  const btn = document.createElement('button');
  btn.className = 'drawer-month-btn';
  btn.textContent = `${idx + 1}月`;
  btn.addEventListener('click', () => loadMonthIntoEditor(idx, true));
  drawerMonthsEl.appendChild(btn);
  return btn;
});

function loadMonthIntoEditor(idx, focusIn3D = true) {
  state.editorMonthIndex = idx;
  drawerMonthButtons.forEach((b, i) => b.classList.toggle('active', i === idx));

  const a = albums[idx];
  editTitle.value = a.title;
  editArtist.value = a.artist;
  editMood.value = a.moodTag;
  editPlays.value = a.playCount;
  editPeak.value = a.peakHour;
  editQuote.value = a.memoryQuote;
  editChorus.value = a.chorusStartSec || 0;

  if (focusIn3D) {
    if (state.mode !== 'inspect') {
      enterInspectMode(idx, true);
    } else if (state.selectedIndex !== idx) {
      const delta = idx - state.selectedIndex;
      switchInspectAlbum(delta, true);
    } else if (!state.isLidOpen) {
      setLidOpen(true);
    }
  }
}

function openEditorDrawer() {
  stopRecapTour(false);
  state.isEditorOpen = true;
  editorDrawer.classList.remove('hidden');
  const startIdx =
    state.selectedIndex >= 0
      ? state.selectedIndex
      : Math.max(0, Math.min(cdCases.length - 1, Math.round(state.targetScrollOffset)));
  loadMonthIntoEditor(startIdx, true);
}

function closeEditorDrawer() {
  state.isEditorOpen = false;
  editorDrawer.classList.add('hidden');
}

let liveRefreshTimer = null;
function applyEditorFieldChange() {
  const idx = state.editorMonthIndex;
  const cd = cdCases[idx];
  const a = cd.album;

  a.title = editTitle.value.trim() || DEFAULT_ALBUMS[idx].title;
  a.artist = editArtist.value.trim() || DEFAULT_ALBUMS[idx].artist;
  a.moodTag = editMood.value.trim() || DEFAULT_ALBUMS[idx].moodTag;
  a.playCount = Math.max(1, parseInt(editPlays.value, 10) || 1);
  a.peakHour = editPeak.value.trim() || DEFAULT_ALBUMS[idx].peakHour;
  a.memoryQuote = editQuote.value.trim() || DEFAULT_ALBUMS[idx].memoryQuote;
  a.chorusStartSec = Math.max(0, parseInt(editChorus.value, 10) || 0);

  saveAlbumsToStorage();

  if (state.selectedIndex === idx) {
    updateInspectMetadata(idx);
  }

  // Debounce heavy 1024px canvas regeneration cleanly (120ms) for zero typing lag
  clearTimeout(liveRefreshTimer);
  liveRefreshTimer = setTimeout(() => {
    cd.refreshMetadataTextures();
  }, 120);
}

[editTitle, editArtist, editMood, editPlays, editPeak, editQuote, editChorus].forEach((el) => {
  el.addEventListener('input', applyEditorFieldChange);
});

btnOpenEditor.addEventListener('click', () => {
  if (state.isEditorOpen) closeEditorDrawer();
  else openEditorDrawer();
});
btnCloseEditor.addEventListener('click', () => closeEditorDrawer());

btnExportJson.addEventListener('click', () => {
  const payload = albums.map((a) => ({
    monthNum: a.monthNum,
    monthShort: a.monthShort,
    monthZh: a.monthZh,
    title: a.title,
    artist: a.artist,
    moodTag: a.moodTag,
    playCount: a.playCount,
    peakHour: a.peakHour,
    memoryQuote: a.memoryQuote,
    chorusStartSec: a.chorusStartSec || 0,
  }));
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const aEl = document.createElement('a');
  aEl.href = url;
  aEl.download = '2026-annual-cd-recap.json';
  aEl.click();
  URL.revokeObjectURL(url);
  showHint('已导出 2026 年度歌单配置 JSON', 3000);
});

inputImportJson.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const parsed = JSON.parse(ev.target.result);
      if (!Array.isArray(parsed)) throw new Error('Invalid format');
      parsed.forEach((item, idx) => {
        if (!albums[idx] || !item) return;
        ['title', 'artist', 'moodTag', 'playCount', 'peakHour', 'memoryQuote', 'chorusStartSec'].forEach(
          (k) => {
            if (item[k] !== undefined) albums[idx][k] = item[k];
          }
        );
        cdCases[idx].refreshMetadataTextures();
      });
      saveAlbumsToStorage();
      loadMonthIntoEditor(state.editorMonthIndex, false);
      if (state.selectedIndex >= 0) updateInspectMetadata(state.selectedIndex);
      showHint('已成功导入 12 个月年度歌单配置！', 3200);
    } catch {
      showHint('JSON 格式无法识别，请检查配置文件', 3200);
    }
  };
  reader.readAsText(file);
  e.target.value = '';
});

btnResetData.addEventListener('click', () => {
  localStorage.removeItem(STORAGE_KEY);
  DEFAULT_ALBUMS.forEach((def, idx) => {
    ['title', 'artist', 'moodTag', 'playCount', 'peakHour', 'memoryQuote', 'chorusStartSec'].forEach(
      (k) => {
        albums[idx][k] = def[k];
      }
    );
    cdCases[idx].refreshMetadataTextures();
  });
  loadMonthIntoEditor(state.editorMonthIndex, false);
  if (state.selectedIndex >= 0) updateInspectMetadata(state.selectedIndex);
  showHint('已恢复默认 2026 年度演示数据', 2800);
});

// =========================================================
// 7. DOM, KEYBOARD & POINTER EVENT WIRING
// =========================================================
btnTour.addEventListener('click', () => startRecapTour());
btnTourStop.addEventListener('click', () => stopRecapTour(true));

document.querySelectorAll('.theme-btn').forEach((btn) => {
  btn.addEventListener('click', () => applyStudioTheme(btn.dataset.studio));
});

document.querySelectorAll('.pill-btn').forEach((btn) => {
  btn.addEventListener('click', () => setLayout(btn.dataset.layout));
});

btnBack.addEventListener('click', () => {
  closeEditorDrawer();
  exitInspectMode();
});
btnToggleLid.addEventListener('click', () => {
  stopRecapTour(false);
  setLidOpen(!state.isLidOpen);
});

btnSidePrev.addEventListener('click', () => {
  stopRecapTour(false);
  switchInspectAlbum(-1);
});
btnSideNext.addEventListener('click', () => {
  stopRecapTour(false);
  switchInspectAlbum(1);
});
btnPrevTrack.addEventListener('click', () => {
  stopRecapTour(false);
  switchInspectAlbum(-1);
});
btnNextTrack.addEventListener('click', () => {
  stopRecapTour(false);
  switchInspectAlbum(1);
});

btnFlip.addEventListener('click', () => {
  if (state.mode !== 'inspect') return;
  stopRecapTour(false);
  const isShowingBack = Math.abs(Math.sin(state.targetInspectRotY * 0.5)) > 0.7;
  state.targetInspectRotY = isShowingBack ? 0 : Math.PI;
  state.targetInspectRotX = isShowingBack ? 0.04 : 0.14;
});

btnPlayPause.addEventListener('click', () => {
  stopRecapTour(false);
  audioEngine.togglePlayPause();
  updatePlayPauseIcons();
});

progressTrack.addEventListener('click', (e) => {
  const rect = progressTrack.getBoundingClientRect();
  const frac = (e.clientX - rect.left) / rect.width;
  audioEngine.seekToFraction(frac);
});

function handleAudioFile(file, explicitIndex = null) {
  let targetIdx = explicitIndex !== null ? explicitIndex : state.selectedIndex;
  if (targetIdx < 0) {
    targetIdx = Math.max(0, Math.min(cdCases.length - 1, Math.round(state.targetScrollOffset)));
    enterInspectMode(targetIdx);
  }
  const cd = cdCases[targetIdx];
  const trackLabel = audioEngine.setCustomAudioFile(cd.album.id, file);
  trackNameEl.textContent = trackLabel;
  if (!state.isLidOpen) {
    setLidOpen(true);
  } else {
    audioEngine.playAlbum(cd.album);
    updatePlayPauseIcons();
  }
  showHint(`已为 ${cd.album.monthZh} 装入曲目：${trackLabel}`, 3200);
}

function handleCoverFile(file, explicitIndex = null) {
  let targetIdx = explicitIndex !== null ? explicitIndex : state.selectedIndex;
  if (targetIdx < 0) {
    targetIdx = Math.max(0, Math.min(cdCases.length - 1, Math.round(state.targetScrollOffset)));
    enterInspectMode(targetIdx);
  }
  const cd = cdCases[targetIdx];
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      cd.setCustomCoverImage(img);
      showHint(`已更新 ${cd.album.monthZh}《${cd.album.title}》盘面图案`, 2800);
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

inputAudio.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) handleAudioFile(file);
  e.target.value = '';
});
inputCover.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) handleCoverFile(file);
  e.target.value = '';
});
drawerInputAudio.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) handleAudioFile(file, state.editorMonthIndex);
  e.target.value = '';
});
drawerInputCover.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) handleCoverFile(file, state.editorMonthIndex);
  e.target.value = '';
});

// Global Drag & Drop for MP3 / WAV / Image files
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragDepth++;
  dropOverlay.classList.remove('hidden');
});
window.addEventListener('dragover', (e) => {
  e.preventDefault();
});
window.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.classList.add('hidden');
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.classList.add('hidden');
  const files = Array.from(e.dataTransfer?.files || []);
  files.forEach((file) => {
    if (file.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(file.name)) {
      handleAudioFile(file);
    } else if (file.type.startsWith('image/')) {
      handleCoverFile(file);
    }
  });
});

// Raycasting
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();

function getHitCaseIndex(clientX, clientY) {
  pointerNDC.x = (clientX / window.innerWidth) * 2 - 1;
  pointerNDC.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, camera);

  if (state.mode === 'inspect' && state.selectedIndex >= 0) {
    const hits = raycaster.intersectObject(cdCases[state.selectedIndex].root, true);
    return hits.length > 0 ? state.selectedIndex : -1;
  }

  const hitBoxes = cdCases.map((c) => c.hitBox);
  const hits = raycaster.intersectObjects(hitBoxes, false);
  if (hits.length > 0) {
    return hits[0].object.userData.caseIndex;
  }
  return -1;
}

const domEl = renderer.domElement;

domEl.addEventListener('pointerdown', (e) => {
  state.isPointerDown = true;
  state.pointerMoved = false;
  state.downX = e.clientX;
  state.downY = e.clientY;
  state.lastX = e.clientX;
  state.lastY = e.clientY;
  container.classList.add('grabbing');

  if (!state.hasInteracted) {
    state.hasInteracted = true;
    setTimeout(() => hintToast.classList.add('fade'), 1800);
  }
});

window.addEventListener('pointermove', (e) => {
  if (state.isPointerDown) {
    const dx = e.clientX - state.lastX;
    const dy = e.clientY - state.lastY;
    const totalDist = Math.hypot(e.clientX - state.downX, e.clientY - state.downY);
    if (totalDist > 6) state.pointerMoved = true;

    if (state.mode === 'inspect') {
      if (state.pointerMoved && state.isTourRunning) stopRecapTour(false);
      state.targetInspectRotY += dx * 0.0085;
      state.targetInspectRotX = Math.max(
        -Math.PI * 0.42,
        Math.min(Math.PI * 0.42, state.targetInspectRotX + dy * 0.0068)
      );
    } else {
      const scrubDelta = state.layout === 'wave' ? (-dx + dy) * 0.0055 : -dx * 0.006;
      state.targetScrollOffset = Math.max(
        0,
        Math.min(cdCases.length - 1, state.targetScrollOffset + scrubDelta)
      );
    }

    state.lastX = e.clientX;
    state.lastY = e.clientY;
    return;
  }

  if (state.mode === 'browse') {
    const hitIdx = getHitCaseIndex(e.clientX, e.clientY);
    state.hoveredIndex = hitIdx;
    container.classList.toggle('pointer', hitIdx >= 0);
  } else {
    container.classList.remove('pointer');
  }
});

window.addEventListener('pointerup', (e) => {
  if (!state.isPointerDown) return;
  state.isPointerDown = false;
  container.classList.remove('grabbing');

  if (!state.pointerMoved) {
    const hitIdx = getHitCaseIndex(e.clientX, e.clientY);
    if (state.mode === 'browse') {
      if (hitIdx >= 0) {
        enterInspectMode(hitIdx);
      }
    } else if (state.mode === 'inspect') {
      if (hitIdx === state.selectedIndex) {
        stopRecapTour(false);
        setLidOpen(!state.isLidOpen);
      }
    }
  }
});

window.addEventListener(
  'wheel',
  (e) => {
    if (state.isEditorOpen) return;
    if (state.mode !== 'browse') return;
    e.preventDefault();
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    state.targetScrollOffset = Math.max(
      0,
      Math.min(cdCases.length - 1, state.targetScrollOffset + delta * 0.0028)
    );
  },
  { passive: false }
);

window.addEventListener('keydown', (e) => {
  // Never hijack typing inside the customization drawer inputs
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') {
    if (e.code === 'Escape') closeEditorDrawer();
    return;
  }

  if (state.mode === 'inspect') {
    if (e.code === 'Escape') {
      if (state.isEditorOpen) closeEditorDrawer();
      else exitInspectMode();
    } else if (e.code === 'Space') {
      e.preventDefault();
      stopRecapTour(false);
      setLidOpen(!state.isLidOpen);
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      e.preventDefault();
      stopRecapTour(false);
      switchInspectAlbum(1);
    } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      e.preventDefault();
      stopRecapTour(false);
      switchInspectAlbum(-1);
    }
  } else {
    if (e.key === '1') setLayout('skewed');
    if (e.key === '2') setLayout('wave');
    if (e.key === '3') setLayout('shelf');
    if (e.key === '4') setLayout('arc');
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      state.targetScrollOffset = Math.min(cdCases.length - 1, state.targetScrollOffset + 1);
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      state.targetScrollOffset = Math.max(0, state.targetScrollOffset - 1);
    }
    if (e.key === 'Enter') {
      const idx = Math.max(0, Math.min(cdCases.length - 1, Math.round(state.targetScrollOffset)));
      enterInspectMode(idx);
    }
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// =========================================================
// 8. MAIN ANIMATION LOOP
// =========================================================
const clock = new THREE.Clock();
const tempTargetCamPos = new THREE.Vector3();
let lastActiveMonthIdx = -1;

function damp(current, target, lambda, dt) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.getElapsedTime();

  state.scrollOffset = damp(state.scrollOffset, state.targetScrollOffset, 7.5, dt);
  state.inspectRotX = damp(state.inspectRotX, state.targetInspectRotX, 8.5, dt);
  state.inspectRotY = damp(state.inspectRotY, state.targetInspectRotY, 8.5, dt);

  const audioPulse = audioEngine.getAudioPulse();

  if (state.mode === 'browse') {
    const focusIdx =
      state.hoveredIndex >= 0
        ? state.hoveredIndex
        : Math.max(0, Math.min(cdCases.length - 1, Math.round(state.scrollOffset)));
    listeningStage.setMoodAccent(cdCases[focusIdx].album.accent, 0.92);
    if (focusIdx !== lastActiveMonthIdx) {
      lastActiveMonthIdx = focusIdx;
      syncMonthStripActive(focusIdx);
    }
  }
  listeningStage.update(dt);

  // Camera framing with aspect-ratio & editor-drawer awareness
  const narrowBoost = Math.max(1.0, 1.32 / Math.max(0.55, camera.aspect));
  const editorOffsetX = state.isEditorOpen && window.innerWidth > 900 ? 0.52 : 0;

  if (state.mode === 'inspect') {
    const openZoom = state.isLidOpen ? 4.95 * narrowBoost : 3.7 * Math.min(narrowBoost, 1.25);
    tempTargetCamPos.set(editorOffsetX, 0.16, openZoom);
  } else if (state.layout === 'arc') {
    tempTargetCamPos.set(editorOffsetX, 0.24, 5.2 * Math.min(narrowBoost, 1.2));
  } else if (state.layout === 'shelf') {
    tempTargetCamPos.set(editorOffsetX, 0.2, 5.5 * Math.min(narrowBoost, 1.2));
  } else if (state.layout === 'wave') {
    tempTargetCamPos.set(editorOffsetX, 0.16, 5.9 * Math.min(narrowBoost, 1.15));
  } else {
    tempTargetCamPos.set(0.12 + editorOffsetX, 0.24, 5.7 * Math.min(narrowBoost, 1.15));
  }

  camera.position.x = damp(camera.position.x, tempTargetCamPos.x, 5.5, dt);
  camera.position.y = damp(camera.position.y, tempTargetCamPos.y, 5.5, dt);
  camera.position.z = damp(camera.position.z, tempTargetCamPos.z, 5.5, dt);
  camera.lookAt(editorOffsetX * 0.75, 0.04, 0);

  // Update all 12 CD Jewel Cases
  cdCases.forEach((cd, idx) => {
    const targetHover = state.mode === 'browse' && state.hoveredIndex === idx ? 1 : 0;
    cd.hoverAmount = damp(cd.hoverAmount, targetHover, 10.0, dt);

    cd.lidAngle = damp(cd.lidAngle, cd.targetLidAngle, 6.2, dt);
    cd.lidPivot.rotation.y = cd.lidAngle;

    const openFraction = Math.abs(cd.lidAngle) / Math.PI;

    // Smoothly materialize the Monthly Memory Booklet Card inside the left lid as it opens!
    cd.bookletMat.opacity = THREE.MathUtils.smoothstep(openFraction, 0.32, 0.92) * 0.98;

    const shouldSpin =
      state.mode === 'inspect' &&
      state.selectedIndex === idx &&
      state.isLidOpen &&
      audioEngine.isPlaying;

    const targetSpinSpeed = shouldSpin ? 2.35 : 0.0;
    cd.spinSpeed = damp(cd.spinSpeed, targetSpinSpeed, shouldSpin ? 2.6 : 1.9, dt);
    if (cd.spinSpeed > 0.002) {
      cd.spinAngle -= cd.spinSpeed * dt;
      cd.discSpinGroup.rotation.z = cd.spinAngle;
    }

    cd.iridescentMat.uniforms.uTime.value = elapsed;
    cd.iridescentMat.uniforms.uSpinAngle.value = cd.spinAngle;
    cd.iridescentMat.uniforms.uAudioPulse.value = shouldSpin ? audioPulse : 0;

    // Keep double-wide opened case optically centered in local space across all 360°!
    cd.bodyGroup.position.x = 0.62 * openFraction;

    if (state.mode === 'inspect') {
      if (idx === state.selectedIndex) {
        cd.targetPos.set(0, 0.06, 0.45);
        cd.targetRot.set(state.inspectRotX, state.inspectRotY, 0, 'YXZ');
        cd.targetScale = 1.22 - openFraction * 0.16;
        cd.root.visible = true;
      } else {
        const dir = idx < state.selectedIndex ? -1 : 1;
        cd.targetPos.set(dir * 8.2, -0.6, -4.5);
        cd.targetRot.set(0, dir * 0.6, 0, 'YXZ');
        cd.targetScale = 0.25;
      }
    } else {
      cd.root.visible = true;
      const layoutT = computeLayoutTransform(
        state.layout,
        idx,
        cdCases.length,
        state.scrollOffset,
        cd.hoverAmount,
        elapsed,
        cd.album.playCount
      );
      cd.targetPos.copy(layoutT.pos);
      cd.targetRot.copy(layoutT.rot);
      cd.targetScale = layoutT.scale;
    }

    const posLambda = state.mode === 'inspect' ? 7.2 : 6.4;
    cd.currentPos.x = damp(cd.currentPos.x, cd.targetPos.x, posLambda, dt);
    cd.currentPos.y = damp(cd.currentPos.y, cd.targetPos.y, posLambda, dt);
    cd.currentPos.z = damp(cd.currentPos.z, cd.targetPos.z, posLambda, dt);

    cd.currentRot.x = damp(cd.currentRot.x, cd.targetRot.x, posLambda, dt);
    cd.currentRot.y = damp(cd.currentRot.y, cd.targetRot.y, posLambda, dt);
    cd.currentRot.z = damp(cd.currentRot.z, cd.targetRot.z, posLambda, dt);

    cd.currentScale = damp(cd.currentScale, cd.targetScale, posLambda, dt);

    cd.root.position.copy(cd.currentPos);
    cd.root.rotation.copy(cd.currentRot);
    cd.root.scale.setScalar(cd.currentScale);

    cd.discSpinGroup.position.z = -0.002 + Math.min(1, cd.spinSpeed / 2.35) * 0.008;
  });

  if (state.mode === 'inspect' && state.isLidOpen) {
    const { current, duration, fraction } = audioEngine.getProgress();
    progressFill.style.width = `${(fraction * 100).toFixed(2)}%`;
    trackTimeEl.textContent = `${formatTime(current)} / ${formatTime(duration)}`;
  }

  renderer.render(scene, camera);
}

animate();
