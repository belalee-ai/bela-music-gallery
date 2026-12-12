import * as THREE from 'three';

/**
 * Custom WebGL Optical Diffraction Grating Shader for the CD Data Underside.
 * Simulates microscopic concentric tracks splitting light into sweeping rainbow bands
 * that shift dynamically as the user tilts, flips, or spins the disc.
 */
export function createCdIridescentMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSpinAngle: { value: 0 },
      uAudioPulse: { value: 0 },
      uLightDir1: { value: new THREE.Vector3(0.45, 0.72, 0.55).normalize() },
      uLightDir2: { value: new THREE.Vector3(-0.62, -0.35, 0.68).normalize() },
      uLightDir3: { value: new THREE.Vector3(0.15, -0.78, 0.6).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec2 vLocalPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldTangent;
      varying vec3 vWorldBitangent;

      void main() {
        vLocalPos = position.xy;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;

        mat3 normalMat = mat3(modelMatrix);
        vWorldNormal = normalize(normalMat * normal);
        vWorldTangent = normalize(normalMat * vec3(1.0, 0.0, 0.0));
        vWorldBitangent = normalize(normalMat * vec3(0.0, 1.0, 0.0));

        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSpinAngle;
      uniform float uAudioPulse;
      uniform vec3 uLightDir1;
      uniform vec3 uLightDir2;
      uniform vec3 uLightDir3;

      varying vec2 vLocalPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldTangent;
      varying vec3 vWorldBitangent;

      // Spectral rainbow palette (smooth physically-inspired dispersion)
      vec3 spectralColor(float t) {
        vec3 c = 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
        // Boost saturation cleanly
        float luma = dot(c, vec3(0.299, 0.587, 0.114));
        return mix(vec3(luma), c, 1.28);
      }

      vec3 computeDiffraction(vec3 L, vec3 V, vec3 N, vec3 radialDir, vec3 tangDir, float r) {
        vec3 H = normalize(L + V);
        float ndotl = max(dot(N, L), 0.0);
        float ndotv = max(dot(N, V), 0.0);
        if (ndotl <= 0.001) return vec3(0.0);

        // Anisotropic radial diffraction grating term:
        // The concentric CD grooves scatter light perpendicular to the tangent (along radialDir)
        float hDotR = dot(H, radialDir);
        float hDotT = dot(H, tangDir);

        // Classic bowtie / cone-shaped specular highlight across a CD surface
        float anisoTight = exp(-56.25 * hDotT * hDotT);
        float broadSpread = exp(-2.1025 * hDotR * hDotR);

        // Optical path difference drives spectral wavelength shift
        float phase = abs(hDotR) * 2.15 + r * 0.42 + dot(N, V) * 0.55;
        vec3 rainbow = spectralColor(phase);

        // Crisp metallic white core specular along zero-order reflection
        float coreSpec = pow(max(dot(N, H), 0.0), 64.0) * 0.65;

        // Combine diffraction band + core sheen
        return (rainbow * anisoTight * broadSpread * 1.35 + vec3(coreSpec)) * (0.35 + 0.65 * ndotl);
      }

      void main() {
        // Normalize radius (outer disc radius is 0.585)
        float r = length(vLocalPos) / 0.585;
        float angle = atan(vLocalPos.y, vLocalPos.x);

        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        if (!gl_FrontFacing) N = -N;

        // World-space radial and tangential directions on the disc surface
        vec2 localRadial = normalize(vLocalPos + vec2(1e-5));
        vec2 localTang = vec2(-localRadial.y, localRadial.x);
        vec3 radialDir = normalize(vWorldTangent * localRadial.x + vWorldBitangent * localRadial.y);
        vec3 tangDir = normalize(vWorldTangent * localTang.x + vWorldBitangent * localTang.y);

        // Base brushed silver-aluminum optical substrate
        vec3 baseMetal = vec3(0.42, 0.44, 0.48);

        // Data zone (r between 0.355 and 0.985) vs inner clamping zone
        float dataMask = smoothstep(0.34, 0.37, r) * (1.0 - smoothstep(0.975, 0.995, r));

        // Subtle concentric micro-track shimmer (tracks become subtly visible under angle)
        float grooveVisibility = 1.0 - smoothstep(1.0, 3.14, fwidth(r) * 420.0);
        float grooves = 0.96 + 0.04 * grooveVisibility * sin(r * 420.0 + uSpinAngle * 2.0);
        float trackBands = 0.96 + 0.04 * sin(r * 38.0);

        // Fresnel environment sheen
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);

        // Sum diffraction from 3 studio strip lights
        vec3 diff = vec3(0.0);
        diff += computeDiffraction(uLightDir1, V, N, radialDir, tangDir, r) * 1.05;
        diff += computeDiffraction(uLightDir2, V, N, radialDir, tangDir, r) * 0.78;
        diff += computeDiffraction(uLightDir3, V, N, radialDir, tangDir, r) * 0.55;

        // Inner mirror hub ring (non-data silver band between 0.25 and 0.355)
        float clampRing = smoothstep(0.24, 0.26, r) * (1.0 - smoothstep(0.34, 0.36, r));
        float innerClear = 1.0 - smoothstep(0.23, 0.25, r);

        // Fine etched barcode ring near r=0.33
        float barcode = smoothstep(0.315, 0.322, r) * (1.0 - smoothstep(0.335, 0.342, r));
        float barcodePattern = 0.65 + 0.35 * step(0.5, fract(angle * 28.0));

        vec3 color = baseMetal * (0.48 + 0.52 * fresnel) * grooves * trackBands;
        color += diff * dataMask * (1.0 + uAudioPulse * 0.18);

        // Inner clamping ring looks bright chrome silver
        vec3 chrome = vec3(0.66, 0.68, 0.72) * (0.5 + 0.5 * fresnel);
        color = mix(color, chrome * barcodePattern, clampRing * (0.65 + 0.35 * barcode));

        // Clear polycarbonate inner collar near center hole
        color = mix(color, vec3(0.24, 0.26, 0.30) + fresnel * 0.35, innerClear);

        // Crisp dark bevel line at very outer rim
        float rimShadow = smoothstep(0.97, 1.0, r);
        color = mix(color, vec3(0.16, 0.17, 0.20), rimShadow * 0.65);

        float alpha = mix(1.0, 0.38 + fresnel * 0.45, innerClear);

        gl_FragColor = vec4(color, alpha);
      }
    `,
    transparent: true,
    side: THREE.FrontSide,
  });
}
