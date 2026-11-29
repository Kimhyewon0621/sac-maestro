// 실행: node scripts/check-formations.ts  (문서 03 기하 + 마스터 클락 결정성 검증)
import assert from 'node:assert/strict';
import { formationSlot, pickFormation, STAGE_CZ } from '../src/scene/Formations.ts';

const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} !≈ ${b}`);

// 이중 열: 8명씩 x=±0.85(×9.7m), 모두 같은 z 범위
const cols = Array.from({ length: 16 }, (_, i) => formationSlot('dual_columns', i, 16, 0, 156));
near(cols[0].x, -0.85 * 9.7); // 문서는 0.75지만 오른쪽 열이 나무(5.8,-8.5) 안으로 들어가서 0.85로 이동
near(cols[8].x, 0.85 * 9.7);
near(cols[0].z, STAGE_CZ - 0.9 * 3.75);
near(cols[7].z, STAGE_CZ + 0.75 * 3.75);
assert.ok(cols[1].z - cols[0].z >= 0.85, '열 간격 ≥0.85m');

// 동심원: 안쪽 6명 반지름 0.28R, 바깥 10명 0.65R, 모두 중심(0,STAGE_CZ) 기준
for (const t of [0, 3.3, 11.1]) {
  for (let i = 0; i < 16; i++) {
    const s = formationSlot('concentric_circles', i, 16, t, 156);
    near(Math.hypot(s.x, s.z - STAGE_CZ), (i < 6 ? 0.28 : 0.65) * 4.4);
  }
}

// V자: 좌우 대칭, 꼭짓점 쪽(안쪽)은 z가 무대 뒤쪽
for (let i = 0; i < 8; i++) {
  const l = formationSlot('v_frame', i, 16, 0, 156);
  const r = formationSlot('v_frame', i + 8, 16, 0, 156);
  near(l.x, -r.x);
  near(l.z, r.z);
}

// 별: 8마디(144bpm=10s)마다 반지름이 0.25↔0.72 사이에서 왕복
const nr = (t: number) => {
  const s = formationSlot('expanding_star', 0, 12, t, 144);
  return Math.hypot(s.x / 6.0, (s.z - STAGE_CZ) / 5.0);
};
near(nr(0), 0.25);
near(nr(5), 0.72);
near(nr(10), 0.25);

// 마스터 클락: 같은 t면 항상 같은 좌표(순수 함수), 장면 선택도 t에만 의존
assert.deepEqual(formationSlot('interlocking_diagonals', 5, 16, 7.77, 156), formationSlot('interlocking_diagonals', 5, 16, 7.77, 156));
assert.equal(pickFormation('flowers', 'flowers_garland', 14.9)?.id, 'static_tableau');
assert.equal(pickFormation('flowers', 'flowers_garland', 15)?.id, 'expanding_star');
assert.equal(pickFormation('party', 'snow_circle', 20), null);

console.log('formations OK');
