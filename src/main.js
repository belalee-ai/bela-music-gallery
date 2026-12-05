import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ALBUMS as DEFAULT_ALBUMS } from './albums.js';
import { createPolycarbonateMaps } from './materials/cdTextures.js';
import { createSharedCaseResources, createCdCase, loadJewelCaseModel } from './geometry/jewelCase.js';
import { computeLayoutTransform } from './layouts.js';
import {
  STUDIO_THEMES,
  TABLE_Y,
  PLINTH_TOP_Y,
  createStudioEnvironment,
  createListeningStage,
} from './studioEnv.js';
import { CdAudioEngine } from './audio/cdAudioEngine.js';

const STORAGE_KEY = 'bela-2026-cd-recap-v1';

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
    // ignore corrupt storage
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

// Phones / tablets / small screens: lighter pipeline (no bloom, lower DPR, fewer shadow casters)
const isLowPower =
  window.matchMedia('(pointer: coarse)').matches ||
  Math.min(window.innerWidth, window.innerHeight) < 600;

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isLowPower ? 1.5 : 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = STUDIO_THEMES['warm-oak'].exposure;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const keyLight = new THREE.DirectionalLight('#fff7eb', 2.35);
keyLight.position.set(3.4, 6.2, 4.8);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(isLowPower ? 1024 : 2048, isLowPower ? 1024 : 2048);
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

const listeningStage = createListeningStage(scene, { lowPower: isLowPower });

// Post-Processing Pipeline: High-threshold Selective Bloom for Leica-style specular edge glints
const composer = new EffectComposer(renderer);
composer.setPixelRatio(Math.min(window.devicePixelRatio, isLowPower ? 1.5 : 2));
composer.setSize(window.innerWidth, window.innerHeight);

const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.16, // subtle selective strength
  0.42, // tight optical radius
  0.93 // high threshold: only razor specular pinpoints & rainbow highlights glow
);
composer.addPass(bloomPass);
bloomPass.enabled = !isLowPower;

const outputPass = new OutputPass();
composer.addPass(outputPass);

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
// Blender-authored precision jewel case (falls back to procedural geometry if unavailable)
const caseModel = await loadJewelCaseModel(`${import.meta.env.BASE_URL}models/jewel_case.glb`);
const sharedResources = createSharedCaseResources(polyMaps, caseModel);

const casesGroup = new THREE.Group();
casesGroup.position.y = 0.0;
scene.add(casesGroup);

// Per-Case Grounded Contact AO Shadow Texture (Inverse-Square Law physics grounding)
function createCaseContactShadowTexture() {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(1.0, 0.36);
  const outer = ctx.createRadialGradient(0, 0, 8, 0, 0, 118);
  outer.addColorStop(0, 'rgba(18, 13, 9, 0.54)');
  outer.addColorStop(0.5, 'rgba(18, 13, 9, 0.22)');
  outer.addColorStop(1, 'rgba(18, 13, 9, 0.0)');
  ctx.fillStyle = outer;
  ctx.beginPath();
  ctx.arc(0, 0, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(1.0, 0.11);
  const core = ctx.createRadialGradient(0, 0, 4, 0, 0, 96);
  core.addColorStop(0, 'rgba(10, 7, 4, 0.82)');
  core.addColorStop(0.7, 'rgba(10, 7, 4, 0.34)');
  core.addColorStop(1, 'rgba(10, 7, 4, 0.0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, 96, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return new THREE.CanvasTexture(c);
}

const perCaseShadowTex = createCaseContactShadowTexture();
const perCaseShadowGeom = new THREE.PlaneGeometry(1.62, 0.56);
const perCaseShadowsGroup = new THREE.Group();
scene.add(perCaseShadowsGroup);

const cdCases = albums.map((album, idx) => {
  const cd = createCdCase(album, idx, sharedResources);
  cd.lidVel = 0;

  const shadowMat = new THREE.MeshBasicMaterial({
    map: perCaseShadowTex,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(perCaseShadowGeom, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = TABLE_Y + 0.005;
  perCaseShadowsGroup.add(shadowMesh);
  cd.contactShadow = shadowMesh;
  cd.contactShadowMat = shadowMat;

  casesGroup.add(cd.root);
  return cd;
});

const initialScroll = 5.2;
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

  isTourRunning: false,
  tourPhase: 'idle', // 'idle' | 'intro' | 'play'
  tourTimer: null,
  tourIntroTimer: null,
  tourIntroStart: 0,

  isEditorOpen: false,
  editorMonthIndex: 0,

  inspectRotX: 0,
  inspectRotY: 0,
  targetInspectRotX: 0.04,
  targetInspectRotY: -0.06,

  isPointerDown: false,
  pointerMoved: false,
  downX: 0,
  downY: 0,
  lastX: 0,
  lastY: 0,

  // Smooth mouse-driven 3D camera motion parallax
  mouseNdcX: 0,
  mouseNdcY: 0,
  parallaxX: 0,
  parallaxY: 0,
  camLookY: -0.4,

  // 3D Cursor Trail state (order[0] = newest head CD under cursor)
  trailOrder: albums.map((_, i) => i),
  trailLastClientX: null,
  trailLastClientY: null,
  trailHeadIndex: 0,
};

// Initialize per-CD trail stamp fields
const trailPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.25);
const trailHitPoint = new THREE.Vector3();

cdCases.forEach((cd) => {
  cd.trailPos = new THREE.Vector3();
  cd.trailVelX = 0;
  cd.trailVelY = 0;
  cd.trailRotX = 0;
  cd.trailRotY = 0;
  cd.trailRotZ = 0;
});

function seedTrailRibbon() {
  // Arrange all 12 CDs in an immediate graceful sweeping S-curve ribbon on entering Trail mode
  state.trailOrder = albums.map((_, i) => i);
  state.trailHeadIndex = 0;
  state.trailLastClientX = null;
  state.trailLastClientY = null;

  const count = cdCases.length;
  state.trailOrder.forEach((cdIdx, rank) => {
    const t = rank / (count - 1); // 0 = newest head (right-upper) -> 1 = tail (left-lower)
    const x = THREE.MathUtils.lerp(2.45, -2.55, t);
    const y = Math.sin(t * Math.PI * 1.45 - 0.3) * 0.72 + 0.08;
    const cd = cdCases[cdIdx];
    cd.trailPos.set(x, y, 0.25);
    cd.trailVelX = 0;
    cd.trailVelY = 0;
    cd.trailRotX = Math.cos(t * Math.PI * 1.45) * 0.08;
    cd.trailRotY = -0.28 + t * 0.48;
    cd.trailRotZ = Math.cos(t * Math.PI * 1.45) * 0.12;
  });
}

function stampCursorTrail(clientX, clientY) {
  if (state.trailLastClientX === null) {
    state.trailLastClientX = clientX;
    state.trailLastClientY = clientY;
    return;
  }

  const dxPx = clientX - state.trailLastClientX;
  const dyPx = clientY - state.trailLastClientY;
  const distPx = Math.hypot(dxPx, dyPx);
  const stepThreshold = window.innerWidth < 720 ? 34 : 46;
  if (distPx < stepThreshold) return;

  // Project screen cursor onto 3D front gallery plane z = 0.25
  pointerNDC.x = (clientX / window.innerWidth) * 2 - 1;
  pointerNDC.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, camera);
  if (!raycaster.ray.intersectPlane(trailPlane, trailHitPoint)) return;

  // Keep comfortably inside tabletop framing
  const maxX = Math.min(4.1, 2.35 * camera.aspect);
  const wx = THREE.MathUtils.clamp(trailHitPoint.x, -maxX, maxX);
  const wy = THREE.MathUtils.clamp(trailHitPoint.y, -0.78, 1.38);

  // Promote oldest tail CD to the new cursor head
  const nextCdIdx = state.trailOrder.pop();
  state.trailOrder.unshift(nextCdIdx);
  state.trailHeadIndex = nextCdIdx;

  const nx = dxPx / distPx;
  const ny = -dyPx / distPx; // world Y up
  const speedNorm = Math.min(1.6, distPx / 70);

  const cd = cdCases[nextCdIdx];
  cd.trailPos.set(wx - nx * 0.12, wy - ny * 0.12, 0.25);
  cd.trailVelX = nx * 1.35 * speedNorm;
  cd.trailVelY = ny * 1.15 * speedNorm;
  cd.trailRotZ = THREE.MathUtils.clamp(-nx * 0.22 * speedNorm, -0.32, 0.32);
  cd.trailRotY = THREE.MathUtils.clamp(nx * 0.42 * speedNorm, -0.52, 0.52);
  cd.trailRotX = THREE.MathUtils.clamp(-ny * 0.22 * speedNorm, -0.25, 0.25);

  // Crisp elastic pop-in right at the cursor stamp point
  cd.currentPos.set(wx - nx * 0.22, wy - ny * 0.22, 0.15);
  cd.currentScale = 0.62;

  state.trailLastClientX = clientX;
  state.trailLastClientY = clientY;
}

// =========================================================
// 4. MINIMAL UI REFERENCES & CONTROLLERS
// =========================================================
const btnTour = document.getElementById('btn-tour');
const tourIconPlay = document.getElementById('tour-icon-play');
const tourIconStop = document.getElementById('tour-icon-stop');
const tourBadge = document.getElementById('tour-badge');
const tourBadgeText = document.getElementById('tour-badge-text');
const tourIntro = document.getElementById('tour-intro');

const layoutDock = document.getElementById('layout-dock');
const inspectDock = document.getElementById('inspect-dock');
const inlinePlayer = document.getElementById('inline-player');
const dropOverlay = document.getElementById('drop-overlay');

const btnSidePrev = document.getElementById('btn-side-prev');
const btnSideNext = document.getElementById('btn-side-next');
const btnPrevTrack = document.getElementById('btn-prev-track');
const btnNextTrack = document.getElementById('btn-next-track');

const btnBack = document.getElementById('btn-back');
const btnToggleLid = document.getElementById('btn-toggle-lid');
const lidBtnLabel = document.getElementById('lid-btn-label');
const btnFlip = document.getElementById('btn-flip');

const btnPlayPause = document.getElementById('btn-play-pause');
const iconPause = document.getElementById('icon-pause');
const iconPlay = document.getElementById('icon-play');
const progressTrack = document.getElementById('progress-track');
const progressFill = document.getElementById('progress-fill');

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

function pad2(n) {
  return n < 10 ? `0${n}` : `${n}`;
}

const baseBackLightColor = new THREE.Color('#ffe7cc');
const moodLightTarget = new THREE.Color('#ffe7cc');

function applyStudioTheme(themeId) {
  const cfg = STUDIO_THEMES[themeId] || STUDIO_THEMES['warm-oak'];
  state.studioTheme = cfg.id;

  document.body.dataset.theme = cfg.isLight ? 'light' : 'dark';
  document.querySelectorAll('.swatch-dot').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.studio === cfg.id);
  });

  scene.background.set(cfg.bgColor);
  scene.fog.color.set(cfg.fogColor);
  scene.environment = getEnvForTheme(cfg.id);

  keyLight.color.set(cfg.keyLightColor);
  keyLight.intensity = cfg.keyLightIntensity;
  rimLight.color.set(cfg.rimLightColor);
  rimLight.intensity = cfg.rimLightIntensity;
  baseBackLightColor.set(cfg.fillLightColor);
  backLight.color.set(cfg.fillLightColor);
  backLight.intensity = cfg.fillLightIntensity;
  ambientLight.color.set(cfg.ambientColor);
  ambientLight.intensity = cfg.ambientIntensity;
  renderer.toneMappingExposure = cfg.exposure;
  bloomPass.strength = cfg.bloomStrength ?? 0.16;
  bloomPass.threshold = cfg.bloomThreshold ?? 0.93;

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
    lidBtnLabel.textContent = 'Close';
    btnToggleLid.classList.add('is-open');
    inlinePlayer.classList.remove('hidden');
  } else {
    lidBtnLabel.textContent = 'Open';
    btnToggleLid.classList.remove('is-open');
    inlinePlayer.classList.add('hidden');
  }
}

function setLayout(newLayout) {
  state.layout = newLayout;
  if (newLayout === 'trail') {
    seedTrailRibbon();
  }
  document.querySelectorAll('.pill-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.layout === newLayout);
  });
}

function syncHeroOptics(heroIdx) {
  cdCases.forEach((c, i) => c.setHeroOptics(i === heroIdx));
}

function enterInspectMode(index, autoOpen = false, shutterArrival = false) {
  state.mode = 'inspect';
  state.selectedIndex = index;
  state.targetScrollOffset = index;
  state.isLidOpen = false;
  state.hoveredIndex = -1;

  state.inspectRotX = 0.04;
  state.inspectRotY = shutterArrival ? -0.32 : -0.06;
  state.targetInspectRotX = 0.04;
  state.targetInspectRotY = -0.06;

  syncHeroOptics(index);

  const cd = cdCases[index];
  cd.targetLidAngle = 0;
  if (shutterArrival) {
    cd.currentPos.set(4.6, -0.25, -1.6);
    cd.currentRot.set(0.12, -0.72, -0.05, 'YXZ');
    cd.currentScale = 0.72;
  }

  const isLight = STUDIO_THEMES[state.studioTheme]?.isLight ?? true;
  listeningStage.setWatermarkMonth(
    cd.album,
    state.isTourRunning ? (isLight ? 0.088 : 0.08) : isLight ? 0.062 : 0.058,
    0.8,
    true
  );

  layoutDock.classList.add('hidden');
  inspectDock.classList.remove('hidden');
  btnSidePrev.classList.remove('hidden');
  btnSideNext.classList.remove('hidden');
  updateLidButtonUI();

  if (autoOpen) {
    setLidOpen(true);
  }
}

function switchInspectAlbum(delta, forceOpen = null, cinematicShutter = false) {
  if (state.mode !== 'inspect' || state.selectedIndex < 0) return;

  const prevIdx = state.selectedIndex;
  const nextIdx = (prevIdx + delta + cdCases.length) % cdCases.length;
  if (nextIdx === prevIdx) return;

  const shouldStayOpen = forceOpen !== null ? forceOpen : state.isLidOpen;
  const wasPlaying = audioEngine.isPlaying;

  const oldCd = cdCases[prevIdx];
  oldCd.targetLidAngle = 0;

  const newCd = cdCases[nextIdx];
  if (cinematicShutter) {
    // Apple Replay-inspired shutter-rush arrival with elastic deceleration brake
    newCd.currentPos.set(delta * 5.6, -0.32, -1.9);
    newCd.currentRot.set(0.14, -delta * 0.82, -delta * 0.06, 'YXZ');
    newCd.currentScale = 0.68;
  } else {
    newCd.currentPos.set(delta * 4.2, 0.08, -0.6);
    newCd.currentRot.set(0.06, -delta * 0.35, 0, 'YXZ');
    newCd.currentScale = 0.92;
  }
  newCd.lidAngle = 0;
  newCd.targetLidAngle = 0;

  state.selectedIndex = nextIdx;
  state.targetScrollOffset = nextIdx;
  syncHeroOptics(nextIdx);

  state.targetInspectRotX = 0.03;
  state.targetInspectRotY = shouldStayOpen ? 0 : -0.06;

  const isLight = STUDIO_THEMES[state.studioTheme]?.isLight ?? true;
  listeningStage.setWatermarkMonth(
    newCd.album,
    state.isTourRunning ? (isLight ? 0.088 : 0.08) : isLight ? 0.062 : 0.058,
    0.8,
    true
  );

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
  } else {
    state.isLidOpen = false;
  }

  updateLidButtonUI();
  updatePlayPauseIcons();
}

function exitInspectMode() {
  stopRecapTour();
  if (state.mode !== 'inspect') return;

  if (state.isLidOpen) {
    audioEngine.playCaseClick(false);
    audioEngine.stopSmooth(0.45);
  }

  const cd = cdCases[state.selectedIndex];
  if (cd) cd.targetLidAngle = 0;

  syncHeroOptics(-1);
  state.mode = 'browse';
  state.isLidOpen = false;
  state.selectedIndex = -1;

  inspectDock.classList.add('hidden');
  btnSidePrev.classList.add('hidden');
  btnSideNext.classList.add('hidden');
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
    listeningStage.setMoodAccent(cd.album.accent, 1.4);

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
    listeningStage.setMoodAccent(cd.album.accent, 1.0);
  }

  updateLidButtonUI();
  updatePlayPauseIcons();
}

// =========================================================
// 5. APPLE REPLAY-INSPIRED CINEMATIC 2026 RECAP TOUR
// =========================================================
function updateTourIcon() {
  btnTour.classList.toggle('active', state.isTourRunning);
  tourIconPlay.classList.toggle('hidden', state.isTourRunning);
  tourIconStop.classList.toggle('hidden', !state.isTourRunning);
  tourBadge.classList.toggle('hidden', !state.isTourRunning);
}

function hideTourIntro() {
  tourIntro.classList.add('hidden');
  tourIntro.classList.remove('exiting');
}

function stopRecapTour() {
  if (!state.isTourRunning && state.tourPhase === 'idle') return;
  const wasIntro = state.tourPhase === 'intro';
  state.isTourRunning = false;
  state.tourPhase = 'idle';
  clearTimeout(state.tourTimer);
  clearTimeout(state.tourIntroTimer);
  state.tourTimer = null;
  state.tourIntroTimer = null;
  hideTourIntro();
  if (wasIntro && state.mode === 'browse') {
    layoutDock.classList.remove('hidden');
  }
  updateTourIcon();
}

function scheduleNextTourMonth() {
  clearTimeout(state.tourTimer);
  if (!state.isTourRunning) return;

  state.tourTimer = setTimeout(() => {
    if (!state.isTourRunning) return;

    if (state.selectedIndex < cdCases.length - 1) {
      switchInspectAlbum(1, true, true);
      tourBadgeText.textContent = `${pad2(state.selectedIndex + 1)} / 12`;
      scheduleNextTourMonth();
    } else {
      state.isTourRunning = false;
      state.tourPhase = 'idle';
      updateTourIcon();
      setLayout('wave');
      state.targetScrollOffset = 5.5;
      exitInspectMode();
    }
  }, 5400);
}

function startRecapTour() {
  closeEditorDrawer();
  clearTimeout(state.tourTimer);
  clearTimeout(state.tourIntroTimer);

  // If already in inspect mode, softly release back to browse for the 3D accordion rush intro
  if (state.mode === 'inspect') {
    if (state.isLidOpen) audioEngine.stopSmooth(0.25);
    const cur = cdCases[state.selectedIndex];
    if (cur) cur.targetLidAngle = 0;
    syncHeroOptics(-1);
    state.mode = 'browse';
    state.isLidOpen = false;
    state.selectedIndex = -1;
    inspectDock.classList.add('hidden');
    btnSidePrev.classList.add('hidden');
    btnSideNext.classList.add('hidden');
  }

  state.isTourRunning = true;
  state.tourPhase = 'intro';
  state.tourIntroStart = performance.now();
  tourBadgeText.textContent = '2026';
  updateTourIcon();

  layoutDock.classList.add('hidden');
  tourIntro.classList.remove('exiting');
  tourIntro.classList.remove('hidden');

  // Set initial stack position at DEC (11.5) so all 12 discs rush past toward JAN (0)
  state.scrollOffset = 11.4;
  state.targetScrollOffset = 0;

  // Begin curtain lift slightly before JAN lands
  state.tourIntroTimer = setTimeout(() => {
    if (!state.isTourRunning) return;
    tourIntro.classList.add('exiting');
  }, 1500);

  state.tourTimer = setTimeout(() => {
    if (!state.isTourRunning) return;
    hideTourIntro();
    state.tourPhase = 'play';
    tourBadgeText.textContent = '01 / 12';
    enterInspectMode(0, true, true);
    scheduleNextTourMonth();
  }, 1950);
}

// =========================================================
// 6. LIVE 12-MONTH CUSTOMIZATION DRAWER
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
      switchInspectAlbum(idx - state.selectedIndex, true);
    } else if (!state.isLidOpen) {
      setLidOpen(true);
    }
  }
}

function openEditorDrawer() {
  stopRecapTour();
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
});

inputImportJson.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const parsed = JSON.parse(ev.target.result);
      if (!Array.isArray(parsed)) return;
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
    } catch {
      // ignore invalid json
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
});

// =========================================================
// 7. DOM, KEYBOARD & POINTER WIRING
// =========================================================
btnTour.addEventListener('click', () => {
  if (state.isTourRunning) stopRecapTour();
  else startRecapTour();
});

document.querySelectorAll('.swatch-dot').forEach((btn) => {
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
  stopRecapTour();
  setLidOpen(!state.isLidOpen);
});
btnSidePrev.addEventListener('click', () => {
  stopRecapTour();
  switchInspectAlbum(-1);
});
btnSideNext.addEventListener('click', () => {
  stopRecapTour();
  switchInspectAlbum(1);
});
btnPrevTrack.addEventListener('click', () => {
  stopRecapTour();
  switchInspectAlbum(-1);
});
btnNextTrack.addEventListener('click', () => {
  stopRecapTour();
  switchInspectAlbum(1);
});

btnFlip.addEventListener('click', () => {
  if (state.mode !== 'inspect') return;
  stopRecapTour();
  const isShowingBack = Math.abs(Math.sin(state.targetInspectRotY * 0.5)) > 0.7;
  state.targetInspectRotY = isShowingBack ? 0 : Math.PI;
  state.targetInspectRotX = isShowingBack ? 0.04 : 0.14;
});

btnPlayPause.addEventListener('click', () => {
  stopRecapTour();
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
  audioEngine.setCustomAudioFile(cd.album.id, file);
  if (!state.isLidOpen) {
    setLidOpen(true);
  } else {
    audioEngine.playAlbum(cd.album);
    updatePlayPauseIcons();
  }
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
    img.onload = () => cd.setCustomCoverImage(img);
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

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
  return hits.length > 0 ? hits[0].object.userData.caseIndex : -1;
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
});

window.addEventListener('pointermove', (e) => {
  state.mouseNdcX = (e.clientX / window.innerWidth) * 2 - 1;
  state.mouseNdcY = -(e.clientY / window.innerHeight) * 2 + 1;

  if (state.isPointerDown) {
    const dx = e.clientX - state.lastX;
    const dy = e.clientY - state.lastY;
    if (Math.hypot(e.clientX - state.downX, e.clientY - state.downY) > 6) {
      state.pointerMoved = true;
    }

    if (state.mode === 'inspect') {
      if (state.pointerMoved && state.isTourRunning) stopRecapTour();
      state.targetInspectRotY += dx * 0.0085;
      state.targetInspectRotX = Math.max(
        -Math.PI * 0.42,
        Math.min(Math.PI * 0.42, state.targetInspectRotX + dy * 0.0068)
      );
    } else if (state.layout === 'trail' && state.tourPhase === 'idle' && !state.isEditorOpen) {
      stampCursorTrail(e.clientX, e.clientY);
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
    if (state.layout === 'trail' && state.tourPhase === 'idle' && !state.isEditorOpen) {
      stampCursorTrail(e.clientX, e.clientY);
    }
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
      if (hitIdx >= 0) enterInspectMode(hitIdx);
    } else if (state.mode === 'inspect') {
      if (hitIdx === state.selectedIndex) {
        stopRecapTour();
        setLidOpen(!state.isLidOpen);
      }
    }
  }
});

window.addEventListener(
  'wheel',
  (e) => {
    if (state.isEditorOpen || state.mode !== 'browse') return;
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
      stopRecapTour();
      setLidOpen(!state.isLidOpen);
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      e.preventDefault();
      stopRecapTour();
      switchInspectAlbum(1);
    } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      e.preventDefault();
      stopRecapTour();
      switchInspectAlbum(-1);
    }
  } else {
    if (e.key === '1') setLayout('skewed');
    if (e.key === '2') setLayout('wave');
    if (e.key === '3') setLayout('shelf');
    if (e.key === '4') setLayout('arc');
    if (e.key === '5') setLayout('trail');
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
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.resolution.set(window.innerWidth, window.innerHeight);
});

// =========================================================
// 8. MAIN ANIMATION LOOP
// =========================================================
const clock = new THREE.Clock();
const tempTargetCamPos = new THREE.Vector3();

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

  const isLight = STUDIO_THEMES[state.studioTheme]?.isLight ?? true;

  // Smooth damped 3D camera parallax responding organically to pointer position
  const parallaxScaleX =
    state.tourPhase === 'intro'
      ? 0.0
      : state.mode === 'inspect'
      ? 0.18
      : state.layout === 'trail'
      ? 0.24
      : 0.56;
  const parallaxScaleY =
    state.tourPhase === 'intro'
      ? 0.0
      : state.mode === 'inspect'
      ? 0.1
      : state.layout === 'trail'
      ? 0.11
      : 0.24;

  state.parallaxX = damp(state.parallaxX, state.mouseNdcX * parallaxScaleX, 3.2, dt);
  state.parallaxY = damp(state.parallaxY, state.mouseNdcY * parallaxScaleY, 3.2, dt);

  // Display rail rises out of the table only for Shelf; desk props sink away cleanly in Inspect
  // so the brass stabilizer puck never creates a tangency collision with the open booklet edge
  listeningStage.setPlinthVisible(
    state.mode === 'browse' && state.layout === 'shelf' && state.tourPhase === 'idle'
  );
  listeningStage.setPropsVisible(state.mode !== 'inspect' && state.tourPhase !== 'intro');

  if (state.tourPhase === 'intro') {
    const introFrac = Math.min(1, (performance.now() - state.tourIntroStart) / 1850);
    // Apple Replay-style fast acceleration then crisp brake into Month 01
    const eased = 1 - Math.pow(1 - introFrac, 3.4);
    state.scrollOffset = 11.4 * (1 - eased);
    state.targetScrollOffset = 0;
    const rushIdx = Math.max(0, Math.min(cdCases.length - 1, Math.round(state.scrollOffset)));
    listeningStage.setMoodAccent(cdCases[rushIdx].album.accent, 1.35);
    listeningStage.setWatermarkMonth(cdCases[rushIdx].album, 0.0, 0.85, false);
    listeningStage.setHeroContactShadow(0, 0.45, 1.0, 0.0);
  } else if (state.mode === 'browse') {
    // Keep back plaster wall 100% pure & uncluttered in browse mode (zero floating vector watermark)
    listeningStage.setWatermarkMonth(null, 0.0, 0.85, false);
    listeningStage.setHeroContactShadow(0, 0.45, 1.0, 0.0);
    backLight.color.lerp(baseBackLightColor, 1 - Math.exp(-3.0 * dt));
  } else if (state.mode === 'inspect' && state.selectedIndex >= 0) {
    const heroCd = cdCases[state.selectedIndex];
    const heroOpen = Math.abs(heroCd.lidAngle) / Math.PI;
    // Subtle natural bounce-light tint rather than loud neon tint
    moodLightTarget.copy(baseBackLightColor).lerp(new THREE.Color(heroCd.album.accent), isLight ? 0.12 : 0.22);
    backLight.color.lerp(moodLightTarget, 1 - Math.exp(-3.2 * dt));
    // Anchor hero contact shadow cleanly beneath the lifted case atop the plinth
    listeningStage.setHeroContactShadow(
      heroCd.currentPos.x,
      heroCd.currentPos.z,
      1.0 + heroOpen * 0.78,
      0.86 - Math.min(0.45, Math.abs(state.inspectRotX) * 0.8)
    );
  }
  listeningStage.update(dt, elapsed);

  const narrowBoost = Math.max(1.0, 1.32 / Math.max(0.55, camera.aspect));
  const editorOffsetX = state.isEditorOpen && window.innerWidth > 900 ? 0.56 : 0;

  if (state.tourPhase === 'intro') {
    const introFrac = Math.min(1, (performance.now() - state.tourIntroStart) / 1850);
    tempTargetCamPos.set(0, 0.22, THREE.MathUtils.lerp(6.8, 4.7, introFrac) * Math.min(narrowBoost, 1.15));
  } else if (state.mode === 'inspect') {
    const openZoom = state.isLidOpen ? 4.85 * narrowBoost : 3.65 * Math.min(narrowBoost, 1.25);
    tempTargetCamPos.set(editorOffsetX + state.parallaxX, 0.24 + state.parallaxY, openZoom);
  } else if (state.layout === 'trail') {
    tempTargetCamPos.set(editorOffsetX + state.parallaxX, 0.26 + state.parallaxY, 6.2 * Math.min(narrowBoost, 1.15));
  } else if (state.layout === 'arc') {
    tempTargetCamPos.set(editorOffsetX + state.parallaxX, 0.95 + state.parallaxY, 5.3 * Math.min(narrowBoost, 1.2));
  } else if (state.layout === 'shelf') {
    tempTargetCamPos.set(editorOffsetX + state.parallaxX, 0.55 + state.parallaxY, 5.3 * Math.min(narrowBoost, 1.2));
  } else if (state.layout === 'wave') {
    tempTargetCamPos.set(editorOffsetX + state.parallaxX, 0.24 + state.parallaxY, 5.9 * Math.min(narrowBoost, 1.15));
  } else {
    tempTargetCamPos.set(0.18 + editorOffsetX + state.parallaxX, 1.0 + state.parallaxY, 5.55 * Math.min(narrowBoost, 1.15));
  }

  // Grounded layouts are viewed from slightly above, looking down onto the tabletop plane
  const targetLookY =
    state.tourPhase === 'intro'
      ? -0.02
      : state.mode === 'inspect'
      ? 0.08
      : state.layout === 'skewed'
      ? -0.4
      : state.layout === 'arc'
      ? -0.38
      : state.layout === 'shelf'
      ? -0.22
      : -0.02;
  state.camLookY = damp(state.camLookY, targetLookY, 5.5, dt);

  camera.position.x = damp(camera.position.x, tempTargetCamPos.x, 5.5, dt);
  camera.position.y = damp(camera.position.y, tempTargetCamPos.y, 5.5, dt);
  camera.position.z = damp(camera.position.z, tempTargetCamPos.z, 5.5, dt);
  camera.lookAt(
    editorOffsetX * 0.78 + state.parallaxX * 0.16,
    state.camLookY + state.parallaxY * 0.13,
    0
  );

  // Precompute rank map for O(1) lookup in Trail mode
  const trailRankByIdx = state.layout === 'trail' ? new Int8Array(cdCases.length) : null;
  if (trailRankByIdx) {
    state.trailOrder.forEach((cdIdx, rank) => {
      trailRankByIdx[cdIdx] = rank;
    });
  }

  cdCases.forEach((cd, idx) => {
    const targetHover = state.mode === 'browse' && state.hoveredIndex === idx ? 1 : 0;
    cd.hoverAmount = damp(cd.hoverAmount, targetHover, 10.0, dt);

    // Second-order underdamped spring-damper physics for tactile polycarbonate hinge feel
    const springK = 74.0;
    const dampingC = 14.8;
    const lidAccel = (cd.targetLidAngle - cd.lidAngle) * springK - cd.lidVel * dampingC;
    cd.lidVel += lidAccel * dt;
    cd.lidAngle += cd.lidVel * dt;
    if (Math.abs(cd.targetLidAngle - cd.lidAngle) < 0.001 && Math.abs(cd.lidVel) < 0.002) {
      cd.lidAngle = cd.targetLidAngle;
      cd.lidVel = 0;
    }
    cd.lidPivot.rotation.y = cd.lidAngle;

    const openFraction = Math.abs(cd.lidAngle) / Math.PI;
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

    cd.bodyGroup.position.x = 0.62 * openFraction;

    if (state.tourPhase === 'intro') {
      // Apple Replay-style compressed vertical-diagonal accordion shutter rush
      cd.root.visible = true;
      const u = idx - state.scrollOffset;
      cd.targetPos.set(u * 0.28, -u * 0.24, -Math.abs(u) * 0.42 - 0.3);
      cd.targetRot.set(0.06, -0.44 + Math.tanh(u * 0.28) * 0.14, 0, 'YXZ');
      cd.targetScale = 1.05 - Math.min(0.28, Math.abs(u) * 0.045);
    } else if (state.mode === 'inspect') {
      if (idx === state.selectedIndex) {
        cd.targetPos.set(0, 0.14, 0.56);
        cd.targetRot.set(state.inspectRotX, state.inspectRotY, 0, 'YXZ');
        cd.targetScale = 1.24 - openFraction * 0.16;
        cd.root.visible = true;
      } else {
        const dir = idx < state.selectedIndex ? -1 : 1;
        cd.targetPos.set(dir * 9.8, -0.4, -5.2);
        cd.targetRot.set(0, dir * 0.65, 0, 'YXZ');
        cd.targetScale = 0.35;
        if (Math.abs(cd.currentPos.x) > 5.8) {
          cd.root.visible = false;
        }
      }
    } else if (state.layout === 'trail') {
      cd.root.visible = true;
      const rank = trailRankByIdx[idx];
      // Inertial glide decay after cursor stamp
      cd.trailPos.x += cd.trailVelX * dt;
      cd.trailPos.y += cd.trailVelY * dt;
      const velDecay = Math.exp(-6.5 * dt);
      cd.trailVelX *= velDecay;
      cd.trailVelY *= velDecay;

      const floatY = Math.sin(elapsed * 1.45 + rank * 0.55) * 0.028;
      const depthZ = 0.72 - rank * 0.14 + cd.hoverAmount * 0.18;
      cd.targetPos.set(cd.trailPos.x, cd.trailPos.y + floatY + cd.hoverAmount * 0.08, depthZ);
      cd.targetRot.set(
        cd.trailRotX * (1 - cd.hoverAmount * 0.7),
        cd.trailRotY * (1 - cd.hoverAmount * 0.75),
        cd.trailRotZ * (1 - cd.hoverAmount * 0.8),
        'YXZ'
      );
      cd.targetScale = 0.94 - rank * 0.026 + cd.hoverAmount * 0.07;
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

    const posLambda =
      state.tourPhase === 'intro'
        ? 12.0
        : state.layout === 'trail' && state.mode === 'browse'
        ? 10.5
        : state.mode === 'inspect'
        ? 7.6
        : 6.4;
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

    // Inverse-square physical contact AO shadow directly beneath each grounded CD case
    const surfaceY = state.layout === 'shelf' && state.mode === 'browse' ? PLINTH_TOP_Y : TABLE_Y;
    const bottomY = cd.currentPos.y - 0.625 * cd.currentScale;
    const heightAbove = Math.max(0, bottomY - surfaceY);
    const showPerCaseShadow =
      cd.root.visible &&
      state.mode === 'browse' &&
      state.tourPhase === 'idle' &&
      state.layout !== 'wave' &&
      state.layout !== 'trail';

    if (showPerCaseShadow) {
      cd.contactShadow.visible = true;
      cd.contactShadow.position.set(cd.currentPos.x, surfaceY + 0.005, cd.currentPos.z);
      cd.contactShadow.rotation.z = cd.currentRot.y;
      const spread = 1.0 + heightAbove * 1.45;
      cd.contactShadow.scale.set(cd.currentScale * spread, cd.currentScale * (1.0 + heightAbove * 2.1), 1);
      const invSq = 1.0 / Math.pow(1.0 + heightAbove * 6.2, 2);
      const themeMult = isLight ? 0.62 : 0.92;
      cd.contactShadowMat.opacity = invSq * themeMult;
    } else {
      cd.contactShadow.visible = false;
    }
  });

  if (state.mode === 'inspect' && state.isLidOpen) {
    const { fraction } = audioEngine.getProgress();
    progressFill.style.width = `${(fraction * 100).toFixed(2)}%`;
  }

  composer.render();
}

// =========================================================
// 9. REAL COVERS / AUDIO / METADATA FROM public/media.json
// =========================================================
// Drop files into public/covers and public/audio, list them in public/media.json,
// and every visitor sees them (no localStorage needed).
const ASSET_BASE = import.meta.env.BASE_URL || './';

function loadImageUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

// Derive spine paper + accent colours from the real cover so the 3D case matches the artwork
function paletteFromImage(img) {
  const n = 24;
  const c = document.createElement('canvas');
  c.width = n;
  c.height = n;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, n, n);
  const data = ctx.getImageData(0, 0, n, n).data;
  let sr = 0, sg = 0, sb = 0;
  const px = [];
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    sr += r; sg += g; sb += b;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    px.push({ r, g, b, s: max === 0 ? 0 : (max - min) / max, v: max });
  }
  const count = data.length / 4;
  const avg = new THREE.Color(sr / count, sg / count, sb / count);
  px.sort((a, b) => b.s * b.v - a.s * a.v);
  const top = px.slice(0, Math.max(6, Math.floor(px.length * 0.12)));
  const acc = top.reduce((o, p) => ({ r: o.r + p.r, g: o.g + p.g, b: o.b + p.b }), { r: 0, g: 0, b: 0 });
  const accent = new THREE.Color(acc.r / top.length, acc.g / top.length, acc.b / top.length);
  const lum = 0.2126 * avg.r + 0.7152 * avg.g + 0.0722 * avg.b;
  if (lum > 0.62) {
    return { spineBg: '#efebe4', spineFg: '#1c1a17', accent: `#${accent.getHexString()}` };
  }
  const dark = avg.clone().multiplyScalar(0.42);
  return { spineBg: `#${dark.getHexString()}`, spineFg: '#efe9df', accent: `#${accent.getHexString()}` };
}

async function loadMediaManifest() {
  let manifest;
  try {
    const res = await fetch(`${ASSET_BASE}media.json`, { cache: 'no-cache' });
    if (!res.ok) return;
    manifest = await res.json();
  } catch {
    return;
  }

  const hasLocalEdits = !!localStorage.getItem(STORAGE_KEY);
  const months = manifest.months || {};

  cdCases.forEach((cd, idx) => {
    const entry = months[pad2(idx + 1)];
    if (!entry) return;

    if (!hasLocalEdits) {
      ['title', 'artist', 'moodTag', 'playCount', 'peakHour', 'memoryQuote', 'chorusStartSec'].forEach(
        (k) => {
          if (entry[k] !== undefined && entry[k] !== '') cd.album[k] = entry[k];
        }
      );
      cd.refreshMetadataTextures();
    }

    if (entry.cover) {
      loadImageUrl(`${ASSET_BASE}${entry.cover}`)
        .then((img) => {
          cd.setCustomCoverImage(img);
          Object.assign(cd.album, paletteFromImage(img));
          cd.refreshMetadataTextures();
        })
        .catch(() => {});
    }
    if (entry.audio) {
      const audioUrl = /^https?:\/\//.test(entry.audio)
        ? entry.audio
        : `${ASSET_BASE}${entry.audio}`;
      audioEngine.registerAudioUrl(cd.album.id, audioUrl, entry.trackTitle || '');
    }
  });
}

loadMediaManifest();

animate();
