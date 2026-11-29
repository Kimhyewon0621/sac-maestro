import type { BalletSkillMode } from '../ballet/BalletCommentary';
import type { NutcrackerActTheme } from '../data/repertoire';

/**
 * 군무 대형 = masterTime(곡 시간)만의 순수 함수. 좌표 원본은 03_CHOREOGRAPHY_TIMELINES.json.
 * 정규화 좌표(-1..1)를 앱 무대(미터)로 바꾸는 규칙: x는 ±9.7m, z는 연기 영역 중심 -5.85 ± 3.75m.
 * 원·별은 찌그러지지 않게 별도 반지름(R)을 쓴다.
 */
export type FormationId =
  | 'dual_columns'
  | 'interlocking_diagonals'
  | 'concentric_circles'
  | 'v_frame'
  | 'static_tableau'
  | 'expanding_star';

export interface FormationPick {
  id: FormationId;
  bpm: number;
  /** 대형 안에서 각자가 걷는 속도(m/s). 0이면 제자리에 서 있다. 걷기 클립 속도를 맞추는 데 쓴다. */
  speed: number;
  principalsCenter: boolean;
}

export interface Slot {
  x: number;
  z: number;
  yaw: number;
}

export const STAGE_CZ = -5.85;
const SX = 9.7;
const SZ = 3.75;
const CIRCLE_R = 4.4;
const STAR_RX = 6.0;
const STAR_RZ = 5.0;
const TAU = Math.PI * 2;

const nx = (u: number) => u * SX;
const nz = (v: number) => STAGE_CZ + v * SZ;
/** 문서 정규화 좌표(-1..1) → 앱 무대 미터 */
export const stageXZ = (xn: number, zn: number): [number, number] => [nx(xn), nz(zn)];
const smooth = (x: number) => x * x * (3 - 2 * x);

/** 대형이 켜지는 장면: 눈송이(16명)·꽃(12명)만. 나머지 곡은 기존 동선 그대로. */
export function pickFormation(theme: NutcrackerActTheme, skill: BalletSkillMode, t: number): FormationPick | null {
  if (theme === 'snow') {
    const bpm = 156;
    switch (skill) {
      case 'curtain_tableau':
        return { id: 'dual_columns', bpm, speed: 0, principalsCenter: false };
      case 'snow_diagonal':
        return { id: 'interlocking_diagonals', bpm, speed: 1.3, principalsCenter: false };
      case 'snow_circle':
        return { id: 'concentric_circles', bpm, speed: 1.2, principalsCenter: true };
      case 'grand_fouette':
      case 'overhead_lift':
        return { id: 'v_frame', bpm, speed: 0, principalsCenter: false };
      default:
        return null;
    }
  }
  if (theme === 'flowers' && skill === 'flowers_garland') {
    return t < 15
      ? { id: 'static_tableau', bpm: 144, speed: 0, principalsCenter: false }
      : { id: 'expanding_star', bpm: 144, speed: 0.7, principalsCenter: true };
  }
  return null;
}

export function formationSlot(id: FormationId, i: number, n: number, t: number, bpm: number): Slot {
  const bar = 180 / bpm; // 3/4박 한 마디(초)
  const half = n / 2;

  switch (id) {
    case 'dual_columns': {
      const left = i < half;
      const k = left ? i : i - half;
      return { x: nx(left ? -0.85 : 0.85), z: nz(-0.9 + (1.65 * k) / (half - 1)), yaw: 0 };
    }
    case 'interlocking_diagonals': {
      // 두 그룹이 X자로 교차하는 대각선 위를 8마디마다 왕복. B조는 반 칸 어긋나 중앙 교차점에서 서로 비켜 간다.
      // (평행선 두 줄로도 해 봤지만 가운데 서 있는 주역과 부딪혀서 X를 유지)
      const isB = i % 2 === 1;
      const k = i >> 1;
      const ph = (t / (8 * bar)) % 2;
      const fwd = ph < 1;
      const p = smooth(fwd ? ph : 2 - ph);
      // 체인 길이 0.7: 같은 줄 간격을 넓혀 반 칸 어긋난 반대 줄과의 교차 접근을 최대한 줄인다
      const s = p * 0.3 + ((k + (isB ? 0.5 : 0)) / half) * 0.7;
      const ax = isB ? 0.85 : -0.85;
      const bx = -ax;
      const x = ax + (bx - ax) * s;
      const z = -0.8 + 1.5 * s;
      const dx = (bx - ax) * SX * (fwd ? 1 : -1);
      return { x: nx(x), z: nz(z), yaw: Math.atan2(dx, 1.5 * SZ) };
    }
    case 'concentric_circles': {
      const inner = i < 6;
      const idx = inner ? i : i - 6;
      const cnt = inner ? 6 : n - 6;
      const dir = inner ? 1 : -1; // 안쪽 시계, 바깥쪽 반시계
      const r = (inner ? 0.28 : 0.65) * CIRCLE_R;
      const th = (TAU * idx) / cnt + (dir * TAU * t) / (12 * bar); // 12마디에 한 바퀴
      return {
        x: r * Math.cos(th),
        z: STAGE_CZ + r * Math.sin(th),
        yaw: Math.atan2(-dir * Math.sin(th), dir * Math.cos(th)),
      };
    }
    case 'v_frame': {
      const left = i < half;
      const k = left ? i : i - half;
      const f = (k + 0.5) / half;
      const ox = left ? -0.85 : 0.85;
      return { x: nx(ox * (1 - f)), z: nz(0.75 + (-0.75 - 0.75) * f), yaw: 0 };
    }
    case 'static_tableau': {
      // 아치: x는 균등 간격(끝에서 뭉치지 않게), 깊이는 앞쪽으로 당겨 오른쪽 뒤 나무 영역을 피한다
      const u = -1 + (2 * i) / (n - 1);
      return { x: nx(0.62 * u), z: nz(0.1 - 0.35 * Math.sqrt(1 - u * u)), yaw: 0 };
    }
    case 'expanding_star': {
      const rn = 0.485 - 0.235 * Math.cos((TAU * t) / (8 * bar)); // 8마디마다 0.25↔0.72
      const th = (TAU * i) / n - Math.PI / 2;
      const x = rn * STAR_RX * Math.cos(th);
      const z = STAGE_CZ + rn * STAR_RZ * Math.sin(th);
      return { x, z, yaw: Math.atan2(-x, -(z - STAGE_CZ)) };
    }
  }
}
