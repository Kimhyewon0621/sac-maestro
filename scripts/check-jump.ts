// 실행: node scripts/check-jump.ts  (중력·인체 한계 검증)
import assert from 'node:assert/strict';
import {
  G, MAX_JUMP_H, MAX_AIR_TURNS, airTime, jumpHeight, flightY, takeoffSpeed,
  clampHeight, prepDuration, landDuration, plieDepth, airTurns,
} from '../src/scene/JumpPhysics.ts';

const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} !≈ ${b}`);

// h = g·T²/8 (양방향)
for (const h of [0.1, 0.3, 0.45, 0.75]) near(jumpHeight(airTime(h)), h);

// y(τ) = v0τ − ½gτ²: 이륙·착지 0, 정점(T/2)이 정확히 h
for (const h of [0.2, 0.45, 0.75]) {
  const T = airTime(h);
  near(flightY(h, 0), 0);
  near(flightY(h, T), 0);
  near(flightY(h, T / 2), h);
  near(takeoffSpeed(h), G * T / 2);
  // 가속도 = -g (이차 차분)
  const d = 1e-3;
  const a = (flightY(h, T / 3 + d) - 2 * flightY(h, T / 3) + flightY(h, T / 3 - d)) / (d * d);
  near(a, -G, 1e-3);
}

// 인체 한계: 여성 0.45m(≈0.60s), 남성 0.75m(≈0.78s)
near(airTime(MAX_JUMP_H.female), 0.6065, 1e-3);
near(airTime(MAX_JUMP_H.male), 0.7830, 1e-3);
near(clampHeight(2, 'female'), 0.45);
near(clampHeight(2, 'male'), 0.75);

// 공중 회전 ≤ 2바퀴(남성 체공 ≥0.7s에서만 2바퀴, 여성 1바퀴)
assert.ok(airTurns('male', airTime(0.75)) <= MAX_AIR_TURNS && airTurns('male', airTime(0.75)) === 2);
assert.equal(airTurns('female', airTime(0.45)), 1);

// 준비·착지 플리에: 높이에 비례, 범위 준수
assert.ok(prepDuration(0) >= 0.15 && prepDuration(0.75) <= 0.25 + 1e-9);
assert.ok(landDuration(0) >= 0.2);
assert.ok(prepDuration(0.7) > prepDuration(0.2) && plieDepth(0.7) > plieDepth(0.2) && landDuration(0.7) > landDuration(0.2));

console.log('jump physics OK');
