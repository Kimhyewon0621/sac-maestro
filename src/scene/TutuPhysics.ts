import * as THREE from 'three';

/**
 * 튀튀 물리(02_STAGE_AND_PHYSICS_CONFIG.json costume_physics). 클로스 시뮬이 아니라 그룹 단위 근사:
 *  - 클래식 접시형(사탕요정): 수평 유지(stiffness 0.95) + 수직 스프링만(k 140, 감쇠 8.5)
 *  - 로맨틱 벨형(눈송이·꽃): 골반을 그대로 따라가며, 회전하면 퍼지고(flare 1.45) 위아래로 출렁임
 */
const PLATTER = { k: 140, damping: 8.5, horizontalStiffness: 0.95 };
const BELL = { k: 60, damping: 4, flare: 1.45, flareFullSpin: 10, flareRate: 3 };
const MAX_OFFSET_M = 0.06;
const MAX_ACCEL = 25;

export interface TutuRig {
  group: THREE.Group;
  platter: boolean;
  hips: THREE.Object3D;
  restQ: THREE.Quaternion;
  y0: number;
  x: number;
  v: number;
  prevY: number;
  prevVy: number;
  flare: number;
  init: boolean;
}

/** 휴지 포즈일 때(회전·이동 전) 한 번 호출 */
export function createTutuRig(group: THREE.Group, hips: THREE.Object3D, platter: boolean): TutuRig {
  hips.updateWorldMatrix(true, false);
  const restQ = new THREE.Quaternion();
  hips.getWorldQuaternion(restQ);
  return { group, platter, hips, restQ, y0: group.position.y, x: 0, v: 0, prevY: 0, prevVy: 0, flare: 1, init: false };
}

const P = new THREE.Vector3();
const QH = new THREE.Quaternion();
const QY = new THREE.Quaternion();
const QL = new THREE.Quaternion();
const F = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** 포즈 레이어 직후에 호출. spinOmega = 골반 yaw 각속도(rad/s) */
export function updateTutu(r: TutuRig, spinOmega: number, dt: number): void {
  if (dt <= 1e-5) return;

  r.hips.getWorldPosition(P);
  if (!r.init) {
    r.init = true;
    r.prevY = P.y;
  }
  const vy = (P.y - r.prevY) / dt;
  const acc = THREE.MathUtils.clamp((vy - r.prevVy) / dt, -MAX_ACCEL, MAX_ACCEL);
  r.prevY = P.y;
  r.prevVy = vy;

  // 골반 가속도에 반응하는 수직 스프링(m)
  const cfg = r.platter ? PLATTER : BELL;
  r.v += (-cfg.k * r.x - cfg.damping * r.v - acc) * dt;
  r.x = THREE.MathUtils.clamp(r.x + r.v * dt, -MAX_OFFSET_M, MAX_OFFSET_M);

  if (r.platter) {
    // 골반이 기울어도 접시는 월드 수평(yaw만 따라감)
    r.hips.getWorldQuaternion(QH);
    F.set(0, 0, 1).applyQuaternion(QL.copy(QH).multiply(QY.copy(r.restQ).invert()));
    QY.setFromAxisAngle(UP, Math.atan2(F.x, F.z)).multiply(r.restQ);
    QL.copy(QH).invert().multiply(QY);
    r.group.quaternion.identity().slerp(QL, PLATTER.horizontalStiffness);
    r.group.position.y = r.y0 + r.x * 100; // 힙 로컬 단위가 cm
    r.group.scale.set(1, 1, 1);
  } else {
    const spin = THREE.MathUtils.clamp(Math.abs(spinOmega) / BELL.flareFullSpin, 0, 1);
    r.flare += (1 + (BELL.flare - 1) * spin - r.flare) * (1 - Math.exp(-BELL.flareRate * dt));
    r.group.scale.set(r.flare, 1 + THREE.MathUtils.clamp(r.x * 4, -0.25, 0.25), r.flare);
  }
}
