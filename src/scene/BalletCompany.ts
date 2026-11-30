import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { NutcrackerActTheme } from '../data/repertoire';
import { applyPoseLayer, beginPoseBlend, createPoseRig, PIROUETTE_CYCLE, pirouetteProgram, type PoseRig, type ProcKind, type ProcParams, type ProcVariant } from './BalletPose';
import { CORPS_SLOTS, getFrame, type ChoreoCtx } from './Choreography';
import { jumpAt, NO_JUMP, type JumpState } from './Jump';
import { airTime, flightY, landDuration, plieDepth, prepDuration } from './JumpPhysics';
import { createTutuRig, updateTutu, type TutuRig } from './TutuPhysics';
import { dressHumanPerformer } from './HumanBalletAvatar';
import type { LoadedMocapRig, MocapClipId } from './MocapLibrary';

interface MocapDancerUnit {
  id: number;
  pose: PoseRig;
  tutu?: TutuRig;
  /** 리프트로 들어 올려진 높이(m)와 목표. 그랑 파 드 되 아다지오·코다에서만 0이 아님 */
  liftY: number;
  liftTarget: number;
  /** 에폴망 방향(+1/-1). 주역은 서로 반대, 군무는 번호 홀짝 */
  epSign: number;
  /** null이 아니면 이 곡 시간으로 활성 클립 위상을 고정(군무 동기화) */
  syncTime: number | null;
  /** 점프 물리 상태: 발 높이(m)와 공중 회전각(rad) */
  jumpY: number;
  jumpSpin: number;
  lastJump: ProcParams | null;
  /** 프로시저럴 포즈(피루엣·아라베스크) 상태: 현재 종류와 0..1 가중치(0.3초 램프) */
  proc: { kind: ProcKind | null; w: number };
  procParams: ProcParams | null;
  /** 피루엣 회전각(루트 Y에 더함) */
  spin: number;
  isClara: boolean;
  isPrince: boolean;
  /** 접지 기준: 신발 밑면 정점(발·발끝 본에 붙은 정점). 본 위치가 아니라 실제 메시로 바닥에 붙인다 */
  bodyMesh: THREE.SkinnedMesh;
  footVerts: Int32Array;
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<MocapClipId, THREE.AnimationAction>;
  activeClip: MocapClipId;
  tutuMat?: THREE.MeshStandardMaterial;
  surfaceMat?: THREE.MeshStandardMaterial;
  ribbonMat?: THREE.MeshStandardMaterial;
  x: number;
  y: number;
  z: number;
  yaw: number;
  targetX: number;
  targetZ: number;
  targetYaw: number;
  isLocomoting: boolean;
  locoGain: number;
  phase: number;
}

/** 리듬 모드: 플레이어가 클라라에게 시키는 동작 */
export type PlayerActionKind = 'arabesque' | 'jump' | 'plie' | 'pirouette';

export interface BalletCompanyRig {
  root: THREE.Group;
  /** 리듬 모드 입력: 클라라가 안무 위에 이 동작을 덮어 수행(side: 아라베스크 다리 방향 ±1) */
  playerAction: (kind: PlayerActionKind, side?: 1 | -1) => void;
  clearPlayerAction: () => void;
  /** 리듬 모드 피드백: 클라라에게 조명이 반짝(0..1, 판정이 좋을수록 세게). 시간이 지나면 저절로 꺼진다 */
  pulse: (strength: number) => void;
  /** 디렉터 카메라가 따라갈 주역 위치(매 프레임 갱신) */
  focus: { clara: THREE.Vector3; prince: THREE.Vector3 };
  setTheme: (theme: NutcrackerActTheme) => void;
  /** 곡이 바뀔 때 호출. loopPeriod>0이면 그 주기로 큐가 반복(로비 미리보기) */
  setPiece: (pieceId: string, loopPeriod: number) => void;
  update: (masterTime: number, dt: number, energy: number, onset: number, bowAmount: number) => void;
}

function dampAngle(curr: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - curr + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return curr + diff * (1 - Math.exp(-lambda * dt));
}

// Measured natural Mixamo walk/run stride speeds (m/s)
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const WALK_NATURAL_MPS = 1.62;
const RUN_NATURAL_MPS = 2.62;

/** 발·발끝 본에 붙은 정점 인덱스(신발 밑면 계산용). 가중치 0.45 이상으로 묶인 정점만. */
function collectFootVertices(mesh: THREE.SkinnedMesh): Int32Array {
  const footBones = new Set<number>();
  mesh.skeleton.bones.forEach((b, i) => {
    if (/(Left|Right)(Foot|ToeBase)$/.test(b.name)) footBones.add(i);
  });
  const idx = mesh.geometry.getAttribute('skinIndex');
  const wgt = mesh.geometry.getAttribute('skinWeight');
  const out: number[] = [];
  for (let v = 0; v < idx.count; v++) {
    for (let k = 0; k < 2; k++) {
      if (wgt.getComponent(v, k) >= 0.45 && footBones.has(idx.getComponent(v, k))) {
        out.push(v);
        break;
      }
    }
  }
  return Int32Array.from(out);
}

export function buildBalletCompany(mocap: LoadedMocapRig): BalletCompanyRig {
  const root = new THREE.Group();
  const STAGE_Y = 1.0;

  function cloneDancer(
    id: number,
    role: 'clara' | 'prince' | 'corps',
    initX: number,
    initZ: number
  ): MocapDancerUnit {
    const model = SkeletonUtils.clone(mocap.baseModel) as THREE.Group;
    const dressed = dressHumanPerformer(model, role, id);

    const dRoot = new THREE.Group();
    dRoot.add(model);
    dRoot.position.set(initX, STAGE_Y, initZ);

    const mixer = new THREE.AnimationMixer(model);
    const actions = {} as Record<MocapClipId, THREE.AnimationAction>;
    (Object.keys(mocap.clips) as MocapClipId[]).forEach((cid) => {
      const act = mixer.clipAction(mocap.clips[cid]);
      act.enabled = true;
      act.setEffectiveWeight(cid === 'idle' ? 1 : 0);
      act.play();
      actions[cid] = act;
    });

    const pose = createPoseRig(model);
    return {
      id,
      pose,
      tutu: dressed.tutuGroup && pose.hips ? createTutuRig(dressed.tutuGroup, pose.hips, role === 'clara') : undefined,
      liftY: 0,
      liftTarget: 0,
      epSign: role === 'clara' ? 1 : role === 'prince' ? -1 : id % 2 === 0 ? 1 : -1,
      syncTime: null,
      jumpY: 0,
      jumpSpin: 0,
      lastJump: null,
      proc: { kind: null, w: 0 },
      procParams: null,
      spin: 0,
      isClara: role === 'clara',
      isPrince: role === 'prince',
      bodyMesh: dressed.bodyMesh,
      footVerts: collectFootVertices(dressed.bodyMesh),
      root: dRoot,
      mixer,
      actions,
      activeClip: 'idle',
      tutuMat: dressed.tutuMat,
      surfaceMat: dressed.bodiceMat,
      ribbonMat: dressed.ribbonMat,
      x: initX,
      y: STAGE_Y,
      z: initZ,
      yaw: 0,
      targetX: initX,
      targetZ: initZ,
      targetYaw: 0,
      isLocomoting: false,
      locoGain: 0,
      phase: id * 0.62,
    };
  }

  const clara = cloneDancer(0, 'clara', -0.8, -4.1);
  const prince = cloneDancer(1, 'prince', 0.85, -4.3);
  root.add(clara.root, prince.root);

  const corpsSlots = CORPS_SLOTS;

  // 기존 곡은 10명(legacyN)만 쓰고, 눈송이 16명 / 꽃 12명 장면에서만 나머지가 윙에서 들어온다.
  const legacyN = corpsSlots.length;
  const CORPS_MAX = 16;
  const corps: MocapDancerUnit[] = Array.from({ length: CORPS_MAX }, (_, i) => {
    const [sx, sz]: [number, number] = i < legacyN ? corpsSlots[i] : [(i % 2 === 0 ? -1 : 1) * 10.95, -5.0 - (i - legacyN) * 0.6];
    const d = cloneDancer(i + 2, 'corps', sx, sz);
    root.add(d.root);
    return d;
  });
  let activeN = CORPS_MAX;
  /** 동선 컨텍스트: 곡·테마·인원이 바뀔 때만 갱신 */
  const walkBase = mocap.baseSpeed.walk ?? WALK_NATURAL_MPS;
  const runBase = mocap.baseSpeed.run ?? RUN_NATURAL_MPS;
  const choreo: ChoreoCtx = { pieceId: 'nut_suite_medley', theme: 'snow', activeN: CORPS_MAX, loopPeriod: 110 };

  const allDancers: MocapDancerUnit[] = [clara, prince, ...corps];

  function switchClip(d: MocapDancerUnit, nextClip: MocapClipId, fadeSec = 0.42, timeScale = 1.0, blendSec = 0.45): void {
    const nextAction = d.actions[nextClip];
    nextAction.timeScale = timeScale;
    if (d.activeClip === nextClip) return;

    beginPoseBlend(d.pose, blendSec);
    const prevAction = d.actions[d.activeClip];
    nextAction.reset();
    nextAction.setEffectiveWeight(1);
    nextAction.play();
    prevAction.crossFadeTo(nextAction, fadeSec, false);
    d.activeClip = nextClip;
  }

  function moveDancerHumanly(
    d: MocapDancerUnit,
    dt: number,
    maxSpeed: number,
    showcaseClip: MocapClipId,
    preferFaceAudience: boolean
  ): void {
    const dx = d.targetX - d.x;
    const dz = d.targetZ - d.z;
    const dist = Math.hypot(dx, dz);

    const startThreshold = showcaseClip === 'ballet_grand_jete' ? 0.30 : 0.42;
    if (!d.isLocomoting && dist > startThreshold) {
      d.isLocomoting = true;
    } else if (d.isLocomoting && dist < 0.08) {
      d.isLocomoting = false;
      d.locoGain = 0;
    }

    if (d.isLocomoting && dist > 0.005) {
      d.targetYaw = Math.atan2(dx, dz);
      d.locoGain = Math.min(1, d.locoGain + dt * 4.5);

      const rawSpeed = Math.min(maxSpeed, Math.max(0.85, dist * 1.95));
      const actualSpeed = rawSpeed * d.locoGain;
      const step = Math.min(dist, actualSpeed * dt);

      d.x += (dx / dist) * step;
      d.z += (dz / dist) * step;

      if (showcaseClip === 'ballet_grand_jete' && maxSpeed >= 1.8) {
        switchClip(d, 'ballet_grand_jete', 0.45, 0.98);
      } else if (rawSpeed > 2.2 && dist > 1.7) {
        switchClip(d, 'run', 0.42, Math.max(0.78, Math.min(1.22, actualSpeed / runBase)));
      } else {
        switchClip(d, 'walk', 0.42, Math.max(0.72, Math.min(1.32, actualSpeed / walkBase)));
      }
    } else {
      if (preferFaceAudience) d.targetYaw = 0;
      switchClip(d, showcaseClip, 0.56, 0.96);
    }
  }

  const tmpV = new THREE.Vector3();

  /** 신발 밑면(발·발끝 본에 묶인 정점들의 최저 월드 Y). 본 위치 기준이면 10cm 뜬다(측정값). */
  function lowestSoleY(d: MocapDancerUnit): number {
    let min = Infinity;
    for (let i = 0; i < d.footVerts.length; i++) {
      d.bodyMesh.getVertexPosition(d.footVerts[i], tmpV).applyMatrix4(d.bodyMesh.matrixWorld);
      if (tmpV.y < min) min = tmpV.y;
    }
    return min;
  }

  /** 댄서 루트 Y를 신발 밑면이 바닥에 정확히 닿도록 맞춘다(점프 클립만 공중에 뜰 수 있다). */
  function updateAndGroundDancers(dt: number): void {
    const blend = 1 - Math.exp(-24 * dt);
    for (const d of allDancers) {
      if (!d.root.visible) continue;
      d.yaw = dampAngle(d.yaw, d.targetYaw, 4.5, dt);
      d.root.position.set(d.x, d.y, d.z);
      d.root.rotation.y = d.yaw + d.spin + d.jumpSpin;

      const act = d.actions[d.activeClip];
      // 군무 마스터 클락: 곡 시간 기준으로 위상을 고정(프레임마다 변하는 timeScale을 곱하면 시간이 튄다)
      if (d.syncTime !== null) act.time = d.syncTime % act.getClip().duration;

      d.mixer.update(dt);
      applyPoseLayer(d.pose, d.actions, d.epSign, dt, d.root.quaternion, d.procParams);
      if (d.tutu) updateTutu(d.tutu, d.pose.spin.omega, dt);
      d.root.updateMatrixWorld(true);

      // 리프트: 파트너에게 들어 올려진 높이만큼 "바닥"을 올린다(접지 로직이 리프트를 지우지 않게)
      d.liftY += (d.liftTarget - d.liftY) * (1 - Math.exp(-3 * dt));
      const floorY = STAGE_Y + d.liftY + d.jumpY;

      if (d.footVerts.length) {
        const deltaToFloor = floorY - lowestSoleY(d);
        // 신발 밑면을 기준선(바닥 + 리프트 + 점프 높이)에 딱 붙인다. 점프 높이는 물리식(y=v0t−½gt²)이라 지연 없이 즉시 따라간다.
        d.y += deltaToFloor * (d.jumpY > 0 ? 1 : blend);
        d.root.position.y = d.y;
      }
    }
    focus.clara.set(clara.x, STAGE_Y, clara.z);
    focus.prince.set(prince.x, STAGE_Y, prince.z);
  }

  const focus = { clara: new THREE.Vector3(), prince: new THREE.Vector3() };

  // ───────── 리듬 모드: 플레이어 동작 오버레이 (클라라만, 안무 결과 위에 덮어쓴다) ─────────
  const PLAYER_JUMP_H = 0.38; // 여성 한계 0.45m 이내
  const PIROUETTE_SPEEDUP = 2.2; // 피루엣 사이클(3.4s)을 리듬에 맞게 ≈1.5s로 압축
  const PLAYER_DUR: Record<PlayerActionKind, number> = {
    arabesque: 1.0,
    plie: 0.7,
    jump: prepDuration(PLAYER_JUMP_H) + airTime(PLAYER_JUMP_H) + landDuration(PLAYER_JUMP_H),
    pirouette: PIROUETTE_CYCLE / PIROUETTE_SPEEDUP,
  };
  let player: { kind: PlayerActionKind; t: number; side: 1 | -1 } | null = null;
  const sstep = (x: number) => {
    const c = clamp(x, 0, 1);
    return c * c * (3 - 2 * c);
  };

  function applyPlayerAction(d: MocapDancerUnit, dt: number, masterTime: number): void {
    if (!player) return;
    player.t += dt;
    const dur = PLAYER_DUR[player.kind];
    if (player.t >= dur) {
      player = null;
      d.epSign = 1; // 클라라 기본 에폴망 방향 복귀
      return;
    }
    const t = player.t;
    // 들어갈 때 0.12초, 나갈 때 0.25초 램프
    const w = sstep(t / 0.12) * sstep((dur - t) / 0.25);
    d.epSign = player.side;
    switchClip(d, 'idle', 0.15, 1, 0.2);
    d.proc.w = w;

    if (player.kind === 'pirouette') {
      const pg = pirouetteProgram(t * PIROUETTE_SPEEDUP);
      d.proc.kind = 'pirouette';
      d.procParams = { kind: 'pirouette', w, t: masterTime, a: pg.a, b: pg.b, mix: pg.mix, spot: { u: pg.u, baseYaw: d.yaw } };
      const full = Math.round(pg.angle / (Math.PI * 2)) * Math.PI * 2;
      d.spin = full + (pg.angle - full) * w;
      d.jumpY = 0;
      d.jumpSpin = 0;
    } else if (player.kind === 'arabesque') {
      d.proc.kind = 'arabesque';
      d.procParams = { kind: 'arabesque', w, t: masterTime, a: 'arabesque', b: 'arabesque', mix: 1 };
      d.spin = 0;
      d.jumpY = 0;
      d.jumpSpin = 0;
    } else if (player.kind === 'plie') {
      d.proc.kind = 'jump';
      const shape = Math.sin(Math.PI * clamp(t / dur, 0, 1));
      d.procParams = { kind: 'jump', w, t: masterTime, a: 'jumpPrep', b: 'jumpPrep', mix: 1, depth: 0.85 * shape };
      d.spin = 0;
      d.jumpY = 0;
      d.jumpSpin = 0;
    } else {
      // jump: JumpPhysics 그대로(준비 플리에 → 포물선 체공 → 착지 플리에)
      const h = PLAYER_JUMP_H;
      const prep = prepDuration(h);
      const T = airTime(h);
      const land = landDuration(h);
      const dMax = plieDepth(h);
      const air: ProcVariant = 'airTour';
      let a: ProcVariant = 'jumpPrep';
      let b: ProcVariant = 'jumpPrep';
      let mix = 1;
      let depth = dMax;
      d.jumpY = 0;
      d.jumpSpin = 0;
      if (t < prep) {
        depth = dMax * sstep(t / prep);
      } else if (t < prep + T) {
        const tau = t - prep;
        d.jumpY = flightY(h, tau);
        d.jumpSpin = Math.PI * 2 * sstep(tau / T);
        b = air;
        mix = sstep(tau / 0.1);
      } else {
        const u = (t - prep - T) / land;
        d.jumpSpin = Math.PI * 2;
        a = air;
        b = 'land';
        mix = sstep((t - prep - T) / 0.1);
        depth = dMax * (u < 0.4 ? sstep(u / 0.4) : 1 - sstep((u - 0.4) / 0.6));
      }
      d.proc.kind = 'jump';
      d.procParams = { kind: 'jump', w, t: masterTime, a, b, mix, depth };
      d.spin = 0;
    }
  }

  // 판정 피드백용 조명: 클라라 머리 위에서 따뜻한 빛이 번쩍 켜졌다가 사라진다
  const pulseLight = new THREE.PointLight(0xffe7a8, 0, 7, 1.6);
  root.add(pulseLight);
  let pulseLevel = 0;

  return {
    root,
    focus,
    pulse(strength: number) {
      pulseLevel = Math.max(pulseLevel, clamp(strength, 0, 1));
    },
    playerAction(kind: PlayerActionKind, side: 1 | -1 = 1) {
      player = { kind, t: 0, side };
    },
    clearPlayerAction() {
      player = null;
    },
    setTheme(theme: NutcrackerActTheme) {
      activeN = theme === 'snow' ? 16 : theme === 'flowers' ? 12 : legacyN;
      choreo.theme = theme;
      choreo.activeN = activeN;
      corps.forEach((c, i) => {
        c.root.visible = i < activeN;
      });
      const corpsColor =
        theme === 'snow'
          ? 0xdceeff
          : theme === 'flowers'
          ? 0xf7b9ce
          : theme === 'sweets'
          ? 0xead4ff
          : 0xfbe6cc;
      const claraColor =
        theme === 'snow' ? 0xfafcff : theme === 'flowers' ? 0xffe8f1 : 0xfff7ec;

      if (clara.tutuMat) {
        clara.tutuMat.color.setHex(claraColor);
        clara.tutuMat.emissive.setHex(claraColor);
      }
      if (clara.surfaceMat) {
        clara.surfaceMat.color.setHex(claraColor);
        clara.surfaceMat.emissive.setHex(claraColor);
      }
      for (const c of corps) {
        if (c.tutuMat) {
          c.tutuMat.color.setHex(corpsColor);
          c.tutuMat.emissive.setHex(corpsColor);
        }
        if (c.surfaceMat) {
          c.surfaceMat.color.setHex(corpsColor);
          c.surfaceMat.emissive.setHex(corpsColor);
        }
        if (c.ribbonMat) {
          c.ribbonMat.color.setHex(corpsColor);
          c.ribbonMat.emissive.setHex(corpsColor);
        }
      }
    },
    setPiece(pieceId: string, loopPeriod: number) {
      choreo.pieceId = pieceId;
      choreo.loopPeriod = loopPeriod;
    },
    update(masterTime: number, dt: number, _energy: number, _onset: number, bowAmount: number) {
      for (const d of allDancers) {
        d.liftTarget = 0;
        d.syncTime = null;
      }

      // 커튼콜: 전원이 앞줄로 모인다(곡 시간이 없는 구간이라 단순 이동, 충돌 해소 없음)
      if (bowAmount > 0.05) {
        clara.targetX = -0.7; clara.targetZ = -2.6;
        prince.targetX = 0.7; prince.targetZ = -2.6;
        moveDancerHumanly(clara, dt, 1.75, 'idle', true);
        moveDancerHumanly(prince, dt, 1.75, 'idle', true);
        for (let i = 0; i < activeN; i++) {
          corps[i].targetX = i < legacyN ? (i - 4.5) * 1.25 : (i - legacyN - (activeN - legacyN - 1) / 2) * 1.25;
          corps[i].targetZ = i < legacyN ? -3.6 : -4.5;
          moveDancerHumanly(corps[i], dt, 1.75, 'idle', true);
        }
        updateAndGroundDancers(dt);
        return;
      }

      // 위치·방향·동작은 전부 getFrame(masterTime)의 순수 함수 결과. 누적 이동도, 충돌 해소도 없다.
      const frame = getFrame(choreo, masterTime);
      for (let id = 0; id < allDancers.length; id++) {
        const d = allDancers[id];
        const f = frame[id];
        if (!d.root.visible || !f) continue;
        const b = f.block;
        // 점프(중력 물리): 경로 위치에 공중 등속 이동·착지 복귀 오프셋을 더하고, 발 높이와 공중 회전을 설정
        const jumpy = b.clip === 'ballet_grand_jete' || b.moveClip === 'ballet_grand_jete';
        const js: JumpState = jumpy ? jumpAt(choreo, id, masterTime, id === 1 ? 'male' : 'female', f) : NO_JUMP;
        d.x = f.x + js.dx;
        d.z = f.z + js.dz;
        d.jumpY = js.y;
        d.jumpSpin = js.spin;
        d.targetX = f.x;
        d.targetZ = f.z;
        d.targetYaw = f.yaw;
        d.liftTarget = b.lift;

        // 이동 판정: 0.15 m/s 이상이면 이동 시작, 0.05 m/s 미만이면 즉시 정지(제자리걸음 차단)
        const wasMoving = d.isLocomoting;
        d.isLocomoting = f.speed > (wasMoving ? 0.05 : 0.15);
        const stopped = wasMoving && !d.isLocomoting;

        // 피루엣·아라베스크·점프는 모캡 대신 프로시저럴 포즈. 모캡은 기본 서기(idle)로 두고 IK 포즈가 덮는다.
        const stationary = !d.isLocomoting && !(b.sync && f.arrived);
        const wantProc: ProcKind | null =
          js.phase !== 'none' ? 'jump' : !stationary ? null : b.clip === 'ballet_pirouette' ? 'pirouette' : b.clip === 'ballet_arabesque' ? 'arabesque' : null;
        const holdClip: MocapClipId = b.clip === 'ballet_grand_jete' ? 'idle' : b.clip;

        if (wantProc) {
          switchClip(d, 'idle', 0.22, 1, wantProc === 'jump' ? 0.14 : 0.45);
        } else if (b.sync && f.arrived) {
          // 대형 안: 같은 곡 시간 기준 위상 동기. 단 재생 속도는 "실제 이동 속도"에 맞춘다(대형 속도 상수로 걸으면 느려지는 구간에서 발이 미끄러진다).
          // 실제로 안 움직이면(≤0.15 m/s) 걷기 대신 서기 — 제자리에서 다리만 놀리거나 고정 자세로 미끄러지지 않게.
          if (d.isLocomoting) {
            switchClip(d, 'walk', 0.28, clamp(f.speed / walkBase, 0.45, 2.0), 0.32);
            d.syncTime = masterTime;
          } else {
            switchClip(d, 'idle', 0.3, 1, 0.35);
          }
        } else if (d.isLocomoting) {
          // 발 미끄러짐 최소화: 재생 속도 = 실제 이동 속도 / 클립 기준 속도
          const clip: MocapClipId = f.speed > 2.2 ? 'run' : 'walk';
          const ts = clamp(f.speed / (clip === 'run' ? runBase : walkBase), 0.45, 2.0);
          switchClip(d, clip, 0.28, ts, 0.32);
        } else {
          // 정지: 부드러운 0.28초 크로스페이드로 전환(1프레임 스냅 제거)
          switchClip(d, holdClip, stopped ? 0.28 : 0.22, 0.96, 0.35);
        }

        // 프로시저럴 가중치: 피루엣·아라베스크 0.3초, 점프 0.12초 램프(적용은 smoothstep). 종류가 바뀔 땐 먼저 0으로 내린 뒤 전환.
        if (wantProc !== d.proc.kind && d.proc.w <= 0) d.proc.kind = wantProc;
        const rate = Math.max(dt, 0) / (d.proc.kind === 'jump' || wantProc === 'jump' ? 0.12 : 0.3);
        d.proc.w = clamp(d.proc.w + (wantProc !== null && wantProc === d.proc.kind ? rate : -rate), 0, 1);
        if (d.proc.kind && d.proc.w > 0) {
          const w = d.proc.w * d.proc.w * (3 - 2 * d.proc.w);
          const pg = pirouetteProgram(masterTime);
          if (d.proc.kind === 'pirouette') {
            d.procParams = { kind: 'pirouette', w, t: masterTime, a: pg.a, b: pg.b, mix: pg.mix, spot: { u: pg.u, baseYaw: d.yaw } };
            // 가중치가 빠질 때는 가장 가까운 정수 바퀴로 풀어서 방향이 튀지 않게 한다
            const full = Math.round(pg.angle / (Math.PI * 2)) * Math.PI * 2;
            d.spin = full + (pg.angle - full) * w;
          } else if (d.proc.kind === 'jump') {
            if (js.phase !== 'none') d.lastJump = { kind: 'jump', w: 1, t: masterTime, a: js.a, b: js.b, mix: js.mix, depth: js.depth };
            d.procParams = d.lastJump ? { ...d.lastJump, w, t: masterTime } : null;
            d.spin = 0;
          } else {
            d.procParams = { kind: 'arabesque', w, t: masterTime, a: 'arabesque', b: 'arabesque', mix: 1 };
            d.spin = 0;
          }
        } else {
          d.procParams = null;
          d.spin = 0;
        }
      }
      applyPlayerAction(clara, dt, masterTime);
      updateAndGroundDancers(dt);
      pulseLevel *= Math.exp(-dt * 4.5);
      pulseLight.position.set(clara.x, clara.y + 2.6, clara.z + 1.2);
      pulseLight.intensity = pulseLevel * 38;
    },
  };
}
