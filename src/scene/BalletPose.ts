import * as THREE from 'three';
import type { MocapClipId } from './MocapLibrary';

/** 02_STAGE_AND_PHYSICS_CONFIG.json 기준 턴아웃(모캡 관절 왜곡이 나지 않는 자연스러운 외회전 각도) */
const TURNOUT_RAD = THREE.MathUtils.degToRad(42);
const EPAULEMENT_RAD = THREE.MathUtils.degToRad(18);
/** 문서 스폿팅 커브: 머리는 0.72까지 정지, 0.72~0.92에 0→360° 스냅 */
const SPOT_HOLD = 0.72;
const SPOT_SNAP_END = 0.92;
/** 목 가동범위: 문서의 0.72(≈259°)는 사람 목이 못 따라가서 몸 대비 비틀림을 제한 */
const NECK_LIMIT_RAD = THREE.MathUtils.degToRad(115);

/**
 * 모캡(CMU 05_xx)은 현대무용 자세라 무릎이 35~45° 굽고 고개가 15~29° 숙여 있다(측정값).
 * 아래 표는 클립별로 그 자세를 얼마나 바로잡을지(0~1)다.
 */
const TURNOUT_BY_CLIP: Record<MocapClipId, number> = {
  idle: 0.75,
  walk: 0,
  run: 0,
  ballet_pirouette: 0.25,
  ballet_arabesque: 0.3,
  ballet_alaseconde: 0.15,
  ballet_glissade: 0.15,
  ballet_grand_jete: 0.15,
};
const EPAULEMENT_BY_CLIP: Record<MocapClipId, number> = {
  idle: 1,
  walk: 0,
  run: 0,
  ballet_pirouette: 0,
  ballet_arabesque: 0.4,
  ballet_alaseconde: 0.2,
  ballet_glissade: 0.25,
  ballet_grand_jete: 0,
};
/** 디딤다리(바닥에 닿은 다리) 무릎 펴기 */
const STRAIGHT_KNEE_BY_CLIP: Record<MocapClipId, number> = {
  idle: 0,
  walk: 0,
  run: 0,
  ballet_pirouette: 0.4,
  ballet_arabesque: 0.4,
  ballet_alaseconde: 0.25,
  ballet_glissade: 0.3,
  ballet_grand_jete: 0.1,
};
/** 상체 앞기울임 줄이기 */
const TRUNK_UPRIGHT_BY_CLIP: Record<MocapClipId, number> = {
  idle: 0,
  walk: 0,
  run: 0.2,
  ballet_pirouette: 0.4,
  ballet_arabesque: 0.3,
  ballet_alaseconde: 0.3,
  ballet_glissade: 0.4,
  ballet_grand_jete: 0.2,
};

const BONE_NAMES = [
  'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase',
  'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase',
  'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
  'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
] as const;
type BoneName = (typeof BONE_NAMES)[number];

/** idle 클립일 때 휴지 자세(곧게 선 자세)로 되돌릴 뼈 */
const STAND_BONES: BoneName[] = [
  'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase',
  'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase',
];

export interface LimbLengths {
  leg1: number;
  leg2: number;
  arm1: number;
  arm2: number;
}

export interface PoseRig {
  bones: Partial<Record<BoneName, THREE.Object3D>>;
  rest: Partial<Record<BoneName, THREE.Quaternion>>;
  hips?: THREE.Object3D;
  headRestQ: THREE.Quaternion;
  spin: { init: boolean; prev: number; unwrapped: number; omega: number; dir: number };
  /** IK용 팔다리 길이(m) — 휴지 포즈에서 측정 */
  len: LimbLengths;
  /** 동작 전환 스냅샷 블렌딩: 전환 시점의 전 본 회전을 저장해 두고 목표 포즈로 SLERP */
  last: THREE.Quaternion[];
  snap: THREE.Quaternion[];
  lastValid: boolean;
  blending: boolean;
  blendT: number;
  blendDur: number;
}

function findBone(root: THREE.Object3D, suffix: string): THREE.Object3D | undefined {
  let found: THREE.Object3D | undefined;
  root.traverse((o) => {
    if (!found && (o.name === suffix || o.name === `mixamorig${suffix}` || o.name === `mixamorig:${suffix}`)) found = o;
  });
  return found;
}

/** 모델이 아직 회전/이동 전(휴지 포즈)일 때 한 번 호출 */
export function createPoseRig(model: THREE.Object3D): PoseRig {
  model.updateMatrixWorld(true);
  const bones: PoseRig['bones'] = {};
  const rest: PoseRig['rest'] = {};
  for (const n of BONE_NAMES) {
    const b = findBone(model, n);
    if (b) {
      bones[n] = b;
      rest[n] = b.quaternion.clone();
    }
  }
  const headRestQ = new THREE.Quaternion();
  bones.Head?.getWorldQuaternion(headRestQ);
  const dist = (a?: THREE.Object3D, b?: THREE.Object3D) => {
    if (!a || !b) return 0.4;
    return a.getWorldPosition(new THREE.Vector3()).distanceTo(b.getWorldPosition(new THREE.Vector3()));
  };
  const len: LimbLengths = {
    leg1: dist(bones.LeftUpLeg, bones.LeftLeg),
    leg2: dist(bones.LeftLeg, bones.LeftFoot),
    arm1: dist(bones.LeftArm, bones.LeftForeArm),
    arm2: dist(bones.LeftForeArm, bones.LeftHand),
  };
  return {
    bones,
    rest,
    hips: bones.Hips,
    headRestQ,
    spin: { init: false, prev: 0, unwrapped: 0, omega: 0, dir: 1 },
    len,
    last: BONE_NAMES.map(() => new THREE.Quaternion()),
    snap: BONE_NAMES.map(() => new THREE.Quaternion()),
    lastValid: false,
    blending: false,
    blendT: 0,
    blendDur: 0.45,
  };
}

/** 동작이 바뀌는 순간 호출: 직전 프레임의 전 본 회전을 스냅샷으로 잡고 dur초 동안 smoothstep SLERP로 새 포즈에 합친다. */
export function beginPoseBlend(p: PoseRig, dur = 0.45): void {
  if (!p.lastValid) return;
  for (let i = 0; i < p.last.length; i++) p.snap[i].copy(p.last[i]);
  p.blending = true;
  p.blendT = 0;
  p.blendDur = dur;
}

const Q_A = new THREE.Quaternion();
const Q_W = new THREE.Quaternion();
const Q_P = new THREE.Quaternion();
const V_A = new THREE.Vector3();
const V_B = new THREE.Vector3();
const V_C = new THREE.Vector3();
const V_AXIS = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, 1);
const AX_X = new THREE.Vector3();
const AX_Z = new THREE.Vector3();

const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const rad = THREE.MathUtils.degToRad;

/** 월드 기준 axis로 bone을 ang만큼 더 회전(조상 행렬은 getWorldQuaternion이 매번 새로 계산). */
function rotateWorld(bone: THREE.Object3D, axis: THREE.Vector3, ang: number): void {
  if (Math.abs(ang) < 1e-5 || !bone.parent) return;
  bone.getWorldQuaternion(Q_W);
  bone.parent.getWorldQuaternion(Q_P);
  Q_A.setFromAxisAngle(axis, ang).multiply(Q_W);
  bone.quaternion.copy(Q_P.invert().multiply(Q_A));
}

function twistLeg(up: THREE.Object3D, knee: THREE.Object3D, ang: number): void {
  up.getWorldPosition(V_A);
  knee.getWorldPosition(V_B);
  V_AXIS.copy(V_B).sub(V_A).normalize();
  rotateWorld(up, V_AXIS, ang);
}

/** 무릎을 f만큼 펴서 정강이를 허벅지 방향으로 되돌린다(무릎 과신전은 만들지 않음). */
function straightenKnee(up: THREE.Object3D, knee: THREE.Object3D, foot: THREE.Object3D, f: number): void {
  up.getWorldPosition(V_A);
  knee.getWorldPosition(V_B);
  foot.getWorldPosition(V_C);
  V_C.sub(V_B).normalize();
  V_B.sub(V_A).normalize();
  const ang = Math.acos(THREE.MathUtils.clamp(V_B.dot(V_C), -1, 1));
  V_AXIS.crossVectors(V_B, V_C);
  if (V_AXIS.lengthSq() < 1e-8) return;
  rotateWorld(knee, V_AXIS.normalize(), -ang * f);
}

const CLIP_IDS = Object.keys(TURNOUT_BY_CLIP) as MocapClipId[];

function weightedClip(actions: Record<MocapClipId, THREE.AnimationAction>, table: Record<MocapClipId, number>): number {
  let wSum = 0;
  let v = 0;
  for (const id of CLIP_IDS) {
    const w = actions[id].getEffectiveWeight();
    wSum += w;
    v += w * table[id];
  }
  return wSum > 1e-4 ? v / wSum : 0;
}

/**
 * 폴 드 브라 기본 자세(bras bas): 팔을 몸 앞쪽 아래로 둥글게 내리고 팔꿈치를 살짝 굽힌 타원.
 * 휴지(T) 포즈에서 시작해 루트 기준 축으로 돌리므로 댄서가 어디를 보든 같은 모양이다.
 */
const ARM_TMP = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];

function ovalArm(p: PoseRig, side: 1 | -1, w: number): void {
  const s = side === 1 ? 'Left' : 'Right';
  const sh = p.bones[`${s}Shoulder` as BoneName];
  const arm = p.bones[`${s}Arm` as BoneName];
  const fore = p.bones[`${s}ForeArm` as BoneName];
  const hand = p.bones[`${s}Hand` as BoneName];
  if (!arm || !fore || !hand || w < 1e-3) return;
  const mocap = ARM_TMP;
  if (sh) mocap[3].copy(sh.quaternion);
  mocap[0].copy(arm.quaternion);
  mocap[1].copy(fore.quaternion);
  mocap[2].copy(hand.quaternion);

  if (sh) {
    sh.quaternion.copy(p.rest[`${s}Shoulder` as BoneName]!);
    rotateWorld(sh, AX_Z, -side * rad(14)); // 어깨선을 부드럽게 내려 옷걸이 각짐 방지
  }
  arm.quaternion.copy(p.rest[`${s}Arm` as BoneName]!);
  rotateWorld(arm, AX_Z, -side * rad(54)); // 어깨 14° + 팔 54° = 68°
  rotateWorld(arm, AX_X, -rad(20)); // 살짝 앞으로
  fore.quaternion.copy(p.rest[`${s}ForeArm` as BoneName]!);
  rotateWorld(fore, AX_X, -rad(28)); // 팔꿈치를 앞으로 굽힘
  rotateWorld(fore, AX_Z, -side * rad(12)); // 손을 몸 쪽으로 모음
  hand.quaternion.copy(p.rest[`${s}Hand` as BoneName]!);

  if (sh) sh.quaternion.copy(mocap[3].slerp(sh.quaternion, w));
  arm.quaternion.copy(mocap[0].slerp(arm.quaternion, w));
  fore.quaternion.copy(mocap[1].slerp(fore.quaternion, w));
  hand.quaternion.copy(mocap[2].slerp(hand.quaternion, w));
}

// ───────────────────────── 프로시저럴 포즈 (피루엣·아라베스크) ─────────────────────────
// 모캡 위에 오프셋을 덧칠하면 관절이 꼬여서, 이 두 동작은 휴지 포즈에서 시작해 IK로 "절대 포즈"를 만든 뒤
// 현재 포즈(스냅샷)에서 0.3초 smoothstep SLERP로 합친다. 팔다리 목표는 전부 댄서 루트 기준 좌표(+x 왼쪽, +z 앞, +y 위).

export type ProcKind = 'arabesque' | 'pirouette' | 'jump';
export type ProcVariant = 'stand' | 'plie' | 'passe' | 'arabesque' | 'jumpPrep' | 'airLeap' | 'airTour' | 'land';

export interface ProcParams {
  kind: ProcKind;
  /** 프로시저럴 가중치 0..1(이미 smoothstep 적용) */
  w: number;
  /** 곡 시간(호흡 모션용) */
  t: number;
  a: ProcVariant;
  b: ProcVariant;
  mix: number;
  /** 점프: 플리에 깊이 0..1(높이에 비례) */
  depth?: number;
  /** 피루엣: 현재 회전 진행도 u(0..1)와 회전 시작 시 몸의 방향 */
  spot?: { u: number; baseYaw: number };
}

const PIROUETTE = { prep: 0.2, spin: 2.4, land: 0.2, hold: 0.6, turns: 2 };
export const PIROUETTE_CYCLE = PIROUETTE.prep + PIROUETTE.spin + PIROUETTE.land + PIROUETTE.hold;

const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const smoothstep01 = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

/** 피루엣 한 사이클: 준비 플리에 0.2s → 파세 회전 2.4s(2바퀴) → 착지 플리에 0.2s → 5번 서기 0.6s */
export function pirouetteProgram(t: number): { a: ProcVariant; b: ProcVariant; mix: number; angle: number; u: number } {
  const tc = ((t % PIROUETTE_CYCLE) + PIROUETTE_CYCLE) % PIROUETTE_CYCLE;
  const segs: Array<[number, ProcVariant]> = [
    [0, 'plie'],
    [PIROUETTE.prep, 'passe'],
    [PIROUETTE.prep + PIROUETTE.spin, 'plie'],
    [PIROUETTE.prep + PIROUETTE.spin + PIROUETTE.land, 'stand'],
  ];
  let i = 0;
  while (i + 1 < segs.length && tc >= segs[i + 1][0]) i++;
  const prev = segs[(i + segs.length - 1) % segs.length][1];
  const into = tc - segs[i][0];
  // 구간이 바뀐 직후 0.12초 동안 이전 자세에서 부드럽게 넘어온다
  const mix = into < 0.12 ? smoothstep01(into / 0.12) : 1;
  const s = Math.min(1, Math.max(0, (tc - PIROUETTE.prep) / PIROUETTE.spin));
  const angle = Math.PI * 2 * PIROUETTE.turns * easeInOutCubic(s);
  const u = (((angle / (Math.PI * 2)) % 1) + 1) % 1;
  return { a: prev, b: segs[i][1], mix, angle, u };
}

const PROC_BONES: BoneName[] = [
  'Spine',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase',
  'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase',
  'LeftArm', 'LeftForeArm', 'LeftHand',
  'RightArm', 'RightForeArm', 'RightHand',
];

interface LegT {
  offset: THREE.Vector3;
  pole: THREE.Vector3;
  toe: 'point' | 'flat';
}
interface ArmT {
  offset: THREE.Vector3;
  pole: THREE.Vector3;
}
interface PoseDef {
  legL: LegT;
  legR: LegT;
  armL: ArmT;
  armR: ArmT;
  lean: number;
}

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const FLAT_FOOT_YAW = rad(70);

function variantDef(v: ProcVariant, L: LimbLengths, breath: number, depth = 0.33): PoseDef {
  const LL = L.leg1 + L.leg2;
  const AL = L.arm1 + L.arm2;
  const straight = (s: 1 | -1): LegT => ({ offset: v3(-s * 0.04, -0.999 * LL, 0), pole: v3(0, 0, 1), toe: 'flat' });
  // 1번 포지션: 손이 배꼽 높이 앞에서 둥근 타원(팔꿈치는 바깥·아래)
  const first = (s: 1 | -1): ArmT => ({ offset: v3(-s * 0.13, -0.26 + 0.012 * breath, 0.42), pole: v3(s * 0.9, -0.35, -0.1) });

  switch (v) {
    case 'stand':
      return { legL: straight(1), legR: straight(-1), armL: first(1), armR: first(-1), lean: 0 };
    case 'plie': // 턴아웃 데미 플리에: 무릎이 발끝 방향(바깥·앞)으로
      return {
        legL: { offset: v3(-0.04, -(0.985 - 0.14 * depth) * LL, 0), pole: v3(0.9, 0, 0.4), toe: 'flat' },
        legR: { offset: v3(0.04, -(0.985 - 0.14 * depth) * LL, 0), pole: v3(-0.9, 0, 0.4), toe: 'flat' },
        armL: first(1),
        armR: first(-1),
        lean: 0,
      };
    case 'passe': // 왼발이 오른 무릎 옆(파세), 오른다리는 곧게 지지
      return {
        legL: { offset: v3(-0.18, -L.leg1 * 0.98, 0.07), pole: v3(0.95, 0.1, 0.25), toe: 'point' },
        legR: { offset: v3(0, -0.999 * LL, 0), pole: v3(0, 0, 1), toe: 'flat' },
        armL: first(1),
        armR: first(-1),
        lean: 0,
      };
    case 'jumpPrep': {
      // 도약 직전: 깊이 ∝ 점프 높이의 플리에 + 팔을 아래·뒤로 반동(스윙)
      const f = 0.985 - 0.14 * depth;
      const low = (s: 1 | -1): ArmT => ({ offset: v3(s * 0.12, -0.85 * AL, -0.3 * AL), pole: v3(s * 0.5, -0.3, -0.6) });
      return {
        legL: { offset: v3(-0.04, -f * LL, 0), pole: v3(0.9, 0, 0.4), toe: 'flat' },
        legR: { offset: v3(0.04, -f * LL, 0), pole: v3(-0.9, 0, 0.4), toe: 'flat' },
        armL: low(1),
        armR: low(-1),
        lean: 0.12 * depth,
      };
    }
    case 'airLeap': {
      // 그랑 제테: 앞다리 앞으로·뒷다리 뒤로 약 80° 일직선(발끝 포인트), 팔은 둥글게 위로
      const up = (s: 1 | -1): ArmT => ({ offset: v3(-s * 0.1, 0.35, 0.4), pole: v3(s * 0.8, 0.5, -0.1) });
      return {
        legL: { offset: v3(0.04, -0.14, 0.99).normalize().multiplyScalar(0.999 * LL), pole: v3(0, 1, 0), toe: 'point' },
        legR: { offset: v3(-0.04, -0.14, -0.99).normalize().multiplyScalar(0.999 * LL), pole: v3(0, 1, 0), toe: 'point' },
        armL: up(1),
        armR: up(-1),
        lean: 0.05,
      };
    }
    case 'airTour': {
      // 투르 앙 레르/소테: 두 다리를 모아 쭉 펴고 발끝 포인트, 팔은 1번 포지션을 높이
      const hi = (s: 1 | -1): ArmT => ({ offset: v3(-s * 0.1, 0.12, 0.4), pole: v3(s * 0.9, -0.2, -0.1) });
      return {
        legL: { offset: v3(-0.03, -0.999 * LL, 0), pole: v3(0, 0, 1), toe: 'point' },
        legR: { offset: v3(0.03, -0.999 * LL, 0), pole: v3(0, 0, 1), toe: 'point' },
        armL: hi(1),
        armR: hi(-1),
        lean: 0,
      };
    }
    case 'land': {
      // 착지 충격 흡수: 깊이 ∝ 점프 높이의 플리에, 팔은 1번 포지션으로 내려옴
      const f = 0.985 - 0.14 * depth;
      return {
        legL: { offset: v3(-0.04, -f * LL, 0), pole: v3(0.9, 0, 0.4), toe: 'flat' },
        legR: { offset: v3(0.04, -f * LL, 0), pole: v3(-0.9, 0, 0.4), toe: 'flat' },
        armL: first(1),
        armR: first(-1),
        lean: 0.08 * depth,
      };
    }
    case 'arabesque': {
      // 오른다리 지지(곧게), 왼다리는 뒤로 약 80° 일직선(무릎·발끝 포인트), 상체 ≈11° 앞으로
      const back = v3(0.12, -0.17, -0.98).normalize().multiplyScalar(0.999 * LL);
      return {
        legL: { offset: back, pole: v3(0, 0, 1), toe: 'point' },
        legR: { offset: v3(0, -0.999 * LL, 0), pole: v3(0, 0, 1), toe: 'flat' },
        armR: { offset: v3(-0.02, 0.07 + 0.01 * breath, 0.99 * AL), pole: v3(0, 1, 0) },
        armL: { offset: v3(0.9 * AL, 0.08, -0.3 * AL), pole: v3(0, -1, 0) },
        lean: 0.2 + 0.015 * breath,
      };
    }
  }
}

const V_H = new THREE.Vector3();
const V_T = new THREE.Vector3();
const V_M = new THREE.Vector3();
const V_D = new THREE.Vector3();
const V_P = new THREE.Vector3();
const V_THIGH = new THREE.Vector3();
const V_SHIN = new THREE.Vector3();
const V_CUR = new THREE.Vector3();
const V_CHILD = new THREE.Vector3();
const V_THIGH2 = new THREE.Vector3();
const V_SHIN2 = new THREE.Vector3();
const V_TOE = new THREE.Vector3();
const SNAP_Q: Record<string, THREE.Quaternion> = {};

/** bone이 child를 향하는 방향이 dir이 되도록 회전 */
function aimBone(bone: THREE.Object3D, child: THREE.Object3D, dir: THREE.Vector3): void {
  bone.getWorldPosition(V_CUR);
  child.getWorldPosition(V_CHILD);
  V_CHILD.sub(V_CUR).normalize();
  const ang = Math.acos(THREE.MathUtils.clamp(V_CHILD.dot(dir), -1, 1));
  if (ang < 1e-4) return;
  V_AXIS.crossVectors(V_CHILD, dir);
  if (V_AXIS.lengthSq() < 1e-10) return;
  rotateWorld(bone, V_AXIS.normalize(), ang);
}

/** 2본 IK: 관절 H에서 목표 T까지, 길이 L1+L2, 중간 관절은 pole 쪽으로 굽는다. 결과 방향을 V_THIGH/V_SHIN에 넣는다. */
function twoBoneIK(H: THREE.Vector3, T: THREE.Vector3, L1: number, L2: number, pole: THREE.Vector3): void {
  V_D.copy(T).sub(H);
  const full = V_D.length();
  V_D.normalize();
  const d = THREE.MathUtils.clamp(full, Math.abs(L1 - L2) + 1e-3, L1 + L2 - 1e-3);
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  V_P.copy(pole).addScaledVector(V_D, -pole.dot(V_D));
  if (V_P.lengthSq() < 1e-8) V_P.set(0, 0, 1).addScaledVector(V_D, -V_D.z);
  V_P.normalize();
  V_M.copy(H).addScaledVector(V_D, a).addScaledVector(V_P, h);
  V_THIGH.copy(V_M).sub(H).normalize();
  V_SHIN.copy(H).addScaledVector(V_D, d).sub(V_M).normalize();
}

/** 휴지 포즈에서 시작해 def의 절대 포즈를 만든다(본 로컬 회전을 직접 덮어씀). */
function poseFromRest(p: PoseRig, def: PoseDef, rootQ: THREE.Quaternion): void {
  const b = p.bones;
  for (const n of PROC_BONES) if (b[n]) b[n]!.quaternion.copy(p.rest[n]!);
  if (b.Spine) rotateWorld(b.Spine, AX_X, def.lean);

  for (const side of [1, -1] as const) {
    const s = side === 1 ? 'Left' : 'Right';
    const up = b[`${s}UpLeg` as BoneName];
    const knee = b[`${s}Leg` as BoneName];
    const foot = b[`${s}Foot` as BoneName];
    const toe = b[`${s}ToeBase` as BoneName];
    const leg = side === 1 ? def.legL : def.legR;
    if (up && knee && foot && toe) {
      up.getWorldPosition(V_H);
      V_T.copy(leg.offset).applyQuaternion(rootQ).add(V_H);
      twoBoneIK(V_H, V_T, p.len.leg1, p.len.leg2, V_P.copy(leg.pole).applyQuaternion(rootQ));
      const thigh = V_THIGH2.copy(V_THIGH);
      const shin = V_SHIN2.copy(V_SHIN);
      aimBone(up, knee, thigh);
      if (leg.toe === 'flat') twistLeg(up, knee, -side * TURNOUT_RAD); // 지지다리 턴아웃
      aimBone(knee, foot, shin);
      if (leg.toe === 'point') V_CUR.copy(shin); // 발등·발끝이 정강이와 일직선
      else V_CUR.set(side * Math.sin(FLAT_FOOT_YAW), 0, Math.cos(FLAT_FOOT_YAW)).applyQuaternion(rootQ);
      aimBone(foot, toe, V_TOE.copy(V_CUR));
    }

    const arm = b[`${s}Arm` as BoneName];
    const fore = b[`${s}ForeArm` as BoneName];
    const hand = b[`${s}Hand` as BoneName];
    const at = side === 1 ? def.armL : def.armR;
    if (arm && fore && hand) {
      arm.getWorldPosition(V_H);
      V_T.copy(at.offset).applyQuaternion(rootQ).add(V_H);
      twoBoneIK(V_H, V_T, p.len.arm1, p.len.arm2, V_P.copy(at.pole).applyQuaternion(rootQ));
      const upper = V_THIGH2.copy(V_THIGH);
      const lower = V_SHIN2.copy(V_SHIN);
      aimBone(arm, fore, upper);
      aimBone(fore, hand, lower);
    }
  }
}

const TARGET_Q: Record<string, THREE.Quaternion> = {};
const TARGET_Q_B: Record<string, THREE.Quaternion> = {};
function readTargets(p: PoseRig, out: Record<string, THREE.Quaternion>): void {
  for (const n of PROC_BONES) {
    const bone = p.bones[n];
    if (bone) (out[n] ??= new THREE.Quaternion()).copy(bone.quaternion);
  }
}

/** 프로시저럴 포즈를 현재 포즈(스냅샷)에 w만큼 SLERP로 덮어쓴다. 호흡 모션: 0.015rad급 느린 사인파. */
function applyProcedural(p: PoseRig, proc: ProcParams, rootQ: THREE.Quaternion): void {
  const snap = SNAP_Q;
  for (const n of PROC_BONES) if (p.bones[n]) (snap[n] ??= new THREE.Quaternion()).copy(p.bones[n]!.quaternion);
  const breath = Math.sin((proc.t * Math.PI * 2) / 4);
  const base = proc.kind === 'arabesque' ? 'arabesque' : null;

  const depth = proc.depth ?? 0.33;
  poseFromRest(p, variantDef(base ?? proc.a, p.len, breath, depth), rootQ);
  readTargets(p, TARGET_Q);
  if (!base && proc.mix < 1) {
    poseFromRest(p, variantDef(proc.b, p.len, breath, depth), rootQ);
    readTargets(p, TARGET_Q_B);
    for (const n of PROC_BONES) if (TARGET_Q[n]) TARGET_Q[n].slerp(TARGET_Q_B[n], proc.mix);
  } else if (!base) {
    poseFromRest(p, variantDef(proc.b, p.len, breath, depth), rootQ);
    readTargets(p, TARGET_Q);
  }
  for (const n of PROC_BONES) {
    const bone = p.bones[n];
    if (bone) bone.quaternion.copy(snap[n]).slerp(TARGET_Q[n], proc.w);
  }
}

/** 무릎은 1축 경첩(로컬 X, 실측: 굽히면 q.x만 증가, 휴지 = 항등). 다른 두 축 회전을 0으로 하고 굴곡을 [0.03, 2.6]rad로 제한. */
function clampKnee(knee?: THREE.Object3D): void {
  if (!knee) return;
  const q = knee.quaternion;
  const n = Math.hypot(q.x, q.w) || 1;
  const a = 2 * Math.atan2(q.x / n, q.w / n);
  const flex = THREE.MathUtils.clamp(wrapPi(a), 0.03, 2.6);
  knee.quaternion.set(Math.sin(flex / 2), 0, 0, Math.cos(flex / 2));
}

/**
 * mixer.update 직후, updateMatrixWorld 직전에 호출하는 발레 자세 보정 레이어.
 * 순서: 휴지 자세 복원(idle) → 무릎 펴기 → 상체 세우기 → 턴아웃 → 에폴망 → 팔 타원 → 머리(수평·스폿팅).
 * 위에서 아래로가 아니라 "부모가 바뀌면 자식은 그 뒤에" 순서를 지킨다.
 */
function applyPoseLayerCore(
  p: PoseRig,
  actions: Record<MocapClipId, THREE.AnimationAction>,
  epSign: number,
  dt: number,
  rootQ: THREE.Quaternion,
  proc: ProcParams | null
): void {
  const b = p.bones;
  const { LeftUpLeg: lUp, RightUpLeg: rUp, LeftLeg: lKnee, RightLeg: rKnee, Spine: spine, Spine2: spine2, Head: head } = b;
  AX_X.set(1, 0, 0).applyQuaternion(rootQ);
  AX_Z.set(0, 0, 1).applyQuaternion(rootQ);

  // 1. idle은 모캡이 쪼그린 자세라 다리·척추·머리를 곧게 선 휴지 자세로 되돌린다
  const wIdle = actions.idle.getEffectiveWeight();
  if (wIdle > 1e-3) {
    for (const n of STAND_BONES) b[n]?.quaternion.slerp(p.rest[n]!, wIdle);
  }

  // 2. 디딤다리 무릎 펴기(들린 다리는 그대로 둔다)
  const kf = weightedClip(actions, STRAIGHT_KNEE_BY_CLIP);
  const lFoot = b.LeftFoot;
  const rFoot = b.RightFoot;
  if (kf > 1e-3 && lUp && lKnee && lFoot && rUp && rKnee && rFoot) {
    lFoot.getWorldPosition(V_A);
    rFoot.getWorldPosition(V_B);
    const dy = V_A.y - V_B.y;
    if (dy < 0.12) straightenKnee(lUp, lKnee, lFoot, kf);
    if (dy > -0.12) straightenKnee(rUp, rKnee, rFoot, kf);
  }

  // 3. 상체 앞기울임 줄이기(Spine을 루트 기준 X축으로)
  const tf = weightedClip(actions, TRUNK_UPRIGHT_BY_CLIP);
  if (tf > 1e-3 && spine && b.Hips && b.Neck) {
    b.Hips.getWorldPosition(V_A);
    b.Neck.getWorldPosition(V_B);
    V_B.sub(V_A).applyQuaternion(Q_A.copy(rootQ).invert());
    const lean = Math.atan2(V_B.z, V_B.y); // 앞으로 기울면 +
    rotateWorld(spine, AX_X, -lean * tf);
  }

  // 4. 턴아웃: 왼다리는 -각, 오른다리는 +각(허벅지 축 기준, 발끝이 바깥으로)
  const turnout = TURNOUT_RAD * weightedClip(actions, TURNOUT_BY_CLIP);
  if (lUp && lKnee) twistLeg(lUp, lKnee, -turnout);
  if (rUp && rKnee) twistLeg(rUp, rKnee, turnout);

  // 5. 에폴망: 정지 포즈에서 어깨선을 15~25° 틀기(문서 범위의 중간 20°)
  const epF = weightedClip(actions, EPAULEMENT_BY_CLIP);
  const epAng = epSign * EPAULEMENT_RAD * epF;
  if (spine2) rotateWorld(spine2, UP, epAng);

  // 6. 팔: idle에서만 폴 드 브라 타원(walk는 waltz_step.glb 자체 발레 팔 동작 사용)
  const armW = THREE.MathUtils.clamp(wIdle, 0, 1);
  ovalArm(p, 1, armW);
  ovalArm(p, -1, armW);

  // 6.5 피루엣·아라베스크: 모캡 대신 IK 절대 포즈를 SLERP로 덮는다
  if (proc && proc.w > 1e-3) applyProcedural(p, proc, rootQ);

  if (!head || !lUp || !rUp) return;

  // 7. 피루엣 회전 추적: 골반 yaw(좌우 대퇴 위치로 계산)를 언랩
  lUp.getWorldPosition(V_A);
  rUp.getWorldPosition(V_B);
  const psi = Math.atan2(-(V_A.z - V_B.z), V_A.x - V_B.x);
  const s = p.spin;
  if (!s.init) {
    s.init = true;
    s.prev = psi;
    s.unwrapped = psi;
  }
  if (dt > 1e-5) {
    const d = wrapPi(psi - s.prev);
    s.prev = psi;
    s.unwrapped += d;
    s.omega += (d / dt - s.omega) * (1 - Math.exp(-12 * dt));
    if (Math.abs(s.omega) > 1.5) s.dir = Math.sign(s.omega);
  }
  const spotW = proc && proc.kind === 'pirouette' && proc.spot ? proc.w : 0;

  // 현재 머리 yaw(월드)
  head.getWorldQuaternion(Q_W);
  Q_A.copy(p.headRestQ).invert();
  FWD.set(0, 0, 1).applyQuaternion(Q_W.multiply(Q_A));
  const headYaw = Math.atan2(FWD.x, FWD.z);

  // 에폴망으로 틀어진 만큼 시선은 객석 쪽으로 되돌린다
  let delta = -epAng * 0.85;

  if (spotW > 1e-3) {
    // 몸이 객석(월드 yaw 0)을 향한 순간이 u=0. 머리는 스폿에 고정했다가 스냅.
    const u = proc!.spot!.u;
    const snap = Math.min(1, Math.max(0, (u - SPOT_HOLD) / (SPOT_SNAP_END - SPOT_HOLD)));
    const headCurve = (u < SPOT_HOLD ? 0 : u < SPOT_SNAP_END ? snap * snap * (3 - 2 * snap) : 1) * Math.PI * 2;
    const body = u * Math.PI * 2;
    const target = proc!.spot!.baseYaw + Math.min(body + NECK_LIMIT_RAD, Math.max(body - NECK_LIMIT_RAD, headCurve));
    delta = delta * (1 - spotW) + spotW * wrapPi(target - headYaw);
  }
  rotateWorld(head, UP, delta);

  // 8. 머리 수평: 모캡은 고개를 15~29° 숙이고 있어서, 숙인 만큼만 들어 올린다(위를 보는 건 건드리지 않음)
  head.getWorldQuaternion(Q_W);
  Q_A.copy(p.headRestQ).invert();
  FWD.set(0, 0, 1).applyQuaternion(Q_W.multiply(Q_A));
  const pitch = Math.asin(THREE.MathUtils.clamp(FWD.y, -1, 1));
  const lift = Math.max(0, rad(3) - pitch) * 0.9;
  if (lift > 1e-4) {
    V_AXIS.crossVectors(UP, FWD.set(FWD.x, 0, FWD.z).normalize());
    rotateWorld(head, V_AXIS, -lift);
  }
}

/**
 * mixer.update 직후, updateMatrixWorld 직전에 호출.
 * 코어 보정 → 무릎 1축 경첩 클램프 → 전환 스냅샷 SLERP(smoothstep) → 마지막 포즈 저장.
 */
export function applyPoseLayer(
  p: PoseRig,
  actions: Record<MocapClipId, THREE.AnimationAction>,
  epSign: number,
  dt: number,
  rootQ: THREE.Quaternion,
  proc: ProcParams | null = null
): void {
  applyPoseLayerCore(p, actions, epSign, dt, rootQ, proc);
  if ((proc && proc.w > 0.5) || actions.idle.getEffectiveWeight() > 0.5) {
    clampKnee(p.bones.LeftLeg);
    clampKnee(p.bones.RightLeg);
  }

  if (p.blending) {
    const k = smoothstep01(p.blendT / p.blendDur);
    for (let i = 0; i < BONE_NAMES.length; i++) {
      const bone = p.bones[BONE_NAMES[i]];
      if (bone) bone.quaternion.copy(p.snap[i]).slerp(bone.quaternion, k);
    }
    if (dt > 0) p.blendT += dt;
    if (p.blendT >= p.blendDur) p.blending = false;
  }
  for (let i = 0; i < BONE_NAMES.length; i++) {
    const bone = p.bones[BONE_NAMES[i]];
    if (bone) p.last[i].copy(bone.quaternion);
  }
  p.lastValid = true;
}
