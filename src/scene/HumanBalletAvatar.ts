import * as THREE from 'three';

export type BalletAvatarRole = 'clara' | 'prince' | 'corps';

export interface DressedAvatarRefs {
  bodiceMat: THREE.MeshStandardMaterial;
  tutuMat?: THREE.MeshStandardMaterial;
  ribbonMat?: THREE.MeshStandardMaterial;
  /** 튀튀 물리(TutuPhysics)가 움직이는 그룹. 접시형=클라라, 로맨틱 벨형=군무 */
  tutuGroup?: THREE.Group;
  /** 접지 계산에 쓰는 몸 스킨드메시 */
  bodyMesh: THREE.SkinnedMesh;
}

const KOREAN_SKIN_HEX = '#ffe4d1';

let cachedFemaleFaceTex: THREE.CanvasTexture | null = null;
let cachedMaleFaceTex: THREE.CanvasTexture | null = null;

function createKoreanFaceTexture(isMale: boolean): THREE.CanvasTexture {
  const existing = isMale ? cachedMaleFaceTex : cachedFemaleFaceTex;
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = KOREAN_SKIN_HEX;
  ctx.fillRect(0, 0, 512, 256);

  // Face center mapped to +Z via headMesh.rotation.y = -Math.PI / 2 -> (u=0.5, v=0.5) = (256, 128)
  const cx = 256;
  const cy = 128;

  // Soft apricot-rose Korean stage blush
  for (const side of [-1, 1]) {
    const bx = cx + side * 24;
    const by = cy + 16;
    const grad = ctx.createRadialGradient(bx, by, 2, bx, by, 18);
    grad.addColorStop(0, isMale ? 'rgba(240, 145, 138, 0.30)' : 'rgba(255, 135, 148, 0.52)');
    grad.addColorStop(1, 'rgba(255, 135, 148, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(bx, by, 18, 0, Math.PI * 2);
    ctx.fill();
  }

  // Refined Korean eyes: clean almond eye shape, dark espresso iris, gentle double-eyelid lash, bright catchlight
  for (const side of [-1, 1]) {
    const ex = cx + side * 16;
    const ey = cy - 2;

    // Soft white sclera
    ctx.fillStyle = '#fffaf7';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 8.8, isMale ? 5.2 : 6.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Deep dark-brown iris
    ctx.fillStyle = '#231613';
    ctx.beginPath();
    ctx.ellipse(ex, ey + 0.3, 5.3, isMale ? 4.4 : 5.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    ctx.fillStyle = '#0f0807';
    ctx.beginPath();
    ctx.arc(ex, ey + 0.5, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Crisp catchlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 1.9, ey - 1.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + 1.5, ey + 1.9, 0.85, 0, Math.PI * 2);
    ctx.fill();

    // Graceful upper eyeliner / eyelash curve
    ctx.strokeStyle = '#1b110f';
    ctx.lineWidth = isMale ? 2.2 : 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(ex, ey + 1.6, 9.2, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    // Soft straight-arched Korean eyebrow
    ctx.strokeStyle = '#261a16';
    ctx.lineWidth = isMale ? 2.7 : 1.9;
    ctx.beginPath();
    ctx.moveTo(ex - 8, ey - 11.5);
    ctx.quadraticCurveTo(ex, ey - 13.5, ex + 8, ey - 11.2);
    ctx.stroke();
  }

  // Soft natural smiling coral lips
  ctx.strokeStyle = isMale ? '#c9716d' : '#df6b7b';
  ctx.lineWidth = isMale ? 2.0 : 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy + 19, 6.2, Math.PI * 0.16, Math.PI * 0.84);
  ctx.stroke();

  if (!isMale) {
    ctx.fillStyle = 'rgba(232, 108, 126, 0.58)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 23.2, 4.6, 2.0, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (isMale) cachedMaleFaceTex = tex;
  else cachedFemaleFaceTex = tex;
  return tex;
}

interface LoftRing {
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  ry: number;
  rz: number;
  axis: 'y' | 'x' | 'z';
  boneA: number;
  wA: number;
  boneB: number;
  wB: number;
  matGroup: number;
}

/**
 * Generates ONE continuous, smoothly skinned human BufferGeometry bound directly
 * to Xbot's upright T-pose Mixamo skeleton (ZERO ball-joint hinges, ZERO chopsticks).
 */
function buildSeamlessKoreanBodyGeometry(
  skeleton: THREE.Skeleton,
  isPrince: boolean
): THREE.BufferGeometry {
  const boneIndexOf = (suffix: string): number => {
    const idx = skeleton.bones.findIndex(
      (b) => b.name === suffix || b.name === `mixamorig${suffix}` || b.name === `mixamorig:${suffix}`
    );
    return Math.max(0, idx);
  };

  const B_HIPS = boneIndexOf('Hips');
  const B_SPINE = boneIndexOf('Spine');
  const B_SPINE1 = boneIndexOf('Spine1');
  const B_SPINE2 = boneIndexOf('Spine2');
  const B_NECK = boneIndexOf('Neck');
  const B_HEAD = boneIndexOf('Head');

  const B_LSH = boneIndexOf('LeftShoulder');
  const B_LARM = boneIndexOf('LeftArm');
  const B_LFARM = boneIndexOf('LeftForeArm');
  const B_LHAND = boneIndexOf('LeftHand');
  const B_LMID = boneIndexOf('LeftHandMiddle1');

  const B_RSH = boneIndexOf('RightShoulder');
  const B_RARM = boneIndexOf('RightArm');
  const B_RFARM = boneIndexOf('RightForeArm');
  const B_RHAND = boneIndexOf('RightHand');
  const B_RMID = boneIndexOf('RightHandMiddle1');

  const B_LUPLEG = boneIndexOf('LeftUpLeg');
  const B_LLEG = boneIndexOf('LeftLeg');
  const B_LFOOT = boneIndexOf('LeftFoot');
  const B_LTOE = boneIndexOf('LeftToeBase');

  const B_RUPLEG = boneIndexOf('RightUpLeg');
  const B_RLEG = boneIndexOf('RightLeg');
  const B_RFOOT = boneIndexOf('RightFoot');
  const B_RTOE = boneIndexOf('RightToeBase');

  const positions: number[] = [];
  const uvs: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  const groupTris: number[][] = [[], [], [], []]; // 0:Skin, 1:Bodice/Tunic, 2:Tights, 3:Shoes/Boots

  const appendLoftChain = (
    rings: LoftRing[],
    segs: number,
    closeStart: boolean,
    closeEnd: boolean,
    reverseWinding: boolean
  ) => {
    const baseVertex = positions.length / 3;
    const ringStarts: number[] = [];

    for (let rIdx = 0; rIdx < rings.length; rIdx++) {
      const r = rings[rIdx];
      ringStarts.push(positions.length / 3);
      for (let s = 0; s < segs; s++) {
        const theta = (s / segs) * Math.PI * 2;
        const ct = Math.cos(theta);
        const st = Math.sin(theta);

        let x = r.cx;
        let y = r.cy;
        let z = r.cz;
        if (r.axis === 'y') {
          x += ct * r.rx;
          z -= st * r.rz;
        } else if (r.axis === 'x') {
          y += st * r.ry;
          z += ct * r.rz;
        } else {
          x += ct * r.rx;
          y += st * r.ry;
        }

        positions.push(x, y, z);
        uvs.push(s / segs, rIdx / Math.max(1, rings.length - 1));
        skinIndices.push(r.boneA, r.boneB, 0, 0);
        skinWeights.push(r.wA, r.wB, 0, 0);
      }
    }

    for (let rIdx = 0; rIdx < rings.length - 1; rIdx++) {
      const r0 = ringStarts[rIdx];
      const r1 = ringStarts[rIdx + 1];
      const matIdx = rings[rIdx + 1].matGroup;
      for (let s = 0; s < segs; s++) {
        const sn = (s + 1) % segs;
        if (!reverseWinding) {
          groupTris[matIdx].push(r0 + s, r0 + sn, r1 + sn);
          groupTris[matIdx].push(r0 + s, r1 + sn, r1 + s);
        } else {
          groupTris[matIdx].push(r0 + s, r1 + sn, r0 + sn);
          groupTris[matIdx].push(r0 + s, r1 + s, r1 + sn);
        }
      }
    }

    if (closeStart) {
      const r = rings[0];
      const cIdx = positions.length / 3;
      positions.push(r.cx, r.cy, r.cz);
      uvs.push(0.5, 0);
      skinIndices.push(r.boneA, r.boneB, 0, 0);
      skinWeights.push(r.wA, r.wB, 0, 0);
      for (let s = 0; s < segs; s++) {
        const sn = (s + 1) % segs;
        if (!reverseWinding) {
          groupTris[r.matGroup].push(cIdx, baseVertex + sn, baseVertex + s);
        } else {
          groupTris[r.matGroup].push(cIdx, baseVertex + s, baseVertex + sn);
        }
      }
    }
    if (closeEnd) {
      const r = rings[rings.length - 1];
      const rStart = ringStarts[rings.length - 1];
      const cIdx = positions.length / 3;
      positions.push(r.cx, r.cy, r.cz);
      uvs.push(0.5, 1);
      skinIndices.push(r.boneA, r.boneB, 0, 0);
      skinWeights.push(r.wA, r.wB, 0, 0);
      for (let s = 0; s < segs; s++) {
        const sn = (s + 1) % segs;
        if (!reverseWinding) {
          groupTris[r.matGroup].push(cIdx, rStart + s, rStart + sn);
        } else {
          groupTris[r.matGroup].push(cIdx, rStart + sn, rStart + s);
        }
      }
    }
  };

  // 1. CONTINUOUS TORSO -> COLLARBONE -> NATURAL KOREAN NECK CHAIN (ascending +Y => reverseWinding=false)
  const wScale = isPrince ? 1.14 : 1.0;
  appendLoftChain(
    [
      { cx: 0, cy: 0.94, cz: 0.015, rx: 0.092 * wScale, ry: 0, rz: 0.072 * wScale, axis: 'y', boneA: B_HIPS, wA: 1.0, boneB: B_HIPS, wB: 0, matGroup: 1 },
      { cx: 0, cy: 1.01, cz: 0.020, rx: 0.102 * wScale, ry: 0, rz: 0.080 * wScale, axis: 'y', boneA: B_HIPS, wA: 0.85, boneB: B_SPINE, wB: 0.15, matGroup: 1 },
      { cx: 0, cy: 1.09, cz: 0.022, rx: 0.082 * (isPrince ? 1.16 : 1.0), ry: 0, rz: 0.064 * wScale, axis: 'y', boneA: B_HIPS, wA: 0.35, boneB: B_SPINE, wB: 0.65, matGroup: 1 },
      { cx: 0, cy: 1.17, cz: 0.018, rx: 0.088 * wScale, ry: 0, rz: 0.068 * wScale, axis: 'y', boneA: B_SPINE, wA: 0.45, boneB: B_SPINE1, wB: 0.55, matGroup: 1 },
      { cx: 0, cy: 1.25, cz: 0.010, rx: 0.106 * wScale, ry: 0, rz: 0.078 * wScale, axis: 'y', boneA: B_SPINE1, wA: 0.45, boneB: B_SPINE2, wB: 0.55, matGroup: 1 },
      { cx: 0, cy: 1.35, cz: 0.000, rx: 0.120 * wScale, ry: 0, rz: 0.084 * wScale, axis: 'y', boneA: B_SPINE2, wA: 0.90, boneB: B_SPINE1, wB: 0.10, matGroup: 1 },
      { cx: 0, cy: 1.42, cz: -0.014, rx: 0.114 * wScale, ry: 0, rz: 0.072 * wScale, axis: 'y', boneA: B_SPINE2, wA: 0.85, boneB: B_NECK, wB: 0.15, matGroup: isPrince ? 1 : 0 },
      { cx: 0, cy: 1.47, cz: -0.022, rx: 0.062, ry: 0, rz: 0.052, axis: 'y', boneA: B_SPINE2, wA: 0.45, boneB: B_NECK, wB: 0.55, matGroup: isPrince ? 1 : 0 },
      { cx: 0, cy: 1.52, cz: -0.021, rx: 0.043, ry: 0, rz: 0.041, axis: 'y', boneA: B_NECK, wA: 0.70, boneB: B_HEAD, wB: 0.30, matGroup: 0 },
      { cx: 0, cy: 1.58, cz: -0.012, rx: 0.042, ry: 0, rz: 0.042, axis: 'y', boneA: B_NECK, wA: 0.25, boneB: B_HEAD, wB: 0.75, matGroup: 0 },
    ],
    22,
    true,
    true,
    false
  );

  // 2. CONTINUOUS ARMS (Left ascending +X => reverse=true; Right descending -X => reverse=false)
  for (const [sign, sh, arm, farm, hand, mid] of [
    [1, B_LSH, B_LARM, B_LFARM, B_LHAND, B_LMID],
    [-1, B_RSH, B_RARM, B_RFARM, B_RHAND, B_RMID],
  ] as const) {
    const aScale = isPrince ? 1.12 : 0.96;
    appendLoftChain(
      [
        { cx: sign * 0.070, cy: 1.39, cz: -0.015, rx: 0, ry: 0.062 * aScale, rz: 0.060 * aScale, axis: 'x', boneA: B_SPINE2, wA: 0.75, boneB: sh, wB: 0.25, matGroup: 1 },
        { cx: sign * 0.152, cy: 1.438, cz: -0.050, rx: 0, ry: 0.045 * aScale, rz: 0.044 * aScale, axis: 'x', boneA: sh, wA: 0.45, boneB: arm, wB: 0.55, matGroup: 1 },
        { cx: sign * 0.220, cy: 1.438, cz: -0.050, rx: 0, ry: 0.036 * aScale, rz: 0.035 * aScale, axis: 'x', boneA: arm, wA: 1.0, boneB: arm, wB: 0, matGroup: isPrince ? 1 : 0 },
        { cx: sign * 0.350, cy: 1.438, cz: -0.050, rx: 0, ry: 0.032 * aScale, rz: 0.031 * aScale, axis: 'x', boneA: arm, wA: 0.9, boneB: farm, wB: 0.1, matGroup: isPrince ? 1 : 0 },
        { cx: sign * 0.430, cy: 1.438, cz: -0.050, rx: 0, ry: 0.030 * aScale, rz: 0.029 * aScale, axis: 'x', boneA: arm, wA: 0.5, boneB: farm, wB: 0.5, matGroup: isPrince ? 1 : 0 },
        { cx: sign * 0.570, cy: 1.438, cz: -0.050, rx: 0, ry: 0.027 * aScale, rz: 0.026 * aScale, axis: 'x', boneA: farm, wA: 1.0, boneB: farm, wB: 0, matGroup: isPrince ? 1 : 0 },
        { cx: sign * 0.713, cy: 1.438, cz: -0.050, rx: 0, ry: 0.020 * aScale, rz: 0.022 * aScale, axis: 'x', boneA: farm, wA: 0.45, boneB: hand, wB: 0.55, matGroup: 0 },
        { cx: sign * 0.770, cy: 1.438, cz: -0.048, rx: 0, ry: 0.015, rz: 0.024, axis: 'x', boneA: hand, wA: 0.75, boneB: mid, wB: 0.25, matGroup: 0 },
        { cx: sign * 0.820, cy: 1.436, cz: -0.046, rx: 0, ry: 0.011, rz: 0.017, axis: 'x', boneA: hand, wA: 0.35, boneB: mid, wB: 0.65, matGroup: 0 },
      ],
      14,
      true,
      true,
      sign > 0
    );
  }

  // 3. CONTINUOUS LEGS (Split clean vertical tights descending -Y => reverse=true, plus Foot forward +Z => reverse=false)
  for (const [sign, upleg, leg, foot, toe] of [
    [1, B_LUPLEG, B_LLEG, B_LFOOT, B_LTOE],
    [-1, B_RUPLEG, B_RLEG, B_RFOOT, B_RTOE],
  ] as const) {
    const lScale = isPrince ? 1.08 : 0.96;
    appendLoftChain(
      [
        { cx: sign * 0.082, cy: 1.00, cz: 0.012, rx: 0.068 * lScale, ry: 0, rz: 0.068 * lScale, axis: 'y', boneA: B_HIPS, wA: 0.55, boneB: upleg, wB: 0.45, matGroup: 2 },
        { cx: sign * 0.082, cy: 0.86, cz: 0.008, rx: 0.062 * lScale, ry: 0, rz: 0.062 * lScale, axis: 'y', boneA: upleg, wA: 0.9, boneB: B_HIPS, wB: 0.1, matGroup: 2 },
        { cx: sign * 0.082, cy: 0.68, cz: 0.008, rx: 0.050 * lScale, ry: 0, rz: 0.050 * lScale, axis: 'y', boneA: upleg, wA: 1.0, boneB: upleg, wB: 0, matGroup: 2 },
        { cx: sign * 0.082, cy: 0.529, cz: 0.008, rx: 0.043 * lScale, ry: 0, rz: 0.043 * lScale, axis: 'y', boneA: upleg, wA: 0.5, boneB: leg, wB: 0.5, matGroup: 2 },
        { cx: sign * 0.082, cy: 0.36, cz: -0.004, rx: 0.045 * lScale, ry: 0, rz: 0.046 * lScale, axis: 'y', boneA: leg, wA: 1.0, boneB: leg, wB: 0, matGroup: isPrince ? 3 : 2 },
        { cx: sign * 0.082, cy: 0.18, cz: -0.016, rx: 0.034 * lScale, ry: 0, rz: 0.035 * lScale, axis: 'y', boneA: leg, wA: 0.85, boneB: foot, wB: 0.15, matGroup: isPrince ? 3 : 2 },
        { cx: sign * 0.082, cy: 0.084, cz: -0.022, rx: 0.029 * lScale, ry: 0, rz: 0.031 * lScale, axis: 'y', boneA: leg, wA: 0.45, boneB: foot, wB: 0.55, matGroup: 3 },
      ],
      16,
      true,
      true,
      true
    );
    appendLoftChain(
      [
        { cx: sign * 0.082, cy: 0.048, cz: -0.020, rx: 0.030 * lScale, ry: 0.030, rz: 0, axis: 'z', boneA: leg, wA: 0.35, boneB: foot, wB: 0.65, matGroup: 3 },
        { cx: sign * 0.082, cy: 0.028, cz: 0.035, rx: 0.029 * lScale, ry: 0.028, rz: 0, axis: 'z', boneA: foot, wA: 0.65, boneB: toe, wB: 0.35, matGroup: 3 },
        { cx: sign * 0.082, cy: 0.018, cz: 0.105, rx: 0.026 * lScale, ry: 0.021, rz: 0, axis: 'z', boneA: foot, wA: 0.35, boneB: toe, wB: 0.65, matGroup: 3 },
        { cx: sign * 0.082, cy: 0.014, cz: 0.165, rx: 0.018 * lScale, ry: 0.014, rz: 0, axis: 'z', boneA: toe, wA: 1.0, boneB: toe, wB: 0, matGroup: 3 },
      ],
      14,
      true,
      true,
      false
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  const totalIdx = groupTris.reduce((s, g) => s + g.length, 0);
  const indexArr = new Uint32Array(totalIdx);
  geo.clearGroups();
  let off = 0;
  for (let g = 0; g < 4; g++) {
    const arr = groupTris[g];
    for (let k = 0; k < arr.length; k++) indexArr[off + k] = arr[k];
    geo.addGroup(off, arr.length, g);
    off += arr.length;
  }
  geo.setIndex(new THREE.BufferAttribute(indexArr, 1));
  geo.computeVertexNormals();
  return geo;
}

function buildPleatedTutu(
  tutuMat: THREE.MeshStandardMaterial,
  basqueMat: THREE.MeshStandardMaterial,
  outerRadiusCm: number,
  isPancake: boolean,
  castShadows: boolean
): THREE.Group {
  const group = new THREE.Group();
  const layers = isPancake
    ? [
        { rIn: 9.5, rOut: outerRadiusCm, yOff: 1.2, drop: 2.0, pleats: 24, amp: 1.25 },
        { rIn: 9.2, rOut: outerRadiusCm * 0.87, yOff: -0.4, drop: 4.4, pleats: 20, amp: 1.05 },
        { rIn: 8.8, rOut: outerRadiusCm * 0.72, yOff: -1.8, drop: 6.2, pleats: 18, amp: 0.85 },
      ]
    : [
        // 로맨틱 튀튀는 종아리 길이(밑단이 바닥에서 약 0.6m). 기존 14cm 드롭은 허벅지 길이였다.
        { rIn: 9.2, rOut: outerRadiusCm, yOff: 1.5, drop: 34.0, pleats: 22, amp: 1.4 },
        { rIn: 9.0, rOut: outerRadiusCm * 0.85, yOff: -0.2, drop: 36.0, pleats: 18, amp: 1.15 },
        { rIn: 8.6, rOut: outerRadiusCm * 0.68, yOff: -1.8, drop: 28.0, pleats: 16, amp: 0.85 },
      ];

  for (const layer of layers) {
    const geo = new THREE.RingGeometry(layer.rIn, layer.rOut, 56, 4);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const frac = Math.max(0, Math.min(1, (r - layer.rIn) / Math.max(1, layer.rOut - layer.rIn)));
      const ang = Math.atan2(z, x);
      const ripple = Math.sin(ang * layer.pleats) * layer.amp * (frac * frac);
      const sag = -layer.drop * Math.pow(frac, 1.35);
      pos.setY(i, layer.yOff + sag + ripple);
      const rScale = 1 + 0.032 * Math.sin(ang * layer.pleats) * frac;
      pos.setX(i, x * rScale);
      pos.setZ(i, z * rScale);
    }
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, tutuMat);
    mesh.castShadow = castShadows; // 군무 튀튀 18명분 그림자 패스를 줄인다(주역만 캐스팅)
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  const basque = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 11.4, 6.8, 24), basqueMat);
  basque.position.y = 2.4;
  basque.castShadow = castShadows;
  group.add(basque);

  return group;
}

function findBoneBySuffix(root: THREE.Object3D, suffix: string): THREE.Object3D | undefined {
  let found: THREE.Object3D | undefined;
  root.traverse((obj) => {
    if (!found && (obj.name === suffix || obj.name === `mixamorig${suffix}` || obj.name === `mixamorig:${suffix}`)) {
      found = obj;
    }
  });
  return found;
}

/**
 * Attaches a seamless 1-mesh SkinnedMesh Korean human ballet body + refined Korean stage head/hair
 * directly to Xbot.glb's upright Mixamo skeleton.
 */
export function dressHumanPerformer(
  root: THREE.Group,
  role: BalletAvatarRole,
  dancerIndex: number
): DressedAvatarRefs {
  let origSkin: THREE.SkinnedMesh | null = null;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.visible = false;
      if (!origSkin && (mesh as THREE.SkinnedMesh).isSkinnedMesh) {
        origSkin = mesh as THREE.SkinnedMesh;
      }
    }
  });

  if (!origSkin) {
    throw new Error('Skeleton SkinnedMesh not found');
  }
  const refSkin = origSkin as THREE.SkinnedMesh;

  const isClara = role === 'clara';
  const isPrince = role === 'prince';

  const skinMat = new THREE.MeshStandardMaterial({
    color: KOREAN_SKIN_HEX,
    roughness: 0.64,
    metalness: 0.0,
    emissive: 0x3b1e14,
    emissiveIntensity: 0.16,
  });

  const headFaceMat = new THREE.MeshStandardMaterial({
    map: createKoreanFaceTexture(isPrince),
    roughness: 0.62,
    metalness: 0.0,
    emissive: 0x381c12,
    emissiveIntensity: 0.16,
  });

  const bodiceColor = isClara ? 0xfff5e8 : isPrince ? 0xbe1d3c : 0xddeeff;
  const bodiceMat = new THREE.MeshStandardMaterial({
    color: bodiceColor,
    roughness: isPrince ? 0.52 : 0.44,
    metalness: 0.06,
    emissive: bodiceColor,
    emissiveIntensity: isPrince ? 0.18 : 0.16,
  });

  const tightsMat = new THREE.MeshStandardMaterial({
    color: isPrince ? 0xf5f1e9 : 0xfff2f6,
    roughness: 0.64,
    metalness: 0.0,
    emissive: isPrince ? 0x2d2720 : 0x3a222b,
    emissiveIntensity: 0.14,
  });

  const shoeMat = new THREE.MeshStandardMaterial({
    color: isPrince ? 0x1b1723 : 0xf4b9ca,
    roughness: isPrince ? 0.36 : 0.48,
    metalness: isPrince ? 0.16 : 0.04,
    emissive: isPrince ? 0x0b0810 : 0x45222d,
    emissiveIntensity: 0.12,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf5d273,
    roughness: 0.28,
    metalness: 0.74,
    emissive: 0x856014,
    emissiveIntensity: 0.18,
  });

  // Bind seamless Korean human SkinnedMesh in meter space directly onto Xbot's skeleton!
  const bodyGeo = buildSeamlessKoreanBodyGeometry(refSkin.skeleton, isPrince);
  const bodySkinnedMesh = new THREE.SkinnedMesh(bodyGeo, [skinMat, bodiceMat, tightsMat, shoeMat]);
  bodySkinnedMesh.castShadow = true;
  bodySkinnedMesh.receiveShadow = true;
  bodySkinnedMesh.frustumCulled = false;
  bodySkinnedMesh.bind(refSkin.skeleton, new THREE.Matrix4());
  root.add(bodySkinnedMesh);

  // Korean Hair & Head Details (inside Armature Head bone -> cm units!)
  const head = findBoneBySuffix(root, 'Head');
  const spine2 = findBoneBySuffix(root, 'Spine2');
  const hips = findBoneBySuffix(root, 'Hips');

  const koreanHairPalette = [0x1c1514, 0x241a18, 0x181312, 0x2b1e1a];
  const hairHex = isClara ? 0x1c1514 : isPrince ? 0x201715 : koreanHairPalette[dancerIndex % koreanHairPalette.length];
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairHex,
    roughness: 0.56,
    metalness: 0.04,
    emissive: hairHex,
    emissiveIntensity: 0.08,
  });

  if (head) {
    // Center lowered to y=5.2cm so chin (y_world ~1.54m) meets neck smoothly with natural Korean proportions!
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(10.0, 28, 22), headFaceMat);
    headMesh.position.set(0, 5.2, 0.2);
    headMesh.scale.set(0.92, 1.06, 0.96);
    headMesh.rotation.y = -Math.PI / 2;
    headMesh.castShadow = true;
    headMesh.receiveShadow = false;
    head.add(headMesh);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(1.05, 10, 8), skinMat);
    nose.position.set(0, 4.4, 10.0);
    nose.scale.set(0.82, 0.88, 0.92);
    head.add(nose);

    const irisMat = new THREE.MeshStandardMaterial({ color: '#1b110f', roughness: 0.2, metalness: 0.05 });
    const sparkleMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const blushMat = new THREE.MeshStandardMaterial({
      color: isPrince ? '#f09c96' : '#ff8ca0',
      roughness: 0.78,
      emissive: '#a84254',
      emissiveIntensity: 0.14,
    });
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(1.18, 12, 10), irisMat);
      eye.position.set(side * 3.1, 5.6, 8.95);
      eye.scale.set(0.95, 1.08, 0.45);
      head.add(eye);

      const catchlight = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), sparkleMat);
      catchlight.position.set(side * 3.4, 6.0, 9.48);
      head.add(catchlight);

      const cheek = new THREE.Mesh(new THREE.SphereGeometry(1.75, 10, 8), blushMat);
      cheek.position.set(side * 4.9, 3.0, 8.05);
      cheek.scale.set(1.15, 0.72, 0.42);
      head.add(cheek);
    }

    const hairCrown = new THREE.Mesh(
      new THREE.SphereGeometry(10.4, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.6),
      hairMat
    );
    hairCrown.position.set(0, 5.8, -0.7);
    hairCrown.rotation.x = 0.46; // Tilted cleanly back behind hairline -> forehead & eyes 100% open!
    hairCrown.scale.set(0.94, 1.06, 0.98);
    head.add(hairCrown);

    for (const side of [-1, 1]) {
      const sideStrand = new THREE.Mesh(new THREE.SphereGeometry(4.4, 14, 10), hairMat);
      sideStrand.position.set(side * 6.3, 10.4, 3.3);
      sideStrand.scale.set(0.85, 0.72, 0.72);
      sideStrand.rotation.z = side * -0.45;
      head.add(sideStrand);
    }

    if (!isPrince) {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(5.1, 18, 14), hairMat);
      bun.position.set(0, 14.0, -6.2);
      bun.scale.set(1.0, 0.92, 0.94);
      bun.castShadow = true;
      head.add(bun);

      if (isClara) {
        const tiaraArc = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.65, 8, 22, Math.PI * 1.1), goldMat);
        tiaraArc.position.set(0, 14.2, 2.0);
        tiaraArc.rotation.x = 0.5;
        tiaraArc.rotation.z = -Math.PI * 0.05;
        head.add(tiaraArc);

        const star = new THREE.Mesh(new THREE.OctahedronGeometry(1.5, 0), goldMat);
        star.position.set(0, 16.4, 4.5);
        head.add(star);
      }
    } else {
      for (const side of [-1, 1]) {
        const temple = new THREE.Mesh(new THREE.SphereGeometry(4.2, 12, 10), hairMat);
        temple.position.set(side * 8.1, 8.2, 0.2);
        temple.scale.set(0.55, 1.15, 0.85);
        head.add(temple);
      }
      const circlet = new THREE.Mesh(new THREE.TorusGeometry(9.6, 0.65, 8, 26), goldMat);
      circlet.position.set(0, 11.8, -0.3);
      circlet.rotation.x = Math.PI / 2 - 0.16;
      head.add(circlet);
    }
  }

  const tutuColor = isClara ? 0xfff7ec : 0xebf5ff;
  const tutuMat = !isPrince
    ? new THREE.MeshStandardMaterial({
        color: tutuColor,
        roughness: 0.72,
        metalness: 0.02,
        emissive: tutuColor,
        emissiveIntensity: 0.18,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
      })
    : undefined;

  const ribbonMat = !isPrince
    ? new THREE.MeshStandardMaterial({
        color: isClara ? 0xf7d577 : 0xbddcff,
        roughness: 0.36,
        metalness: 0.18,
        emissive: isClara ? 0x6e5010 : 0x264466,
        emissiveIntensity: 0.14,
      })
    : undefined;

  let tutuGroup: THREE.Group | undefined;
  if (hips) {
    if (!isPrince && tutuMat && ribbonMat) {
      const tutu = buildPleatedTutu(tutuMat, isClara ? bodiceMat : ribbonMat, isClara ? 42 : 36, isClara, isClara);
      tutu.position.y = -2.2;
      hips.add(tutu);
      tutuGroup = tutu;

      if (!isClara && head) {
        const band = new THREE.Mesh(new THREE.TorusGeometry(5.0, 0.7, 8, 20), ribbonMat);
        band.position.set(0, 13.6, -5.2);
        band.rotation.x = Math.PI / 2 - 0.55;
        head.add(band);
      }
    } else if (isPrince) {
      const goldBelt = new THREE.Mesh(new THREE.CylinderGeometry(9.8, 10.4, 3.2, 22), goldMat);
      goldBelt.position.y = 3.2;
      goldBelt.scale.set(1.08, 1.0, 0.84);
      hips.add(goldBelt);

      const coatTail = new THREE.Mesh(new THREE.CylinderGeometry(10.0, 12.8, 12.0, 22, 1, true), bodiceMat);
      coatTail.material.side = THREE.DoubleSide;
      coatTail.position.y = -4.2;
      hips.add(coatTail);
    }
  }

  if (isPrince && spine2) {
    for (let k = 0; k < 3; k++) {
      const frog = new THREE.Mesh(new THREE.BoxGeometry(10.2, 1.0, 1.4), goldMat);
      frog.position.set(0, 5.5 - k * 4.2, 8.6);
      spine2.add(frog);
    }
    for (const side of [-1, 1]) {
      const ep = new THREE.Mesh(new THREE.SphereGeometry(4.4, 12, 10), goldMat);
      ep.position.set(side * 12.2, 11.2, -1.8);
      ep.scale.set(1.25, 0.5, 0.9);
      spine2.add(ep);
    }
  }

  return {
    bodiceMat,
    tutuMat,
    ribbonMat,
    tutuGroup,
    bodyMesh: bodySkinnedMesh,
  };
}
