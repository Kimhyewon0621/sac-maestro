import { getActiveChoreographyCue } from '../ballet/BalletCommentary';
import type { ProcVariant } from './BalletPose';
import { activeCorpsFor, getFrame, type ChoreoCtx, type FramePos } from './Choreography';
import { REPERTOIRE } from '../data/repertoire';
import {
  MAX_JUMP_H, RUNUP_SEC, airTime, airTurns, clampHeight, flightY, landDuration, plieDepth, prepDuration,
  type Sex,
} from './JumpPhysics';

/**
 * 점프 스케줄: 곡 시간 t만의 순수 함수.
 *   도움닫기(≥0.8s) → 준비 플리에(0.15~0.25s) → 포물선 체공(h=gT²/8, 공중 수평 속도 = 이륙 직전 속도, 등속) → 착지 플리에(≥0.2s) → 휴지
 * 수평 이동이 큰 도약(leap)은 직전 0.8초 이상 달려온 경우에만 허용하고, 제자리면 수직 도약(tour/소테)만 한다.
 */
export interface JumpState {
  phase: 'none' | 'prep' | 'air' | 'land';
  /** 발 높이(m) — 접지 기준선에 더한다 */
  y: number;
  /** 공중 회전각(rad) — 최대 2바퀴 */
  spin: number;
  a: ProcVariant;
  b: ProcVariant;
  mix: number;
  depth: number;
  /** 경로 위치에 더할 수평 오프셋(공중 등속 이동 + 착지 때 경로로 복귀) */
  dx: number;
  dz: number;
  /** 디버그/검증용 */
  h: number;
  T: number;
  kind: 'leap' | 'tour' | null;
}

export const NO_JUMP: JumpState = {
  phase: 'none', y: 0, spin: 0, a: 'stand', b: 'stand', mix: 1, depth: 0, dx: 0, dz: 0, h: 0, T: 0, kind: null,
};

const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

const GAP = 0.3; // 착지 후 다음 준비 동작까지 여유

interface Slot {
  kind: 'leap' | 'tour';
  h: number;
  f1x: number;
  f1z: number;
  vx: number;
  vz: number;
  /** 착지 시점에 공중 등속 위치와 경로 위치의 차이(플리에 동안 0으로 풀어 줌) */
  offX: number;
  offZ: number;
}

/** 슬롯(이륙 시각 tk) 단위 판정은 t와 무관한 상수 → 한 번만 계산(프레임마다 getFrame을 수십 번 부르던 문제 제거) */
const slotCache = new Map<string, Slot | null>();

function decideSlot(ctx: ChoreoCtx, id: number, sex: Sex, tk: number, here: FramePos, skill: string): Slot | null {
  const hMax = MAX_JUMP_H[sex];
  // 점프 전체(준비~착지)가 한 큐 안에 들어올 때만 허용 → 공중에서 동작이 끊기지 않는다
  const tEnd = tk + airTime(hMax) + landDuration(hMax) + 0.1;
  if (getActiveChoreographyCue(ctx.pieceId, tk).skill !== skill || getActiveChoreographyCue(ctx.pieceId, tEnd).skill !== skill) return null;
  // 구절(phrase) 경계도 넘지 않는다: 경계에서 목표·슬롯이 바뀌므로
  if (here.block.P > 0 && tEnd > here.block.seg + here.block.P) return null;

  // 이륙 직전 수평 속도(이후 공중에서 그대로 유지)
  const f1 = getFrame(ctx, tk)[id];
  const f0 = getFrame(ctx, tk - 0.1)[id];
  const vx = (f1.x - f0.x) / 0.1;
  const vz = (f1.z - f0.z) / 0.1;
  const v = Math.hypot(vx, vz);

  let kind: 'leap' | 'tour';
  let h: number;
  if (v < 0.3) {
    kind = 'tour';
    h = hMax * 0.8;
  } else if (v >= 1.0) {
    // 도움닫기 검사: 직전 0.8초 동안 계속 달리고 있었는가
    for (let s = 0.2; s <= RUNUP_SEC + 1e-9; s += 0.2) {
      const a = getFrame(ctx, tk - s)[id];
      const b = getFrame(ctx, tk - s - 0.1)[id];
      if (Math.hypot(a.x - b.x, a.z - b.z) / 0.1 < 0.5) return null;
    }
    kind = 'leap';
    h = hMax * Math.min(0.9, Math.max(0.55, 0.55 + 0.2 * v));
  } else {
    return null; // 걷는 정도의 속도에서는 도약하지 않는다
  }
  h = clampHeight(h, sex);

  const T = airTime(h);
  const end = getFrame(ctx, tk + T)[id];
  return { kind, h, f1x: f1.x, f1z: f1.z, vx, vz, offX: f1.x + vx * T - end.x, offZ: f1.z + vz * T - end.z };
}

/** here: 이미 계산한 이번 프레임의 FramePos를 넘기면 getFrame을 다시 부르지 않는다. */
export function jumpAt(ctx: ChoreoCtx, id: number, t: number, sex: Sex, hereIn?: FramePos): JumpState {
  const hMax = MAX_JUMP_H[sex];
  const cue = getActiveChoreographyCue(ctx.pieceId, t);
  const here = hereIn ?? getFrame(ctx, t)[id];
  if (!here) return NO_JUMP;

  // 구간(큐/구절) 시작 + 지연부터 달리기 시작 → 최소 0.8초 도움닫기 뒤에 첫 준비 동작
  const seqStart = Math.max(cue.timeSec, here.block.seg) + (here.block.delay ?? 0);
  const prep0 = prepDuration(hMax);
  const cycle = prep0 + airTime(hMax * 0.9) + landDuration(hMax * 0.9) + GAP;
  const first = seqStart + RUNUP_SEC;
  if (t < first) return NO_JUMP;

  const k = Math.floor((t - first) / cycle);
  const tk = first + k * cycle + prep0; // 이 슬롯의 이륙 시각

  const key = `${ctx.pieceId}|${ctx.theme}|${ctx.activeN}|${ctx.loopPeriod}|${id}|${tk.toFixed(3)}`;
  let slot = slotCache.get(key);
  if (slot === undefined) {
    slot = decideSlot(ctx, id, sex, tk, here, cue.skill);
    slotCache.set(key, slot);
  }
  if (!slot) return NO_JUMP;

  const { kind, h, f1x, f1z, vx, vz } = slot;
  const prep = prepDuration(h);
  const T = airTime(h);
  const land = landDuration(h);
  const dMax = plieDepth(h);
  const airVar: ProcVariant = kind === 'leap' ? 'airLeap' : 'airTour';
  const base = { h, T, kind };

  if (t < tk - prep) return NO_JUMP;
  if (t < tk) {
    const u = (t - (tk - prep)) / prep;
    return { ...NO_JUMP, ...base, phase: 'prep', a: 'jumpPrep', b: 'jumpPrep', mix: 1, depth: dMax * smooth(u) };
  }
  if (t < tk + T) {
    const tau = t - tk;
    return {
      ...NO_JUMP, ...base, phase: 'air',
      y: flightY(h, tau),
      spin: kind === 'tour' ? Math.PI * 2 * airTurns(sex, T) * smooth(tau / T) : 0,
      a: 'jumpPrep', b: airVar, mix: smooth(tau / 0.1), depth: dMax,
      dx: f1x + vx * tau - here.x, dz: f1z + vz * tau - here.z,
    };
  }
  if (t < tk + T + land) {
    const u = (t - tk - T) / land;
    const w = 1 - smooth(u); // 착지 직후엔 공중 등속 위치, 플리에 동안 경로로 복귀
    // 충격 흡수: 앞 40%에서 깊어지고 이후 회복
    const shape = u < 0.4 ? smooth(u / 0.4) : 1 - smooth((u - 0.4) / 0.6);
    return {
      ...NO_JUMP, ...base, phase: 'land',
      spin: kind === 'tour' ? Math.PI * 2 * airTurns(sex, T) : 0,
      a: airVar, b: 'land', mix: smooth((t - tk - T) / 0.1), depth: dMax * shape,
      dx: slot.offX * w, dz: slot.offZ * w,
    };
  }
  return NO_JUMP;
}

export interface JumpReport {
  piece: string;
  who: string;
  takeoff: number;
  kind: string;
  h: number;
  T: number;
  hMax: number;
  prep: number;
  land: number;
  turns: number;
  airSpeedDrift: number;
  problems: string[];
}

/**
 * 점프 검사기: 전 곡·전 무용수를 0.02초 단위로 시뮬레이션해서 점프마다
 * h=gT²/8, 인체 한계, 공중 회전 ≤2바퀴, 준비 0.15~0.25s·착지 ≥0.2s, 공중 수평 등속을 확인한다.
 * 콘솔: validateJumps()
 */
export function validateJumps(opts: { piece?: string; quiet?: boolean } = {}): JumpReport[] {
  const out: JumpReport[] = [];
  const dt = 0.04;
  type Cur = { tStart: number; air0: number; air1: number; land0: number; land1: number; st: JumpState; pos: Array<[number, number, number]>; turns: number };
  for (const piece of REPERTOIRE) {
    if (opts.piece && piece.id !== opts.piece) continue;
    const ctx: ChoreoCtx = { pieceId: piece.id, theme: piece.theme, activeN: activeCorpsFor(piece.theme), loopPeriod: 0 };
    const curs: Array<Cur | null> = new Array(2 + ctx.activeN).fill(null);
    const tLast = Math.min(piece.highlightDurationSec, 130);

    const finish = (id: number, ended = false) => {
      const c = curs[id];
      if (!c) return;
      curs[id] = null;
      if (ended && (c.air0 < 0 || c.land1 < 0 || c.land1 >= tLast - 1e-6)) return; // 검사 창 끝에서 잘린 점프는 제외
      const sex: Sex = id === 1 ? 'male' : 'female';
      const prep = c.air0 - c.tStart;
      const land = c.land1 - c.land0;
      const T = c.air1 - c.air0;
      const speeds: number[] = [];
      for (let i = 1; i < c.pos.length; i++) speeds.push(Math.hypot(c.pos[i][1] - c.pos[i - 1][1], c.pos[i][2] - c.pos[i - 1][2]) / dt);
      const drift = speeds.length ? Math.max(...speeds) - Math.min(...speeds) : 0;
      const hMax = MAX_JUMP_H[sex];
      const problems: string[] = [];
      if (c.st.h > hMax + 1e-9) problems.push('높이 한계 초과');
      if (Math.abs(c.st.h - (9.81 * c.st.T * c.st.T) / 8) > 1e-6) problems.push('h≠gT²/8');
      if (Math.abs(T - c.st.T) > 0.08) problems.push(`체공 ${T.toFixed(2)}≠${c.st.T.toFixed(2)}`);
      if (prep < 0.15 - 0.05 || prep > 0.25 + 0.05) problems.push(`준비 ${prep.toFixed(2)}s`);
      if (land < 0.2 - 0.05) problems.push(`착지 ${land.toFixed(2)}s`);
      if (c.turns > 2 + 1e-6) problems.push('공중 회전 2바퀴 초과');
      if (drift > 0.05) problems.push(`공중 속도 변동 ${drift.toFixed(2)}m/s`);
      out.push({
        piece: piece.id, who: id === 0 ? '클라라' : id === 1 ? '왕자' : `군무${id - 2}`, takeoff: c.air0, kind: c.st.kind ?? '-',
        h: c.st.h, T: c.st.T, hMax, prep, land, turns: c.turns, airSpeedDrift: drift, problems,
      });
    };

    for (let t = 0; t <= tLast; t += dt) {
      const fr = getFrame(ctx, t);
      for (let id = 0; id < fr.length; id++) {
        const bl = fr[id].block;
        if (bl.clip !== 'ballet_grand_jete' && bl.moveClip !== 'ballet_grand_jete') {
          finish(id);
          continue;
        }
        const st = jumpAt(ctx, id, t, id === 1 ? 'male' : 'female');
        if (st.phase === 'none') {
          finish(id);
          continue;
        }
        let c = curs[id];
        if (c && st.phase === 'prep' && c.land1 > 0) {
          finish(id);
          c = null;
        }
        if (!c) c = curs[id] = { tStart: t, air0: -1, air1: -1, land0: -1, land1: -1, st, pos: [], turns: 0 };
        if (st.phase === 'air') {
          if (c.air0 < 0) c.air0 = t;
          c.air1 = t + dt;
          c.st = st;
          c.pos.push([t, fr[id].x + st.dx, fr[id].z + st.dz]);
          c.turns = Math.max(c.turns, st.spin / (Math.PI * 2));
        } else if (st.phase === 'land') {
          if (c.land0 < 0) c.land0 = t;
          c.land1 = t + dt;
        }
      }
    }
    for (let id = 0; id < curs.length; id++) finish(id, true);
  }
  if (!opts.quiet) {
    const bad = out.filter((r) => r.problems.length);
    console.log(`[validateJumps] 점프 ${out.length}회, 위반 ${bad.length}회`);
    if (bad.length) console.table(bad.map((r) => ({ 곡: r.piece, 누가: r.who, 이륙: +r.takeoff.toFixed(2), 문제: r.problems.join(', ') })));
  }
  return out;
}
