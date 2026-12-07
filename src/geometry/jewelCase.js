import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import {
  createDiscLabelTexture,
  createDiscTextureFromImage,
  createSpineTexture,
  createBookletCardTexture,
  createBlindBoxSealTexture,
} from '../materials/cdTextures.js';
import { createCdIridescentMaterial } from '../materials/iridescentShader.js';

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

/**
 * Patches a transparent material so alpha rises with the Fresnel term:
 * alpha = mix(baseOpacity, edgeAlpha, (1 - |N·V|)^power)
 */
const EDGE_UNIFORMS = {
  uEdgeTint: { value: new THREE.Color('#5d6672') },
  uEdgeMix: { value: 0.5 },
};

function applyFresnelAlpha(material, edgeAlpha, power, tintScale = 1) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uEdgeTint = EDGE_UNIFORMS.uEdgeTint;
    shader.uniforms.uEdgeMix = EDGE_UNIFORMS.uEdgeMix;
    shader.fragmentShader = 'uniform vec3 uEdgeTint;\nuniform float uEdgeMix;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `{
        float nv = abs(dot(normalize(normal), normalize(vViewPosition)));
        float fres = pow(1.0 - clamp(nv, 0.0, 1.0), ${power.toFixed(2)});
        diffuseColor.a = mix(diffuseColor.a, ${edgeAlpha.toFixed(3)}, fres);
        // grazing faces / bevels pick up the refraction-line tint (dark on light rooms, icy on dark)
        float edgeK = clamp(fres * 1.6, 0.0, 1.0) * uEdgeMix * ${tintScale.toFixed(2)};
        outgoingLight = mix(outgoingLight, uEdgeTint * (0.6 + 0.4 * dot(outgoingLight, vec3(0.333))), edgeK);
      }
      #include <opaque_fragment>`
    );
  };
  material.customProgramCacheKey = () => `fresnelAlpha-${edgeAlpha}-${power}-${tintScale}`;
  material.needsUpdate = true;
}

/**
 * Shared reusable geometries & polycarbonate materials across all CD cases
 */
export function createSharedCaseResources(polyMaps, caseModel = null) {
  // Clear polycarbonate: reflection-only additive shading, tuned for crisp skylight glass glints
  // without washing black album covers into a milky haze.
  const makeClearPane = (envIntensity, bumpScale) =>
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#000000'),
      metalness: 0.0,
      roughness: 0.026,
      roughnessMap: polyMaps.roughnessMap,
      bumpMap: polyMaps.bumpMap,
      bumpScale,
      clearcoat: 1.0,
      clearcoatRoughness: 0.018,
      ior: 1.54,
      specularIntensity: 1.0,
      envMapIntensity: envIntensity,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

  const plasticPaneMat = makeClearPane(2.2, 0.0028);

  // Beveled perimeter plastic catches sharper rim reflections
  const plasticRimMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#c8d4e6'),
    metalness: 0.14,
    roughness: 0.1,
    roughnessMap: polyMaps.roughnessMap,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 1.0,
    envMapIntensity: 3.0,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  // Inner molded tray (crystal clear smoked acrylic, sharp contrast over dark studio)
  const trayMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#7a8596'),
    metalness: 0.1,
    roughness: 0.16,
    clearcoat: 0.95,
    clearcoatRoughness: 0.08,
    envMapIntensity: 2.2,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });

  // Rosette hub plastic (slightly denser smoked crystal so center teeth read crisp)
  const hubMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#8e96a3'),
    metalness: 0.18,
    roughness: 0.22,
    clearcoat: 1.0,
    envMapIntensity: 2.2,
    transparent: true,
    opacity: 0.62,
  });

  // Back plate clear plastic
  const backPaneMat = makeClearPane(1.0, 0.002);

  // Hero Close-Up Optical Polycarbonate (razor-clear crystal acrylic with crisp Fresnel bevels
  // and hairline micro-scratches — preserves 100% crisp disc ink & zero background bleed-through)
  const heroPlasticPaneMat = makeClearPane(1.9, 0.0028);

  const heroPlasticRimMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#dce5f2'),
    metalness: 0.16,
    roughness: 0.06,
    roughnessMap: polyMaps.roughnessMap,
    clearcoat: 1.0,
    clearcoatRoughness: 0.025,
    ior: 1.54,
    reflectivity: 1.0,
    specularIntensity: 1.0,
    envMapIntensity: 3.1,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });

  // Disc edge metallic silver
  const discEdgeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#cfd6e0'),
    metalness: 0.92,
    roughness: 0.16,
    envMapIntensity: 1.8,
  });

  // Clear polycarbonate inner disc hub ring
  const discInnerRingMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#e8eef8'),
    metalness: 0.1,
    roughness: 0.08,
    clearcoat: 1.0,
    envMapIntensity: 2.2,
    transparent: true,
    opacity: 0.36,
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
  const discFrontGeom = createPlanarRingGeometry(0.142, DISC_R, 96);
  const discBackGeom = createPlanarRingGeometry(HOLE_R, DISC_R, 96);
  const discInnerGeom = new THREE.RingGeometry(HOLE_R, 0.146, 48);
  const discOuterEdgeGeom = new THREE.CylinderGeometry(DISC_R, DISC_R, 0.012, 96, 1, true);
  discOuterEdgeGeom.rotateX(Math.PI / 2);

  const discInnerHoleWallGeom = new THREE.CylinderGeometry(HOLE_R, HOLE_R, 0.012, 48, 1, true);
  discInnerHoleWallGeom.rotateX(Math.PI / 2);

  // Rosette hub teeth (12 radial teeth)
  const toothGeom = new THREE.BoxGeometry(0.014, 0.038, 0.026);
  const hubBaseRingGeom = new THREE.CylinderGeometry(0.072, 0.074, 0.022, 32, 1, true);
  hubBaseRingGeom.rotateX(Math.PI / 2);

  // Precision-model mode: the panes are now real solid plates (front + back faces),
  // so render front faces only to avoid doubling the tint, and add a light clear
  // material for the ribbed spine cover.
  const spineCoverMat = plasticRimMat.clone();
  spineCoverMat.opacity = 0.2;
  if (caseModel) {
    plasticPaneMat.side = THREE.FrontSide;
    backPaneMat.side = THREE.FrontSide;
    heroPlasticPaneMat.side = THREE.FrontSide;
    // Fresnel opacity: clear faces stay glass-clear head-on, while bevels, walls and
    // grazing angles ramp up to near-solid reflections like real polystyrene.
    applyFresnelAlpha(plasticPaneMat, 0.55, 3.2, 0.6);
    applyFresnelAlpha(backPaneMat, 0.45, 3.2, 0.6);
    applyFresnelAlpha(heroPlasticPaneMat, 0.5, 3.4, 0.6);
    applyFresnelAlpha(plasticRimMat, 0.92, 1.6, 1.0);
    applyFresnelAlpha(heroPlasticRimMat, 0.92, 1.6, 1.0);
    applyFresnelAlpha(spineCoverMat, 0.7, 2.2, 0.8);
    applyFresnelAlpha(trayMat, 0.62, 2.4, 0.9);
    applyFresnelAlpha(hubMat, 0.95, 1.8, 0.5);
  }

  function applyTheme(isLight) {
    applyBaseTheme(isLight);
    if (!caseModel) return;
    EDGE_UNIFORMS.uEdgeTint.value.set(isLight ? '#4f5967' : '#eef4ff');
    EDGE_UNIFORMS.uEdgeMix.value = isLight ? 0.62 : 0.4;
    // Solid plates have real thickness + fresnel edges, so the flat tint can be much lighter
    plasticPaneMat.opacity *= 0.5;
    backPaneMat.opacity *= 0.45;
    heroPlasticPaneMat.opacity *= 0.55;
    trayMat.opacity *= 0.6;
    plasticRimMat.opacity *= 0.55;
    heroPlasticRimMat.opacity *= 0.55;
  }

  function applyBaseTheme(isLight) {
    spineCoverMat.color.copy(isLight ? new THREE.Color('#8f98a6') : new THREE.Color('#c8d4e6'));
    spineCoverMat.opacity = isLight ? 0.24 : 0.2;
    if (isLight) {
      // On bright warm/gallery rooms, crisp neutral-cool acrylic tint + slightly higher rim definition
      // makes clear jewel cases pop realistically instead of washing out
      plasticPaneMat.envMapIntensity = 2.2;

      plasticRimMat.color.set('#8f98a6');
      plasticRimMat.opacity = 0.52;
      plasticRimMat.envMapIntensity = 1.9;

      trayMat.color.set('#5e6673');
      trayMat.opacity = 0.22;
      trayMat.envMapIntensity = 1.5;

      hubMat.color.set('#555d6b');
      hubMat.opacity = 0.72;

      backPaneMat.envMapIntensity = 1.0;

      heroPlasticPaneMat.envMapIntensity = 2.4;
      heroPlasticRimMat.color.set('#8f99a8');
      heroPlasticRimMat.opacity = 0.52;
      heroPlasticRimMat.envMapIntensity = 2.4;
    } else {
      // On dark midnight listening room, luminous ice-clear specular highlights shine on dark backdrop
      plasticPaneMat.envMapIntensity = 1.9;

      plasticRimMat.color.set('#c8d4e6');
      plasticRimMat.opacity = 0.42;
      plasticRimMat.envMapIntensity = 2.9;

      trayMat.color.set('#7a8596');
      trayMat.opacity = 0.24;
      trayMat.envMapIntensity = 2.1;

      hubMat.color.set('#8e96a3');
      hubMat.opacity = 0.62;

      backPaneMat.envMapIntensity = 1.3;

      heroPlasticPaneMat.envMapIntensity = 2.4;
      heroPlasticRimMat.color.set('#d5e2f5');
      heroPlasticRimMat.opacity = 0.46;
      heroPlasticRimMat.envMapIntensity = 3.2;
    }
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
      sealGeom: new THREE.PlaneGeometry(lidW - 0.016, lidH - 0.016),
      clipTabGeom,
      hingePinGeom,
      spineRibGeom,
      discFrontGeom,
      discBackGeom,
      discInnerGeom,
      discOuterEdgeGeom,
      discInnerHoleWallGeom,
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
export function createCdCase(album, index, shared) {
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

  const discLabelTex = createDiscLabelTexture(album);
  const discFrontMat = new THREE.MeshPhysicalMaterial({
    map: discLabelTex,
    roughness: 0.24,
    metalness: 0.14,
    clearcoat: 0.72,
    clearcoatRoughness: 0.16,
    envMapIntensity: 1.35,
  });

  const discFrontMesh = new THREE.Mesh(G.discFrontGeom, discFrontMat);
  discFrontMesh.position.z = 0.0062;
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
  // Opacity is animated smoothly from 0 (closed) -> 0.98 (opened) so closed view stays 100% clear!
  const bookletTex = createBookletCardTexture(album);
  const bookletMat = new THREE.MeshStandardMaterial({
    map: bookletTex,
    roughness: 0.88,
    metalness: 0.01,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const bookletMesh = new THREE.Mesh(G.bookletCardGeom, bookletMat);
  bookletMesh.position.set(lidCenterX, 0, PM ? 0.0085 : 0.013);
  bookletMesh.rotation.y = Math.PI;
  lidPivot.add(bookletMesh);

  // Translucent Japanese washi blind-box paper seal mounted on exterior of lid
  const sealMat = new THREE.MeshStandardMaterial({
    roughness: 0.88,
    metalness: 0.01,
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const sealMesh = new THREE.Mesh(G.sealGeom, sealMat);
  const sealBaseZ = PM ? 0.030 : 0.029;
  sealMesh.position.set(lidCenterX, 0, sealBaseZ);
  sealMesh.visible = false;
  lidPivot.add(sealMesh);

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

  let hasCustomCover = false;

  // Live method to swap cover art when user drops an image file
  function setCustomCoverImage(img) {
    hasCustomCover = true;
    const newTex = createDiscTextureFromImage(img, album);
    if (discFrontMat.map) discFrontMat.map.dispose();
    discFrontMat.map = newTex;
    discFrontMat.needsUpdate = true;
  }

  // Live refresh of 3D Spine, Booklet Memory Card, and procedural Disc print after editing
  function refreshMetadataTextures() {
    const newSpine = createSpineTexture(album);
    if (spineMat.map) spineMat.map.dispose();
    spineMat.map = newSpine;
    spineMat.needsUpdate = true;

    const newBooklet = createBookletCardTexture(album);
    if (bookletMat.map) bookletMat.map.dispose();
    bookletMat.map = newBooklet;
    bookletMat.needsUpdate = true;

    if (!hasCustomCover) {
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
    backPane.material = enabled ? M.heroPlasticPaneMat : M.backPaneMat;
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
    sealMesh,
    sealMat,
    sealBaseX: lidCenterX,
    sealBaseZ,
    hitBox,
    setCustomCoverImage,
    refreshMetadataTextures,
    setHeroOptics,
    setSealed(sealed, lockInfo = null) {
      caseObj.isSealed = !!sealed;
      caseObj.lockInfo = lockInfo;
      if (sealed) {
        const nextTex = createBlindBoxSealTexture(album, lockInfo);
        if (sealMat.map) sealMat.map.dispose();
        sealMat.map = nextTex;
        sealMat.opacity = 0.98;
        sealMat.needsUpdate = true;
        sealMesh.position.set(lidCenterX, 0, sealBaseZ);
        sealMesh.rotation.set(0, 0, 0);
        sealMesh.scale.set(1, 1, 1);
        sealMesh.visible = true;
        caseObj.sealPeelProgress = 0;
      } else {
        sealMesh.visible = false;
        caseObj.sealPeelProgress = 1;
      }
    },
    // Blind-box & time-lock state
    isSealed: false,
    lockInfo: null,
    sealPeelProgress: 1,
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
