import { getActiveChoreographyCue, type BalletSkillMode } from '../ballet/BalletCommentary';
import { REPERTOIRE, type NutcrackerActTheme } from '../data/repertoire';
import { formationSlot, pickFormation, stageXZ, STAGE_CZ } from './Formations';
import type { MocapClipId } from './MocapLibrary';

/**
 * 동선은 전부 masterTime(곡 시간)만의 순수 함수다. 상태·누적 이동·실시간 충돌 해소가 없다.
 *   getPosition(ctx, dancerId, t) = 2차 베지어( 이전 목표 A → 현재 목표 B(t) ), 나무·기둥은 제어점을 밀어 우회.
 * 같은 t면 언제나 같은 좌표라 제자리걸음·시간 지연이 생길 수 없다. 겹침은 validateChoreography()로 사전 검사한다.
 * id: 0 = 클라라, 1 = 왕자, 2.. = 군무(번호 = id-2)
 */
export interface ChoreoCtx {
  pieceId: string;
  theme: NutcrackerActTheme;
  activeN: number;
  /** 로비 미리보기처럼 큐가 반복되면 그 주기(초). 0이면 반복 없음 */
  loopPeriod: number;
}

export interface DancerBlock {
  x: number;
  z: number;
  yaw: number;
  /** 제자리 동작 */
  clip: MocapClipId;
  /** 이동 중 동작(도약류). 없으면 속도에 따라 걷기/달리기 */
  moveClip?: MocapClipId;
  lift: number;
  /** 이 목표가 현재 구절로 바뀐 시각(절대 초). 연속 함수면 -Infinity */
  seg: number;
  /** 구절 길이(초). 구절 안에 이동이 끝나도록 상한을 준다. 0이면 상한 8초 */
  P: number;
  /** 큐(구간) 시작 후 출발을 늦추는 시간(초). 윙으로 빠질 때 윙에 가까운 사람부터 먼저 출발해 추월·겹침을 막는다 */
  delay?: number;
  /** 대형 군무: 도착하면 곡 시간으로 위상 고정. speed 0 = 곧게 서기 */
  sync?: { speed: number };
  /** 이미 연속 경로(전환 없이 그대로 사용) */
  snap?: boolean;
  /** 파트너링 중인 커플: 최소 거리 검사에서 제외 */
  partner?: boolean;
}

export interface FramePos {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  arrived: boolean;
  block: DancerBlock;
}

export const TREE_CENTER = { x: 5.8, z: -8.5 };
export const TREE_SAFE_RADIUS = 2.3;
const OBSTACLES = [
  { x: TREE_CENTER.x, z: TREE_CENTER.z, r: TREE_SAFE_RADIUS },
  { x: -6.6, z: -9.8, r: 1.1 },
  { x: -4.6, z: -9.8, r: 1.1 },
  { x: -2.6, z: -9.8, r: 1.1 },
];
const WING_X = 10.95;
const MIN_DANCER_DIST = 0.7;

export const CORPS_SLOTS: Array<[number, number]> = [
  [-5.4, -5.6], [-4.1, -6.7], [-2.8, -7.8], [-1.4, -8.5], [1.4, -8.5],
  [2.8, -7.8], [4.1, -6.7], [5.4, -5.6], [-6.2, -3.8], [6.2, -3.8],
];
const LEGACY_N = CORPS_SLOTS.length;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth01 = (x: number) => {
  const c = clamp(x, 0, 1);
  return c * c * (3 - 2 * c);
};

function block(x: number, z: number, yaw: number, clip: MocapClipId, o: Partial<DancerBlock> = {}): DancerBlock {
  return { x, z, yaw, clip, lift: 0, seg: -Infinity, P: 0, ...o };
}

const sideOfSlot = (i: number) => (i < LEGACY_N ? (CORPS_SLOTS[i][0] < 0 ? -1 : 1) : i % 2 === 0 ? -1 : 1);

/** 무대 안 목표는 경계 안으로, 나무·기둥 안이면 안전 반경 바깥으로 민다(순수 함수). */
function sanitize(b: DancerBlock): DancerBlock {
  if (Math.abs(b.x) >= 10.3) return b;
  b.x = clamp(b.x, -11.4, 11.4);
  b.z = clamp(b.z, -9.6, -2.1);
  for (const o of OBSTACLES) {
    const dx = b.x - o.x;
    const dz = b.z - o.z;
    const d = Math.hypot(dx, dz);
    if (d < o.r) {
      const nx = d < 1e-3 ? 0 : dx / d;
      const nz = d < 1e-3 ? 1 : dz / d;
      b.x = o.x + nx * o.r;
      b.z = o.z + nz * o.r;
    }
  }
  return b;
}


interface ExitEntry {
  side: number;
  x: number;
  z: number;
}
const exitCache = new Map<string, ExitEntry[]>();

/**
 * 윙으로 빠질 때의 쪽·깊이: 직전 큐가 끝난 위치로 정한다.
 *  - 쪽: 가까운 윙(무대를 가로지르지 않게)
 *  - 깊이: 같은 쪽 윙에서는 출발 위치가 관객 쪽(+z)인 사람이 윙의 관객 쪽 슬롯을 가져서 경로가 엇갈리지 않는다.
 * 곡·큐당 한 번 계산해 캐시(시간 t의 순수 함수).
 */
function exitTable(ctx: ChoreoCtx, t: number): ExitEntry[] {
  const tc = getActiveChoreographyCue(ctx.pieceId, t).timeSec;
  const key = `${ctx.pieceId}|${ctx.activeN}|${ctx.loopPeriod}|${tc}`;
  const hit = exitCache.get(key);
  if (hit) return hit;
  const n = ctx.activeN;
  const fallback = Array.from({ length: n }, (_, i): ExitEntry => ({ side: sideOfSlot(i), x: sideOfSlot(i) * 5, z: -3.4 - (i % 8) * 0.75 }));
  exitCache.set(key, fallback); // 재귀가 돌아도 끊기도록 임시값
  const tp = tc > 1e-6 ? tc - 1e-3 : ctx.loopPeriod > 0 ? ctx.loopPeriod - 1e-3 : -1;
  if (tp < 0) return fallback;
  const prev = blockingAt(ctx, getActiveChoreographyCue(ctx.pieceId, tp).skill, tp).slice(2);
  const table: ExitEntry[] = prev.map((b, i) => ({ side: b.x < 0 ? -1 : 1, x: b.x, z: fallback[i].z }));
  for (const side of [-1, 1]) {
    const ids = table.map((_, i) => i).filter((i) => table[i].side === side).sort((a, c) => prev[c].z - prev[a].z);
    ids.forEach((i, rank) => {
      table[i].z = -2.9 - rank * 0.85;
    });
  }
  exitCache.set(key, table);
  return table;
}

/** 윙 대기 블록(윙에 가까운 사람부터 0.15초/m 간격으로 출발) */
function wingExit(ctx: ChoreoCtx, i: number, t: number): DancerBlock {
  const e = exitTable(ctx, t)[i];
  return block(e.side * WING_X, e.z, 0, 'idle', { delay: (WING_X - Math.min(WING_X, Math.abs(e.x))) * 0.15 });
}

function principals(
  ctx: ChoreoCtx,
  skill: BalletSkillMode,
  t: number,
  center: boolean
): [DancerBlock, DancerBlock] {
  let c: DancerBlock;
  let p: DancerBlock;

  if (skill === 'ala_seconde') {
    const k = Math.floor(t / 6.2);
    const ph = k % 2;
    c = block(ph === 0 ? 0.25 : -0.55, -4.0, ph === 0 ? 0.2 : -0.2, 'ballet_alaseconde', { seg: k * 6.2, P: 6.2, partner: true });
    p = block(c.x - 0.96, c.z - 0.38, Math.atan2(0.96, 0.38), 'idle', { seg: k * 6.2, P: 6.2, partner: true });
  } else if (skill === 'arabesque_penchee' || skill === 'arabian_adagio') {
    c = block(0.15, -4.0, 0.4, 'ballet_arabesque', { partner: true });
    p = block(-0.88, -4.34, Math.atan2(c.x + 0.88, c.z + 4.34), 'ballet_glissade', { partner: true });
  } else if (skill === 'grand_fouette') {
    const pSide = ctx.theme === 'snow' ? -1 : 1;
    c = block(0, -3.9, 0.15, 'ballet_pirouette');
    p = block(pSide * 2.6, -4.6, -pSide * 0.45, 'idle');
  } else if (skill === 'grand_jete' || skill === 'kazachok_trepak') {
    const k = Math.floor(t / 4.2);
    const ph = k % 2;
    c = block(ph === 0 ? 3.1 : -3.1, ph === 0 ? -3.8 : -4.2, 0.15, 'ballet_grand_jete', { moveClip: 'ballet_grand_jete', seg: k * 4.2, P: 4.2 });
    p = block(ph === 0 ? -3.1 : 3.1, -4.7, -0.15, 'ballet_grand_jete', { moveClip: 'ballet_grand_jete', seg: k * 4.2, P: 4.2 });
  } else if (skill === 'overhead_lift') {
    const k = Math.floor(t / 6.0);
    const ph = k % 2;
    c = block(ph === 0 ? -0.4 : 0.4, -4.1, 0.22, 'ballet_arabesque', { seg: k * 6, P: 6, partner: true });
    p = block(c.x + 0.96, c.z - 0.34, Math.atan2(-0.96, 0.34), 'ballet_pirouette', { seg: k * 6, P: 6, partner: true });
  } else if (skill === 'gpdd_adagio') {
    // ① 아다지오: 중앙 프롬나드, 23~31초에 오버헤드 리프트(왕자 바로 위로 겹침)
    const lift = smooth01((t - 23) / 3) - smooth01((t - 29) / 2);
    const r = 0.5 - 0.35 * lift;
    const th = t * 0.3;
    const cs = Math.cos(th);
    const sn = Math.sin(th);
    c = block(cs * r, STAGE_CZ + sn * r, Math.atan2(-sn, cs), 'ballet_arabesque', { lift: 1.2 * lift, snap: true, partner: true });
    p = block(-cs * r, STAGE_CZ - sn * r, Math.atan2(-sn, cs), 'idle', { snap: true, partner: true });
  } else if (skill === 'gpdd_prince') {
    // ② 왕자 솔로: 파워 라인 대각선 왕복(그랑 제테). 요정은 옆에서 감상.
    const ph = ((t - 31) / 16) % 2;
    const s = smooth01(ph < 1 ? ph : 2 - ph);
    const [ax, az] = stageXZ(0.8, -0.75);
    const [bx, bz] = stageXZ(-0.75, 0.75);
    p = block(ax + (bx - ax) * s, az + (bz - az) * s, 0, 'ballet_grand_jete', { moveClip: 'ballet_grand_jete' });
    c = block(7.2, -3.4, -0.35, 'idle');
  } else if (skill === 'gpdd_fairy') {
    // ③ 요정 솔로(첼레스타): 앞쪽 호의 4구간
    const kAbs = Math.floor((t - 52) / 4);
    const idx = ((kAbs % 4) + 4) % 4;
    const spots: Array<[number, number]> = [[-2.6, -4.4], [0, -3.7], [2.6, -4.4], [0, -4.6]];
    const moves: MocapClipId[] = ['ballet_alaseconde', 'ballet_arabesque', 'ballet_pirouette', 'ballet_glissade'];
    c = block(spots[idx][0], spots[idx][1], 0.1, moves[idx], { seg: 52 + kAbs * 4, P: 4 });
    p = block(7.5, -4.4, -0.4, 'idle');
  } else if (skill === 'gpdd_coda') {
    // ④ 코다: 번갈아 대각선(0~15s, 각 5초) → 중앙 푸에테(15~21s) → 낮은 리프트로 피시 다이브 근사(21s~)
    const tc = t - 79;
    const [cUR, cURz] = stageXZ(0.25, -0.8); // 문서는 오른쪽 뒤(0.85)지만 그 대각선이 나무 안전 반경을 지나 하드 프로젝션이 뒤집히며 튄다 → 중앙 뒤로
    const [cDL, cDLz] = stageXZ(-0.8, 0.75);
    const [pUL, pULz] = stageXZ(-0.85, -0.8);
    const [pDR, pDRz] = stageXZ(0.8, 0.75);
    if (tc < 15) {
      const sc = tc < 5 ? smooth01(tc / 5) : tc < 10 ? 1 : 1 - smooth01((tc - 10) / 5);
      const sp = tc < 5 ? 0 : tc < 10 ? smooth01((tc - 5) / 5) : 1;
      const claraActive = tc < 5 || tc >= 10;
      c = block(cUR + (cDL - cUR) * sc, cURz + (cDLz - cURz) * sc, 0, claraActive ? 'ballet_grand_jete' : 'idle', { moveClip: 'ballet_grand_jete', snap: true });
      p = block(pUL + (pDR - pUL) * sp, pULz + (pDRz - pULz) * sp, 0, claraActive ? 'idle' : 'ballet_grand_jete', { moveClip: 'ballet_grand_jete', snap: true });
    } else if (tc < 21) {
      c = block(0, -4.0, 0, 'ballet_pirouette', { seg: 94 });
      p = block(2.4, -4.4, -0.3, 'idle', { seg: 94 });
    } else {
      c = block(-0.35, -4.2, 0, 'ballet_arabesque', { seg: 100, lift: 0.55, partner: true });
      p = block(0.25, -4.2, 0, 'idle', { seg: 100, partner: true });
    }
  } else {
    const k = Math.floor(t / 5.8);
    const ph = k % 2;
    c = block(ph === 0 ? -1.05 : -0.55, ph === 0 ? -4.0 : -4.5, 0.22, 'ballet_glissade', { seg: k * 5.8, P: 5.8 });
    p = block(ph === 0 ? 1.05 : 0.55, ph === 0 ? -4.2 : -4.7, -0.22, 'ballet_glissade', { seg: k * 5.8, P: 5.8 });
  }

  if (center) {
    // 눈송이: 직전 큐에서 클라라가 오른쪽·왕자가 왼쪽이라 좌우를 맞바꿔야 중앙으로 들어올 때 엇갈리지 않는다
    const sx = ctx.theme === 'snow' ? 1 : -1;
    const seg = ctx.theme === 'flowers' && t >= 15 ? 15 : -Infinity; // 꽃의 왈츠는 15초에 정지 대형 → 별 대형으로 바뀐다
    c = block(0.5 * sx, STAGE_CZ, 0, 'ballet_glissade', { seg });
    p = block(-0.5 * sx, STAGE_CZ, 0, 'ballet_glissade', { seg });
  }
  return [c, p];
}


/** 헝가리안(최소비용 배정). cost는 n×n, 반환: 행 i가 가는 열 */
function hungarian(cost: number[][]): number[] {
  const n = cost.length;
  const u = new Array(n + 1).fill(0);
  const v = new Array(n + 1).fill(0);
  const pr = new Array(n + 1).fill(0);
  const way = new Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    pr[0] = i;
    let j0 = 0;
    const minv = new Array(n + 1).fill(Infinity);
    const used = new Array(n + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = pr[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[pr[j]] += delta;
          v[j] -= delta;
        } else minv[j] -= delta;
      }
      j0 = j1;
    } while (pr[j0] !== 0);
    do {
      const j1 = way[j0];
      pr[j0] = pr[j1];
      j0 = j1;
    } while (j0);
  }
  const out = new Array(n).fill(0);
  for (let j = 1; j <= n; j++) out[pr[j] - 1] = j - 1;
  return out;
}

const permCache = new Map<string, number[]>();

/**
 * 대형에 들어갈 때 "누가 어느 자리로" 배정: 이동거리 제곱합이 최소가 되게 한다(경로가 엇갈리지 않는 배정).
 * 군무는 전원이 같은 동작이라 번호를 바꿔도 무방하다. (곡·대형·시작 시각)마다 한 번만 계산해 캐시 → 여전히 t의 순수 함수.
 */
function slotOf(ctx: ChoreoCtx, formId: Parameters<typeof formationSlot>[0], bpm: number, tStart: number, i: number): number {
  const n = ctx.activeN;
  const key = `${ctx.pieceId}|${n}|${formId}|${tStart}|${ctx.loopPeriod}`;
  let perm = permCache.get(key);
  if (!perm) {
    perm = Array.from({ length: n }, (_, k) => k); // 재귀가 한 바퀴 돌아도 끊기도록 먼저 항등으로 등록
    permCache.set(key, perm);
    const tp = tStart > 1e-6 ? tStart - 1e-3 : ctx.loopPeriod > 0 ? ctx.loopPeriod - 1e-3 : -1;
    if (tp >= 0) {
      const prev = blockingAt(ctx, getActiveChoreographyCue(ctx.pieceId, tp).skill, tp).slice(2);
      const cost = prev.map((a) =>
        Array.from({ length: n }, (_, sIdx) => {
          const q = formationSlot(formId, sIdx, n, tStart + 3, bpm);
          return (a.x - q.x) ** 2 + (a.z - q.z) ** 2;
        })
      );
      perm = hungarian(cost);
      permCache.set(key, perm);
    }
  }
  return perm[i];
}

function corpsBlock(ctx: ChoreoCtx, skill: BalletSkillMode, t: number, i: number): DancerBlock {
  const form = pickFormation(ctx.theme, skill, t);
  if (form) {
    const tc = getActiveChoreographyCue(ctx.pieceId, t).timeSec;
    const tStart = ctx.theme === 'flowers' && form.id === 'expanding_star' ? 15 : tc;
    const s = formationSlot(form.id, slotOf(ctx, form.id, form.bpm, tStart, i), ctx.activeN, t, form.bpm);
    // 꽃의 왈츠: 15초에 정지 대형 → 별로 바뀌므로 그 시각이 새 구절
    const seg = ctx.theme === 'flowers' && t >= 15 ? 15 : -Infinity;
    return block(s.x, s.z, s.yaw, form.speed > 0 ? 'walk' : 'idle', { sync: { speed: form.speed }, seg });
  }
  if (i >= LEGACY_N) return wingExit(ctx, i, t);

  const [bx, bz] = CORPS_SLOTS[i];
  if (skill.startsWith('gpdd_')) return wingExit(ctx, i, t);

  if (skill === 'snow_diagonal' || skill === 'snow_circle' || skill === 'flowers_garland') {
    // 눈송이/꽃 장면이 아닌 곡: 같은 대형 함수를 군무 인원(10명)으로 쓴다(겹침 없는 검증된 기하)
    const id = skill === 'snow_diagonal' ? 'interlocking_diagonals' : skill === 'snow_circle' ? 'concentric_circles' : 'expanding_star';
    const tc = getActiveChoreographyCue(ctx.pieceId, t).timeSec;
    const s = formationSlot(id, slotOf(ctx, id, 156, tc, i), ctx.activeN, t, 156);
    return block(s.x, s.z, s.yaw, 'walk', { sync: { speed: 1.2 } });
  }
  if (skill === 'march_parade') {
    const k = Math.floor(t / 4.0);
    const ph = k % 2;
    const row = i < 5 ? 0 : 1;
    const col = (i % 5) - 2;
    return block(col * 1.9 - 1.2 + (ph === 0 ? 1.0 : -1.0), -7.0 + row * 1.4, 0, 'idle', { seg: k * 4, P: 4 });
  }
  if (skill === 'grand_fouette') {
    if (i < 2 || i >= 8) {
      const x = bx * 1.08;
      return block(x, -7.8, Math.atan2(-x, -4.0 + 7.8), 'idle');
    }
    return wingExit(ctx, i, t);
  }
  if (skill === 'kazachok_trepak' || skill === 'grand_jete') {
    if (i < 2 || i >= 8) {
      const k = Math.floor(t / 4.2);
      const ph = k % 2;
      const side = i < 2 ? -1 : 1;
      const laneZ = side < 0 ? -5.5 - (i % 2) * 0.8 : -7.1 - (i % 2) * 0.8;
      const dir = (ph === 0 ? 1 : -1) * side;
      return block(dir > 0 ? 3.2 : -3.8, laneZ, 0, 'ballet_grand_jete', { moveClip: 'ballet_grand_jete', seg: k * 4.2, P: 4.2 });
    }
    return wingExit(ctx, i, t);
  }
  if (skill === 'arabesque_penchee' || skill === 'arabian_adagio' || skill === 'ala_seconde') {
    if (i === 0 || i === 1 || i === 8 || i === 9) {
      return block(bx, bz - 0.35, Math.atan2(-bx, -3.5 - bz), skill === 'ala_seconde' ? 'ballet_arabesque' : 'ballet_glissade');
    }
    return wingExit(ctx, i, t);
  }
  return block(bx, bz - 0.35, Math.atan2(-bx, -3.5 - bz), 'ballet_glissade');
}

/** t 시각, skill 큐의 전원 목표(순수 함수) */
/**
 * 큐 끝 0.5초 감속: 큐가 바뀌는 순간 이동 중이던 무용수가 급정지하지 않도록, 마지막 0.5초 동안 안무 시간을
 * ease-out으로 늦춰서 큐 끝에서 속도가 0이 되게 한다(감속 시작점에서 속도는 연속, 큐 끝 위치는 0.25초 앞선 지점에서 멈추고 다음 큐가 거기서 출발).
 * 큐 시작은 전환 곡선(smoothstep)이 이미 가속을 걸어 준다.
 */
const CUE_EASE_SEC = 0.5;
function easeOutAtCueEnd(ctx: ChoreoCtx, t: number): number {
  const next = getActiveChoreographyCue(ctx.pieceId, t + CUE_EASE_SEC);
  if (next.timeSec <= getActiveChoreographyCue(ctx.pieceId, t).timeSec) return t; // 다음 큐 없음
  const te = next.timeSec;
  const u = (t - (te - CUE_EASE_SEC)) / CUE_EASE_SEC; // 감속 구간 안에서 0→1
  if (u <= 0) return t;
  const uu = Math.min(1, u);
  return te - CUE_EASE_SEC + CUE_EASE_SEC * (uu - (uu * uu) / 2); // dt_eff/dt: 시작 1(속도 연속), 끝 0(정지)
}

export function blockingAt(ctx: ChoreoCtx, skill: BalletSkillMode, t: number): DancerBlock[] {
  const tw = easeOutAtCueEnd(ctx, t);
  const form = pickFormation(ctx.theme, skill, tw);
  const [c, p] = principals(ctx, skill, tw, !!form?.principalsCenter);
  const out = [c, p];
  for (let i = 0; i < ctx.activeN; i++) out.push(corpsBlock(ctx, skill, tw, i));
  return out.map(sanitize);
}

type XZ = { x: number; z: number };

/** 직선 A→B가 아니라 2차 베지어의 제어점: 교차 곡률 + 나무·기둥 우회 */
function controlPoint(A: XZ, B: XZ, side: number): XZ {
  const mx = (A.x + B.x) / 2;
  const mz = (A.z + B.z) / 2;
  const dx = B.x - A.x;
  const dz = B.z - A.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.05) return { x: mx, z: mz };

  // 교차 곡률: 짝수 번호는 무대 앞쪽, 홀수는 뒤쪽으로 살짝 휘어 정면 교차 시 스쳐 지나간다
  let nx = -dz / len;
  let nz = dx / len;
  const flip = side !== 0 && (Math.abs(nz) > 0.3 ? nz * side < 0 : nx * side < 0);
  if (flip) {
    nx = -nx;
    nz = -nz;
  }
  const bulge = side !== 0 && len > 1 ? Math.min(0.12 * len, 0.7) : 0;
  const C = { x: mx + nx * 2 * bulge, z: mz + nz * 2 * bulge };

  // 나무·기둥 우회: 곡선이 안전 반경을 침범하면 제어점을 중심에서 바깥 법선 방향으로 밀어낸다(최대 6회)
  for (let pass = 0; pass < 6; pass++) {
    let worst: { o: (typeof OBSTACLES)[number]; d: number; s: number; px: number; pz: number } | null = null;
    for (const o of OBSTACLES) {
      for (let k = 1; k < 16; k++) {
        const s = k / 16;
        const px = (1 - s) * (1 - s) * A.x + 2 * s * (1 - s) * C.x + s * s * B.x;
        const pz = (1 - s) * (1 - s) * A.z + 2 * s * (1 - s) * C.z + s * s * B.z;
        const d = Math.hypot(px - o.x, pz - o.z);
        if (d < o.r + 0.55 && (!worst || o.r - d > worst.o.r - worst.d)) worst = { o, d, s, px, pz };
      }
    }
    if (!worst) break;
    let ox = worst.px - worst.o.x;
    let oz = worst.pz - worst.o.z;
    const ol = Math.hypot(ox, oz);
    if (ol < 1e-3) {
      ox = -dz / len;
      oz = dx / len;
    } else {
      ox /= ol;
      oz /= ol;
    }
    const need = worst.o.r + 0.55 - worst.d;
    const w = Math.max(0.1, 2 * worst.s * (1 - worst.s));
    C.x += (ox * need) / w;
    C.z += (oz * need) / w;
  }
  return C;
}


function segCross(a: XZ, b: XZ, c: XZ, d: XZ): boolean {
  const o = (p: XZ, q: XZ, r: XZ) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

type Memo = Map<string, DancerBlock[]>;
const memoKey = (skill: string, t: number) => `${skill}|${t.toFixed(4)}`;

/** 출발점(A) 조회용 영구 캐시: (곡·큐·시각)이 같으면 결과가 같다. 프레임마다 군무 전체를 다시 계산하던 할당의 주범. */
const fixedCache = new Map<string, DancerBlock[]>();
function blocksAtFixed(ctx: ChoreoCtx, skill: BalletSkillMode, t: number): DancerBlock[] {
  const key = `${ctx.pieceId}|${ctx.theme}|${ctx.activeN}|${ctx.loopPeriod}|${skill}|${t.toFixed(4)}`;
  let v = fixedCache.get(key);
  if (!v) {
    v = blockingAt(ctx, skill, t);
    fixedCache.set(key, v);
  }
  return v;
}

/**
 * 전환의 출발점: 직전 구절/큐가 "그 시각에 실제로 있던 위치"(목표가 아니다).
 * 구절이 끝나기 전에 다음 구절이 시작되면 이전 목표와 실제 위치가 다른데, 목표에서 출발하면 남은 거리만큼 순간이동한다.
 * 시각이 고정(구절 시작 직전)이라 영구 캐시 — 재귀는 구절 수만큼이고 한 번씩만 계산된다.
 */
const fixedPosCache = new Map<string, Array<{ x: number; z: number }>>();
function positionsFixed(ctx: ChoreoCtx, t: number): Array<{ x: number; z: number }> {
  const key = `${ctx.pieceId}|${ctx.theme}|${ctx.activeN}|${ctx.loopPeriod}|${t.toFixed(4)}`;
  let v = fixedPosCache.get(key);
  if (!v) {
    // 로비 반복(loopPeriod)처럼 출발점 사슬이 한 바퀴 돌 수 있어서, 계산 중엔 목표 위치로 임시 등록해 재귀를 끊는다
    fixedPosCache.set(key, blockingAt(ctx, getActiveChoreographyCue(ctx.pieceId, t).skill, t).map((b) => ({ x: b.x, z: b.z })));
    v = positionsAt(ctx, t, new Map()).map((p) => ({ x: p.x, z: p.z }));
    fixedPosCache.set(key, v);
  }
  return v;
}

function blocksAt(ctx: ChoreoCtx, skill: BalletSkillMode, t: number, memo: Memo): DancerBlock[] {
  const k = memoKey(skill, t);
  let v = memo.get(k);
  if (!v) {
    v = blockingAt(ctx, skill, t);
    memo.set(k, v);
  }
  return v;
}

/** T0에 출발하는 전원의 (출발지 → T0+2초 고정 목표) 최대 거리. T0 시점의 블록만 쓰므로 t와 무관(영구 캐시). */
const groupMaxCache = new Map<string, { max: number; side: number[] }>();
function groupMaxAt(ctx: ChoreoCtx, skill: BalletSkillMode, tc: number, T0g: number, prevT: number | null): { max: number; side: number[] } {
  const key = `${ctx.pieceId}|${ctx.theme}|${ctx.activeN}|${ctx.loopPeriod}|${skill}|${tc}|${T0g.toFixed(4)}`;
  const hit = groupMaxCache.get(key);
  if (hit !== undefined) return hit;
  const B0 = blocksAtFixed(ctx, skill, T0g);
  const R = blocksAtFixed(ctx, skill, T0g + 2);
  let m = 0;
  const mem: Array<{ id: number; A: XZ; R: XZ }> = [];
  B0.forEach((B, id) => {
    if (B.snap) return;
    const Ts = Math.max(tc, B.seg);
    if (Math.abs(Ts + (B.delay ?? 0) - T0g) > 1e-6) return;
    const A = Ts <= tc + 1e-6 ? (prevT !== null ? positionsFixed(ctx, prevT)[id] ?? B : B) : positionsFixed(ctx, Ts - 1e-3)[id] ?? B;
    const Rt = R[id] ?? B;
    m = Math.max(m, Math.hypot(Rt.x - A.x, Rt.z - A.z));
    mem.push({ id, A, R: Rt });
  });
  // 경로가 실제로 X자로 교차하는 쌍(같은 그룹)에만 서로 반대쪽 곡률 부호를 준다 — 그룹·경로가 T0 시점으로 고정이라 전환 도중 부호가 뒤집히지 않는다
  const side = new Array(B0.length).fill(0);
  for (let a = 0; a < mem.length; a++) {
    if (Math.hypot(mem[a].R.x - mem[a].A.x, mem[a].R.z - mem[a].A.z) < 1) continue;
    for (let b = a + 1; b < mem.length; b++) {
      if (Math.hypot(mem[b].R.x - mem[b].A.x, mem[b].R.z - mem[b].A.z) < 1) continue;
      if (segCross(mem[a].A, mem[a].R, mem[b].A, mem[b].R)) {
        side[mem[a].id] += 1;
        side[mem[b].id] -= 1;
      }
    }
  }
  const out = { max: m, side };
  groupMaxCache.set(key, out);
  return out;
}

interface RawPos {
  x: number;
  z: number;
  s: number;
  block: DancerBlock;
}

function positionsAt(ctx: ChoreoCtx, t: number, memo: Memo): RawPos[] {
  const cue = getActiveChoreographyCue(ctx.pieceId, t);
  const tc = cue.timeSec;
  const cur = blocksAt(ctx, cue.skill, t, memo);

  // 이전 큐의 마지막 목표(큐 전환 시 출발지)
  let prev: { skill: BalletSkillMode; t: number } | null = null;
  if (tc > 1e-6) {
    prev = { skill: getActiveChoreographyCue(ctx.pieceId, tc - 1e-3).skill, t: tc - 1e-3 };
  } else if (ctx.loopPeriod > 0) {
    const tp = ctx.loopPeriod - 1e-3;
    prev = { skill: getActiveChoreographyCue(ctx.pieceId, tp).skill, t: tp };
  }

  // 1) 출발지 A·시작 T0 수집, 같은 T0 그룹의 최대 이동거리로 공통 전환 시간 결정 → 대형이 한꺼번에 모핑(도착 시각이 제각각이라 생기는 교차를 줄인다)
  const info = cur.map((B, id) => {
    if (B.snap) return null;
    const T0 = Math.max(tc, B.seg);
    const A: XZ = T0 <= tc + 1e-6 ? (prev ? positionsFixed(ctx, prev.t)[id] ?? B : B) : positionsFixed(ctx, T0 - 1e-3)[id] ?? B;
    const dist = Math.hypot(B.x - A.x, B.z - A.z);
    return { T0: T0 + (B.delay ?? 0), A, dist, distRef: dist };
  });
  const ref = info.map((f, i) => (f ? blocksAtFixed(ctx, cue.skill, f.T0 + 2)[i] ?? cur[i] : cur[i]));
  // 전환 시간은 "같은 T0로 출발하는 그룹의 고정 목표까지 최대 거리"로 정한다. 그룹 구성을 현재 시각 t가 아니라 T0 시점 기준으로 계산해
  // (구절 경계에서 한 명이 다른 그룹으로 빠져나가도 남은 사람들의 Tm이 갑자기 줄어 위치가 튀지 않는다) 전환 내내 상수다.
  const groupInfo = new Map<number, { max: number; side: number[] }>();
  info.forEach((f, i) => {
    if (!f) return;
    f.distRef = Math.hypot(ref[i].x - f.A.x, ref[i].z - f.A.z);
    if (!groupInfo.has(f.T0)) groupInfo.set(f.T0, groupMaxAt(ctx, cue.skill, tc, f.T0, prev?.t ?? null));
  });

  return cur.map((B, id) => {
    const f = info[id];
    if (!f && B.snap && prev && t - tc < 4) {
      // 연속 경로 블록도 큐 시작에는 이전 "실제" 위치에서 걸어 들어온다(2m/s, 0.8~4초). 진입 후에는 경로 그대로.
      const A0 = positionsFixed(ctx, prev.t)[id];
      const d0 = A0 ? Math.hypot(B.x - A0.x, B.z - A0.z) : 0;
      const se = smooth01((t - tc) / Math.min(4, Math.max(0.8, d0 / 2)));
      if (A0 && se < 1) return { x: A0.x + (B.x - A0.x) * se, z: A0.z + (B.z - A0.z) * se, s: se, block: B };
    }
    if (!f || f.dist < 0.02) return { x: B.x, z: B.z, s: 1, block: B };
    const maxTm = B.P > 0 ? 0.85 * B.P : 8;
    const Tm = Math.min(clamp((groupInfo.get(f.T0)?.max ?? f.distRef) / 1.3, 0.8, 8), maxTm);
    const s = smooth01((t - f.T0) / Tm);
    if (s >= 1) return { x: B.x, z: B.z, s: 1, block: B };

    const C = controlPoint(f.A, ref[id], Math.sign(groupInfo.get(f.T0)?.side[id] ?? 0));
    const u = 1 - s;
    return {
      x: u * u * f.A.x + 2 * u * s * C.x + s * s * B.x,
      z: u * u * f.A.z + 2 * u * s * C.z + s * s * B.z,
      s,
      block: B,
    };
  });
}

/** 한 프레임 전체(속도·도착 여부 포함). 같은 t면 항상 같은 결과. */
export function getFrame(ctx: ChoreoCtx, t: number): FramePos[] {
  const memo: Memo = new Map();
  const now = positionsAt(ctx, t, memo);
  const before = positionsAt(ctx, Math.max(0, t - 0.08), memo);
  return now.map((p, i) => {
    const dx = p.x - before[i].x;
    const dz = p.z - before[i].z;
    const speed = Math.hypot(dx, dz) / 0.08;
    const moving = p.s < 1 && speed > 0.3;
    return {
      x: p.x,
      z: p.z,
      yaw: moving ? Math.atan2(dx, dz) : p.block.yaw,
      speed,
      arrived: p.s >= 1,
      block: p.block,
    };
  });
}

export function getPosition(ctx: ChoreoCtx, dancerId: number, t: number): FramePos {
  return getFrame(ctx, t)[dancerId];
}

export const activeCorpsFor = (theme: NutcrackerActTheme) => (theme === 'snow' ? 16 : theme === 'flowers' ? 12 : LEGACY_N);

export interface Violation {
  piece: string;
  kind: 'dancer' | 'obstacle';
  ids: string;
  t0: number;
  t1: number;
  minDist: number;
}

/**
 * 오프라인 동선 검사: 전체 타임라인을 0.1초 단위로 시뮬레이션해서
 * 무용수 간 최소 거리(0.7m) 위반과 나무·기둥 침범을 시간대(t)와 ID로 리포트한다.
 * 콘솔: validateChoreography()  /  validateChoreography({ piece: 'nut_2_sugar_plum', step: 0.05 })
 */
export function validateChoreography(opts: { piece?: string; step?: number; quiet?: boolean } = {}): Violation[] {
  const step = opts.step ?? 0.1;
  const open = new Map<string, Violation>();
  const done: Violation[] = [];
  const touch = (key: string, v: Omit<Violation, 't0' | 't1' | 'minDist'>, t: number, d: number) => {
    const o = open.get(key);
    if (o && t - o.t1 < step * 1.5) {
      o.t1 = t;
      o.minDist = Math.min(o.minDist, d);
    } else {
      if (o) done.push(o);
      open.set(key, { ...v, t0: t, t1: t, minDist: d });
    }
  };

  for (const piece of REPERTOIRE) {
    if (opts.piece && piece.id !== opts.piece) continue;
    const ctx: ChoreoCtx = { pieceId: piece.id, theme: piece.theme, activeN: activeCorpsFor(piece.theme), loopPeriod: 0 };
    const label = (i: number) => (i === 0 ? '클라라' : i === 1 ? '왕자' : `군무${i - 2}`);
    for (let t = 0; t <= piece.highlightDurationSec + 1e-6; t += step) {
      const f = getFrame(ctx, t);
      const on = f.map((p, i) => ({ i, p })).filter(({ p }) => Math.abs(p.x) < 10.3);
      for (let a = 0; a < on.length; a++) {
        const pa = on[a].p;
        for (const o of OBSTACLES) {
          const d = Math.hypot(pa.x - o.x, pa.z - o.z);
          if (d < o.r - 0.05) touch(`${piece.id}|obs|${on[a].i}|${o.x}`, { piece: piece.id, kind: 'obstacle', ids: `${label(on[a].i)} ↔ ${o === OBSTACLES[0] ? '나무' : '기둥'}` }, t, d);
        }
        for (let b = a + 1; b < on.length; b++) {
          const pb = on[b].p;
          const partner = pa.block.partner && pb.block.partner && on[a].i < 2 && on[b].i < 2;
          const d = Math.hypot(pa.x - pb.x, pa.z - pb.z);
          if (d < (partner ? 0.25 : MIN_DANCER_DIST)) {
            touch(`${piece.id}|${on[a].i}|${on[b].i}`, { piece: piece.id, kind: 'dancer', ids: `${label(on[a].i)} ↔ ${label(on[b].i)}` }, t, d);
          }
        }
      }
    }
  }
  done.push(...open.values());
  done.sort((a, b) => a.piece.localeCompare(b.piece) || a.t0 - b.t0);

  if (!opts.quiet) {
    if (!done.length) console.log('[validateChoreography] 위반 없음 ✔');
    else {
      console.warn(`[validateChoreography] 위반 ${done.length}건`);
      console.table(done.map((v) => ({ 곡: v.piece, 종류: v.kind === 'obstacle' ? '장애물' : '거리', 대상: v.ids, 시작: +v.t0.toFixed(1), 끝: +v.t1.toFixed(1), '최소거리(m)': +v.minDist.toFixed(2) })));
    }
  }
  return done;
}
