import * as THREE from 'three';

/** Volumetric stage spotlight cone with soft Fresnel edge & vertical distance falloff */
export function createVolumetricBeamMaterial(colorHex = 0xffdfa0, initialOpacity = 0.14): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: initialOpacity },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec3 viewDir = normalize(vViewPos);
        float fresnel = pow(abs(dot(normalize(vNormalView), viewDir)), 1.65);
        float verticalFade = smoothstep(0.0, 0.32, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        float shimmer = 0.92 + 0.08 * sin(uTime * 1.4 + vUv.x * 12.56);
        float alpha = fresnel * verticalFade * uOpacity * shimmer;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/** Floating golden dust motes over the auditorium & pit lights */
export function createDustMotesSystem(count = 280): {
  points: THREE.Points;
  update: (elapsed: number, audioEnergy: number) => void;
} {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    positions[i * 3 + 0] = (Math.random() - 0.5) * 24;
    positions[i * 3 + 1] = 0.5 + Math.random() * 11.5;
    positions[i * 3 + 2] = -0.5 + Math.random() * 16;

    seeds[i * 3 + 0] = 0.5 + Math.random() * 1.1;
    seeds[i * 3 + 1] = Math.random() * Math.PI * 2;
    seeds[i * 3 + 2] = 0.25 + Math.random() * 0.65;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnergy: { value: 0.2 },
      uColor: { value: new THREE.Color('#ffe2a8') },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uEnergy;
      varying float vAlpha;
      void main() {
        vec3 pos = position;
        float t = uTime * 0.2 + aSeed.y;
        pos.x += sin(t * 1.1 + pos.y * 0.3) * 0.35;
        pos.y += mod(uTime * 0.12 * aSeed.x + aSeed.y, 2.6) - 1.3;
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = (13.0 + uEnergy * 5.0) * aSeed.x / max(2.0, -mvPosition.z);
        vAlpha = (0.12 + 0.18 * uEnergy) * aSeed.z * (0.65 + 0.35 * sin(uTime * 1.8 + aSeed.y));
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        vec2 cxy = 2.0 * gl_PointCoord - 1.0;
        float r2 = dot(cxy, cxy);
        if (r2 > 1.0) discard;
        float soft = pow(1.0 - r2, 2.2);
        gl_FragColor = vec4(uColor, soft * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  return {
    points: new THREE.Points(geo, mat),
    update(elapsed: number, audioEnergy: number) {
      mat.uniforms.uTime.value = elapsed;
      mat.uniforms.uEnergy.value = audioEnergy;
    },
  };
}

/**
 * Constant-velocity Stage-confined Nutcracker Snowfall Shader:
 * - Strictly inside the Proscenium stage (x in [-9.6, 9.6], z in [-12.4, -1.75], y in [1.05, 9.4]).
 * - Fall speed is strictly constant & independent of music tempo/volume (never reverses or surges with audio!).
 */
export function createSnowfallSystem(count = 1800): {
  points: THREE.Points;
  update: (elapsed: number, densityAlpha: number, tintHex: number) => void;
} {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    positions[i * 3 + 0] = (Math.random() - 0.5) * 18.4;
    positions[i * 3 + 1] = 1.05 + Math.random() * 8.4;
    positions[i * 3 + 2] = -12.3 + Math.random() * 10.2;

    seeds[i * 4 + 0] = 0.55 + Math.random() * 1.4;  // size
    seeds[i * 4 + 1] = 0.52 + Math.random() * 0.42; // gentle constant fall speed (m/s)
    seeds[i * 4 + 2] = Math.random() * Math.PI * 2; // sway phase
    seeds[i * 4 + 3] = 0.48 + Math.random() * 0.52; // brightness
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.85 },
      uColor: { value: new THREE.Color('#eef7ff') },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform float uIntensity;
      varying float vAlpha;
      void main() {
        vec3 pos = position;
        float heightSpan = 8.4;
        // Strictly monotonic downward fall independent of audio/intensity!
        float fall = uTime * aSeed.y;
        pos.y = 1.05 + mod((pos.y - 1.05) - fall, heightSpan);
        pos.x += sin(uTime * 0.55 + aSeed.z + pos.y * 0.4) * 0.36;
        pos.z += cos(uTime * 0.42 + aSeed.z * 1.3) * 0.18;

        pos.x = clamp(pos.x, -9.6, 9.6);
        pos.z = clamp(pos.z, -12.5, -1.75);

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = 30.0 * aSeed.x / max(1.8, -mvPosition.z);

        float stageFade =
          smoothstep(1.05, 1.6, pos.y) *
          smoothstep(9.45, 8.2, pos.y) *
          smoothstep(-1.75, -2.35, pos.z) *
          smoothstep(9.6, 8.6, abs(pos.x));
        vAlpha = stageFade * uIntensity * aSeed.w * 0.88;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        vec2 cxy = 2.0 * gl_PointCoord - 1.0;
        float r2 = dot(cxy, cxy);
        if (r2 > 1.0) discard;
        float flake = pow(1.0 - r2, 1.85);
        gl_FragColor = vec4(uColor, flake * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  return {
    points: new THREE.Points(geo, mat),
    update(elapsed: number, densityAlpha: number, tintHex: number) {
      mat.uniforms.uTime.value = elapsed;
      mat.uniforms.uIntensity.value = densityAlpha;
      mat.uniforms.uColor.value.setHex(tintHex);
    },
  };
}
