/**
 * 점프 물리 코어(순수 함수, 의존성 없음).
 * 모든 점프는 y(τ) = v0·τ − ½g·τ², v0 = g·T/2, 높이와 체공 시간은 h = g·T²/8 로 묶인다.
 * 임의의 베지어 체공 커브나 높이·시간 조합은 쓰지 않는다.
 */
export const G = 9.81;

/** 인체 한계: 발이 바닥에서 떨어진 최대 높이(m). 여성 0.45m(체공 ≈0.60s), 남성 0.75m(≈0.78s) */
export const MAX_JUMP_H = { female: 0.45, male: 0.75 } as const;
export type Sex = keyof typeof MAX_JUMP_H;

/** 공중 회전(투르 앙 레르)은 체공 중 최대 2바퀴까지 */
export const MAX_AIR_TURNS = 2;
/** 수평 도약 전 가속(도움닫기) 최소 시간(초) */
export const RUNUP_SEC = 0.8;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export const airTime = (h: number): number => Math.sqrt((8 * h) / G);
export const jumpHeight = (T: number): number => (G * T * T) / 8;
export const takeoffSpeed = (h: number): number => (G * airTime(h)) / 2;

/** 이륙 후 τ초의 발 높이(m). 체공 밖이면 0 */
export function flightY(h: number, tau: number): number {
  const T = airTime(h);
  if (tau <= 0 || tau >= T) return 0;
  return takeoffSpeed(h) * tau - 0.5 * G * tau * tau;
}

export const clampHeight = (h: number, sex: Sex): number => Math.min(Math.max(h, 0), MAX_JUMP_H[sex]);

/** 준비 플리에 0.15~0.25초: 점프 높이에 비례 */
export const prepDuration = (h: number): number => 0.15 + 0.1 * clamp01(h / MAX_JUMP_H.male);
/** 착지 플리에 0.2초 이상: 점프 높이에 비례(충격 흡수) */
export const landDuration = (h: number): number => 0.2 + 0.15 * clamp01(h / MAX_JUMP_H.male);
/** 플리에 깊이 0.4~1.0(높을수록 깊게) */
export const plieDepth = (h: number): number => 0.4 + 0.6 * clamp01(h / MAX_JUMP_H.male);

/** 공중 회전 수: 체공이 길어야 2바퀴(남성). 그 이상은 만들지 않는다. */
export function airTurns(sex: Sex, T: number): number {
  return Math.min(MAX_AIR_TURNS, sex === 'male' && T >= 0.7 ? 2 : 1);
}
