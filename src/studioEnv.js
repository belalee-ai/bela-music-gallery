import * as THREE from 'three';

export const STUDIO_THEMES = {
  'warm-oak': {
    id: 'warm-oak',
    label: '暖光唱片桌',
    isLight: true,
    bgColor: '#d9ccb8',
    fogColor: '#d8cbb7',
    keyLightColor: '#fff5e4',
    keyLightIntensity: 2.15,
    rimLightColor: '#e8eef7',
    rimLightIntensity: 1.05,
    fillLightColor: '#f7e4ca',
    fillLightIntensity: 0.92,
    ambientColor: '#d9cfc0',
    ambientIntensity: 0.92,
    exposure: 1.02,
    tableStyle: 'oak',
    wallTint: '#ffffff',
    tableTint: '#f5efe6',
    tableRoughness: 0.86,
    tableBumpScale: 0.008,
    shadowOpacity: 0.14,
  },
  'gallery-mist': {
    id: 'gallery-mist',
    label: '银灰展厅',
    isLight: true,
    bgColor: '#c9cfd6',
    fogColor: '#c9cfd6',
    keyLightColor: '#fcfdff',
    keyLightIntensity: 2.2,
    rimLightColor: '#d6e3f5',
    rimLightIntensity: 1.3,
    fillLightColor: '#edf1f7',
    fillLightIntensity: 0.95,
    ambientColor: '#cfd5dd',
    ambientIntensity: 0.9,
    exposure: 1.02,
    tableStyle: 'stone',
    wallTint: '#ffffff',
    tableTint: '#eef0f2',
    tableRoughness: 0.88,
    tableBumpScale: 0.01,
    shadowOpacity: 0.14,
  },
  'midnight-bar': {
    id: 'midnight-bar',
    label: '深夜黑胶房',
    isLight: false,
    bgColor: '#121110',
    fogColor: '#121110',
    keyLightColor: '#ffe9cb',
    keyLightIntensity: 2.1,
    rimLightColor: '#9eb8df',
    rimLightIntensity: 1.35,
    fillLightColor: '#e3a66f',
    fillLightIntensity: 0.85,
    ambientColor: '#4a433d',
    ambientIntensity: 0.6,
    exposure: 1.08,
    tableStyle: 'walnut',
    wallTint: '#ffffff',
    tableTint: '#d6cec6',
    tableRoughness: 0.72,
    tableBumpScale: 0.011,
    shadowOpacity: 0.36,
  },
};

function loadPhotoTexture(path, isTiling = false, repeatX = 1, repeatY = 1) {
  const loader = new THREE.TextureLoader();
  const base = import.meta.env.BASE_URL || './';
  const url = `${base}textures/${path}`;
  const tex = loader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (isTiling) {
    tex.wrapS = THREE.MirroredRepeatWrapping;
    tex.wrapT = THREE.MirroredRepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  return tex;
}

/**
 * Generates an environment map tailored to each physical listening room
 * so clear polycarbonate bevels catch authentic window light & negative fill.
 */
export function createStudioEnvironment(renderer, themeId = 'warm-oak') {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const isLight = STUDIO_THEMES[themeId]?.isLight ?? true;
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(
    themeId === 'warm-oak' ? '#bfb3a1' : themeId === 'gallery-mist' ? '#b5bcc5' : '#0b0a09'
  );

  const addSoftbox = (color, intensity, w, h, pos, lookAt = [0, 0, 0]) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(...pos);
    mesh.lookAt(...lookAt);
    envScene.add(mesh);
  };

  if (isLight) {
    // Natural architectural window softboxes + dark negative-fill flags for crisp acrylic edges
    addSoftbox('#fffaf0', 3.2, 11, 3.2, [2.0, 8.0, 4.5]);
    addSoftbox('#fff3e0', 2.6, 3.4, 10, [-8.5, 2.0, 4.2]);
    addSoftbox('#f0f5ff', 2.4, 3.4, 10, [8.5, 2.0, 4.2]);
    addSoftbox('#ffffff', 2.4, 10, 3.0, [0, 5.5, -7.5]);

    // Dark negative-fill architectural flags
    addSoftbox('#191715', 1.0, 1.9, 11, [-5.2, 0.5, 6.0]);
    addSoftbox('#191715', 1.0, 1.9, 11, [5.4, 0.5, 6.0]);
    addSoftbox('#24201c', 1.0, 14, 2.2, [0, -6.5, 3.5]);
  } else {
    // Tokyo jazz kissa: warm overhead tungsten wash + subtle cool rim + dark walnut bounce
    addSoftbox('#ffe5c4', 3.4, 9.5, 2.4, [0, 7.5, 4.5]);
    addSoftbox('#a8c4ef', 2.5, 2.2, 9.0, [-8.5, 1.5, 4.0]);
    addSoftbox('#ffc68f', 2.7, 2.4, 8.5, [8.8, 2.0, 4.5]);
    addSoftbox('#c9d6e8', 2.2, 8.5, 2.5, [0, 5.5, -7.5]);
    addSoftbox('#362c24', 1.0, 12.0, 4.0, [0, -7.5, 3.0]);
  }

  const rt = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  return rt.texture;
}

/**
 * Builds the real-material 3D Listening Room Stage:
 * - Photographic limewash / micro-cement / Venetian plaster back wall
 * - Real photographic oak / travertine / walnut tabletop with bump micro-grain
 * - Soft architectural wall-table crevice AO shadow (no CGI horizon seam, no AI glow orb)
 * - Grounded Hero Contact Shadow & restrained gallery wall stencil watermark
 */
export function createListeningStage(scene) {
  const stageGroup = new THREE.Group();
  stageGroup.name = 'listening-stage';

  const wallTextures = {
    oak: loadPhotoTexture('wall-warm.jpg', false),
    stone: loadPhotoTexture('wall-gallery.jpg', false),
    walnut: loadPhotoTexture('wall-midnight.jpg', false),
  };

  const tableTextures = {
    oak: loadPhotoTexture('table-warm.jpg', true, 2.6, 2.0),
    stone: loadPhotoTexture('table-gallery.jpg', true, 2.4, 1.9),
    walnut: loadPhotoTexture('table-midnight.jpg', true, 2.5, 1.9),
  };

  // 1. Photographic Architectural Back Wall (natural plaster & window light baked in; fog disabled)
  const wallMat = new THREE.MeshBasicMaterial({
    map: wallTextures.oak,
    color: new THREE.Color('#ffffff'),
    fog: false,
  });
  const wallMesh = new THREE.Mesh(new THREE.PlaneGeometry(25.6, 14.4), wallMat);
  wallMesh.position.set(0, 1.15, -4.85);
  stageGroup.add(wallMesh);

  // 2. Real Physical Tabletop Slab with organic wood/stone photo texture & subtle bump
  const tableMat = new THREE.MeshStandardMaterial({
    map: tableTextures.oak,
    bumpMap: tableTextures.oak,
    bumpScale: 0.008,
    color: new THREE.Color('#f5efe6'),
    roughness: 0.86,
    metalness: 0.02,
    envMapIntensity: 0.35,
    fog: false,
  });
  // Placed cleanly from z = -4.85 (meeting the plaster wall) forward to z = +8.5
  const tableDepth = 13.35;
  const tableMesh = new THREE.Mesh(new THREE.PlaneGeometry(28, tableDepth), tableMat);
  tableMesh.rotation.x = -Math.PI / 2;
  tableMesh.position.set(0, -1.04, -4.85 + tableDepth * 0.5);
  tableMesh.receiveShadow = true;
  stageGroup.add(tableMesh);

  // 3. Soft Architectural Wall-Meets-Table Crevice AO Shadow (replaces sharp CGI horizon line)
  const creviceCanvas = document.createElement('canvas');
  creviceCanvas.width = 64;
  creviceCanvas.height = 256;
  const crCtx = creviceCanvas.getContext('2d');
  const crGrad = crCtx.createLinearGradient(0, 0, 0, 256);
  crGrad.addColorStop(0.0, 'rgba(18, 14, 10, 0.0)');
  crGrad.addColorStop(0.36, 'rgba(18, 14, 10, 0.14)');
  crGrad.addColorStop(0.5, 'rgba(14, 10, 8, 0.34)');
  crGrad.addColorStop(0.66, 'rgba(18, 14, 10, 0.12)');
  crGrad.addColorStop(1.0, 'rgba(18, 14, 10, 0.0)');
  crCtx.fillStyle = crGrad;
  crCtx.fillRect(0, 0, 64, 256);

  const creviceTex = new THREE.CanvasTexture(creviceCanvas);
  const wallCreviceMat = new THREE.MeshBasicMaterial({
    map: creviceTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    fog: false,
  });
  // Soft vertical wall-base AO shadow
  const wallCreviceMesh = new THREE.Mesh(new THREE.PlaneGeometry(26, 1.35), wallCreviceMat);
  wallCreviceMesh.position.set(0, -0.78, -4.82);
  stageGroup.add(wallCreviceMesh);

  // Soft horizontal table-back AO shadow along the baseboard junction
  const tableCreviceMesh = new THREE.Mesh(new THREE.PlaneGeometry(26, 1.65), wallCreviceMat);
  tableCreviceMesh.rotation.x = -Math.PI / 2;
  tableCreviceMesh.position.set(0, -1.035, -4.35);
  stageGroup.add(tableCreviceMesh);

  // 4. Directional Shadow Receiver Plane for browse layouts
  const shadowMat = new THREE.ShadowMaterial({ opacity: 0.14 });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(28, tableDepth), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(0, -1.033, -4.85 + tableDepth * 0.5);
  shadowPlane.receiveShadow = true;
  stageGroup.add(shadowPlane);

  // 5. Grounded Hero Contact Shadow (dual-layer crisp AO core + soft tabletop penumbra)
  const contactCanvas = document.createElement('canvas');
  contactCanvas.width = 512;
  contactCanvas.height = 256;
  const cCtx = contactCanvas.getContext('2d');
  cCtx.clearRect(0, 0, 512, 256);

  cCtx.save();
  cCtx.translate(256, 128);
  cCtx.scale(1.0, 0.44);
  const outerGrad = cCtx.createRadialGradient(0, 0, 12, 0, 0, 225);
  outerGrad.addColorStop(0, 'rgba(18, 14, 10, 0.56)');
  outerGrad.addColorStop(0.45, 'rgba(18, 14, 10, 0.24)');
  outerGrad.addColorStop(0.78, 'rgba(18, 14, 10, 0.06)');
  outerGrad.addColorStop(1, 'rgba(18, 14, 10, 0.0)');
  cCtx.fillStyle = outerGrad;
  cCtx.beginPath();
  cCtx.arc(0, 0, 225, 0, Math.PI * 2);
  cCtx.fill();
  cCtx.restore();

  cCtx.save();
  cCtx.translate(256, 128);
  cCtx.scale(1.0, 0.16);
  const innerGrad = cCtx.createRadialGradient(0, 0, 4, 0, 0, 145);
  innerGrad.addColorStop(0, 'rgba(12, 9, 6, 0.65)');
  innerGrad.addColorStop(0.65, 'rgba(12, 9, 6, 0.22)');
  innerGrad.addColorStop(1, 'rgba(12, 9, 6, 0.0)');
  cCtx.fillStyle = innerGrad;
  cCtx.beginPath();
  cCtx.arc(0, 0, 145, 0, Math.PI * 2);
  cCtx.fill();
  cCtx.restore();

  const contactTex = new THREE.CanvasTexture(contactCanvas);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const contactShadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), contactMat);
  contactShadowMesh.rotation.x = -Math.PI / 2;
  contactShadowMesh.position.set(0, -1.028, 0.45);
  stageGroup.add(contactShadowMesh);

  // 6. Restrained Architectural Wall Stencil Watermark (embedded softly onto plaster wall)
  const watermarkCache = new Map();
  let currentWatermarkKey = '';

  function getWatermarkTexture(album, isLight) {
    const key = `${album.id}-${isLight ? 'L' : 'D'}`;
    if (watermarkCache.has(key)) return watermarkCache.get(key);

    const w = 2048;
    const h = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    const ink = isLight ? '46, 38, 30' : '240, 234, 224';

    ctx.fillStyle = `rgba(${ink}, 1.0)`;
    ctx.font = '200 620px "Helvetica Neue", "Inter", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(album.monthNum || '01', w * 0.5, h * 0.47);

    ctx.fillStyle = `rgba(${ink}, 0.72)`;
    ctx.font = '500 50px "SF Mono", Menlo, monospace';
    const sub = `${album.monthShort || 'JAN'}   ·   ${album.year || '2026'}   ·   ${album.monthZh || ''}`;
    ctx.fillText(sub, w * 0.5, h * 0.84);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    watermarkCache.set(key, tex);
    return tex;
  }

  const watermarkMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    fog: false,
  });
  const watermarkMesh = new THREE.Mesh(new THREE.PlaneGeometry(9.0, 4.5), watermarkMat);
  watermarkMesh.position.set(0, 0.78, -4.76);
  stageGroup.add(watermarkMesh);

  scene.add(stageGroup);

  let currentThemeIsLight = true;
  let baseShadowOpacity = 0.14;
  let targetShadowPlaneOpacity = 0.14;

  let targetContactX = 0;
  let targetContactZ = 0.45;
  let targetContactScaleX = 1.0;
  let targetContactOpacity = 0.0;

  let targetWatermarkOpacity = 0.0;
  let targetWatermarkY = 0.78;
  let activeWatermarkAlbum = null;

  function applyTheme(themeId) {
    const cfg = STUDIO_THEMES[themeId] || STUDIO_THEMES['warm-oak'];
    currentThemeIsLight = cfg.isLight;

    wallMat.map = wallTextures[cfg.tableStyle];
    wallMat.color.set(cfg.wallTint);
    wallMat.needsUpdate = true;

    tableMat.map = tableTextures[cfg.tableStyle];
    tableMat.bumpMap = tableTextures[cfg.tableStyle];
    tableMat.bumpScale = cfg.tableBumpScale;
    tableMat.color.set(cfg.tableTint);
    tableMat.roughness = cfg.tableRoughness;
    tableMat.needsUpdate = true;

    wallCreviceMat.opacity = cfg.isLight ? 0.62 : 0.92;

    baseShadowOpacity = cfg.shadowOpacity;
    targetShadowPlaneOpacity = targetContactOpacity > 0.05 ? 0.0 : cfg.shadowOpacity;
    shadowMat.opacity = targetShadowPlaneOpacity;

    if (activeWatermarkAlbum) {
      watermarkMat.map = getWatermarkTexture(activeWatermarkAlbum, currentThemeIsLight);
      watermarkMat.needsUpdate = true;
    }
  }

  // Kept as a no-op / subtle hook for API compatibility — no artificial digital glow orb
  function setMoodAccent() {}

  function setHeroContactShadow(x, z, widthScale, opacity) {
    targetContactX = x;
    targetContactZ = z;
    targetContactScaleX = widthScale;
    targetContactOpacity = opacity;
    targetShadowPlaneOpacity = opacity > 0.05 ? 0.0 : baseShadowOpacity;
  }

  function setWatermarkMonth(album, opacity = 0.07, yPos = 0.78, resetSlide = false) {
    if (!album || opacity <= 0.001) {
      targetWatermarkOpacity = 0.0;
      return;
    }
    const key = `${album.id}-${currentThemeIsLight ? 'L' : 'D'}`;
    if (key !== currentWatermarkKey) {
      currentWatermarkKey = key;
      activeWatermarkAlbum = album;
      watermarkMat.map = getWatermarkTexture(album, currentThemeIsLight);
      watermarkMat.needsUpdate = true;
      if (resetSlide) {
        watermarkMesh.position.y = yPos - 0.3;
        watermarkMat.opacity = Math.min(watermarkMat.opacity, 0.01);
      }
    }
    targetWatermarkOpacity = opacity;
    targetWatermarkY = yPos;
  }

  function update(dt) {
    const factor = 1 - Math.exp(-3.8 * dt);
    const fastFactor = 1 - Math.exp(-7.2 * dt);

    contactShadowMesh.position.x = THREE.MathUtils.lerp(
      contactShadowMesh.position.x,
      targetContactX,
      fastFactor
    );
    contactShadowMesh.position.z = THREE.MathUtils.lerp(
      contactShadowMesh.position.z,
      targetContactZ,
      fastFactor
    );
    contactShadowMesh.scale.x = THREE.MathUtils.lerp(
      contactShadowMesh.scale.x,
      targetContactScaleX,
      fastFactor
    );
    const themeShadowBoost = currentThemeIsLight ? 0.56 : 0.9;
    contactMat.opacity = THREE.MathUtils.lerp(
      contactMat.opacity,
      targetContactOpacity * themeShadowBoost,
      fastFactor
    );
    shadowMat.opacity = THREE.MathUtils.lerp(
      shadowMat.opacity,
      targetShadowPlaneOpacity,
      fastFactor
    );

    watermarkMesh.position.y = THREE.MathUtils.lerp(
      watermarkMesh.position.y,
      targetWatermarkY,
      factor
    );
    watermarkMat.opacity = THREE.MathUtils.lerp(
      watermarkMat.opacity,
      targetWatermarkOpacity,
      factor
    );
  }

  return {
    stageGroup,
    applyTheme,
    setMoodAccent,
    setHeroContactShadow,
    setWatermarkMonth,
    update,
  };
}
