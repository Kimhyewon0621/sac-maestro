// 실행: node scripts/check-loop.ts  (루프 이음새: 마지막 프레임 = 첫 프레임, 앞부분은 그대로)
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeSeamlessLoopClip } from '../src/scene/MocapLibrary.ts';

const n = 61; // 2초 @30fps
const times = Float32Array.from({ length: n }, (_, i) => i / 30);
const q = new THREE.Quaternion();
const qv = new Float32Array(n * 4);
const pv = new Float32Array(n * 3);
for (let i = 0; i < n; i++) {
  q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i / (n - 1)) * Math.PI / 2); // 0°→90°: 끝과 처음이 크게 다름
  qv.set([q.x, q.y, q.z, q.w], i * 4);
  pv.set([i * 0.01, 1 + i * 0.002, 0], i * 3);
}
const src = new THREE.AnimationClip('t', 2, [
  new THREE.QuaternionKeyframeTrack('Hips.quaternion', times, qv),
  new THREE.VectorKeyframeTrack('Hips.position', times, pv),
]);
const out = makeSeamlessLoopClip(src, 0.35);

assert.equal(out.duration, 2, '길이 유지');
const oq = out.tracks[0].values;
const op = out.tracks[1].values;
const ang = (v: ArrayLike<number>, i: number) => 2 * Math.acos(Math.min(1, Math.abs(v[i * 4 + 3])));

// 끝 프레임 == 첫 프레임(회전·위치)
for (let k = 0; k < 4; k++) assert.ok(Math.abs(oq[(n - 1) * 4 + k] - oq[k]) < 1e-5 || Math.abs(oq[(n - 1) * 4 + k] + oq[k]) < 1e-5, '회전 이음새');
for (let k = 0; k < 3; k++) assert.ok(Math.abs(op[(n - 1) * 3 + k] - op[k]) < 1e-6, '위치 이음새');

// 블렌드 구간(마지막 0.35s = 마지막 11프레임) 앞은 원본 그대로
const t0 = 2 - 0.35;
for (let i = 0; i < n; i++) if (times[i] <= t0) for (let k = 0; k < 4; k++) assert.equal(oq[i * 4 + k], qv[i * 4 + k]);

// 블렌드 구간에서 첫 포즈(0°)로 단조롭게 수렴, 급변 없음
let prev = ang(oq, n - 12);
let maxStep = 0;
for (let i = n - 11; i < n; i++) {
  const a = ang(oq, i);
  maxStep = Math.max(maxStep, Math.abs(a - prev));
  prev = a;
}
assert.ok(ang(oq, n - 1) < 1e-4, '끝 각도 0');
assert.ok(maxStep < 0.2, `프레임 간 변화 ${maxStep.toFixed(3)}rad`);
console.log(`loop seam OK (프레임 간 최대 변화 ${maxStep.toFixed(3)} rad)`);
