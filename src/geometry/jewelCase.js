import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import {
  HUB_RADIUS,
  createDiscLabelTexture,
  createDiscTextureFromImage,
  createSpineTexture,
  createBookletCardTexture,
} from '../materials/cdTextures.js';
import { createPaperSeal } from './paperSeal.js';
import { createCdIridescentMaterial } from '../materials/iridescentShader.js';
import { createLyricPaper, createLyricWheel } from '../materials/lyricBooklet.js';

export const CASE_W = 1.42;
export const CASE_H = 1.25;
export const CASE_D = 0.104;
export const SPINE_W = 0.125;
export const DISC_X = SPINE_W * 0.5; // +0.0625
export const DISC_R = 0.582;
export const HOLE_R = 0.075;

/**
 * Loads the Blender-authored precision jewel case (blender/build_jewel_case.py).
 * Returns { Base_pane, Base_rim, Tray, Hub, Spine_cover, Lid_pane, Lid_rim } geometries,
 * already authored in the same three.js units/frames as the procedural fallback.
 * Resolves to null on failure so the procedural case is used instead.
 */
export async function loadJewelCaseModel(url, dracoPath = 'draco/') {
  try {
    const draco = new DRACOLoader().setDecoderPath(dracoPath).setDecoderConfig({ type: 'wasm' });
    const gltf = await new GLTFLoader().setDRACOLoader(draco).loadAsync(url);
    draco.dispose();
    const geoms = {};
    gltf.scene.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.updateWorldMatrix(true, false);
      const g = obj.geometry.clone();
      g.applyMatrix4(obj.matrixWorld);
      const key = (obj.name || '').replace(/\.\d+$/, '');
      geoms[key] = g;
    });
    const required = ['Base_pane', 'Base_rim', 'Tray', 'Hub', 'Spine_cover', 'Lid_pane', 'Lid_rim'];
    const missing = required.filter((k) => !geoms[k]);
    if (missing.length) {
      console.warn('[jewelCase] model missing parts, using procedural case:', missing);
      return null;
    }
    return geoms;
  } catch (err) {
    console.warn('[jewelCase] failed to load precision model, using procedural case', err);
    return null;
  }
}

/**
 * Helper to create a RingGeometry with planar square UVs (0..1)
 * so standard square album artwork maps onto the disc with zero distortion
 */
function createPlanarRingGeometry(innerR, outerR, segments = 96) {
  const geom = new THREE.RingGeometry(innerR, outerR, segments, 1);
  const pos = geom.attributes.position;
  const uv = geom.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, x / (outerR * 2) + 0.5, y / (outerR * 2) + 0.5);
  }
  uv.needsUpdate = true;
  return geom;
}

/**
 * Creates a rounded rectangle THREE.Shape centered at (cx, cy)
 */
function createRoundedRectShape(w, h, r, cx = 0, cy = 0) {
  const shape = new THREE.Shape();
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  const x1 = cx + w / 2;
  const y1 = cy + h / 2;
  shape.moveTo(x0 + r, y0);
  shape.lineTo(x1 - r, y0);
  shape.quadraticCurveTo(x1, y0, x1, y0 + r);
  shape.lineTo(x1, y1 - r);
  shape.quadraticCurveTo(x1, y1, x1 - r, y1);
  shape.lineTo(x0 + r, y1);
  shape.quadraticCurveTo(x0, y1, x0, y1 - r);
  shape.lineTo(x0, y0 + r);
  shape.quadraticCurveTo(x0, y0, x0 + r, y0);
  return shape;
}

/**
 * Builds the iconic CD Jewel Case inner tray plate with circular disc well
 * and the 4 classic semicircular corner notches
 */
function createInnerTrayGeometry() {
  const trayW = CASE_W - SPINE_W - 0.024;
  const trayH = CASE_H - 0.032;
  const shape = createRoundedRectShape(trayW, trayH, 0.014, 0, 0);

  // Main circular disc cutout (slightly larger than the disc)
  const wellHole = new THREE.Path();
  wellHole.absarc(0, 0, DISC_R + 0.016, 0, Math.PI * 2, true);
  shape.holes.push(wellHole);

  // 4 classic semicircular finger / corner relief cutouts near the 4 tray corners
  const cornerPositions = [
    [-trayW * 0.5 + 0.095, trayH * 0.5 - 0.095],
    [trayW * 0.5 - 0.095, trayH * 0.5 - 0.095],
    [-trayW * 0.5 + 0.095, -trayH * 0.5 + 0.095],
    [trayW * 0.5 - 0.095, -trayH * 0.5 + 0.095],
  ];
  cornerPositions.forEach(([cx, cy]) => {
    const hole = new THREE.Path();
    hole.absarc(cx, cy, 0.058, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  });

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 48,
  });
  geom.translate(0, 0, -0.018);
  return geom;
}

/**
 * Builds a hollow beveled frame rim (perimeter wall) around a rectangle
 */
function createPerimeterFrameGeometry(outerW, outerH, wallThickness, depth, cornerR = 0.018) {
  const shape = createRoundedRectShape(outerW, outerH, cornerR, 0, 0);
  const innerHole = createRoundedRectShape(
    outerW - wallThickness * 2,
    outerH - wallThickness * 2,
    Math.max(0.004, cornerR - wallThickness * 0.5),
    0,
    0
  );
  shape.holes.push(innerHole);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 3,
    curveSegments: 16,
  });
  return geom;
}

// A polished panel has a clear centre, a dark internal reflection and a bright
// outer lip. Measure both lines in model space so they stay on the moving lid.
function finishPane(material, centerX, halfWidth) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec2 vPanel;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vPanel = position.xy - vec2(${centerX.toFixed(4)}, 0.0);`
    );
    shader.fragmentShader = 'varying vec2 vPanel;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `{
        vec2 inset = vec2(${halfWidth.toFixed(4)}, 0.625) - abs(vPanel);
        float d = min(inset.x, inset.y);
        float aa = max(fwidth(d) * 0.6, 0.0006);
        float lip = 1.0 - smoothstep(0.003 - aa, 0.003 + aa, d);
        float seam = 1.0 - smoothstep(0.003 - aa, 0.003 + aa, abs(d - 0.012));
        vec3 viewDir = normalize(vViewPosition);
        vec3 ray = inverseTransformDirection(reflect(-viewDir, normal), viewMatrix);
        float grazing = pow(1.0 - saturate(dot(normal, viewDir)), 3.0);
        // A long diffusion strip reflected in the lid, broken by a narrow flag.
        float strip = dot(ray, normalize(vec3(1.0, 0.48, 0.0)));
        float windowLight = smoothstep(-0.46, -0.39, strip) * (1.0 - smoothstep(-0.36, -0.32, strip));
        windowLight += 0.38 * (1.0 - smoothstep(0.004, 0.015, abs(strip + 0.30)));
        outgoingLight += vec3(0.33, 0.36, 0.40) * windowLight;
        float light = smoothstep(-0.8, 0.6, ray.x + ray.y + vPanel.y * 0.6);
        outgoingLight = mix(outgoingLight, vec3(0.018, 0.024, 0.03), seam);
        outgoingLight += lip * (0.55 + light * 1.8);
        diffuseColor.a = saturate(diffuseColor.a + grazing * 0.66 + lip * 0.66 + seam * 0.56);
      }
      #include <opaque_fragment>`
    );
  };
  material.customProgramCacheKey = () => `panel-${centerX}-${halfWidth}`;
}

function finishMoulding(material, edgeAlpha) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `{
        float fres = pow(1.0 - saturate(abs(dot(normal, normalize(vViewPosition)))), 1.7);
        diffuseColor.a = mix(diffuseColor.a, ${edgeAlpha.toFixed(2)}, fres);
        // Leave specular reflections bright while darkening the internal walls.
        outgoingLight -= reflectedLight.indirectDiffuse * (0.7 * fres);
      }
      #include <opaque_fragment>`
    );
  };
  material.customProgramCacheKey = () => `moulding-${edgeAlpha}`;
}

// The silver mastering band reflects the room independently of the printed ink.
// Use view-space radial directions so the highlights don't spin with the artwork.
function finishDiscPrint(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 vRadial;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vRadial = normalMatrix * vec3(position.xy, 0.0);`
    );
    shader.fragmentShader = 'varying vec3 vRadial;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `{
        float radius = length(vMapUv - 0.5);
        float aa = max(fwidth(radius), 0.0005);
        float band = 1.0 - smoothstep(${HUB_RADIUS} - aa, ${HUB_RADIUS} + aa, radius);
        float edge = smoothstep(0.494 - aa, 0.494 + aa, radius);
        vec3 V = normalize(vViewPosition);
        vec3 stripe = normalize(vec3(0.65, 0.82, -0.92) + reflect(-V, normal));
        float lobe = abs(dot(normalize(vRadial), stripe));
        float glint = pow(lobe, 12.0);
        vec3 silver = vec3(0.085, 0.095, 0.115) + lobe * 0.45 + glint * 2.4;
        float etch = 1.0 - smoothstep(0.001, 0.001 + aa, abs(radius - ${HUB_RADIUS - 0.004}));
        outgoingLight = mix(outgoingLight, silver * (1.0 - etch * 0.72), max(band, edge));
      }
      #include <opaque_fragment>`
    );
  };
}

/**
 * Shared reusable geometries & polycarbonate materials across all CD cases
 */
export function createSharedCaseResources(polyMaps, caseModel = null) {
  const makeClearPane = (opacity) => new THREE.MeshPhysicalMaterial({
    color: '#090b0d',
    roughness: 0.89, // Multiplied by the scratch map (0.055 on clean areas).
    roughnessMap: polyMaps.roughnessMap,
    bumpMap: polyMaps.bumpMap,
    bumpScale: 0.0028,
    ior: 1.54,
    transparent: true,
    opacity,
    depthWrite: false,
    side: caseModel ? THREE.FrontSide : THREE.DoubleSide,
  });
  const plasticPaneMat = makeClearPane(0.105);
  const heroPlasticPaneMat = makeClearPane(0.13);
  const backPaneMat = makeClearPane(0.085);

  const plasticRimMat = new THREE.MeshPhysicalMaterial({
    color: '#434c54',
    roughness: 0.085,
    ior: 1.54,
    clearcoat: 0.65,
    clearcoatRoughness: 0.065,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const heroPlasticRimMat = plasticRimMat.clone();
  heroPlasticRimMat.opacity = 0.52;
  const spineCoverMat = plasticRimMat.clone();
  spineCoverMat.opacity = 0.16;
  const trayMat = plasticRimMat.clone();
  trayMat.roughness = 0.18;
  trayMat.opacity = 0.17;
  const hubMat = plasticRimMat.clone();
  hubMat.transparent = false;
  hubMat.opacity = 1;
  hubMat.depthWrite = true;

  // Disc edge metallic silver
  const discEdgeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#cfd6e0'),
    metalness: 0.92,
    roughness: 0.16,
    envMapIntensity: 1.8,
  });

  // Clear polycarbonate inner disc hub ring
  const discInnerRingMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#4d575f'),
    metalness: 0.1,
    roughness: 0.08,
    clearcoat: 1.0,
    envMapIntensity: 2.2,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Shared geometries
  const baseBackPaneGeom = new THREE.PlaneGeometry(CASE_W - 0.02, CASE_H - 0.02);
  const baseOuterRimGeom = createPerimeterFrameGeometry(CASE_W, CASE_H, 0.022, 0.068, 0.018);
  const innerTrayGeom = createInnerTrayGeometry();

  // Lid geometry (hinged along left spine edge at x = 0 in lid local space)
  const lidW = CASE_W - SPINE_W + 0.012;
  const lidH = CASE_H;
  const lidRimGeom = createPerimeterFrameGeometry(lidW, lidH, 0.022, 0.022, 0.016);
  const lidFaceGeom = new THREE.PlaneGeometry(lidW - 0.03, lidH - 0.03);
  const bookletCardGeom = new THREE.PlaneGeometry(lidW - 0.11, lidH - 0.11);

  // Subtle top/bottom lid lip tabs (booklet clips)
  const clipTabGeom = new THREE.BoxGeometry(0.11, 0.022, 0.012);

  // Hinge knuckle pin
  const hingePinGeom = new THREE.CylinderGeometry(0.012, 0.012, 0.06, 12);

  // Molded vertical spine ridges (classic jewel case grip texture)
  const spineRibGeom = new THREE.BoxGeometry(0.004, CASE_H - 0.08, 0.004);

  // Disc geometries
  const printStart = DISC_R * 2 * (HUB_RADIUS - 0.009);
  const discFrontGeom = createPlanarRingGeometry(printStart, DISC_R, 192);
  const discBackGeom = createPlanarRingGeometry(HOLE_R, DISC_R, 192);
  const discInnerGeom = new THREE.RingGeometry(HOLE_R, printStart + 0.002, 128);
  const discOuterEdgeGeom = new THREE.CylinderGeometry(DISC_R, DISC_R, 0.012, 192, 1, true);
  discOuterEdgeGeom.rotateX(Math.PI / 2);

  const discInnerHoleWallGeom = new THREE.CylinderGeometry(HOLE_R, HOLE_R, 0.012, 48, 1, true);
  discInnerHoleWallGeom.rotateX(Math.PI / 2);

  // Uniform backing over the incomplete annulus of the GLB hub, behind its teeth.
  const hubSeatGeom = new THREE.RingGeometry(0.033, 0.119, 96);
  hubSeatGeom.translate(DISC_X, 0, -0.0065);
  const hubSeatMat = new THREE.MeshStandardMaterial({
    color: '#98999b', roughness: 0.28, metalness: 0.55,
  });

  // Rosette hub teeth (12 radial teeth)
  const toothGeom = new THREE.BoxGeometry(0.014, 0.038, 0.026);
  const hubBaseRingGeom = new THREE.CylinderGeometry(0.072, 0.074, 0.022, 32, 1, true);
  hubBaseRingGeom.rotateX(Math.PI / 2);

  const lidCenter = caseModel ? lidW * 0.5 - 0.004 : 0;
  finishPane(plasticPaneMat, lidCenter, lidW * 0.5);
  finishPane(heroPlasticPaneMat, lidCenter, lidW * 0.5);
  finishPane(backPaneMat, 0, CASE_W * 0.5);
  finishMoulding(plasticRimMat, 0.92);
  finishMoulding(heroPlasticRimMat, 0.92);
  finishMoulding(spineCoverMat, 0.65);
  finishMoulding(trayMat, 0.82);


  function applyTheme(isLight, environment) {
    // Three uses scene.environmentIntensity unless the material owns its envMap.
    for (const mat of [plasticPaneMat, heroPlasticPaneMat, backPaneMat, plasticRimMat,
      heroPlasticRimMat, spineCoverMat, trayMat, hubMat, discEdgeMat, discInnerRingMat]) {
      mat.envMap = environment;
      mat.envMapIntensity = isLight ? 1.35 : 1.95;
    }
    for (const mat of [plasticRimMat, heroPlasticRimMat, spineCoverMat, trayMat, hubMat]) {
      mat.color.set(isLight ? '#3b4147' : '#929ba8');
    }
    plasticRimMat.envMapIntensity = heroPlasticRimMat.envMapIntensity = isLight ? 1.8 : 2.6;
  }

  return {
    applyTheme,
    model: caseModel,
    materials: {
      spineCoverMat,
      plasticPaneMat,
      plasticRimMat,
      heroPlasticPaneMat,
      heroPlasticRimMat,
      trayMat,
      hubMat,
      hubSeatMat,
      backPaneMat,
      discEdgeMat,
      discInnerRingMat,
    },
    geometries: {
      baseBackPaneGeom,
      baseOuterRimGeom,
      innerTrayGeom,
      lidRimGeom,
      lidFaceGeom,
      bookletCardGeom,
      clipTabGeom,
      hingePinGeom,
      spineRibGeom,
      discFrontGeom,
      discBackGeom,
      discInnerGeom,
      discOuterEdgeGeom,
      discInnerHoleWallGeom,
      hubSeatGeom,
      toothGeom,
      hubBaseRingGeom,
      lidW,
      lidH,
    },
  };
}

/**
 * Builds one complete interactive 3D CD Jewel Case instance
 */
export function createCdCase(album, index, shared, artwork) {
  const { materials: M, geometries: G, model: PM } = shared;

  const root = new THREE.Group();
  root.name = `cd-case-${album.id}`;

  // Inner pivot so layout motion and user 360° inspection rotation stay cleanly separated
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // =========================================================
  // 1. BASE SHELL (Back plate + beveled perimeter walls)
  // =========================================================
  const baseGroup = new THREE.Group();
  bodyGroup.add(baseGroup);

  const backPane = new THREE.Mesh(PM ? PM.Base_pane : G.baseBackPaneGeom, M.backPaneMat);
  if (!PM) backPane.position.z = -CASE_D * 0.5 + 0.004;
  baseGroup.add(backPane);

  const baseRim = new THREE.Mesh(PM ? PM.Base_rim : G.baseOuterRimGeom, M.plasticRimMat);
  if (!PM) baseRim.position.z = -CASE_D * 0.5 + 0.002;
  baseGroup.add(baseRim);

  // =========================================================
  // 2. WEATHERED PAPER SPINE INSERT (visible front, side, back)
  // =========================================================
  const spineTex = createSpineTexture(album);
  const spineMat = new THREE.MeshStandardMaterial({
    map: spineTex,
    roughness: 0.88, // authentic matte slightly aged paper
    metalness: 0.02,
  });

  // Left inner spine divider + paper insert strip
  const spinePaperX = -CASE_W * 0.5 + SPINE_W * 0.5;
  const spineBoxGeom = PM
    ? new THREE.BoxGeometry(SPINE_W - 0.03, CASE_H - 0.05, 0.046)
    : new THREE.BoxGeometry(SPINE_W - 0.022, CASE_H - 0.044, 0.056);
  const spinePaper = new THREE.Mesh(spineBoxGeom, spineMat);
  spinePaper.position.set(spinePaperX - (PM ? 0.002 : 0), 0, PM ? -0.0165 : -0.012);
  spinePaper.castShadow = true;
  baseGroup.add(spinePaper);

  if (PM) {
    // Precision model: ribbed clear spine cover, smoked moulded tray, rosette hub
    baseGroup.add(new THREE.Mesh(PM.Spine_cover, M.spineCoverMat));
    baseGroup.add(new THREE.Mesh(PM.Tray, M.trayMat));
    baseGroup.add(new THREE.Mesh(PM.Hub, M.hubMat));
    baseGroup.add(new THREE.Mesh(G.hubSeatGeom, M.hubSeatMat));
  } else {
  // Clear plastic outer spine shell & vertical molded ribs along front/side spine
  const spineClearCover = new THREE.Mesh(
    new THREE.PlaneGeometry(SPINE_W - 0.01, CASE_H - 0.02),
    M.plasticPaneMat
  );
  spineClearCover.position.set(spinePaperX, 0, 0.024);
  baseGroup.add(spineClearCover);

  // Molded vertical ribs on the clear spine edge (subtle tactile detail)
  for (let i = -2; i <= 2; i++) {
    const rib = new THREE.Mesh(G.spineRibGeom, M.plasticRimMat);
    rib.position.set(spinePaperX + i * 0.016, 0, 0.028);
    baseGroup.add(rib);
  }

  // =========================================================
  // 3. INNER CLEAR MOLDED TRAY + ROSETTE HUB
  // =========================================================
  const trayMesh = new THREE.Mesh(G.innerTrayGeom, M.trayMat);
  trayMesh.position.set(DISC_X, 0, -0.014);
  baseGroup.add(trayMesh);

  // Subtle recessed ring framing the circular disc well
  const wellRim = new THREE.Mesh(
    new THREE.TorusGeometry(DISC_R + 0.018, 0.006, 10, 72),
    M.plasticRimMat
  );
  wellRim.position.set(DISC_X, 0, 0.008);
  baseGroup.add(wellRim);

  // Central Rosette Hub (12 radial plastic grip teeth)
  const hubGroup = new THREE.Group();
  hubGroup.position.set(DISC_X, 0, -0.01);
  baseGroup.add(hubGroup);

  const hubRing = new THREE.Mesh(G.hubBaseRingGeom, M.hubMat);
  hubGroup.add(hubRing);

  for (let t = 0; t < 12; t++) {
    const angle = (t / 12) * Math.PI * 2;
    const tooth = new THREE.Mesh(G.toothGeom, M.hubMat);
    tooth.position.set(Math.cos(angle) * 0.056, Math.sin(angle) * 0.056, 0.006);
    tooth.rotation.z = angle + Math.PI / 2;
    hubGroup.add(tooth);
  }
  } // end procedural fallback

  // =========================================================
  // 4. THE CD DISC (Spinning group with Printed Front + Iridescent Shader Back)
  // =========================================================
  const discSpinGroup = new THREE.Group();
  discSpinGroup.position.set(DISC_X, 0, -0.002);
  baseGroup.add(discSpinGroup);

  let coverArt = artwork?.image;
  const discLabelTex = coverArt
    ? createDiscTextureFromImage(coverArt, album, artwork.cover)
    : createDiscLabelTexture(album);
  const discFrontMat = new THREE.MeshPhysicalMaterial({
    map: discLabelTex,
    roughness: 0.42,
    metalness: 0.04,
    clearcoat: 0.23,
    clearcoatRoughness: 0.23,
  });

  finishDiscPrint(discFrontMat);
  const discFrontMesh = new THREE.Mesh(G.discFrontGeom, discFrontMat);
  discFrontMesh.position.z = 0.0062;
  discFrontMat.shadowSide = THREE.DoubleSide;
  discFrontMesh.castShadow = true;
  discSpinGroup.add(discFrontMesh);

  // Custom WebGL Rainbow Iridescent Back Shader!
  const iridescentMat = createCdIridescentMaterial();
  const discBackMesh = new THREE.Mesh(G.discBackGeom, iridescentMat);
  discBackMesh.position.z = -0.0062;
  discBackMesh.rotation.y = Math.PI; // Faces -Z (back of case)
  discSpinGroup.add(discBackMesh);

  // Clear inner hub ring around center hole
  const discInnerRing = new THREE.Mesh(G.discInnerGeom, M.discInnerRingMat);
  discInnerRing.position.z = 0.002;
  discSpinGroup.add(discInnerRing);

  // Metallic outer & inner edge walls
  const discOuterEdge = new THREE.Mesh(G.discOuterEdgeGeom, M.discEdgeMat);
  discSpinGroup.add(discOuterEdge);

  const discInnerWall = new THREE.Mesh(G.discInnerHoleWallGeom, M.discInnerRingMat);
  discSpinGroup.add(discInnerWall);

  // =========================================================
  // 5. HINGED CLEAR FRONT LID (Swings 0° -> -180° around left spine hinge)
  // =========================================================
  const hingeX = -CASE_W * 0.5 + SPINE_W - 0.008;
  const lidPivot = new THREE.Group();
  lidPivot.position.set(hingeX, 0, 0.024);
  bodyGroup.add(lidPivot);

  const lidCenterX = G.lidW * 0.5;

  // Beveled perimeter frame of lid
  const lidRim = new THREE.Mesh(PM ? PM.Lid_rim : G.lidRimGeom, M.plasticRimMat);
  if (!PM) lidRim.position.set(lidCenterX, 0, 0.001);
  lidPivot.add(lidRim);

  // Clear polycarbonate front glass face with hairline scratches
  const lidFace = new THREE.Mesh(PM ? PM.Lid_pane : G.lidFaceGeom, M.plasticPaneMat);
  if (!PM) lidFace.position.set(lidCenterX, 0, 0.022);
  lidPivot.add(lidFace);

  // Archival paper Monthly Memory Booklet Card tucked inside the open lid
  // Single-sided facing interior (-Z in lid local space -> faces viewer when lid opens 180°!)
  // Only show the insert once the rotating lid reveals its interior.
  let lyricWheel;
  function releaseLyrics() {
    lyricWheel?.dispose();
    lyricWheel = null;
  }
  function makeBookletTexture() {
    releaseLyrics();
    return album.lyrics ? createLyricPaper(album, coverArt) : createBookletCardTexture(album);
  }
  const bookletMat = new THREE.MeshStandardMaterial({
    map: makeBookletTexture(),
    color: album.lyrics ? 0xe7e5e2 : 0xd9d4cb,
    roughness: 0.88,
    metalness: 0.01,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const bookletMesh = new THREE.Mesh(G.bookletCardGeom, bookletMat);
  bookletMesh.position.set(lidCenterX, 0, PM ? 0.0085 : 0.013);
  bookletMat.shadowSide = THREE.DoubleSide;
  bookletMesh.rotation.y = Math.PI;
  lidPivot.add(bookletMesh);

  if (!PM) {
  // Top & bottom booklet retainer tabs on inside of lid
  const topTab = new THREE.Mesh(G.clipTabGeom, M.plasticRimMat);
  topTab.position.set(lidCenterX + 0.14, CASE_H * 0.5 - 0.036, 0.012);
  lidPivot.add(topTab);

  const bottomTab = new THREE.Mesh(G.clipTabGeom, M.plasticRimMat);
  bottomTab.position.set(lidCenterX + 0.14, -CASE_H * 0.5 + 0.036, 0.012);
  lidPivot.add(bottomTab);

  // Top & bottom hinge pins
  const topPin = new THREE.Mesh(G.hingePinGeom, M.plasticRimMat);
  topPin.position.set(0, CASE_H * 0.5 - 0.05, 0.004);
  lidPivot.add(topPin);

  const bottomPin = new THREE.Mesh(G.hingePinGeom, M.plasticRimMat);
  bottomPin.position.set(0, -CASE_H * 0.5 + 0.05, 0.004);
  lidPivot.add(bottomPin);
  } // end procedural lid details

  // Invisible crisp raycast collider box for reliable hover/click detection
  const hitBox = new THREE.Mesh(
    new THREE.BoxGeometry(CASE_W, CASE_H, CASE_D + 0.02),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitBox.userData = { caseIndex: index, isHitBox: true };
  bodyGroup.add(hitBox);

  // Tag all child meshes with caseIndex so clicking open lid or disc also resolves cleanly
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.userData.caseIndex = index;
    }
  });

  // Live method to swap cover art when user drops an image file
  function setCustomCoverImage(img, cover) {
    coverArt = img;
    const newTex = img ? createDiscTextureFromImage(img, album, cover) : createDiscLabelTexture(album);
    if (discFrontMat.map) discFrontMat.map.dispose();
    discFrontMat.map = newTex;
    discFrontMat.needsUpdate = true;
  }

  // Live refresh of 3D Spine, Booklet Memory Card, and procedural Disc print after editing
  function refreshMetadataTextures() {
    // A late artwork download must not reveal a blind track on its spine.
    if (!caseObj.isSealed) {
      spineMat.map.dispose();
      spineMat.map = createSpineTexture(album);
    }

    const newBooklet = makeBookletTexture();
    if (bookletMat.map) bookletMat.map.dispose();
    bookletMat.map = newBooklet;
    bookletMat.needsUpdate = true;

    if (!coverArt) {
      const newDisc = createDiscLabelTexture(album);
      if (discFrontMat.map) discFrontMat.map.dispose();
      discFrontMat.map = newDisc;
      discFrontMat.needsUpdate = true;
    }
  }

  let isHeroOptics = false;
  function setHeroOptics(enabled) {
    if (isHeroOptics === enabled) return;
    isHeroOptics = enabled;
    const pane = enabled ? M.heroPlasticPaneMat : M.plasticPaneMat;
    const rim = enabled ? M.heroPlasticRimMat : M.plasticRimMat;
    lidFace.material = pane;
    lidRim.material = rim;
    baseRim.material = rim;
  }

  const caseObj = {
    album,
    index,
    root,
    bodyGroup,
    lidPivot,
    discSpinGroup,
    iridescentMat,
    bookletMat,
    bookletMesh,
    hitBox,
    setCustomCoverImage,
    releaseLyrics,
    updateLyrics(time, reduceMotion) {
      if (!album.lyrics) return;
      if (!lyricWheel || lyricWheel.source !== album.lyrics.lines) {
        releaseLyrics();
        lyricWheel = createLyricWheel(bookletMesh, album);
      }
      lyricWheel.update(time, reduceMotion);
    },
    refreshMetadataTextures,
    setHeroOptics,
    // The same physical strip is used on the gift workbench and in the gallery.
    attachSeal(message, lock, conceal = true) {
      caseObj.seal?.dispose();
      caseObj.seal = createPaperSeal(bodyGroup, {
        width: PM ? CASE_W : CASE_W + .008,
        front: .052, back: PM ? -.055 : -.088, number: album.monthNum, conceal,
      });
      caseObj.seal.print(message, lock);
      if (conceal || caseObj.isSealed) {
        spineMat.map.dispose();
        spineMat.map = createSpineTexture(conceal ? { ...album, title: '', artist: '',
          moodTag: '', spineBg: '#e8ddc6', spineFg: '#211e19', accent: '#742931' } : album);
      }
      caseObj.isSealed = conceal;
    },
    removeSeal(opening) {
      // Let the front insert swing away inside the lid. It is out of view
      // by the time the reverse side with the handwritten note faces us.
      if (opening && caseObj.seal.sleeve) {
        caseObj.insert = caseObj.seal.sleeve;
        lidPivot.add(caseObj.insert);
        caseObj.insert.position.sub(lidPivot.position);
      }
      caseObj.seal.dispose();
      caseObj.seal = null;
      if (caseObj.isSealed) {
        caseObj.isSealed = false;
        spineMat.map.dispose();
        spineMat.map = createSpineTexture(album);
      }
    },
    discardInsert() {
      const insert = caseObj.insert;
      insert.removeFromParent();
      insert.geometry.dispose();
      insert.material.map.dispose();
      insert.material.dispose();
      caseObj.insert = null;
    },
    isSealed: false,
    sealPeelProgress: 0,
    lockShake: 0,
    // Animation state fields
    currentPos: new THREE.Vector3(),
    targetPos: new THREE.Vector3(),
    currentRot: new THREE.Euler(),
    targetRot: new THREE.Euler(),
    currentScale: 1,
    targetScale: 1,
    lidAngle: 0,
    targetLidAngle: 0,
    spinSpeed: 0,
    spinAngle: 0,
    hoverAmount: 0,
  };

  return caseObj;
}
