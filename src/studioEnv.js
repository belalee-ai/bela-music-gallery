import * as THREE from 'three';

export const STUDIO_THEMES = {
  'warm-oak': {
    id: 'warm-oak',
    label: '暖光唱片桌',
    isLight: true,
    bgColor: '#e9e2d6',
    fogColor: '#e6ded0',
    wallGlowAlpha: 0.24,
    keyLightColor: '#fff7eb',
    keyLightIntensity: 2.35,
    rimLightColor: '#d9e6ff',
    rimLightIntensity: 1.25,
    fillLightColor: '#ffe7cc',
    fillLightIntensity: 1.1,
    ambientColor: '#d6cfc4',
    ambientIntensity: 0.95,
    exposure: 1.06,
    tableStyle: 'oak',
    shadowOpacity: 0.16,
  },
  'gallery-mist': {
    id: 'gallery-mist',
    label: '银灰展厅',
    isLight: true,
    bgColor: '#dfe4eb',
    fogColor: '#dbe0e8',
    wallGlowAlpha: 0.22,
    keyLightColor: '#ffffff',
    keyLightIntensity: 2.4,
    rimLightColor: '#c8dcff',
    rimLightIntensity: 1.5,
    fillLightColor: '#eef3ff',
    fillLightIntensity: 1.05,
    ambientColor: '#cfd6e2',
    ambientIntensity: 0.92,
    exposure: 1.05,
    tableStyle: 'stone',
    shadowOpacity: 0.15,
  },
  'midnight-bar': {
    id: 'midnight-bar',
    label: '深夜黑胶房',
    isLight: false,
    bgColor: '#13161e',
    fogColor: '#11141c',
    wallGlowAlpha: 0.34,
    keyLightColor: '#fff2de',
    keyLightIntensity: 2.15,
    rimLightColor: '#8eb4ff',
    rimLightIntensity: 1.55,
    fillLightColor: '#ffb97a',
    fillLightIntensity: 0.9,
    ambientColor: '#4c566e',
    ambientIntensity: 0.62,
    exposure: 1.14,
    tableStyle: 'walnut',
    shadowOpacity: 0.42,
  },
};

function seededRand(seed) {
  let s = seed % 2147483647;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Generates procedural tactile tabletop surface textures (Warm Oak / Matte Stone / Smoked Walnut)
 */
function createTableSurfaceTexture(style) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = seededRand(style === 'oak' ? 1042 : style === 'stone' ? 2088 : 3099);

  if (style === 'oak') {
    // Warm sunlit Japanese natural oak tabletop
    const grad = ctx.createLinearGradient(0, 0, size, 0);
    grad.addColorStop(0, '#d8c5aa');
    grad.addColorStop(0.5, '#dfcfb7');
    grad.addColorStop(1, '#d3be9f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle organic wood grain fibers
    for (let i = 0; i < 420; i++) {
      const y = rand() * size;
      const h = 1 + rand() * 3.2;
      ctx.fillStyle =
        rand() > 0.45
          ? `rgba(148, 114, 76, ${0.03 + rand() * 0.065})`
          : `rgba(255, 246, 232, ${0.03 + rand() * 0.05})`;
      ctx.fillRect(0, y, size, h);
    }

    // Subtle plank seams
    ctx.fillStyle = 'rgba(120, 90, 58, 0.09)';
    ctx.fillRect(0, size * 0.33, size, 2);
    ctx.fillRect(0, size * 0.67, size, 2);
  } else if (style === 'stone') {
    // Matte architectural gallery terrazzo / brushed concrete
    ctx.fillStyle = '#d4dae3';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 6500; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 0.6 + rand() * 2.2;
      const v = rand() > 0.5 ? 245 : 165;
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 6},${0.035 + rand() * 0.05})`;
      ctx.fillRect(x, y, r, r);
    }
  } else {
    // Deep smoked walnut listening-bar counter
    ctx.fillStyle = '#1b1817';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 380; i++) {
      const y = rand() * size;
      const h = 1 + rand() * 3.5;
      ctx.fillStyle =
        rand() > 0.5
          ? `rgba(88, 62, 44, ${0.06 + rand() * 0.09})`
          : `rgba(8, 7, 7, ${0.08 + rand() * 0.12})`;
      ctx.fillRect(0, y, size, h);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates an environment map tailored to either a bright sunlit/gallery studio
 * or a warm midnight listening bar so clear plastic bevels always gleam naturally.
 */
export function createStudioEnvironment(renderer, themeId = 'warm-oak') {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const isLight = STUDIO_THEMES[themeId]?.isLight ?? true;
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(
    themeId === 'warm-oak' ? '#bfb5a6' : themeId === 'gallery-mist' ? '#b8c0cc' : '#080b12'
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
    // Bright natural window softboxes + dark architectural negative-fill strips
    // (Negative fill is a real studio photography trick that gives clear acrylic dark crisp edges!)
    addSoftbox('#ffffff', 3.4, 12, 3.2, [0, 8.0, 4.5]);
    addSoftbox('#fff6e8', 2.8, 3.2, 10, [-8.5, 2.0, 4.2]);
    addSoftbox('#eef5ff', 2.5, 3.2, 10, [8.5, 2.0, 4.2]);
    addSoftbox('#ffffff', 2.6, 10, 3.0, [0, 5.5, -7.5]);

    // Dark contrast bands to carve out sharp plastic edges & bevels on bright backgrounds
    addSoftbox('#141820', 1.0, 1.8, 11, [-5.2, 0.5, 6.0]);
    addSoftbox('#141820', 1.0, 1.8, 11, [5.4, 0.5, 6.0]);
    addSoftbox('#221f1c', 1.0, 14, 2.0, [0, -6.5, 3.5]);
  } else {
    // Midnight listening lounge: warm amber overhead lamp + cool indigo rim lights
    addSoftbox('#ffecd2', 3.6, 10, 2.4, [0, 7.5, 4.5]);
    addSoftbox('#b4d0ff', 3.0, 2.4, 9.5, [-8.5, 1.5, 4.0]);
    addSoftbox('#ffcf9e', 2.8, 2.4, 8.5, [8.8, 2.0, 4.5]);
    addSoftbox('#c4d8ff', 2.8, 9.0, 2.5, [0, 5.5, -7.5]);
    addSoftbox('#443830', 1.1, 12.0, 4.0, [0, -7.5, 3.0]);
  }

  const rt = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  return rt.texture;
}

/**
 * Builds the physical 3D Listening Tabletop Stage + Soft Ambient Aura Backdrop
 */
export function createListeningStage(scene) {
  const stageGroup = new THREE.Group();
  stageGroup.name = 'listening-stage';

  const textures = {
    oak: createTableSurfaceTexture('oak'),
    stone: createTableSurfaceTexture('stone'),
    walnut: createTableSurfaceTexture('walnut'),
  };

  // 1. Tactile Matte Tabletop Surface beneath the CDs
  const tableMat = new THREE.MeshStandardMaterial({
    map: textures.oak,
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.55,
  });
  const tableMesh = new THREE.Mesh(new THREE.PlaneGeometry(34, 26), tableMat);
  tableMesh.rotation.x = -Math.PI / 2;
  tableMesh.position.set(0, -1.04, -1.2);
  tableMesh.receiveShadow = true;
  stageGroup.add(tableMesh);

  // Subtle decorative horizontal tabletop lip / edge shadow line in distance
  const grooveMat = new THREE.MeshBasicMaterial({
    color: '#000000',
    transparent: true,
    opacity: 0.06,
  });
  const backEdgeLine = new THREE.Mesh(new THREE.PlaneGeometry(34, 0.04), grooveMat);
  backEdgeLine.rotation.x = -Math.PI / 2;
  backEdgeLine.position.set(0, -1.035, -4.6);
  stageGroup.add(backEdgeLine);

  // 2. Soft Dynamic Album-Tinted Studio Glow behind the CDs
  // Uses a smooth radial canvas texture so there are zero harsh polygon edges
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 512;
  glowCanvas.height = 512;
  const gCtx = glowCanvas.getContext('2d');
  const rad = gCtx.createRadialGradient(256, 256, 10, 256, 256, 250);
  rad.addColorStop(0, 'rgba(255,255,255,0.88)');
  rad.addColorStop(0.45, 'rgba(255,255,255,0.34)');
  rad.addColorStop(1, 'rgba(255,255,255,0.0)');
  gCtx.fillStyle = rad;
  gCtx.fillRect(0, 0, 512, 512);

  const glowTex = new THREE.CanvasTexture(glowCanvas);
  const auraMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: new THREE.Color('#e8c49a'),
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const auraMesh = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 8.5), auraMat);
  auraMesh.position.set(0, 0.45, -4.2);
  stageGroup.add(auraMesh);

  // 3. Soft Shadow Plane overlay so shadows remain clean & artistic on every theme
  const shadowMat = new THREE.ShadowMaterial({ opacity: 0.16 });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(34, 26), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(0, -1.032, -1.2);
  shadowPlane.receiveShadow = true;
  stageGroup.add(shadowPlane);

  // 4. Grounded Hero Contact Shadow (dual-layer crisp AO core + soft tabletop penumbra)
  const contactCanvas = document.createElement('canvas');
  contactCanvas.width = 512;
  contactCanvas.height = 256;
  const cCtx = contactCanvas.getContext('2d');
  cCtx.clearRect(0, 0, 512, 256);

  // Wide soft ambient penumbra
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

  // Tight inner contact core directly under case bottom rim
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

  // 5. Giant Spatial Editorial Month Watermark projected gently on the gallery back wall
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

    const ink = isLight ? '32, 26, 20' : '242, 245, 255';

    // Oversized ultra-light architectural month numeral
    ctx.fillStyle = `rgba(${ink}, 1.0)`;
    ctx.font = '200 660px "Helvetica Neue", "Inter", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(album.monthNum || '01', w * 0.5, h * 0.47);

    // Whisper-wide editorial subtitle underneath
    ctx.fillStyle = `rgba(${ink}, 0.72)`;
    ctx.font = '500 54px "SF Mono", Menlo, monospace';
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
  });
  const watermarkMesh = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 4.6), watermarkMat);
  watermarkMesh.position.set(0, 0.72, -3.65);
  stageGroup.add(watermarkMesh);

  scene.add(stageGroup);

  const targetAuraColor = new THREE.Color('#e8c49a');
  let targetAuraOpacity = 0.24;
  let currentThemeIsLight = true;

  let baseShadowOpacity = 0.16;
  let targetShadowPlaneOpacity = 0.16;
  let targetContactX = 0;
  let targetContactZ = 0.45;
  let targetContactScaleX = 1.0;
  let targetContactOpacity = 0.0;

  let targetWatermarkOpacity = 0.0;
  let targetWatermarkY = 0.72;
  let activeWatermarkAlbum = null;

  function applyTheme(themeId) {
    const cfg = STUDIO_THEMES[themeId] || STUDIO_THEMES['warm-oak'];
    currentThemeIsLight = cfg.isLight;
    tableMat.map = textures[cfg.tableStyle];
    tableMat.roughness = cfg.tableStyle === 'walnut' ? 0.62 : 0.8;
    tableMat.needsUpdate = true;

    baseShadowOpacity = cfg.shadowOpacity;
    targetShadowPlaneOpacity = cfg.shadowOpacity;
    shadowMat.opacity = cfg.shadowOpacity;
    targetAuraOpacity = cfg.wallGlowAlpha;
    grooveMat.opacity = cfg.isLight ? 0.055 : 0.25;

    if (activeWatermarkAlbum) {
      watermarkMat.map = getWatermarkTexture(activeWatermarkAlbum, currentThemeIsLight);
      watermarkMat.needsUpdate = true;
    }
  }

  function setMoodAccent(hexColor, boost = 1.0) {
    targetAuraColor.set(hexColor);
    auraMat.userData.boost = boost;
  }

  function setHeroContactShadow(x, z, widthScale, opacity) {
    targetContactX = x;
    targetContactZ = z;
    targetContactScaleX = widthScale;
    targetContactOpacity = opacity;
    // Smoothly fade out harsh directional shadow strip when hero contact shadow grounds the close-up CD
    targetShadowPlaneOpacity = opacity > 0.05 ? 0.0 : baseShadowOpacity;
  }

  function setWatermarkMonth(album, opacity = 0.09, yPos = 0.72, resetSlide = false) {
    if (!album) {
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
        watermarkMesh.position.y = yPos - 0.34;
        watermarkMat.opacity = Math.min(watermarkMat.opacity, 0.01);
      }
    }
    targetWatermarkOpacity = opacity;
    targetWatermarkY = yPos;
  }

  function update(dt) {
    const factor = 1 - Math.exp(-3.8 * dt);
    const fastFactor = 1 - Math.exp(-7.2 * dt);

    auraMat.color.lerp(targetAuraColor, factor);
    const boost = auraMat.userData.boost || 1.0;
    auraMat.opacity = THREE.MathUtils.lerp(
      auraMat.opacity,
      Math.min(0.58, targetAuraOpacity * boost),
      factor
    );

    // Smooth hero contact shadow grounding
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
    const themeShadowBoost = currentThemeIsLight ? 0.58 : 0.92;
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

    // Smooth giant editorial month watermark on back gallery wall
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
