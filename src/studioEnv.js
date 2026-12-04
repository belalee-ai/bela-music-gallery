import * as THREE from 'three';

export const STUDIO_THEMES = {
  'warm-oak': {
    id: 'warm-oak',
    label: '暖光唱片桌',
    isLight: true,
    bgColor: '#d9ccb8',
    fogColor: '#d8cbb7',
    keyLightColor: '#fff4e0',
    keyLightIntensity: 1.95,
    sunSpotColor: '#ffefd4',
    sunSpotIntensity: 26,
    rimLightColor: '#e4ecf7',
    rimLightIntensity: 1.0,
    fillLightColor: '#f7e4ca',
    fillLightIntensity: 0.82,
    ambientColor: '#d9cfc0',
    ambientIntensity: 0.78,
    exposure: 1.02,
    bloomStrength: 0.16,
    bloomThreshold: 0.93,
    tableStyle: 'oak',
    wallTint: '#ffffff',
    tableTint: '#f5efe6',
    tableRoughness: 0.76,
    tableClearcoat: 0.16,
    tableClearcoatRoughness: 0.42,
    tableBumpScale: 0.009,
    plinthColor: '#d8c9b3',
    grooveColor: '#6d573e',
    puckMetalColor: '#c9b48c',
    pierColor: '#e4d8c6',
    dustColor: '#fff6e3',
    dustOpacity: 0.34,
    shadowOpacity: 0.22,
  },
  'gallery-mist': {
    id: 'gallery-mist',
    label: '银灰展厅',
    isLight: true,
    bgColor: '#c9cfd6',
    fogColor: '#c9cfd6',
    keyLightColor: '#fcfdff',
    keyLightIntensity: 2.0,
    sunSpotColor: '#f5f9ff',
    sunSpotIntensity: 24,
    rimLightColor: '#d6e3f5',
    rimLightIntensity: 1.25,
    fillLightColor: '#edf1f7',
    fillLightIntensity: 0.85,
    ambientColor: '#cfd5dd',
    ambientIntensity: 0.8,
    exposure: 1.02,
    bloomStrength: 0.16,
    bloomThreshold: 0.94,
    tableStyle: 'stone',
    wallTint: '#ffffff',
    tableTint: '#eef0f2',
    tableRoughness: 0.8,
    tableClearcoat: 0.12,
    tableClearcoatRoughness: 0.48,
    tableBumpScale: 0.011,
    plinthColor: '#bcc3cb',
    grooveColor: '#484f59',
    puckMetalColor: '#cfd6df',
    pierColor: '#d3d8df',
    dustColor: '#f2f6ff',
    dustOpacity: 0.26,
    shadowOpacity: 0.22,
  },
  'midnight-bar': {
    id: 'midnight-bar',
    label: '深夜黑胶房',
    isLight: false,
    bgColor: '#11100f',
    fogColor: '#11100f',
    keyLightColor: '#ffe7c4',
    keyLightIntensity: 1.75,
    sunSpotColor: '#ffd49b',
    sunSpotIntensity: 32,
    rimLightColor: '#9eb8df',
    rimLightIntensity: 1.3,
    fillLightColor: '#e3a66f',
    fillLightIntensity: 0.72,
    ambientColor: '#443d37',
    ambientIntensity: 0.5,
    exposure: 1.08,
    bloomStrength: 0.28,
    bloomThreshold: 0.86,
    tableStyle: 'walnut',
    wallTint: '#ffffff',
    tableTint: '#d6cec6',
    tableRoughness: 0.58,
    tableClearcoat: 0.42,
    tableClearcoatRoughness: 0.28,
    tableBumpScale: 0.012,
    plinthColor: '#3b2f26',
    grooveColor: '#8d6c45',
    puckMetalColor: '#a8875a',
    pierColor: '#221f1d',
    dustColor: '#ffd8a8',
    dustOpacity: 0.3,
    shadowOpacity: 0.44,
  },
};

export const TABLE_Y = -0.92;
export const PLINTH_H = 0.06;
export const PLINTH_TOP_Y = TABLE_Y + PLINTH_H; // slim display rail, only raised for the Shelf layout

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

function createSoftCircleTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

/**
 * Generates an environment map tailored to each physical listening room
 * so clear polycarbonate bevels & brushed metal catch authentic window light & negative fill.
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
    addSoftbox('#fffaf0', 3.4, 11, 3.2, [2.5, 8.0, 4.5]);
    addSoftbox('#fff3e0', 2.6, 3.4, 10, [-8.5, 2.0, 4.2]);
    addSoftbox('#f0f5ff', 2.4, 3.4, 10, [8.5, 2.0, 4.2]);
    addSoftbox('#ffffff', 2.4, 10, 3.0, [0, 5.5, -7.5]);

    addSoftbox('#191715', 1.0, 1.9, 11, [-5.2, 0.5, 6.0]);
    addSoftbox('#191715', 1.0, 1.9, 11, [5.4, 0.5, 6.0]);
    addSoftbox('#24201c', 1.0, 14, 2.2, [0, -6.5, 3.5]);
  } else {
    addSoftbox('#ffe5c4', 3.6, 9.5, 2.4, [0, 7.5, 4.5]);
    addSoftbox('#a8c4ef', 2.5, 2.2, 9.0, [-8.5, 1.5, 4.0]);
    addSoftbox('#ffc68f', 2.8, 2.4, 8.5, [8.8, 2.0, 4.5]);
    addSoftbox('#c9d6e8', 2.2, 8.5, 2.5, [0, 5.5, -7.5]);
    addSoftbox('#362c24', 1.0, 12.0, 4.0, [0, -7.5, 3.0]);
  }

  const rt = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  return rt.texture;
}

/**
 * Builds a chamfered rectangular 3D architectural console plinth using ExtrudeGeometry
 * so front & top edges catch realistic directional grazing highlights.
 */
function createChamferedPlinthGeometry(width, height, depth) {
  const bevel = 0.018;
  const w = width - bevel * 2;
  const h = height - bevel * 2;
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, -h / 2);
  shape.lineTo(w / 2, -h / 2);
  shape.lineTo(w / 2, h / 2);
  shape.lineTo(-w / 2, h / 2);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
  });
  geom.center();
  return geom;
}

/**
 * Builds the Spatial 3D Listening Room Stage:
 * 1. Photographic plaster back wall + real 3D architectural reveal piers (multi-depth parallax)
 * 2. Physical oak/travertine/walnut tabletop with satin clearcoat & bump micro-grain
 * 3. Sculptural beveled 3D CD Display Console Plinth + machined brass/aluminum groove
 * 4. Dieter-Rams minimalist machined record stabilizer weight on back-left tabletop
 * 5. Dynamic 3D angled window sunbeam SpotLight + floating 3D sunbeam dust motes
 */
export function createListeningStage(scene, options = {}) {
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

  // =========================================================
  // 1. ARCHITECTURAL BACK WALL + 3D SIDE REVEAL PIERS
  // =========================================================
  const wallMat = new THREE.MeshBasicMaterial({
    map: wallTextures.oak,
    color: new THREE.Color('#ffffff'),
    fog: false,
  });
  // Smaller plane = ~1.9x more texture pixels per screen pixel (the side piers hide the edges)
  const wallMesh = new THREE.Mesh(new THREE.PlaneGeometry(14.2, 8.0), wallMat);
  wallMesh.position.set(0, 1.2, -4.85);
  stageGroup.add(wallMesh);

  // Real 3D architectural recessed piers flanking the listening room for dramatic parallax depth
  const pierMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e4d8c6'),
    map: wallTextures.oak,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.25,
  });
  const pierGeom = new THREE.BoxGeometry(2.4, 11.0, 1.65);

  const rightPier = new THREE.Mesh(pierGeom, pierMat);
  rightPier.position.set(6.35, 2.2, -3.95);
  rightPier.castShadow = true;
  rightPier.receiveShadow = true;
  stageGroup.add(rightPier);

  const leftPier = new THREE.Mesh(pierGeom, pierMat);
  leftPier.position.set(-6.65, 2.2, -4.15);
  leftPier.castShadow = true;
  leftPier.receiveShadow = true;
  stageGroup.add(leftPier);

  // =========================================================
  // 2. PHYSICAL SATIN-MATTE PBR TABLETOP
  // =========================================================
  const tableMat = new THREE.MeshPhysicalMaterial({
    map: tableTextures.oak,
    bumpMap: tableTextures.oak,
    bumpScale: 0.009,
    color: new THREE.Color('#f5efe6'),
    roughness: 0.76,
    metalness: 0.02,
    clearcoat: 0.16,
    clearcoatRoughness: 0.42,
    envMapIntensity: 0.55,
    fog: false,
  });
  const tableDepth = 13.4;
  const tableMesh = new THREE.Mesh(new THREE.PlaneGeometry(28, tableDepth), tableMat);
  tableMesh.rotation.x = -Math.PI / 2;
  tableMesh.position.set(0, TABLE_Y, -4.85 + tableDepth * 0.5);
  tableMesh.receiveShadow = true;
  stageGroup.add(tableMesh);

  // Soft Architectural Wall-Meets-Table Crevice AO Shadow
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
    opacity: 0.65,
    depthWrite: false,
    fog: false,
  });
  const wallCreviceMesh = new THREE.Mesh(new THREE.PlaneGeometry(26, 1.35), wallCreviceMat);
  wallCreviceMesh.position.set(0, TABLE_Y + 0.25, -4.82);
  stageGroup.add(wallCreviceMesh);

  const tableCreviceMesh = new THREE.Mesh(new THREE.PlaneGeometry(26, 1.65), wallCreviceMat);
  tableCreviceMesh.rotation.x = -Math.PI / 2;
  tableCreviceMesh.position.set(0, TABLE_Y + 0.005, -4.35);
  stageGroup.add(tableCreviceMesh);

  // =========================================================
  // 3. SCULPTURAL BEVELED 3D CD DISPLAY CONSOLE PLINTH
  // =========================================================
  const plinthGroup = new THREE.Group();
  const PLINTH_SHOWN_Y = TABLE_Y + PLINTH_H * 0.5;
  const PLINTH_HIDDEN_Y = TABLE_Y - 0.14; // sunk below the opaque tabletop = invisible
  plinthGroup.position.set(0, PLINTH_HIDDEN_Y, 0.3);
  stageGroup.add(plinthGroup);

  const plinthMat = new THREE.MeshPhysicalMaterial({
    map: tableTextures.oak,
    bumpMap: tableTextures.oak,
    bumpScale: 0.008,
    color: new THREE.Color('#b89f81'),
    roughness: 0.62,
    metalness: 0.04,
    clearcoat: 0.24,
    clearcoatRoughness: 0.34,
    envMapIntensity: 0.75,
  });
  const plinthMesh = new THREE.Mesh(createChamferedPlinthGeometry(8.6, PLINTH_H, 1.1), plinthMat);
  plinthMesh.castShadow = true;
  plinthMesh.receiveShadow = true;
  plinthGroup.add(plinthMesh);

  // Machined metallic / dark-wood recessed CD display groove channel along top of plinth
  const grooveMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6d573e'),
    roughness: 0.32,
    metalness: 0.72,
    envMapIntensity: 1.4,
  });
  const mainGroove = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.006, 0.11), grooveMat);
  mainGroove.position.set(0, PLINTH_H * 0.5 + 0.001, 0.0);
  mainGroove.receiveShadow = true;
  plinthGroup.add(mainGroove);

  const trimStrip = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.004, 0.02), grooveMat);
  trimStrip.position.set(0, PLINTH_H * 0.5 + 0.002, -0.44);
  plinthGroup.add(trimStrip);

  // Soft grounded AO contact shadow directly beneath the plinth base
  const plinthAoMat = new THREE.MeshBasicMaterial({
    color: '#0e0b08',
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const plinthAo = new THREE.Mesh(new THREE.PlaneGeometry(8.9, 1.35), plinthAoMat);
  plinthAo.rotation.x = -Math.PI / 2;
  plinthAo.position.set(0, -PLINTH_H * 0.5 + 0.003, 0);
  plinthGroup.add(plinthAo);

  // =========================================================
  // 4. MINIMALIST MACHINED RECORD STABILIZER PUCK (SPATIAL ANCHOR)
  // =========================================================
  const puckGroup = new THREE.Group();
  const PUCK_HIDDEN_Y = TABLE_Y - 0.32;
  puckGroup.position.set(-3.3, TABLE_Y, -3.2);
  stageGroup.add(puckGroup);

  const puckMetalMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c9b48c'),
    roughness: 0.24,
    metalness: 0.88,
    envMapIntensity: 1.85,
  });
  const puckRubberMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1c1b1a'),
    roughness: 0.82,
    metalness: 0.06,
  });

  // Rubber anti-vibration base pad
  const puckBase = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.36, 0.036, 48), puckRubberMat);
  puckBase.position.y = 0.018;
  puckBase.castShadow = true;
  puckBase.receiveShadow = true;
  puckGroup.add(puckBase);

  // Machined metallic lower body
  const puckBody = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.345, 0.13, 48), puckMetalMat);
  puckBody.position.y = 0.095;
  puckBody.castShadow = true;
  puckBody.receiveShadow = true;
  puckGroup.add(puckBody);

  // Stepped knurled upper grip crown
  const puckCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.24, 0.075, 48), puckMetalMat);
  puckCrown.position.y = 0.195;
  puckCrown.castShadow = true;
  puckGroup.add(puckCrown);

  // Crisp top chamfer highlight ring (catches subtle Selective Bloom!)
  const puckRing = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.008, 12, 48), puckMetalMat);
  puckRing.rotation.x = Math.PI / 2;
  puckRing.position.y = 0.232;
  puckGroup.add(puckRing);

  // Soft circular contact AO under puck
  const softCircleTex = createSoftCircleTexture();
  const puckShadowMat = new THREE.MeshBasicMaterial({
    map: softCircleTex,
    color: '#0e0b08',
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const puckShadow = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.96), puckShadowMat);
  puckShadow.rotation.x = -Math.PI / 2;
  puckShadow.position.y = 0.004;
  puckGroup.add(puckShadow);

  // =========================================================
  // 5. DYNAMIC 3D ANGLED WINDOW SUNBEAM SPOTLIGHT + DUST MOTES
  // =========================================================
  const sunSpotLight = new THREE.SpotLight('#ffefd4', 26, 26, 0.58, 0.72, 1.35);
  sunSpotLight.position.set(5.4, 5.5, 4.4);
  sunSpotLight.target.position.set(-0.4, -0.45, -0.2);
  sunSpotLight.castShadow = !options.lowPower;
  sunSpotLight.shadow.mapSize.set(2048, 2048);
  sunSpotLight.shadow.bias = -0.0004;
  sunSpotLight.shadow.radius = 4;
  stageGroup.add(sunSpotLight);
  stageGroup.add(sunSpotLight.target);

  // 54 floating 3D sunbeam dust motes distributed from foreground (+2.4) to background (-2.8)
  const dustCount = 54;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustBase = [];
  let dustSeed = 7717;
  const randDust = () => {
    dustSeed = (dustSeed * 16807) % 2147483647;
    return (dustSeed - 1) / 2147483646;
  };
  for (let i = 0; i < dustCount; i++) {
    const x = (randDust() - 0.45) * 8.6;
    const y = -0.55 + randDust() * 3.0;
    const z = -2.6 + randDust() * 4.8;
    dustPositions[i * 3] = x;
    dustPositions[i * 3 + 1] = y;
    dustPositions[i * 3 + 2] = z;
    dustBase.push({
      x,
      y,
      z,
      speed: 0.22 + randDust() * 0.35,
      phase: randDust() * Math.PI * 2,
      ampX: 0.08 + randDust() * 0.14,
      ampY: 0.06 + randDust() * 0.12,
    });
  }
  const dustGeom = new THREE.BufferGeometry();
  dustGeom.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    map: softCircleTex,
    color: new THREE.Color('#fff6e3'),
    size: 0.048,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dustPoints = new THREE.Points(dustGeom, dustMat);
  stageGroup.add(dustPoints);

  // =========================================================
  // 6. SHADOW RECEIVER, HERO CONTACT SHADOW & WALL STENCIL
  // =========================================================
  const shadowMat = new THREE.ShadowMaterial({ opacity: 0.22 });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(28, tableDepth), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(0, TABLE_Y + 0.004, -4.85 + tableDepth * 0.5);
  shadowPlane.receiveShadow = true;
  stageGroup.add(shadowPlane);

  // Grounded Hero Contact Shadow resting cleanly atop the plinth/table
  const contactCanvas = document.createElement('canvas');
  contactCanvas.width = 512;
  contactCanvas.height = 256;
  const cCtx = contactCanvas.getContext('2d');
  cCtx.clearRect(0, 0, 512, 256);

  cCtx.save();
  cCtx.translate(256, 128);
  cCtx.scale(1.0, 0.44);
  const outerGrad = cCtx.createRadialGradient(0, 0, 12, 0, 0, 225);
  outerGrad.addColorStop(0, 'rgba(18, 14, 10, 0.58)');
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
  const contactShadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.25), contactMat);
  contactShadowMesh.rotation.x = -Math.PI / 2;
  contactShadowMesh.position.set(0, TABLE_Y + 0.006, 0.45);
  stageGroup.add(contactShadowMesh);

  // Restrained Architectural Wall Stencil Watermark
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
  watermarkMesh.position.set(0, 0.85, -4.76);
  stageGroup.add(watermarkMesh);

  scene.add(stageGroup);

  let currentThemeIsLight = true;
  let baseShadowOpacity = 0.22;
  let targetShadowPlaneOpacity = 0.22;

  let targetPlinthY = PLINTH_HIDDEN_Y;
  let targetPuckY = TABLE_Y;
  let targetContactX = 0;
  let targetContactZ = 0.45;
  let targetContactScaleX = 1.0;
  let targetContactOpacity = 0.0;

  let targetWatermarkOpacity = 0.0;
  let targetWatermarkY = 0.85;
  let activeWatermarkAlbum = null;

  function applyTheme(themeId) {
    const cfg = STUDIO_THEMES[themeId] || STUDIO_THEMES['warm-oak'];
    currentThemeIsLight = cfg.isLight;

    wallMat.map = wallTextures[cfg.tableStyle];
    wallMat.color.set(cfg.wallTint);
    wallMat.needsUpdate = true;

    pierMat.map = wallTextures[cfg.tableStyle];
    pierMat.color.set(cfg.pierColor);
    pierMat.needsUpdate = true;

    tableMat.map = tableTextures[cfg.tableStyle];
    tableMat.bumpMap = tableTextures[cfg.tableStyle];
    tableMat.bumpScale = cfg.tableBumpScale;
    tableMat.color.set(cfg.tableTint);
    tableMat.roughness = cfg.tableRoughness;
    tableMat.clearcoat = cfg.tableClearcoat;
    tableMat.clearcoatRoughness = cfg.tableClearcoatRoughness;
    tableMat.needsUpdate = true;

    plinthMat.map = tableTextures[cfg.tableStyle];
    plinthMat.bumpMap = tableTextures[cfg.tableStyle];
    plinthMat.color.set(cfg.plinthColor);
    plinthMat.clearcoat = cfg.tableClearcoat + 0.08;
    plinthMat.needsUpdate = true;

    grooveMat.color.set(cfg.grooveColor);
    puckMetalMat.color.set(cfg.puckMetalColor);

    sunSpotLight.color.set(cfg.sunSpotColor);
    sunSpotLight.intensity = cfg.sunSpotIntensity;

    dustMat.color.set(cfg.dustColor);
    dustMat.opacity = cfg.dustOpacity;

    wallCreviceMat.opacity = cfg.isLight ? 0.62 : 0.92;
    plinthAoMat.opacity = cfg.isLight ? 0.22 : 0.48;

    baseShadowOpacity = cfg.shadowOpacity;
    targetShadowPlaneOpacity = targetContactOpacity > 0.05 ? 0.0 : cfg.shadowOpacity;
    shadowMat.opacity = targetShadowPlaneOpacity;

    if (activeWatermarkAlbum) {
      watermarkMat.map = getWatermarkTexture(activeWatermarkAlbum, currentThemeIsLight);
      watermarkMat.needsUpdate = true;
    }
  }

  function setMoodAccent() {}

  function setPlinthOffsetZ() {}

  function setPlinthVisible(visible) {
    targetPlinthY = visible ? PLINTH_SHOWN_Y : PLINTH_HIDDEN_Y;
  }

  function setPropsVisible(visible) {
    targetPuckY = visible ? TABLE_Y : PUCK_HIDDEN_Y;
  }

  function setHeroContactShadow(x, z, widthScale, opacity) {
    targetContactX = x;
    targetContactZ = z;
    targetContactScaleX = widthScale;
    targetContactOpacity = opacity;
    targetShadowPlaneOpacity = opacity > 0.05 ? 0.0 : baseShadowOpacity;
  }

  function setWatermarkMonth(album, opacity = 0.065, yPos = 0.85, resetSlide = false) {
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

  function update(dt, elapsed = 0) {
    const factor = 1 - Math.exp(-3.8 * dt);
    const fastFactor = 1 - Math.exp(-7.2 * dt);

    plinthGroup.position.y = THREE.MathUtils.lerp(plinthGroup.position.y, targetPlinthY, fastFactor);
    puckGroup.position.y = THREE.MathUtils.lerp(puckGroup.position.y, targetPuckY, fastFactor);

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

    // Gentle atmospheric sunbeam dust drift
    const posAttr = dustGeom.attributes.position;
    for (let i = 0; i < dustCount; i++) {
      const b = dustBase[i];
      posAttr.setXYZ(
        i,
        b.x + Math.sin(elapsed * b.speed + b.phase) * b.ampX,
        b.y + Math.cos(elapsed * b.speed * 0.8 + b.phase) * b.ampY,
        b.z + Math.sin(elapsed * b.speed * 0.6 + b.phase * 1.4) * 0.08
      );
    }
    posAttr.needsUpdate = true;
  }

  return {
    stageGroup,
    applyTheme,
    setMoodAccent,
    setPlinthOffsetZ,
    setPlinthVisible,
    setPropsVisible,
    setHeroContactShadow,
    setWatermarkMonth,
    update,
  };
}
