import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ALBUMS as DEFAULT_ALBUMS } from './albums.js';
import { setPanelOpen } from './panels.js';
import { enableCatalogSort } from './catalogSort.js';
import { createCoverFraming } from './coverFraming.js';
import { normalizeCoverFrame } from './coverCrop.js';
import { createPolycarbonateMaps, drawDiscPhoto } from './materials/cdTextures.js';
import { createSharedCaseResources, createCdCase, loadJewelCaseModel } from './geometry/jewelCase.js';
import { createPackageRenderer } from './geometry/giftPackage.js';
import { createYearSleeve } from './geometry/yearSleeve.js';
import { createRecordRhythm } from './geometry/recordRhythm.js';
import { computeLayoutTransform } from './layouts.js';
import {
  STUDIO_THEMES,
  TABLE_Y,
  PLINTH_TOP_Y,
  createStudioEnvironment,
  createListeningStage,
} from './studioEnv.js';
import { CdAudioEngine } from './audio/cdAudioEngine.js';
import { loadPreviewLyrics } from './audio/previewLyrics.js';
import { parseGiftFromHash, getUnlockCountdown, sealInscription } from './giftCodec.js';
import { initGiftStudio, exportArchivalPostcard, showAppToast } from './giftStudio.js';
import { addressMailer } from './giftMailer.js';

const EDIT_KEYS = ['title', 'trackTitle', 'artist', 'moodTag', 'playCount', 'peakHour', 'memoryQuote', 'chorusStartSec'];
const STORAGE_KEY = 'bela-2026-cd-recap-v1';
const ASSET_BASE = import.meta.env.BASE_URL || './';
const modelRequest = loadJewelCaseModel(`${ASSET_BASE}models/jewel_case.glb`);
const activeGift = await parseGiftFromHash();
const giftCurtain = document.getElementById('gift-curtain');
// The note can be read while the jewel case and the room load behind it.
const enableMailer = activeGift && addressMailer(giftCurtain, activeGift);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const portraitPhone = window.matchMedia('(max-width: 700px) and (max-aspect-ratio: 3/4)');
const months = activeGift ? {} : await loadMediaManifest();
const galleryDefaults = DEFAULT_ALBUMS.map((base) => {
  const entry = months[base.monthNum];
  if (!entry) return base;
  const album = { ...base };
  for (const key of ['title', 'artist', 'trackTitle', 'moodTag', 'playCount', 'peakHour', 'chorusStartSec']) {
    if (entry[key] !== undefined && entry[key] !== '') album[key] = entry[key];
  }
  if (entry.audio && entry.lyrics?.hook) album.lyrics = entry.lyrics;
  album.memoryQuote = entry.memoryQuote || album.lyrics?.hook || base.memoryQuote;
  return album;
});
const UNSEALED_STORAGE_KEY = activeGift ? `bela-gift-unsealed-${activeGift.id}` : '';

function loadUnsealedSet() {
  if (!UNSEALED_STORAGE_KEY) return new Set();
  try {
    const arr = JSON.parse(localStorage.getItem(UNSEALED_STORAGE_KEY) || '[]');
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

const unsealedIds = loadUnsealedSet();

function markDiscUnsealed(albumId) {
  if (!UNSEALED_STORAGE_KEY) return;
  unsealedIds.add(albumId);
  try {
    localStorage.setItem(UNSEALED_STORAGE_KEY, JSON.stringify(Array.from(unsealedIds)));
  } catch {
    // ignore quota errors
  }
}

// A record keeps its identity when it moves. The month, printed date and
// catalogue number belong to the slot, never to the underlying audio file.
const originals = new Map(galleryDefaults.map(a => [a.id, a]));
const originalOrder = galleryDefaults.map(a => a.id);
function dateRecord(album, idx) {
  const { monthNum, monthShort, monthZh, season, catalog } = galleryDefaults[idx];
  return Object.assign(album, { monthNum, monthShort, monthZh, season, catalog });
}
function publicMedia(album) {
  return months[originals.get(album.id).monthNum];
}
function orderFromArchive(data) {
  // Old JSON exports contained only month positions. A partial legacy
  // import is still a metadata edit, not an instruction to rearrange.
  if (data.every(item => item?.id === undefined)) {
    return data.length === originalOrder.length ? originalOrder : null;
  }
  const ids = data.map(item => item.id);
  if (ids.length !== originals.size || new Set(ids).size !== ids.length ||
      ids.some(id => !originals.has(id))) throw new Error('Invalid record order');
  return ids;
}

function loadAlbumsState() {
  let edits = [], order = originalOrder;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(saved)) {
      order = orderFromArchive(saved) || originalOrder;
      edits = saved;
    }
  } catch {
    // A damaged archive must not pair one record's lyrics with another song.
  }
  return order.map((id, idx) => {
    const base = originals.get(id);
    const album = dateRecord({ ...base, music: { ...base.music } }, idx);
    const patch = edits[idx];
    if (!patch) return album;
    album.coverFrame = normalizeCoverFrame(patch.coverFrame);
    const placeholder = DEFAULT_ALBUMS[originalOrder.indexOf(id)];
    for (const key of EDIT_KEYS) {
      if (typeof patch[key] === typeof base[key] && patch[key] !== placeholder[key]) {
        album[key] = patch[key];
      }
    }
    return album;
  });
}

const albums = activeGift ? activeGift.items : loadAlbumsState();

// Index photos, private uploads and thumbnails by record, so even an image
// finishing its download mid-sort follows the right disc.
const media = new Map();
for (const album of albums) {
  const cover = activeGift ? album.coverUrl : publicMedia(album)?.cover;
  const art = { cover };
  media.set(album, art);
  if (!cover) continue;
  art.ready = loadImageUrl(activeGift ? cover : ASSET_BASE + cover).then((image) => {
    art.image = image;
    Object.assign(album, paletteFromImage(image));
  }).catch(() => {
    // Keep the locally typeset disc when a remote cover is unavailable.
  });
}

function publicFrame(album) {
  const art = media.get(album);
  return art.upload ? art.savedFrame : album.coverFrame;
}

function albumArchive() {
  return albums.map(a => {
    const { id, monthNum, monthShort, monthZh } = a;
    const row = { id, monthNum, monthShort, monthZh, coverFrame: publicFrame(a) };
    for (const key of EDIT_KEYS) row[key] = a[key];
    return Object.assign(row, media.get(a).savedAudioInfo);
  });
}

function saveAlbumsToStorage() {
  if (activeGift) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(albumArchive()));
  } catch {
    showAppToast('浏览器未能保存，可在目录里导出曲目资料');
  }
}

// =========================================================
// 1. SCENE, CAMERA, RENDERER & 3D LISTENING-ROOM LIGHTING
// =========================================================
const container = document.getElementById('canvas-container');

const scene = new THREE.Scene();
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
  antialias: false, // The scene is drawn into the composer, not the default framebuffer.
  powerPreference: 'high-performance',
});
function renderDensity(w, h) {
  const budget = isLowPower ? 1800000 : 5200000;
  return Math.min(window.devicePixelRatio, 2, Math.sqrt(budget / Math.max(1, w * h)));
}
renderer.setPixelRatio(renderDensity(window.innerWidth, window.innerHeight));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = STUDIO_THEMES['warm-oak'].exposure;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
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
keyLight.shadow.radius = isLowPower ? 2 : 4;
keyLight.shadow.intensity = 0.62;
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
// MSAA on the scene target preserves thin mouldings before bloom and tone mapping.
// High-density screens already supersample the artwork at CSS display size.
const gl = renderer.getContext();
const hdrSamples = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
function updateSceneSamples() {
  const samples = !isLowPower && renderer.getPixelRatio() < 1.5 && hdrSamples?.includes(4) ? 4 : 0;
  if (composer.readBuffer.samples !== samples) {
    composer.readBuffer.dispose();
    composer.readBuffer.samples = samples;
  }
}
updateSceneSamples();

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
outputPass.needsSwap = false; // Final pass writes directly to the screen.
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
const caseModel = await modelRequest;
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
  const art = media.get(album);
  const cd = createCdCase(album, idx, sharedResources, art);
  if (art.ready && !art.image) {
    art.ready.then(() => {
      if (!art.image || art.upload) return;
      cd.setCustomCoverImage(art.image, art.cover);
      if (state.isEditorOpen) {
        updateCatalogRow(cd.index);
        if (state.editorMonthIndex === cd.index) {
          editorArt.src = coverSource(cd.index);
          showCoverTools(cd.index);
        }
      }
      cd.refreshMetadataTextures();
    });
  }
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

// The first case in a gift (or the newly added reply) carries the address.
const initialScroll = activeGift ? (albums.at(-1).isReply ? albums.length - 1 : 0) : 5.2;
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
audioEngine.onPlayError = () => {
  updatePlayPauseIcons();
  showAppToast('试听暂时无法播放，点播放键重试');
};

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
  introElapsed: 0,

  isEditorOpen: false,
  editorMonthIndex: 0,
  editorOffsetX: 0,

  inspectRotX: 0,
  inspectRotY: 0,
  targetInspectRotX: 0.04,
  targetInspectRotY: -0.06,

  isPointerDown: false,
  pointerMoved: false,
  pointerType: 'mouse',
  downX: 0,
  downY: 0,
  downTime: 0,
  lastX: 0,
  lastY: 0,
  lastMoveTime: 0,

  // Disney Slow-In/Out Flick Inertia & Magnetic Detent Snap
  scrollVel: 0,
  lastWheelAt: 0,
  lidAnticipation: 0,

  // Smooth mouse-driven 3D camera motion parallax + PC specular hover tilt
  mouseNdcX: 0,
  mouseNdcY: 0,
  parallaxX: 0,
  parallaxY: 0,
  camLookY: -0.4,
  hoverTiltX: 0,
  hoverTiltY: 0,
};

cdCases.forEach((cd) => {
  // Disney animation per-CD state (Anticipation, Parabolic Arc, Staggered Follow-Through, Disc Lift)
  cd.anticipation = 0;
  cd.arcProgress = 1;
  cd.arcHeight = 0;
  cd.staggerTimer = 0;
  cd.discLift = 0;
  cd.portraitAngle = 0;
});

// =========================================================
// 4. MINIMAL UI REFERENCES & CONTROLLERS
// =========================================================
const btnTour = document.getElementById('btn-tour');
const tourIconPlay = document.getElementById('tour-icon-play');
const tourIconStop = document.getElementById('tour-icon-stop');
const tourBadge = document.getElementById('tour-badge');
const tourBadgeText = document.getElementById('tour-badge-text');
const galleryMasthead = document.getElementById('gallery-masthead');
const mastheadYear = document.getElementById('masthead-year');
const mastheadSub = document.getElementById('masthead-sub');
const giftNavBar = document.getElementById('gift-nav-bar');
const btnReplyDisc = document.getElementById('btn-reply-disc');
const btnExitGift = document.getElementById('btn-exit-gift');
const btnOpenGiftStudio = document.getElementById('btn-open-gift-studio');
const btnExportPostcard = document.getElementById('btn-export-postcard');

const layoutDock = document.getElementById('layout-dock');
const inspectDock = document.getElementById('inspect-dock');
const inlinePlayer = document.getElementById('inline-player');
const dropOverlay = document.getElementById('drop-overlay');

// Liquid-Glass Gliding Slider, Kinetic Focus Readout, 12-Month Precision Dial & Live 5-Bar EQ
const pillSlider = document.getElementById('pill-slider');
const focusReadout = document.getElementById('focus-readout');
const focusNum = document.getElementById('focus-num');
const focusTitle = document.getElementById('focus-title');
const focusArtist = document.getElementById('focus-artist');
const indexDialEl = document.getElementById('index-dial');
const eqBars = Array.from(document.querySelectorAll('#eq-bars i'));
const deckTitle = document.getElementById('deck-title');
const deckTime = document.getElementById('deck-time');

const btnSidePrev = document.getElementById('btn-side-prev');
const btnSideNext = document.getElementById('btn-side-next');
const btnPrevTrack = document.getElementById('btn-prev-track');
const btnNextTrack = document.getElementById('btn-next-track');

const btnBack = document.getElementById('btn-back');
const btnToggleLid = document.getElementById('btn-toggle-lid');
const lidBtnLabel = document.getElementById('lid-btn-label');
const btnFlip = document.getElementById('btn-flip');

// Mobile Landscape Handheld 48px Thumb Orbs & Portrait Escape
const btnThumbBack = document.getElementById('btn-thumb-back');
const btnThumbLid = document.getElementById('btn-thumb-lid');
const thumbLidLabel = document.getElementById('thumb-lid-label');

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
const editAlbum = document.getElementById('edit-album');
const editorPlay = document.getElementById('editor-play');
const editorArt = document.getElementById('editor-art');
const editorBack = document.getElementById('editor-back');
const catalogPage = document.getElementById('catalog-page');
const sleevePage = document.getElementById('sleeve-page');
const linerPanel = document.getElementById('liner-panel');
const editTitle = document.getElementById('edit-title');
const editArtist = document.getElementById('edit-artist');
const editMood = document.getElementById('edit-mood');
const editPlays = document.getElementById('edit-plays');
const editPeak = document.getElementById('edit-peak');
const editQuote = document.getElementById('edit-quote');
const editChorus = document.getElementById('edit-chorus');
const drawerInputAudio = document.getElementById('drawer-input-audio');
const drawerInputCover = document.getElementById('drawer-input-cover');
const drawerFrame = document.getElementById('drawer-frame');
const editorAdjust = document.getElementById('editor-adjust');
const editorCover = document.getElementById('editor-cover');
function redrawCover(idx) {
  const art = media.get(albums[idx]);
  const img = art.upload || art.image;
  if (!img) return;
  cdCases[idx].setCustomCoverImage(img, art.upload ? '' : art.cover);
  art.thumb = null;
  if (state.editorMonthIndex === idx) editorArt.src = coverSource(idx);
  updateCatalogRow(idx);
}

const coverFraming = createCoverFraming(drawerFrame.querySelector('.frame-controls'),
  drawerFrame.querySelector('canvas'), () => {
    const cd = cdCases[state.editorMonthIndex];
    const art = media.get(cd.album);
    coverFraming.draw('#f4f0e8');
    if (!art.upload) saveAlbumsToStorage();
    if (art.frameRefresh) return;
    art.frameRefresh = setTimeout(() => {
      art.frameRefresh = null;
      redrawCover(cd.index);
    }, 65);
  });

function showCoverTools(idx, open = false) {
  const art = media.get(albums[idx]);
  const img = art.upload || art.image;
  editorAdjust.hidden = !img;
  editorCover.disabled = !img;
  editorAdjust.textContent = open ? '收起调整' : '调整封面';
  drawerFrame.hidden = !img || !open;
  for (const button of [editorAdjust, editorCover]) {
    button.setAttribute('aria-expanded', String(!drawerFrame.hidden));
  }
  coverFraming.setPhoto(albums[idx], img, art.upload ? '' : art.cover);
  if (!drawerFrame.hidden) {
    coverFraming.draw('#f4f0e8');
    drawerFrame.scrollIntoView({ block: 'nearest' });
  }
}

for (const button of [editorAdjust, editorCover]) {
  button.addEventListener('click', () => showCoverTools(state.editorMonthIndex, drawerFrame.hidden));
}
const btnExportJson = document.getElementById('btn-export-json');
const inputImportJson = document.getElementById('input-import-json');
const btnResetData = document.getElementById('btn-reset-data');

function pad2(n) {
  return n < 10 ? `0${n}` : `${n}`;
}

function formatSec(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

// Build Braun/Leica 12-Month Precision Dial Ticks
const dialTicks = albums.map((album, idx) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dial-tick';
  btn.title = activeGift ? `第 ${idx + 1} 张` : `${album.monthZh} · ${album.trackTitle}`;
  btn.setAttribute('aria-label', btn.title);
  btn.innerHTML = `<i></i><span>${album.monthNum}</span>`;
  btn.addEventListener('click', () => {
    state.scrollVel = 0;
    state.targetScrollOffset = idx;
  });
  if (indexDialEl) indexDialEl.appendChild(btn);
  return btn;
});

let displayedFocusIdx = -1;
let focusSwapTimer = null;

function syncFocusReadout(idx, immediate = false) {
  const clamped = Math.max(0, Math.min(albums.length - 1, idx));
  if (clamped === displayedFocusIdx && !immediate) return;
  displayedFocusIdx = clamped;

  dialTicks.forEach((t, i) => {
    t.classList.toggle('active', i === clamped);
    t.setAttribute('aria-pressed', String(i === clamped));
  });
  const a = albums[clamped];
  if (!a || !focusReadout) return;

  const applyText = () => {
    const cd = cdCases[clamped];
    const lock = getUnlockCountdown(a.unlockDate);
    if (focusNum) focusNum.textContent = activeGift ? 'NO. ' + pad2(clamped + 1) : a.monthNum + ' 月';
    focusReadout.dataset.sealed = String(!!cd?.isSealed);
    if (cd && cd.isSealed) {
      if (focusTitle) {
        focusTitle.textContent = lock.locked ? `${lock.dateLabel}解锁` : a.sealText || '声音盲盒';
      }
      if (focusArtist) {
        focusArtist.textContent = lock.locked ? a.sealText || '倒计时盲盒' : '点击拆封';
      }
    } else {
      if (focusTitle) focusTitle.textContent = a.trackTitle || a.title;
      if (focusArtist) focusArtist.textContent = a.artist;
    }
    focusReadout.classList.remove('switching');
  };

  if (immediate) {
    clearTimeout(focusSwapTimer);
    applyText();
    return;
  }

  clearTimeout(focusSwapTimer);
  focusReadout.classList.add('switching');
  focusSwapTimer = setTimeout(applyText, 115);
}

function positionPillSlider() {
  if (!pillSlider) return;
  const activeBtn = document.querySelector('#layout-pills .pill-btn.active');
  if (!activeBtn) return;
  pillSlider.style.width = `${activeBtn.offsetWidth}px`;
  pillSlider.style.transform = `translateX(${activeBtn.offsetLeft - 4}px)`;
}

function syncDeckMetadata(album) {
  if (!album) return;
  const title = audioEngine.getTrackDisplayName(album) || album.title;
  deckTitle.textContent = title;
  deckTitle.title = title + ' · ' + album.artist;
  document.getElementById('deck-artist').textContent = album.artist;
}

// Position initial gliding pill & focus caption once fonts/layout settle
requestAnimationFrame(() => {
  positionPillSlider();
  syncFocusReadout(Math.round(initialScroll), true);
});

const baseBackLightColor = new THREE.Color('#ffe7cc');
const moodLightTarget = new THREE.Color('#ffe7cc');

function applyStudioTheme(themeId) {
  const cfg = STUDIO_THEMES[themeId] || STUDIO_THEMES['warm-oak'];
  state.studioTheme = cfg.id;

  document.body.dataset.theme = cfg.isLight ? 'light' : 'dark';
  document.querySelectorAll('.swatch-dot').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.studio === cfg.id);
    btn.setAttribute('aria-pressed', String(btn.dataset.studio === cfg.id));
  });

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

  scene.environmentIntensity = cfg.isLight ? 0.48 : 0.76;
  sharedResources.applyTheme(cfg.isLight, scene.environment);
  listeningStage.applyTheme(cfg.id);
}

applyStudioTheme(activeGift ? activeGift.studio : 'warm-oak');

let peelDrag = null;

// One timeline for a click, a committed drag or a strip settling back.
// The latch only opens once the paper has cleared the right edge.
function advanceSeal(cd, dt) {
  if (peelDrag?.cd === cd) return;
  const tear = cd.sealPeeling;
  if (!tear) {
    if (!cd.sealPeelProgress) return;
    const p = damp(cd.sealPeelProgress, 0, 20, dt);
    cd.sealPeelProgress = p < .002 || reduceMotion.matches ? 0 : p;
    cd.seal.peel(cd.sealPeelProgress);
    return;
  }
  tear.elapsed += dt;
  const t = reduceMotion.matches ? 1 : Math.min(1, tear.elapsed / (.58 - .4 * tear.from));
  cd.sealPeelProgress = tear.from + (1 - tear.from) * t * t * (2 - t);
  if (t < 1) {
    cd.seal.peel(cd.sealPeelProgress);
    return;
  }
  const opening = state.mode === 'inspect' && cd.index === state.selectedIndex;
  cd.sealPeeling = null;
  cd.removeSeal(opening);
  markDiscUnsealed(cd.album.id);
  if (opening) {
    syncFocusReadout(cd.index, true);
    setLidOpen(true);
  } else if (displayedFocusIdx === cd.index) syncFocusReadout(cd.index, true);
}

function updatePlayPauseIcons() {
  editorPlay.textContent = audioEngine.isPlaying ? '暂停' : '试听';
  if (audioEngine.isPlaying) {
    iconPause.classList.remove('hidden');
    iconPlay.classList.add('hidden');
  } else {
    iconPause.classList.add('hidden');
    iconPlay.classList.remove('hidden');
  }
}

function updateLidButtonUI() {
  const curCd = state.selectedIndex >= 0 ? cdCases[state.selectedIndex] : null;
  const lock = curCd ? getUnlockCountdown(curCd.album.unlockDate) : { locked: false };

  if (state.isLidOpen) {
    lidBtnLabel.textContent = '合上';
    btnToggleLid.classList.add('is-open');
    if (thumbLidLabel) thumbLidLabel.textContent = '合上';
    if (btnThumbLid) btnThumbLid.classList.add('is-open');
    inlinePlayer.classList.remove('hidden');
  } else if (curCd && curCd.isSealed && lock.locked) {
    lidBtnLabel.textContent = '待解锁';
    btnToggleLid.classList.remove('is-open');
    if (thumbLidLabel) thumbLidLabel.textContent = '锁定';
    if (btnThumbLid) btnThumbLid.classList.remove('is-open');
    inlinePlayer.classList.add('hidden');
  } else if (curCd?.seal) {
    lidBtnLabel.textContent = '拆封';
    btnToggleLid.classList.remove('is-open');
    if (thumbLidLabel) thumbLidLabel.textContent = '拆封';
    if (btnThumbLid) btnThumbLid.classList.remove('is-open');
    inlinePlayer.classList.add('hidden');
  } else {
    lidBtnLabel.textContent = '开盒';
    btnToggleLid.classList.remove('is-open');
    if (thumbLidLabel) thumbLidLabel.textContent = '开盒';
    if (btnThumbLid) btnThumbLid.classList.remove('is-open');
    inlinePlayer.classList.add('hidden');
  }
  btnToggleLid.title = curCd?.seal && !lock.locked ? '点一下封条，或沿箭头向右拖动' : lidBtnLabel.textContent;
  btnThumbLid?.setAttribute('aria-label', btnToggleLid.title);
}

function setLayout(newLayout) {
  const prevLayout = state.layout;
  state.layout = newLayout;
  state.scrollVel = 0;

  // Disney Follow-Through & Overlapping Action: cascade layout morph outward from the focal CD
  if (prevLayout !== newLayout) {
    const focal = Math.max(0, Math.min(cdCases.length - 1, Math.round(state.targetScrollOffset)));
    cdCases.forEach((cd, idx) => {
      cd.staggerTimer = Math.min(0.22, Math.abs(idx - focal) * 0.02);
      cd.arcProgress = 0;
      cd.arcHeight = 0.09;
    });
  }

  document.querySelectorAll('.pill-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.layout === newLayout);
    btn.setAttribute('aria-pressed', String(btn.dataset.layout === newLayout));
  });
  positionPillSlider();
}

function syncHeroOptics(heroIdx) {
  cdCases.forEach((c, i) => c.setHeroOptics(i === heroIdx));
}

function enterInspectMode(index, autoOpen = false, fromSleeve = false) {
  state.mode = 'inspect';
  document.body.classList.add('is-inspect');
  state.selectedIndex = index;
  state.targetScrollOffset = index;
  state.scrollVel = 0;
  state.isLidOpen = false;
  state.hoveredIndex = -1;

  state.inspectRotX = 0.04;
  state.inspectRotY = fromSleeve ? -.32 : -.06;
  state.targetInspectRotX = 0.04;
  state.targetInspectRotY = -0.21;

  syncHeroOptics(index);

  const cd = cdCases[index];
  loadPreviewLyrics(cd.album.lyrics);
  cd.targetLidAngle = 0;
  cd.lidVel = 0;
  // The tour already brought January into frame beneath the sleeve.
  // Lift the very same case off the table without resetting its position.
  cd.anticipation = fromSleeve ? .25 : 1;
  cd.arcProgress = 0;
  cd.arcHeight = fromSleeve ? .07 : .26;

  layoutDock.classList.add('hidden');
  if (galleryMasthead) galleryMasthead.classList.add('hidden');
  inspectDock.classList.remove('hidden');
  if (cdCases.length > 1) {
    btnSidePrev.classList.remove('hidden');
    btnSideNext.classList.remove('hidden');
  }
  if (btnThumbBack) btnThumbBack.classList.remove('hidden');
  if (btnThumbLid) btnThumbLid.classList.remove('hidden');
  syncDeckMetadata(cd.album);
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
  loadPreviewLyrics(newCd.album.lyrics);
  if (cinematicShutter) {
    newCd.currentPos.set(delta * 3.35, .06, -.65);
    newCd.currentRot.set(0.05, -delta * 0.3, 0, 'YXZ');
    newCd.currentScale = 0.94;
    state.turnStart = performance.now();
  } else {
    newCd.currentPos.set(delta * 4.2, -0.06, -0.75);
    newCd.currentRot.set(0.06, -delta * 0.38, 0, 'YXZ');
    newCd.currentScale = 0.88;
  }
  newCd.lidAngle = 0;
  newCd.lidVel = 0;
  newCd.targetLidAngle = 0;
  // Parabolic arc handover on album switch
  newCd.arcProgress = 0;
  newCd.arcHeight = cinematicShutter ? 0.055 : 0.2;
  newCd.anticipation = 0.4;

  state.selectedIndex = nextIdx;
  state.targetScrollOffset = nextIdx;
  syncHeroOptics(nextIdx);

  state.targetInspectRotX = 0.03;
  state.targetInspectRotY = shouldStayOpen ? 0 : -0.21;

  if (shouldStayOpen && !newCd.seal && !getUnlockCountdown(newCd.album.unlockDate).locked) {
    state.isLidOpen = true;
    state.lidAnticipation = 0.8;
    newCd.targetLidAngle = -Math.PI;
    if (!cinematicShutter) audioEngine.playCaseClick(true);
    startOpenedDisc(newCd, wasPlaying || forceOpen === true, wasPlaying);
  } else {
    state.isLidOpen = false;
    if (wasPlaying) audioEngine.stopSmooth(0.35);
  }

  syncDeckMetadata(newCd.album);
  updateLidButtonUI();
  updatePlayPauseIcons();
}

function exitInspectMode(endOfTour = false) {
  stopRecapTour();
  if (state.mode !== 'inspect') return;

  if (state.isLidOpen) {
    if (!endOfTour) audioEngine.playCaseClick(false);
    audioEngine.stopSmooth(endOfTour ? TOUR_FADE : 0.45);
  }

  const cd = cdCases[state.selectedIndex];
  if (cd) {
    cd.targetLidAngle = 0;
    cd.arcProgress = 0;
    cd.arcHeight = 0.22;
  }

  syncHeroOptics(-1);
  state.mode = 'browse';
  document.body.classList.remove('is-inspect');
  state.isLidOpen = false;
  state.selectedIndex = -1;

  inspectDock.classList.add('hidden');
  btnSidePrev.classList.add('hidden');
  btnSideNext.classList.add('hidden');
  if (btnThumbBack) btnThumbBack.classList.add('hidden');
  if (btnThumbLid) btnThumbLid.classList.add('hidden');
  layoutDock.classList.remove('hidden');
  if (galleryMasthead) galleryMasthead.classList.remove('hidden');
  requestAnimationFrame(positionPillSlider);
  updateLidButtonUI();
}

function startOpenedDisc(cd, autoplay = true, handoff = false) {
  const { lyrics } = cd.album;
  loadPreviewLyrics(lyrics);
  cd.updateLyrics(null, true);
  const tour = state.isTourRunning;
  const delay = tour || handoff ? TOUR_LEAD : (lyrics ? 1850 : 0);
  audioEngine.cueAlbum(cd.album, autoplay, delay, {
    start: tour ? tourExcerpt(cd.album).start : undefined,
    fade: tour ? TOUR_FADE : (handoff ? 1.1 : 0),
  });
}

function setLidOpen(open) {
  if (state.mode !== 'inspect' || state.selectedIndex < 0) return;
  const cd = cdCases[state.selectedIndex];

  if (open) {
    const lock = getUnlockCountdown(cd.album.unlockDate);
    if (lock.locked) {
      cd.lockShake = 1.0;
      audioEngine.playLockedLatch();
      showAppToast(`${lock.label}`);
      return;
    }
    if (cd.seal) {
      if (!cd.sealPeeling) {
        cd.sealPeeling = { from: cd.sealPeelProgress, elapsed: 0 };
        audioEngine.playPaperTear();
      }
      return;
    }
  }

  state.isLidOpen = open;
  // Crisp mechanical unlatch anticipation impulse
  state.lidAnticipation = open ? 1.0 : 0.55;

  if (open) {
    cd.targetLidAngle = -Math.PI;
    if (!state.isTourRunning) audioEngine.playCaseClick(true);
    startOpenedDisc(cd);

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
  }

  syncDeckMetadata(cd.album);
  updateLidButtonUI();
  updatePlayPauseIcons();
}

// =========================================================
// 5. ANNUAL LISTENING TOUR
// =========================================================
const TOUR_LEAD = 720;
const TOUR_FADE = 1.65;
const TOUR_INTRO = 2350;
let yearSleeve, sleeveContact;

// Choose a phrase ending from this preview's actual vocal cues. A long
// instrumental intro gets a short pickup instead of taking the entire slot.
function tourExcerpt(album) {
  const cues = album.lyrics?.cues || [];
  const first = cues.find(([, source]) => source !== null)?.[0] || 0;
  const start = Number(album.chorusStartSec) || Math.max(0, first - 0.7);
  const ends = cues.map(([time]) => time - start).filter(t => t >= 7 && t <= 13);
  const length = ends.length ? ends.reduce((a, b) => Math.abs(a - 9) < Math.abs(b - 9) ? a : b) : 9;
  return { start, length };
}

function updateTourIcon() {
  btnTour.classList.toggle('active', state.isTourRunning);
  document.body.classList.toggle('touring', state.isTourRunning);
  btnTour.setAttribute('aria-label', state.isTourRunning ? '结束年度复盘' : '开始年度复盘');
  btnTour.title = state.isTourRunning ? '结束年度复盘' : '从一月听到十二月';
  document.getElementById('tour-label').textContent = state.isTourRunning ? '结束复盘' : '年度复盘';
  tourIconPlay.classList.toggle('hidden', state.isTourRunning);
  tourIconStop.classList.toggle('hidden', !state.isTourRunning);
  tourBadge.classList.toggle('hidden', !state.isTourRunning);
}

function stopRecapTour() {
  if (!state.isTourRunning && state.tourPhase === 'idle') return;
  const wasIntro = state.tourPhase === 'intro';
  state.isTourRunning = false;
  state.tourPhase = 'idle';
  state.turnStart = 0;
  clearTimeout(state.tourTimer);
  state.tourTimer = null;
  if (yearSleeve) yearSleeve.visible = sleeveContact.visible = false;
  if (wasIntro && state.mode === 'browse') {
    layoutDock.classList.remove('hidden');
    if (galleryMasthead) galleryMasthead.classList.remove('hidden');
    requestAnimationFrame(positionPillSlider);
  }
  updateTourIcon();
}

function scheduleNextTourMonth() {
  clearTimeout(state.tourTimer);
  if (!state.isTourRunning) return;

  const next = cdCases[state.selectedIndex + 1];
  if (next && !next.isSealed && !getUnlockCountdown(next.album.unlockDate).locked) {
    audioEngine.preloadTourAlbum(next.album);
    loadPreviewLyrics(next.album.lyrics);
  }
  const { start, length } = tourExcerpt(albums[state.selectedIndex]);
  const deadline = performance.now() + (length + 6) * 1000;
  const lead = next ? TOUR_LEAD / 1000 : 0;
  const handoff = length - lead - TOUR_FADE * 0.82;
  const advance = () => {
    if (!state.isTourRunning) return;
    // Network stalls must not shorten a phrase. Keep the tour moving if
    // a recording is inaccessible or too short to reach the cue.
    const { current, duration } = audioEngine.getProgress();
    const elapsed = current - (start < duration - 2 ? start : 0);
    if (audioEngine.isPlaying && performance.now() < deadline &&
        (!audioEngine.hasStarted || (elapsed < handoff && duration >= handoff))) {
      state.tourTimer = setTimeout(advance, 100);
      return;
    }
    if (next) {
      switchInspectAlbum(1, true, true);
      tourBadgeText.textContent = `${pad2(state.selectedIndex + 1)} / 12`;
      scheduleNextTourMonth();
    } else {
      setLayout('wave');
      state.targetScrollOffset = 5.5;
      exitInspectMode(true);
    }
  };
  state.tourTimer = setTimeout(advance, TOUR_LEAD + handoff * 1000);
}

function startRecapTour() {
  if (activeGift) return;
  closeEditorDrawer();
  clearTimeout(state.tourTimer);

  // Put the current case back before bringing out the annual sleeve.
  if (state.mode === 'inspect') {
    if (state.isLidOpen) audioEngine.stopSmooth(0.9);
    const cur = cdCases[state.selectedIndex];
    if (cur) cur.targetLidAngle = 0;
    syncHeroOptics(-1);
    state.mode = 'browse';
    document.body.classList.remove('is-inspect');
    state.isLidOpen = false;
    state.selectedIndex = -1;
    inspectDock.classList.add('hidden');
    btnSidePrev.classList.add('hidden');
    btnSideNext.classList.add('hidden');
    if (btnThumbBack) btnThumbBack.classList.add('hidden');
    if (btnThumbLid) btnThumbLid.classList.add('hidden');
  }

  audioEngine.prepareTour(albums);
  loadPreviewLyrics(albums[0].lyrics);
  if (!yearSleeve) {
    yearSleeve = createYearSleeve();
    sleeveContact = new THREE.Mesh(new THREE.PlaneGeometry(2.66, .96),
      new THREE.MeshBasicMaterial({ map: perCaseShadowTex, transparent: true, depthWrite: false }));
    sleeveContact.rotation.x = -Math.PI / 2;
    scene.add(yearSleeve, sleeveContact);
  }
  yearSleeve.visible = sleeveContact.visible = true;
  state.isTourRunning = true;
  state.tourPhase = 'intro';
  state.introElapsed = 0;
  tourBadgeText.textContent = '2026';
  updateTourIcon();

  layoutDock.classList.add('hidden');
  if (galleryMasthead) galleryMasthead.classList.add('hidden');
  state.scrollVel = 0;
  state.scrollOffset = reduceMotion.matches ? 0 : cdCases.length - 1;
  state.targetScrollOffset = 0;
}

// =========================================================
// 6. LIVE 12-MONTH CUSTOMIZATION DRAWER
// =========================================================
function coverSource(idx) {
  const art = media.get(albums[idx]);
  const { cover, upload } = art;
  const image = upload || art.image;
  const frame = albums[idx].coverFrame;
  if (frame && image && !art.thumb) {
    const thumb = document.createElement('canvas');
    thumb.width = thumb.height = 256;
    drawDiscPhoto(thumb.getContext('2d'), thumb.width, image, upload ? '' : cover, frame);
    art.thumb = thumb.toDataURL('image/jpeg', 0.9);
  }
  // The group portrait has a separate full-width source for the CD print.
  return art.thumb || upload?.src || (cover === 'covers/02-full.png'
    ? ASSET_BASE + 'covers/02.jpg' : cover ? ASSET_BASE + cover : '');
}

const drawerMonthButtons = activeGift ? [] : albums.map((album, idx) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'drawer-month-btn';
  btn.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown');
  btn.innerHTML = `<span class="catalog-number">${idx + 1}月</span>
    <span class="catalog-record">
      <img alt="" draggable="false"><span class="catalog-track"><strong></strong><small></small></span>
      <span class="catalog-grip" aria-hidden="true" title="拖动排序"></span>
    </span>`;
  btn.addEventListener('click', () => loadMonthIntoEditor(idx));
  drawerMonthsEl.appendChild(btn);
  return btn;
});

function updateCatalogRow(idx) {
  const a = albums[idx];
  const btn = drawerMonthButtons[idx];
  if (!btn) return;
  const art = btn.querySelector('img');
  const src = coverSource(idx);
  if (src && art.getAttribute('src') !== src) art.src = src;
  art.hidden = !src;
  btn.querySelector('strong').textContent = a.trackTitle;
  btn.querySelector('small').textContent = a.artist;
  btn.setAttribute('aria-label', `编辑${a.monthZh}，${a.trackTitle}，${a.artist}`);
  btn.classList.toggle('active', idx === state.editorMonthIndex);
  const label = `${a.monthZh} · ${a.trackTitle} — ${a.artist}`;
  dialTicks[idx].title = label;
  dialTicks[idx].setAttribute('aria-label', label);
}

// Move the existing cases rather than replacing their textures, playback
// nodes or in-flight image requests with another record's resources.
function applyRecordOrder(ids) {
  const records = new Map(cdCases.map(cd => [cd.album.id, cd]));
  const selected = cdCases[state.selectedIndex];
  const focus = cdCases[state.editorMonthIndex];
  const moved = [];
  ids.forEach((id, idx) => {
    const cd = records.get(id);
    if (cd.index === idx) return;
    cd.index = idx;
    cd.root.traverse(obj => {
      if (obj.isMesh) obj.userData.caseIndex = idx;
    });
    albums[idx] = dateRecord(cd.album, idx);
    cdCases[idx] = cd;
    moved.push(cd);
  });
  if (selected) state.selectedIndex = selected.index;
  state.editorMonthIndex = focus.index;
  state.targetScrollOffset = (selected || focus).index;
  state.scrollVel = 0;
  return moved;
}

// Reprint the new dates in small batches after the rows have settled.
const pendingPrints = new Set();
function printMovedRecord() {
  const selected = cdCases[state.selectedIndex];
  const cd = pendingPrints.has(selected) ? selected : pendingPrints.values().next().value;
  if (!cd) return;
  pendingPrints.delete(cd);
  const art = media.get(cd.album);
  if (art.upload || art.image) cd.setCustomCoverImage(art.upload || art.image, art.upload ? '' : art.cover);
  cd.refreshMetadataTextures();
  if (pendingPrints.size) requestAnimationFrame(printMovedRecord);
}

const cancelSort = !activeGift && enableCatalogSort(drawerMonthsEl, drawerMonthButtons, (from, to) => {
  const order = albums.map(a => a.id);
  order.splice(to, 0, ...order.splice(from, 1));
  const moved = applyRecordOrder(order);
  if (!pendingPrints.size) requestAnimationFrame(printMovedRecord);
  for (const cd of moved) {
    pendingPrints.add(cd);
    updateCatalogRow(cd.index);
  }
  syncFocusReadout(state.editorMonthIndex, true);
  saveAlbumsToStorage();
});

function displayCatalog(show) {
  catalogPage.hidden = document.getElementById('catalog-heading').hidden = !show;
  sleevePage.hidden = editorBack.hidden = show;
  if (show) {
    drawerMonthButtons.forEach((_, i) => updateCatalogRow(i));
    const row = drawerMonthButtons[state.editorMonthIndex];
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest' });
  } else {
    editorBack.focus({ preventScroll: true });
    sleevePage.querySelector('.drawer-form').scrollTop = 0;
  }
}

function loadMonthIntoEditor(idx) {
  state.editorMonthIndex = idx;
  const a = albums[idx];
  document.getElementById('editor-month').textContent = a.monthZh;
  const src = coverSource(idx);
  editorArt.hidden = !src;
  if (src) editorArt.src = src;
  editTitle.value = a.trackTitle;
  editAlbum.value = a.title;
  editArtist.value = a.artist;
  editMood.value = a.moodTag;
  editPlays.value = a.playCount;
  editPeak.value = a.peakHour;
  editQuote.value = a.memoryQuote;
  editChorus.value = a.chorusStartSec || 0;
  showCoverTools(idx, !!media.get(a).upload);
  displayCatalog(false);

  // Selecting a sleeve is a visual preview. Only the listen button plays it.
  if (state.mode !== 'inspect') enterInspectMode(idx);
  else if (state.selectedIndex !== idx) switchInspectAlbum(idx - state.selectedIndex, false);
  const cd = cdCases[idx];
  state.targetInspectRotX = 0.03;
  state.targetInspectRotY = 0;
  state.isLidOpen = true;
  cd.targetLidAngle = -Math.PI;
  startOpenedDisc(cd, false);
  updateLidButtonUI();
  updatePlayPauseIcons();
}

function openEditorDrawer() {
  if (activeGift) return;
  stopRecapTour();
  state.isEditorOpen = true;
  state.hoveredIndex = -1;
  state.editorMonthIndex = state.selectedIndex >= 0 ? state.selectedIndex :
    THREE.MathUtils.clamp(Math.round(state.targetScrollOffset), 0, albums.length - 1);
  document.body.classList.add('editing');
  setPanelOpen(editorDrawer, true);
  displayCatalog(true);
}

function closeEditorDrawer() {
  if (!state.isEditorOpen) return;
  cancelSort();
  state.isEditorOpen = false;
  document.body.classList.remove('editing');
  setPanelOpen(editorDrawer, false);
}

function applyEditorFieldChange() {
  const idx = state.editorMonthIndex;
  const cd = cdCases[idx];
  const a = cd.album;
  const base = originals.get(a.id);
  a.title = editAlbum.value.trim() || base.title;
  a.trackTitle = editTitle.value.trim() || base.trackTitle;
  a.artist = editArtist.value.trim() || base.artist;
  a.moodTag = editMood.value.trim() || base.moodTag;
  a.playCount = THREE.MathUtils.clamp(parseInt(editPlays.value, 10) || 1, 1, 9999);
  a.peakHour = editPeak.value.trim() || base.peakHour;
  a.memoryQuote = editQuote.value.trim() || (a.lyrics ? base.memoryQuote : '');
  a.chorusStartSec = THREE.MathUtils.clamp(parseInt(editChorus.value, 10) || 0, 0, 600);
  if (document.activeElement === editQuote && audioEngine.hasStarted) {
    startOpenedDisc(cd, false);
    updatePlayPauseIcons();
  }
  syncDeckMetadata(a);
  updateCatalogRow(idx);
  saveAlbumsToStorage();
  const art = media.get(a);
  clearTimeout(art.refreshTimer);
  art.refreshTimer = setTimeout(() => cd.refreshMetadataTextures(), 120);
}

[editTitle, editAlbum, editArtist, editMood, editPlays, editPeak, editQuote, editChorus].forEach((el) => {
  el.addEventListener('input', applyEditorFieldChange);
});

btnOpenEditor.addEventListener('click', openEditorDrawer);
btnCloseEditor.addEventListener('click', closeEditorDrawer);
editorDrawer.addEventListener('click', (e) => { if (e.target === editorDrawer) closeEditorDrawer(); });
editorBack.addEventListener('click', () => displayCatalog(true));
document.getElementById('editor-done').addEventListener('click', closeEditorDrawer);
document.getElementById('editor-prev').addEventListener('click', () =>
  loadMonthIntoEditor((state.editorMonthIndex + albums.length - 1) % albums.length));
document.getElementById('editor-next').addEventListener('click', () =>
  loadMonthIntoEditor((state.editorMonthIndex + 1) % albums.length));
editorPlay.addEventListener('click', () => {
  audioEngine.togglePlayPause();
  updatePlayPauseIcons();
});

function refreshCatalog() {
  displayCatalog(true);
  syncFocusReadout(state.editorMonthIndex, true);
  if (state.selectedIndex >= 0) syncDeckMetadata(albums[state.selectedIndex]);
}

btnExportJson.addEventListener('click', () => {
  const payload = albumArchive();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const aEl = document.createElement('a');
  aEl.href = url;
  aEl.download = 'bela-records-2026.json';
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
      if (!Array.isArray(parsed) || !parsed.length || parsed.some((item, i) =>
        !item || !albums[i] || !EDIT_KEYS.some(k => k in item) ||
        EDIT_KEYS.some(k => item[k] !== undefined && typeof item[k] !== typeof galleryDefaults[i][k])
      )) throw new Error('Invalid track list');
      const order = orderFromArchive(parsed);
      if (order) applyRecordOrder(order);
      parsed.forEach((item, idx) => restoreRecord(idx, item));
      saveAlbumsToStorage();
      refreshCatalog();
      showAppToast('已导入曲目资料');
    } catch {
      showAppToast('无法读取，请选择导出的曲目 JSON 文件');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
});

function restoreRecord(idx, row) {
  const a = albums[idx];
  const art = media.get(a);
  for (const key of EDIT_KEYS) {
    if (row[key] === undefined) continue;
    if (art.savedAudioInfo && key in art.savedAudioInfo) art.savedAudioInfo[key] = row[key];
    else a[key] = row[key];
  }
  if ('coverFrame' in row) {
    const crop = normalizeCoverFrame(row.coverFrame);
    if (art.upload) art.savedFrame = crop;
    else a.coverFrame = crop;
  }
  pendingPrints.delete(cdCases[idx]);
  redrawCover(idx);
  cdCases[idx].refreshMetadataTextures();
}

btnResetData.addEventListener('click', () => {
  if (!window.confirm('恢复原来的曲目顺序、封面构图和收听记录？已编辑的资料会被覆盖。')) return;
  applyRecordOrder(originalOrder);
  galleryDefaults.forEach((def, idx) => restoreRecord(idx, { ...def, coverFrame: null }));
  localStorage.removeItem(STORAGE_KEY);
  refreshCatalog();
});

// =========================================================
// 7. DOM, KEYBOARD & POINTER WIRING
// =========================================================
btnTour.addEventListener('click', () => {
  if (state.isTourRunning) {
    stopRecapTour();
    if (state.mode === 'inspect') exitInspectMode(true);
  } else startRecapTour();
});

focusReadout.addEventListener('click', () => {
  if (state.mode !== 'browse' || state.isTourRunning) return;
  const idx = displayedFocusIdx;
  enterInspectMode(idx, !cdCases[idx].seal);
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
if (btnThumbBack) {
  btnThumbBack.addEventListener('click', () => {
    closeEditorDrawer();
    exitInspectMode();
  });
}
if (btnThumbLid) {
  btnThumbLid.addEventListener('click', () => {
    stopRecapTour();
    setLidOpen(!state.isLidOpen);
  });
}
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
  stopRecapTour();
  const rect = progressTrack.getBoundingClientRect();
  const frac = (e.clientX - rect.left) / rect.width;
  audioEngine.seekToFraction(frac);
});

progressTrack.addEventListener('keydown', (event) => {
  const { fraction } = audioEngine.getProgress();
  const positions = { ArrowLeft: fraction - 0.05, ArrowRight: fraction + 0.05, Home: 0, End: 1 };
  if (!Object.hasOwn(positions, event.key)) return;
  event.preventDefault();
  event.stopPropagation();
  stopRecapTour();
  audioEngine.seekToFraction(positions[event.key]);
});

function handleAudioFile(file, explicitIndex = null) {
  let targetIdx = explicitIndex !== null ? explicitIndex : state.selectedIndex;
  if (targetIdx < 0) {
    targetIdx = Math.max(0, Math.min(cdCases.length - 1, Math.round(state.targetScrollOffset)));
    enterInspectMode(targetIdx);
  }
  const cd = cdCases[targetIdx];
  // Keep the original titles paired with the public audio after a reload.
  const art = media.get(cd.album);
  const { trackTitle, memoryQuote, chorusStartSec } = cd.album;
  art.savedAudioInfo ??= { trackTitle, memoryQuote, chorusStartSec };
  const trackName = audioEngine.setCustomAudioFile(cd.album.id, file);
  if (cd.album.lyrics && cd.album.memoryQuote === cd.album.lyrics.hook) cd.album.memoryQuote = '';
  delete cd.album.lyrics;
  cd.album.trackTitle = trackName;
  cd.album.chorusStartSec = 0;
  cd.refreshMetadataTextures();
  syncDeckMetadata(cd.album);
  if (state.isEditorOpen) {
    editTitle.value = trackName;
    editQuote.value = cd.album.memoryQuote;
    editChorus.value = 0;
    updateCatalogRow(targetIdx);
  }
  if (!state.isLidOpen) {
    setLidOpen(true);
  } else {
    audioEngine.cueAlbum(cd.album, true, 0);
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
    img.onload = () => {
      const art = media.get(cd.album);
      if (!art.upload) art.savedFrame = cd.album.coverFrame;
      art.upload = img;
      art.thumb = null;
      cd.album.coverFrame = null;
      cd.setCustomCoverImage(img);
      cd.refreshMetadataTextures();
      updateCatalogRow(cd.index);
      if (state.isEditorOpen && state.editorMonthIndex === cd.index) {
        editorArt.hidden = false;
        editorArt.src = img.src;
        showCoverTools(cd.index, true);
      }
    };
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
  if (giftStudio.isOpen() || activeGift) return;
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
  if (giftStudio.isOpen() || activeGift) return;
  stopRecapTour();
  if (state.isEditorOpen && sleevePage.hidden) loadMonthIntoEditor(state.editorMonthIndex);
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
const tempProjVec = new THREE.Vector3();

// A drag must begin on the actual paper. Elsewhere the familiar orbit and
// swipe gestures keep working, even on a phone or a rotated case.
function sealHit(e) {
  const cd = cdCases[state.selectedIndex];
  if (!cd?.seal || cd.sealPeeling || cd.bodyGroup.matrixWorld.elements[10] < .15) return null;
  pointerNDC.set(e.clientX * 2 / innerWidth - 1, 1 - e.clientY * 2 / innerHeight);
  raycaster.setFromCamera(pointerNDC, camera);
  return raycaster.intersectObject(cd.seal.strip, false).length ? cd : null;
}

function endPeel(e) {
  if (peelDrag?.id !== e.pointerId) return;
  const { cd, x, y, moved, travel } = peelDrag;
  peelDrag = null;
  container.classList.remove('grabbing');
  if (e.type !== 'pointerup' || cd.index !== state.selectedIndex) return;
  const tap = !moved && Math.hypot(e.clientX - x, e.clientY - y) < 7;
  if (tap || (e.clientX - x) / travel >= .53) setLidOpen(true);
}

domEl.addEventListener('pointerdown', (e) => {
  if (state.tourPhase === 'intro' || peelDrag || !e.isPrimary || e.button !== 0) return;
  const cd = sealHit(e);
  if (cd) {
    const span = cd.seal.projectedWidth(camera) * innerWidth;
    const travel = Math.max(64, Math.min(span * .94, innerWidth - e.clientX));
    peelDrag = { cd, id: e.pointerId, x: e.clientX, y: e.clientY, travel, moved: false,
      locked: getUnlockCountdown(cd.album.unlockDate).locked };
    domEl.setPointerCapture(e.pointerId);
    container.classList.add('grabbing');
    return;
  }
  state.isPointerDown = true;
  state.pointerMoved = false;
  state.pointerType = e.pointerType || 'mouse';
  state.downX = e.clientX;
  state.downY = e.clientY;
  state.downTime = performance.now();
  state.lastX = e.clientX;
  state.lastY = e.clientY;
  state.lastMoveTime = state.downTime;
  state.scrollVel = 0;
  container.classList.add('grabbing');
});

domEl.addEventListener('lostpointercapture', endPeel);
window.addEventListener('pointermove', (e) => {
  if (peelDrag) {
    const { cd, id, x, y, travel, locked } = peelDrag;
    if (e.pointerId !== id || cd.index !== state.selectedIndex) return;
    if (Math.hypot(e.clientX - x, e.clientY - y) > 6) peelDrag.moved = true;
    if (locked || !peelDrag.moved) return;
    // Allow a little travel to lift the tab. Once it folds over, the
    // free end moves almost twice as far as the adhesion line.
    const fraction = THREE.MathUtils.clamp((e.clientX - x) / travel, 0, 1);
    cd.sealPeelProgress = .099 * THREE.MathUtils.smoothstep(fraction, 0, .19) + .6 * fraction;
    cd.seal.peel(cd.sealPeelProgress);
    return;
  }
  if (state.isEditorOpen || giftStudio.isOpen()) return;
  state.mouseNdcX = (e.clientX / window.innerWidth) * 2 - 1;
  state.mouseNdcY = -(e.clientY / window.innerHeight) * 2 + 1;

  if (state.isPointerDown) {
    const now = performance.now();
    const moveDt = Math.max(0.008, (now - state.lastMoveTime) / 1000);
    const dx = e.clientX - state.lastX;
    const dy = e.clientY - state.lastY;
    const moveThreshold = state.pointerType === 'touch' ? 9 : 6;
    if (Math.hypot(e.clientX - state.downX, e.clientY - state.downY) > moveThreshold) {
      state.pointerMoved = true;
    }

    if (state.mode === 'inspect') {
      if (state.pointerMoved && state.isTourRunning) stopRecapTour();
      // Gentle damped orbit while dragging (keep responsive to slow inspect turns)
      const rotSens = state.pointerType === 'touch' ? 0.0072 : 0.0085;
      state.targetInspectRotY += dx * rotSens;
      state.targetInspectRotX = Math.max(
        -Math.PI * 0.42,
        Math.min(Math.PI * 0.42, state.targetInspectRotX + dy * 0.0062)
      );
    } else {
      const sensitivity = state.pointerType === 'touch' ? 0.0072 : 0.0058;
      const scrubDelta = state.layout === 'wave' ? (-dx + dy) * sensitivity : -dx * sensitivity;
      state.targetScrollOffset = Math.max(
        -0.35,
        Math.min(cdCases.length - 0.65, state.targetScrollOffset + scrubDelta)
      );
      // Track flick velocity for Disney Slow-Out inertial glide on release
      const instVel = scrubDelta / moveDt;
      state.scrollVel = THREE.MathUtils.lerp(state.scrollVel, THREE.MathUtils.clamp(instVel, -16, 16), 0.55);
    }

    state.lastX = e.clientX;
    state.lastY = e.clientY;
    state.lastMoveTime = now;
    return;
  }

  if (state.mode === 'browse') {
    const hitIdx = getHitCaseIndex(e.clientX, e.clientY);
    state.hoveredIndex = hitIdx;
    container.classList.toggle('pointer', hitIdx >= 0);

    // PC Specular Tilt-on-Hover: compute cursor offset relative to hovered CD's screen center
    if (hitIdx >= 0 && e.pointerType !== 'touch') {
      tempProjVec.copy(cdCases[hitIdx].currentPos).project(camera);
      const relX = THREE.MathUtils.clamp((state.mouseNdcX - tempProjVec.x) * 3.8, -1, 1);
      const relY = THREE.MathUtils.clamp((state.mouseNdcY - tempProjVec.y) * 3.8, -1, 1);
      state.hoverTiltY = relX * 0.11;
      state.hoverTiltX = -relY * 0.09;
    } else {
      state.hoverTiltX = 0;
      state.hoverTiltY = 0;
    }
  } else {
    container.classList.toggle('pointer', !!sealHit(e));
    state.hoverTiltX = 0;
    state.hoverTiltY = 0;
  }
});

window.addEventListener('pointerup', (e) => {
  if (peelDrag) return endPeel(e);
  if (!state.isPointerDown || !e.isPrimary) return;
  state.isPointerDown = false;
  container.classList.remove('grabbing');

  const totalDx = e.clientX - state.downX;
  const totalDy = e.clientY - state.downY;
  const elapsedMs = performance.now() - state.downTime;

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
    return;
  }

  // Native Mobile / Trackpad Gestures in Inspect Mode:
  // 1) Deliberate downward swipe -> return smoothly to Browse gallery
  // 2) Crisp horizontal flick (touch, or while open) -> switch Prev / Next CD
  if (state.mode === 'inspect' && !state.isEditorOpen && elapsedMs < 460) {
    const absDx = Math.abs(totalDx);
    const absDy = Math.abs(totalDy);
    if (totalDy > 76 && absDy > absDx * 1.45) {
      exitInspectMode();
      return;
    }
    if ((state.pointerType === 'touch' || state.isLidOpen) && absDx > 60 && absDx > absDy * 1.65 && elapsedMs < 350) {
      stopRecapTour();
      switchInspectAlbum(totalDx < 0 ? 1 : -1);
      return;
    }
  }

  // If flick stopped moving > 110ms before release, kill residual inertia cleanly
  if (performance.now() - state.lastMoveTime > 110) {
    state.scrollVel = 0;
  }
});

window.addEventListener('pointercancel', (e) => {
  endPeel(e);
  state.isPointerDown = false;
  state.scrollVel = 0;
  container.classList.remove('grabbing');
});

window.addEventListener(
  'wheel',
  (e) => {
    if (state.isEditorOpen || state.mode !== 'browse' || state.isTourRunning || giftStudio.isOpen()) return;
    if (giftCurtain && !giftCurtain.classList.contains('hidden')) return;
    e.preventDefault();
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    state.lastWheelAt = performance.now();
    state.scrollVel = 0;
    state.targetScrollOffset = Math.max(
      0,
      Math.min(cdCases.length - 1, state.targetScrollOffset + delta * 0.0028)
    );
  },
  { passive: false }
);

window.addEventListener('keydown', (e) => {
  if (giftStudio.isOpen()) {
    if (e.code === 'Escape') giftStudio.close();
    return;
  }
  if (giftCurtain && !giftCurtain.classList.contains('hidden')) return;
  if (state.tourPhase === 'intro') {
    if (e.code === 'Escape') stopRecapTour();
    return;
  }
  if (state.isEditorOpen) {
    if (e.code === 'Escape') {
      if (sleevePage.hidden) closeEditorDrawer();
      else displayCatalog(true);
    }
    return;
  }
  const tag = document.activeElement?.tagName;
  if (tag === 'BUTTON' && (e.code === 'Enter' || (e.code === 'Space' && document.activeElement.matches(':focus-visible')))) return;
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

function handleViewportResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  const density = renderDensity(w, h);
  if (density !== renderer.getPixelRatio()) {
    renderer.setPixelRatio(density);
    composer.setPixelRatio(density);
    updateSceneSamples();
  }
  renderer.setSize(w, h);
  composer.setSize(w, h);
  positionPillSlider();
}

window.addEventListener('resize', handleViewportResize);
window.addEventListener('orientationchange', () => {
  setTimeout(handleViewportResize, 120);
});

// =========================================================
// 8. MAIN ANIMATION LOOP
// =========================================================
const clock = new THREE.Clock();
const tempTargetCamPos = new THREE.Vector3();
let lastGalleryFrame = 0;
let paintRoomAfter = 0;
let recordRhythm;

function damp(current, target, lambda, dt) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function animate(now) {
  requestAnimationFrame(animate);
  updateGallery(now);
}

function updateGallery(now) {
  // Leave GPU time for the print and keep the defocused room behind the
  // workbench moving slowly, including after a phone rotates.
  if (giftStudio.isOpen() && now - lastGalleryFrame < 100) return;
  if (state.tourPhase === 'intro') {
    // Shader compilation or a backgrounded tab must not consume the cover shot.
    state.introElapsed += Math.min(now - lastGalleryFrame, 85);
    if (state.introElapsed >= TOUR_INTRO) {
      yearSleeve.visible = sleeveContact.visible = false;
      state.tourPhase = 'play';
      tourBadgeText.textContent = '01 / 12';
      enterInspectMode(0, true, true);
      scheduleNextTourMonth();
    }
  }
  lastGalleryFrame = now;
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.getElapsedTime();

  // Disney Slow-In/Out Inertial Flick Glide + Soft Magnetic Detent Snap onto nearest CD
  if (state.mode === 'browse' && state.tourPhase === 'idle') {
    if (!state.isPointerDown) {
      if (Math.abs(state.scrollVel) > 0.02) {
        state.targetScrollOffset += state.scrollVel * dt;
        state.scrollVel *= Math.exp(-5.4 * dt);
        // Elastic soft boundary resistance at ends [0, count - 1]
        if (state.targetScrollOffset < 0) {
          state.targetScrollOffset = damp(state.targetScrollOffset, 0, 14, dt);
          state.scrollVel *= 0.65;
        } else if (state.targetScrollOffset > cdCases.length - 1) {
          state.targetScrollOffset = damp(state.targetScrollOffset, cdCases.length - 1, 14, dt);
          state.scrollVel *= 0.65;
        }
      } else if (performance.now() - state.lastWheelAt > 150) {
        // Magnetic detent pull toward exact integer album index
        const nearest = Math.max(0, Math.min(cdCases.length - 1, Math.round(state.targetScrollOffset)));
        state.targetScrollOffset = damp(state.targetScrollOffset, nearest, 5.4, dt);
      }
    }
  }

  state.scrollOffset = damp(state.scrollOffset, state.targetScrollOffset, 8.2, dt);
  state.inspectRotX = damp(state.inspectRotX, state.targetInspectRotX, 8.5, dt);
  state.inspectRotY = damp(state.inspectRotY, state.targetInspectRotY, 8.5, dt);
  state.lidAnticipation = damp(state.lidAnticipation, 0, 18.0, dt);

  const audioPulse = audioEngine.getAudioPulse();
  // In portrait, hinge along the short axis. The disc sits above the insert,
  // so each gets the full reading width instead of half a phone screen.
  const portraitOpen = portraitPhone.matches && state.isLidOpen;

  const isLight = STUDIO_THEMES[state.studioTheme]?.isLight ?? true;

  // Smooth damped 3D camera parallax responding organically to pointer position
  const parallaxScaleX =
    state.tourPhase === 'intro'
      ? 0.0
      : state.mode === 'inspect'
      ? 0.18
      : 0.56;
  const parallaxScaleY =
    state.tourPhase === 'intro'
      ? 0.0
      : state.mode === 'inspect'
      ? 0.1
      : 0.24;

  state.parallaxX = damp(state.parallaxX, state.mouseNdcX * parallaxScaleX, 3.2, dt);
  state.parallaxY = damp(state.parallaxY, state.mouseNdcY * parallaxScaleY, 3.2, dt);

  // Display rail rises out of the table only for Shelf; desk props sink away cleanly in Inspect
  // so the brass stabilizer puck never creates a tangency collision with the open booklet edge
  listeningStage.setPlinthVisible(
    state.mode === 'browse' && state.layout === 'shelf' && state.tourPhase === 'idle'
  );
  listeningStage.setPropsVisible(state.mode !== 'inspect' && state.tourPhase !== 'intro');

  let introOffset = 0;
  let introFrac = 0;
  if (state.tourPhase === 'intro') {
    introFrac = state.introElapsed / TOUR_INTRO;
    const entry = reduceMotion.matches ? 0 : Math.max(0, 1 - introFrac / 0.32) ** 3;
    const exit = reduceMotion.matches ? 0 : THREE.MathUtils.smoothstep(introFrac, 0.69, 1);
    const narrow = camera.aspect < 1;
    introOffset = (narrow ? 0.45 : 0.73) * (1 - exit);
    yearSleeve.position.set((narrow ? -0.13 : -0.86) - 5 * (entry + exit),
      TABLE_Y + .77 + entry * 0.34 + exit * 0.15, 0.92 + entry * 0.54);
    const reveal = reduceMotion.matches ? .5 : THREE.MathUtils.smoothstep(introFrac, .16, .84);
    yearSleeve.rotation.set(0, .54 - .19 * reveal + .33 * exit, .08 * entry);
    sleeveContact.rotation.z = yearSleeve.rotation.y;
    sleeveContact.position.set(yearSleeve.position.x + .06, TABLE_Y + .006, 1.056);
    sleeveContact.material.opacity = 1 - Math.min(1, 4 * (entry + exit));
    state.scrollOffset = reduceMotion.matches ? 0 : (cdCases.length - 1) * (1 - introFrac) ** 3;
    state.targetScrollOffset = 0;
    listeningStage.setHeroContactShadow(yearSleeve.position.x, 1.05, 1.16, (1 - entry) * (1 - exit), true);
  } else if (state.mode === 'browse') {
    listeningStage.setHeroContactShadow(0, 0.45, 1.0, 0.0);
    backLight.color.lerp(baseBackLightColor, 1 - Math.exp(-3.0 * dt));

    const liveFocusIdx = state.hoveredIndex >= 0
        ? state.hoveredIndex
        : Math.max(0, Math.min(cdCases.length - 1, Math.round(state.scrollOffset)));
    syncFocusReadout(liveFocusIdx);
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
      1.0 + heroOpen * (portraitOpen ? 0 : 0.78),
      0.86 - Math.min(0.45, Math.abs(state.inspectRotX) * 0.8)
    );
  }
  listeningStage.update(dt, elapsed);

  const narrowBoost = Math.max(1.0, 1.32 / Math.max(0.55, camera.aspect));
  const isCompactLandscape = camera.aspect > 1 && window.innerHeight <= 520;
  const landscapeZoom = isCompactLandscape ? 1.07 : 1.0;
  const panelFraction = state.isEditorOpen && window.innerWidth >= 760
    ? (linerPanel.offsetWidth + 32) / window.innerWidth : 0;
  const lens = camera.aspect * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const editorOffsetX = panelFraction * lens * Math.max(1, camera.position.z - 0.56);
  state.editorOffsetX = damp(state.editorOffsetX, editorOffsetX, 5.5, dt);

  if (state.tourPhase === 'intro') {
    const fitSleeve = 0.92 + 1.06 / lens;
    tempTargetCamPos.set(0, 0.55, Math.max(fitSleeve, reduceMotion.matches ? 5 : 6.2 - 1.5 * introFrac));
  } else if (state.mode === 'inspect') {
    // Fit both panels inside the horizontal field of view, including portrait phones.
    const halfWidth = portraitOpen ? 0.70 : state.isLidOpen ? 1.48 : 0.9;
    const fitDistance = 0.56 + halfWidth / (0.89 * lens * (1 - panelFraction));
    const heightFill = Math.min(0.79, 1 - 172 / window.innerHeight);
    const minZoom = portraitOpen ? 0.56 + 1.5 * camera.aspect / (heightFill * lens)
      : state.isLidOpen ? (isCompactLandscape ? 3.76 : 4.16) : (isCompactLandscape ? 4.4 : 3.78);
    const openZoom = Math.max(fitDistance, minZoom);
    const eye = portraitOpen ? 0.78 : isCompactLandscape ? 0.14 : 0.24;
    tempTargetCamPos.set(editorOffsetX + state.parallaxX, eye + state.parallaxY, openZoom);
  } else if (state.layout === 'arc') {
    tempTargetCamPos.set(editorOffsetX + state.parallaxX, 0.95 + state.parallaxY, 5.3 * Math.min(narrowBoost, 1.2) * landscapeZoom);
  } else if (state.layout === 'shelf') {
    tempTargetCamPos.set(editorOffsetX + state.parallaxX, 0.55 + state.parallaxY, 5.3 * Math.min(narrowBoost, 1.2) * landscapeZoom);
  } else if (state.layout === 'wave') {
    tempTargetCamPos.set(editorOffsetX + state.parallaxX, 0.24 + state.parallaxY, 5.9 * Math.min(narrowBoost, 1.15) * landscapeZoom);
  } else {
    tempTargetCamPos.set(0.18 + editorOffsetX + state.parallaxX, 1.0 + state.parallaxY, 5.55 * Math.min(narrowBoost, 1.15) * landscapeZoom);
  }

  // Grounded layouts are viewed from slightly above, looking down onto the tabletop plane
  const targetLookY =
    state.tourPhase === 'intro'
      ? -0.18
      : state.mode === 'inspect'
      ? portraitOpen ? 0.64 : isCompactLandscape
        ? 0.04
        : 0.08
      : state.layout === 'skewed'
      ? (isCompactLandscape ? -0.43 : -0.49)
      : state.layout === 'arc'
      ? -0.38
      : state.layout === 'shelf'
      ? -0.22
      : state.layout === 'wave' ? 0.52 : 0.19;
  state.camLookY = damp(state.camLookY, targetLookY, 5.5, dt);

  camera.position.x = damp(camera.position.x, tempTargetCamPos.x, 5.5, dt);
  camera.position.y = damp(camera.position.y, tempTargetCamPos.y, 5.5, dt);
  camera.position.z = damp(camera.position.z, tempTargetCamPos.z, 5.5, dt);
  camera.lookAt(
    state.editorOffsetX + state.parallaxX * 0.16,
    state.camLookY + state.parallaxY * 0.13,
    0
  );

  cdCases.forEach((cd, idx) => {
    const targetHover = state.mode === 'browse' && state.hoveredIndex === idx ? 1 : 0;
    cd.hoverAmount = damp(cd.hoverAmount, targetHover, 10.0, dt);

    // Beat 1: Second-order underdamped spring-damper hinge physics
    const springK = 74.0;
    const dampingC = 14.2;
    const lidAccel = (cd.targetLidAngle - cd.lidAngle) * springK - cd.lidVel * dampingC;
    cd.lidVel += lidAccel * dt;
    cd.lidAngle += cd.lidVel * dt;
    if (Math.abs(cd.targetLidAngle - cd.lidAngle) < 0.001 && Math.abs(cd.lidVel) < 0.002) {
      cd.lidAngle = cd.targetLidAngle;
      cd.lidVel = 0;
    }
    cd.lidPivot.rotation.y = cd.lidAngle;

    const openFraction = Math.abs(cd.lidAngle) / Math.PI;
    // Beat 2 (Overlapping Action): Kinfolk booklet fades in smoothly as lid passes 65°
    cd.bookletMat.opacity = THREE.MathUtils.smoothstep(openFraction, 0.36, 0.92);
    cd.bookletMesh.visible = cd.bookletMat.opacity > 0.001;
    cd.bookletMesh.castShadow = cd.bookletMat.opacity > 0.5;
    if (!cd.bookletMesh.visible && cd.targetLidAngle === 0) cd.releaseLyrics();

    // Beat 3 (Secondary Action): Disc lifts off hub and begins spinning once lid clears 80°
    const shouldSpin =
      state.mode === 'inspect' &&
      state.selectedIndex === idx &&
      state.isLidOpen &&
      openFraction > 0.45 &&
      audioEngine.isAdvancing && !reduceMotion.matches;

    // Let the portrait read during spin-up, then return upright on pause/close.
    if (shouldSpin) {
      cd.spinSpeed = damp(cd.spinSpeed, 0.54, 1.5, dt);
      cd.spinAngle = (cd.spinAngle - cd.spinSpeed * dt) % (2 * Math.PI);
    } else {
      cd.spinSpeed = 0;
      const nearest = Math.atan2(Math.sin(cd.spinAngle), Math.cos(cd.spinAngle));
      cd.spinAngle = Math.abs(nearest) < 0.001 ? 0 : damp(nearest, 0, 6, dt);
    }
    const quarterTurn = portraitOpen && state.selectedIndex === idx ? Math.PI / 2 : 0;
    cd.portraitAngle = reduceMotion.matches ? quarterTurn : damp(cd.portraitAngle, quarterTurn, 12, dt);
    cd.discSpinGroup.rotation.z = cd.spinAngle - cd.portraitAngle;
    cd.bookletMesh.rotation.z = -cd.portraitAngle;
    const targetDiscLift =
      state.mode === 'inspect' && state.selectedIndex === idx && state.isLidOpen && openFraction > 0.45
        ? 0.014
        : 0.0;
    cd.discLift = damp(cd.discLift, targetDiscLift, 5.2, dt);

    cd.iridescentMat.uniforms.uTime.value = elapsed;
    cd.iridescentMat.uniforms.uSpinAngle.value = cd.spinAngle;
    cd.iridescentMat.uniforms.uAudioPulse.value = shouldSpin ? audioPulse : 0;

    cd.bodyGroup.position.x = 0.62 * openFraction;

    // Advance Disney Anticipation, Parabolic Arc & Stagger timers
    cd.anticipation = damp(cd.anticipation, 0, 22.0, dt);
    if (cd.arcProgress < 1) {
      cd.arcProgress = Math.min(1, cd.arcProgress + dt * 2.15);
    }
    if (cd.staggerTimer > 0) {
      cd.staggerTimer = Math.max(0, cd.staggerTimer - dt);
    }

    const arcLiftY = Math.sin(cd.arcProgress * Math.PI) * cd.arcHeight;
    const anticipationDipY = -cd.anticipation * 0.042;
    const anticipationScale = 1 - cd.anticipation * 0.024;

    if (state.tourPhase === 'intro') {
      cd.root.visible = true;
      const u = idx - state.scrollOffset;
      // Only recede on the right. Reversing the depth slope behind the
      // sleeve would run adjacent cases through each other's printed faces.
      const depth = Math.max(0, u);
      cd.targetScale = 1.13 - Math.min(0.18, Math.abs(u) * 0.055);
      cd.targetPos.set(introOffset + u * 0.47, TABLE_Y + 0.625 * cd.targetScale,
        0.12 - depth * 0.28);
      cd.targetRot.set(0, -0.4 - Math.tanh(depth) * 0.22, 0, 'YXZ');
    } else if (state.mode === 'inspect') {
      if (idx === state.selectedIndex) {
        const lidRecoilZ = -state.lidAnticipation * 0.055;
        const lidRecoilRotY = state.lidAnticipation * 0.04;
        const height = portraitOpen ? 0.67 : isCompactLandscape ? 0.05 : 0.14;
        cd.targetPos.set(0, height + arcLiftY + anticipationDipY, 0.56 + lidRecoilZ);
        cd.targetRot.set(state.inspectRotX, state.inspectRotY + lidRecoilRotY, 0, 'YXZ');
        cd.targetScale = (1.24 - openFraction * 0.16) * anticipationScale;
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
      cd.targetPos.y += arcLiftY + anticipationDipY;
      cd.targetRot.copy(layoutT.rot);
      // PC Specular Hover Tilt follows cursor smoothly on the hovered CD face
      cd.targetRot.x += state.hoverTiltX * cd.hoverAmount;
      cd.targetRot.y += state.hoverTiltY * cd.hoverAmount;
      cd.targetScale = layoutT.scale * anticipationScale;
    }

    // Hold motion cleanly while stagger delay ticks down (Disney Overlapping Cascade)
    if (cd.staggerTimer <= 0) {
      const turn = state.isTourRunning && state.turnStart && !reduceMotion.matches
        ? Math.min(1, (performance.now() - state.turnStart) / 1050) : 1;
      const posLambda =
        state.tourPhase === 'intro'
          ? 12.0
          : turn < 1
          ? (idx === state.selectedIndex ? 0.4 + 8 * turn : 0.12 + 4 * turn)
          : state.mode === 'inspect'
          ? 7.8
          : 6.8;
      cd.currentPos.x = damp(cd.currentPos.x, cd.targetPos.x, posLambda, dt);
      cd.currentPos.y = damp(cd.currentPos.y, cd.targetPos.y, posLambda, dt);
      cd.currentPos.z = damp(cd.currentPos.z, cd.targetPos.z, posLambda, dt);

      cd.currentRot.x = damp(cd.currentRot.x, cd.targetRot.x, posLambda, dt);
      cd.currentRot.y = damp(cd.currentRot.y, cd.targetRot.y, posLambda, dt);
      cd.currentRot.z = damp(cd.currentRot.z, cd.targetRot.z, posLambda, dt);

      cd.currentScale = damp(cd.currentScale, cd.targetScale, posLambda, dt);
    }

    cd.root.position.copy(cd.currentPos);
    cd.root.rotation.copy(cd.currentRot);
    cd.root.rotation.z += cd.portraitAngle;
    cd.root.scale.setScalar(cd.currentScale);

    // Date-locked Advent CD rattle feedback (damped mechanical shake)
    if (cd.lockShake > 0.002) {
      cd.lockShake = damp(cd.lockShake, 0, 10.5, dt);
      cd.bodyGroup.rotation.z = Math.sin(elapsed * 48) * cd.lockShake * 0.085;
    } else if (cd.bodyGroup.rotation.z !== 0) {
      cd.bodyGroup.rotation.z = 0;
    }

    if (cd.seal) advanceSeal(cd, dt);
    if (cd.insert && (openFraction > .56 || !cd.targetLidAngle)) cd.discardInsert();

    cd.discSpinGroup.position.z = -0.002 + cd.discLift;

    // Inverse-square physical contact AO shadow directly beneath each grounded CD case
    const surfaceY = state.layout === 'shelf' && state.mode === 'browse' && state.tourPhase === 'idle'
      ? PLINTH_TOP_Y : TABLE_Y;
    const bottomY = cd.currentPos.y - 0.625 * cd.currentScale;
    const heightAbove = Math.max(0, bottomY - surfaceY);
    const showPerCaseShadow =
      cd.root.visible &&
      state.mode === 'browse' &&
      (state.tourPhase === 'intro' || state.layout !== 'wave');

    if (showPerCaseShadow) {
      cd.contactShadow.visible = true;
      cd.contactShadow.position.set(cd.currentPos.x, surfaceY + 0.005, cd.currentPos.z);
      cd.contactShadow.rotation.z = cd.currentRot.y;
      const spread = 1.0 + heightAbove * 1.45;
      cd.contactShadow.scale.set(cd.currentScale * spread, cd.currentScale * (1.0 + heightAbove * 2.1), 1);
      const invSq = 1.0 / Math.pow(1.0 + heightAbove * 6.2, 2);
      const themeMult = isLight ? 0.9 : 0.98;
      cd.contactShadowMat.opacity = invSq * themeMult;
    } else {
      cd.contactShadow.visible = false;
    }
  });

  if (state.mode === 'inspect' && state.isLidOpen) {
    const { fraction, current, duration } = audioEngine.getProgress();
    const activeCd = cdCases[state.selectedIndex];
    activeCd.updateLyrics(audioEngine.hasStarted ? current : null, reduceMotion.matches);
    if (!reduceMotion.matches && !state.isEditorOpen && !giftStudio.isOpen() && audioEngine.isAdvancing) {
      recordRhythm ??= createRecordRhythm();
      recordRhythm.update(activeCd, audioEngine, current, isCompactLandscape || portraitOpen);
    } else recordRhythm?.hide();
    progressFill.style.width = `${(fraction * 100).toFixed(2)}%`;
    const percent = String(Math.round(fraction * 100));
    if (progressTrack.getAttribute('aria-valuenow') !== percent) {
      progressTrack.setAttribute('aria-valuenow', percent);
      progressTrack.setAttribute('aria-valuetext', formatSec(current) + ' / ' + formatSec(duration));
    }
    if (deckTime) {
      deckTime.textContent = `${formatSec(current)} / ${formatSec(duration)}`;
    }
    if (eqBars.length) {
      const playing = audioEngine.isAdvancing && !reduceMotion.matches;
      eqBars.forEach((bar, i) => {
        const level = playing ? audioEngine.bandLevels[i] : 0;
        bar.style.height = `${(2.5 + 8.5 * level).toFixed(1)}px`;
      });
    }
  } else recordRhythm?.hide();

  // Settle the case and camera under the opaque ribbon animation before
  // spending GPU time on the room and its post-processing passes.
  if (now < paintRoomAfter) return;
  listeningStage.renderRoom(renderer, camera);
  composer.render();
}

// =========================================================
// 9. REAL COVERS / AUDIO / METADATA FROM public/media.json
// =========================================================
// Drop files into public/covers and public/audio, list them in public/media.json,
// and every visitor sees them (no localStorage needed).

function loadImageUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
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
  try {
    const res = await fetch(`${ASSET_BASE}media.json`, { cache: 'no-cache' });
    return res.ok ? (await res.json()).months || {} : {};
  } catch {
    return {};
  }
}

function attachGalleryMedia() {
  cdCases.forEach((cd) => {
    const entry = publicMedia(cd.album);
    if (!entry) return;
    if (entry.audio) {
      const audioUrl = /^https?:\/\//.test(entry.audio)
        ? entry.audio
        : `${ASSET_BASE}${entry.audio}`;
      audioEngine.registerAudioUrl(cd.album.id, audioUrl, entry.trackTitle || '');
    }
  });

  // Refresh Browse focus caption & dial tooltips with real loaded track metadata
  syncFocusReadout(displayedFocusIdx >= 0 ? displayedFocusIdx : Math.round(state.scrollOffset), true);
  dialTicks.forEach((t, i) => {
    const a = albums[i];
    if (a) t.title = `${a.monthNum} · ${a.trackTitle || a.title} — ${a.artist}`;
  });
}

// =========================================================
// 10. GIFT STUDIO, RECIPIENT UNBOXING & 9:16 POSTCARD EXPORT
// =========================================================
const giftStudio = initGiftStudio({
  renderPackage: createPackageRenderer(renderer, sharedResources),
  getCurrentStudio: () => state.studioTheme,
  getActiveGift: () => activeGift,
  // Only public catalogue entries can be moved into a shared link.
  getCollectionSong: (index) => {
    const album = albums[index % albums.length];
    return { ...publicMedia(album), coverFrame: publicFrame(album) };
  },
});

function pauseGalleryForGift() {
  stopRecapTour();
  closeEditorDrawer();
  if (audioEngine.isPlaying) {
    audioEngine.stopSmooth(0.3);
    updatePlayPauseIcons();
  }
}

btnOpenGiftStudio?.addEventListener('click', () => {
  pauseGalleryForGift();
  const idx = state.selectedIndex >= 0 ? state.selectedIndex : Math.round(state.targetScrollOffset);
  giftStudio.openCreate(THREE.MathUtils.clamp(idx, 0, albums.length - 1));
});

btnReplyDisc?.addEventListener('click', () => {
  pauseGalleryForGift();
  giftStudio.openReply();
});

btnExitGift?.addEventListener('click', () => {
  window.location.href = `${window.location.origin}${window.location.pathname}`;
});

btnExportPostcard?.addEventListener('click', () => {
  exportArchivalPostcard({
    renderFrame: () => composer.render(),
    renderer,
    albums,
    activeGift,
    selectedIndex: state.selectedIndex,
    isLidOpen: state.isLidOpen,
    portraitOpen: state.isLidOpen && portraitPhone.matches,
    sealed: cdCases.map(cd => cd.isSealed),
    focusIndex: Math.round(state.scrollOffset),
    studioTheme: state.studioTheme,
  });
});

// Initialize Gift Recipient Mode OR Default 2026 Gallery
if (activeGift) {
  const address = '给' + activeGift.to;
  const signature = activeGift.from && '— ' + activeGift.from;
  document.title = 'Bela Records · 声音礼盒';
  document.body.classList.add('receiving');
  if (mastheadYear) mastheadYear.textContent = address;
  if (mastheadSub) {
    mastheadSub.textContent = signature;
    mastheadSub.hidden = !signature;
  }
  if (giftNavBar) giftNavBar.classList.remove('hidden');
  btnTour.hidden = btnOpenEditor.hidden = btnOpenGiftStudio.hidden = true;

  // Mount 3D blind-box seals, remote Apple Music covers, and 30s audio previews
  cdCases.forEach((cd) => {
    const a = cd.album;
    const lock = getUnlockCountdown(a.unlockDate);
    const blind = Boolean(a.sealText) || lock.locked;
    if (lock.locked || ((blind || cd.index === initialScroll) && !unsealedIds.has(a.id))) {
      cd.attachSeal(sealInscription(a.sealText, lock, activeGift.to), lock, blind);
    }
    if (a.audioUrl) {
      audioEngine.registerAudioUrl(a.id, a.audioUrl, a.title);
    }
  });

  // Ensure Browse focus caption reflects sealed state immediately (no spoiler!)
  requestAnimationFrame(() => syncFocusReadout(Math.round(initialScroll), true));

  enableMailer(() => {
    audioEngine.playPaperTear();
    if (albums.length === 1) enterInspectMode(0);
    paintRoomAfter = reduceMotion.matches ? 0 : performance.now() + 380;
    requestAnimationFrame(animate);
  });
} else {
  attachGalleryMedia();
  loadPreviewLyrics(albums[Math.round(initialScroll)]?.lyrics);
}

// Reload cleanly if user pastes or navigates to a different #gift=... hash
window.addEventListener('hashchange', () => {
  if (window.location.hash.includes('gift=')) {
    window.location.reload();
  }
});

// Warm up one frame, then let the renderer sleep while the letter is read.
if (activeGift) updateGallery(0);
else animate(0);
document.body.removeAttribute('aria-busy');
