import * as THREE from 'three';
import { BVHLoader } from 'three/examples/jsm/loaders/BVHLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export type MocapClipId =
  | 'idle'
  | 'walk'
  | 'run'
  | 'ballet_pirouette'
  | 'ballet_arabesque'
  | 'ballet_alaseconde'
  | 'ballet_glissade'
  | 'ballet_grand_jete';

export interface LoadedMocapRig {
  baseModel: THREE.Group;
  clips: Record<MocapClipId, THREE.AnimationClip>;
  /** 클립이 1.0배속으로 재생될 때의 이동 속도(m/s). 없으면 코드 기본값(걷기 1.62, 달리기 2.62) */
  baseSpeed: Partial<Record<MocapClipId, number>>;
}

/**
 * 진짜 발레 모캡 드롭인 교체: public/mocap/ballet/manifest.json (없으면 아무것도 바꾸지 않음)
 * [{ "file": "waltz_step.fbx", "replaces": "walk", "baseSpeed": 1.1, "trim": [0.5, 5.5], "clip": "(애니메이션 이름, 생략 시 첫 번째)" }]
 * file은 같은 폴더 기준 상대경로이거나 '/'로 시작하는 절대 경로. FBX·GLB 지원(Rokoko/DeepMotion의 Mixamo 리그 내보내기).
 */
export interface BalletOverride {
  file: string;
  replaces: MocapClipId;
  baseSpeed?: number;
  trim?: [number, number];
  clip?: string;
}

const CMU_BONE_SUFFIXES: Array<[string, string]> = [
  ['Hips', 'Hips'],
  ['Spine', 'LowerBack'],
  ['Spine1', 'Spine'],
  ['Spine2', 'Spine1'],
  ['Neck', 'Neck1'],
  ['Head', 'Head'],
  ['LeftShoulder', 'LeftShoulder'],
  ['LeftArm', 'LeftArm'],
  ['LeftForeArm', 'LeftForeArm'],
  ['LeftHand', 'LeftHand'],
  ['RightShoulder', 'RightShoulder'],
  ['RightArm', 'RightArm'],
  ['RightForeArm', 'RightForeArm'],
  ['RightHand', 'RightHand'],
  ['LeftUpLeg', 'LeftUpLeg'],
  ['LeftLeg', 'LeftLeg'],
  ['LeftFoot', 'LeftFoot'],
  ['LeftToeBase', 'LeftToeBase'],
  ['RightUpLeg', 'RightUpLeg'],
  ['RightLeg', 'RightLeg'],
  ['RightFoot', 'RightFoot'],
  ['RightToeBase', 'RightToeBase'],
];

function findPrimarySkinnedMesh(root: THREE.Object3D): THREE.SkinnedMesh {
  let found: THREE.SkinnedMesh | null = null;
  root.traverse((obj) => {
    if (!found && (obj as THREE.SkinnedMesh).isSkinnedMesh) {
      found = obj as THREE.SkinnedMesh;
    }
  });
  if (!found) throw new Error('SkinnedMesh not found in GLB model');
  return found;
}

function buildTargetNameMap(targetSkin: THREE.SkinnedMesh): Record<string, string> {
  const map: Record<string, string> = {};
  for (const bone of targetSkin.skeleton.bones) {
    for (const [mixamoSuffix, cmuName] of CMU_BONE_SUFFIXES) {
      if (
        bone.name === mixamoSuffix ||
        bone.name === `mixamorig${mixamoSuffix}` ||
        bone.name === `mixamorig:${mixamoSuffix}`
      ) {
        map[bone.name] = cmuName;
        break;
      }
    }
  }
  return map;
}

function buildAutoLocalOffsets(
  targetRoot: THREE.Object3D,
  targetSkin: THREE.SkinnedMesh,
  sourceSkeleton: THREE.Skeleton,
  names: Record<string, string>
): Record<string, THREE.Matrix4> {
  targetSkin.skeleton.pose();
  targetRoot.updateMatrixWorld(true);
  const rootBone = sourceSkeleton.bones[0];
  rootBone.updateMatrixWorld(true);

  const offsets: Record<string, THREE.Matrix4> = {};
  const qTarget = new THREE.Quaternion();
  const qSource = new THREE.Quaternion();
  const qOffset = new THREE.Quaternion();

  for (const tBone of targetSkin.skeleton.bones) {
    const sName = names[tBone.name];
    if (!sName) continue;
    const sBone = sourceSkeleton.bones.find((b) => b.name === sName);
    if (!sBone) continue;

    tBone.getWorldQuaternion(qTarget);
    sBone.getWorldQuaternion(qSource);
    qOffset.copy(qSource).invert().multiply(qTarget);
    offsets[tBone.name] = new THREE.Matrix4().makeRotationFromQuaternion(qOffset);
  }
  return offsets;
}

/**
 * Temporal 5-tap Gaussian smoother over quaternion & position tracks for silky 60fps fluidity.
 */
function smoothClipMotion(clip: THREE.AnimationClip, passes = 3): THREE.AnimationClip {
  if (passes <= 0) return clip;
  const weights = [0.14, 0.22, 0.28, 0.22, 0.14];
  const tracks: THREE.KeyframeTrack[] = [];

  for (const track of clip.tracks) {
    const count = track.times.length;
    if (count < 6) {
      tracks.push(track);
      continue;
    }

    if (track instanceof THREE.QuaternionKeyframeTrack) {
      let curr = new Float32Array(track.values);
      const next = new Float32Array(track.values.length);
      const qCenter = new THREE.Quaternion();
      const qSample = new THREE.Quaternion();

      for (let p = 0; p < passes; p++) {
        for (let i = 0; i < count; i++) {
          qCenter.set(curr[i * 4], curr[i * 4 + 1], curr[i * 4 + 2], curr[i * 4 + 3]).normalize();
          let sx = 0, sy = 0, sz = 0, sw = 0;
          for (let k = -2; k <= 2; k++) {
            const idx = Math.max(0, Math.min(count - 1, i + k));
            qSample.set(curr[idx * 4], curr[idx * 4 + 1], curr[idx * 4 + 2], curr[idx * 4 + 3]).normalize();
            const sign = qCenter.dot(qSample) < 0 ? -1 : 1;
            const w = weights[k + 2] * sign;
            sx += qSample.x * w;
            sy += qSample.y * w;
            sz += qSample.z * w;
            sw += qSample.w * w;
          }
          const len = Math.hypot(sx, sy, sz, sw) || 1;
          next[i * 4] = sx / len;
          next[i * 4 + 1] = sy / len;
          next[i * 4 + 2] = sz / len;
          next[i * 4 + 3] = sw / len;
        }
        curr = new Float32Array(next);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(track.name, track.times, curr));
    } else if (track instanceof THREE.VectorKeyframeTrack) {
      let curr = new Float32Array(track.values);
      const next = new Float32Array(track.values.length);
      for (let p = 0; p < passes; p++) {
        for (let i = 0; i < count; i++) {
          let sx = 0, sy = 0, sz = 0;
          for (let k = -2; k <= 2; k++) {
            const idx = Math.max(0, Math.min(count - 1, i + k));
            const w = weights[k + 2];
            sx += curr[idx * 3] * w;
            sy += curr[idx * 3 + 1] * w;
            sz += curr[idx * 3 + 2] * w;
          }
          next[i * 3] = sx;
          next[i * 3 + 1] = sy;
          next[i * 3 + 2] = sz;
        }
        curr = new Float32Array(next);
      }
      tracks.push(new THREE.VectorKeyframeTrack(track.name, track.times, curr));
    } else {
      tracks.push(track);
    }
  }

  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

/**
 * 루프 이음새 제거(Wrap-around Blend): 클립의 마지막 blendSec 구간을 "첫 프레임 포즈"로 smoothstep 크로스페이드한다.
 * 마지막 프레임이 첫 프레임과 같아져서 끝→처음으로 돌아갈 때 포즈가 튀지 않는다(클립 길이는 그대로).
 */
export function makeSeamlessLoopClip(clip: THREE.AnimationClip, blendSec: number): THREE.AnimationClip {
  const T = clip.duration;
  if (T < blendSec * 2) return clip;
  const t0 = T - blendSec;
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const tracks: THREE.KeyframeTrack[] = [];

  for (const track of clip.tracks) {
    const n = track.times.length;
    if (n < 2) {
      tracks.push(track);
      continue;
    }
    const vals = new Float32Array(track.values);
    const stride = track.values.length / n;
    for (let i = 0; i < n; i++) {
      const u = (track.times[i] - t0) / blendSec;
      if (u <= 0) continue;
      const w = Math.min(1, u) * Math.min(1, u) * (3 - 2 * Math.min(1, u));
      if (track instanceof THREE.QuaternionKeyframeTrack) {
        qa.set(vals[i * 4], vals[i * 4 + 1], vals[i * 4 + 2], vals[i * 4 + 3]);
        qb.set(vals[0], vals[1], vals[2], vals[3]);
        if (qa.dot(qb) < 0) qb.set(-qb.x, -qb.y, -qb.z, -qb.w); // 같은 반구에서 보간
        qa.slerp(qb, w).normalize();
        vals[i * 4] = qa.x;
        vals[i * 4 + 1] = qa.y;
        vals[i * 4 + 2] = qa.z;
        vals[i * 4 + 3] = qa.w;
      } else {
        for (let k = 0; k < stride; k++) vals[i * stride + k] += (vals[k] - vals[i * stride + k]) * w;
      }
    }
    tracks.push(new (track.constructor as new (name: string, times: ArrayLike<number>, values: ArrayLike<number>) => THREE.KeyframeTrack)(track.name, track.times, vals));
  }
  return new THREE.AnimationClip(clip.name, T, tracks);
}

function finalizeRetargetedClip(
  retargeted: THREE.AnimationClip,
  bvhClip: THREE.AnimationClip,
  hipBoneName: string,
  restHipPos: THREE.Vector3,
  trim?: [number, number]
): THREE.AnimationClip {
  const tracks: THREE.KeyframeTrack[] = [];

  for (const track of retargeted.tracks) {
    if (track.name.endsWith('.position')) continue;
    const match = /^\.bones\[([^\]]+)\]\.(.+)$/.exec(track.name);
    const cleanName = match ? `${match[1]}.${match[2]}` : track.name;
    if (cleanName.endsWith('.quaternion')) {
      tracks.push(new THREE.QuaternionKeyframeTrack(cleanName, track.times, track.values));
    }
  }

  const bvhPosTrack = bvhClip.tracks.find((t) => t.name.endsWith('Hips.position'));
  if (bvhPosTrack && bvhPosTrack.values.length >= 3) {
    const srcTimes = bvhPosTrack.times;
    const srcVals = bvhPosTrack.values;
    const tStart = trim ? trim[0] : 0;
    const tEnd = trim ? trim[1] : bvhClip.duration;

    const slicedTimes: number[] = [];
    const slicedYs: number[] = [];
    let minY = Infinity;

    for (let idx = 0; idx < srcTimes.length; idx++) {
      const t = srcTimes[idx];
      if (t < tStart - 1e-4 || t > tEnd + 1e-4) continue;
      const y = srcVals[idx * 3 + 1];
      if (y < minY) minY = y;
      slicedTimes.push(Math.max(0, t - tStart));
      slicedYs.push(y);
    }

    if (slicedTimes.length >= 2) {
      const outVals = new Float32Array(slicedTimes.length * 3);
      for (let i = 0; i < slicedTimes.length; i++) {
        const dyCm = (slicedYs[i] - minY) * 4.2;
        outVals[i * 3] = restHipPos.x;
        outVals[i * 3 + 1] = restHipPos.y + Math.min(72, Math.max(-16, dyCm));
        outVals[i * 3 + 2] = restHipPos.z;
      }
      tracks.unshift(new THREE.VectorKeyframeTrack(`${hipBoneName}.position`, new Float32Array(slicedTimes), outVals));
    }
  }

  const smoothed = smoothClipMotion(
    new THREE.AnimationClip(retargeted.name, retargeted.duration, tracks),
    3
  );
  return makeSeamlessLoopClip(smoothed, 0.35);
}


const normBone = (n: string) => n.replace(/^mixamorig:?/, '');

/**
 * 외부 클립의 본 이름(mixamorig:X / mixamorigX / X)을 우리 스켈레톤 본 이름으로 바꾸고 회전 트랙만 남긴다(이동은 안무 코드가 담당).
 * 두 리그의 휴지 회전 규약이 다를 수 있어서(예: 다리 본이 Z축 180° 뒤집힌 경우) 값을 그대로 복사하지 않고
 * "휴지 대비 변화량"으로 옮긴다: q_target = R_target · R_source⁻¹ · q_anim  (둘 다 T-포즈라는 가정, R이 같으면 항등)
 */
/**
 * 외부 클립의 본 이름(mixamorig:X / mixamorigX / X)을 우리 스켈레톤 본 이름으로 바꾸고 회전 트랙만 남긴다(이동은 안무 코드가 담당).
 * 두 리그의 휴지 월드 축 규약이 다를 수 있어서(예: DeepMotion GLB는 다리 본이 Z축 180° 뒤집히고 어깨가 90° 회전됨)
 * 부모·자식 월드 휴지 회전을 모두 고려한 공액 변환으로 옮긴다:
 *   q_target(b) = [W_target(parent)⁻¹ · W_source(parent)] · q_anim(b) · [W_source(b)⁻¹ · W_target(b)]
 */
function remapToTarget(
  clip: THREE.AnimationClip,
  targetBones: THREE.Object3D[],
  sourceWorldRest: Map<string, THREE.Quaternion>,
  targetWorldRest: Map<string, THREE.Quaternion>
): THREE.AnimationClip {
  const byNorm = new Map(targetBones.map((b) => [normBone(b.name), b]));
  const tracks: THREE.KeyframeTrack[] = [];
  const qa = new THREE.Quaternion();
  const left = new THREE.Quaternion();
  const right = new THREE.Quaternion();
  const wSp = new THREE.Quaternion();
  const wTp = new THREE.Quaternion();
  for (const t of clip.tracks) {
    const m = /^(?:\.bones\[)?([^\].]+)\]?\.quaternion$/.exec(t.name);
    if (!m) continue;
    const key = normBone(m[1].replace(/^mixamorig:?/, 'mixamorig'));
    const target = byNorm.get(key);
    if (!target) continue;
    const wS = sourceWorldRest.get(key);
    const wT = targetWorldRest.get(key);
    const parentKey = target.parent ? normBone(target.parent.name) : '';
    const hasParent = Boolean(parentKey && sourceWorldRest.has(parentKey) && targetWorldRest.has(parentKey));
    if (wS && wT) {
      if (hasParent) {
        wSp.copy(sourceWorldRest.get(parentKey)!);
        wTp.copy(targetWorldRest.get(parentKey)!);
        left.copy(wTp).invert().multiply(wSp);
      } else {
        left.identity();
      }
      right.copy(wS).invert().multiply(wT);
    } else {
      left.identity();
      right.identity();
    }
    const out = new Float32Array(t.values.length);
    for (let i = 0; i < t.values.length; i += 4) {
      qa.set(t.values[i], t.values[i + 1], t.values[i + 2], t.values[i + 3]);
      if (wS && wT) {
        qa.premultiply(left).multiply(right);
      }
      out[i] = qa.x;
      out[i + 1] = qa.y;
      out[i + 2] = qa.z;
      out[i + 3] = qa.w;
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${target.name}.quaternion`, t.times, out));
  }
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

async function loadBalletOverrides(
  clips: Record<MocapClipId, THREE.AnimationClip>,
  baseSpeed: Partial<Record<MocapClipId, number>>,
  targetRoot: THREE.Object3D,
  targetBones: THREE.Object3D[]
): Promise<void> {
  let list: BalletOverride[];
  try {
    const res = await fetch('/mocap/ballet/manifest.json');
    list = res.ok ? ((await res.json()) as BalletOverride[]) : [];
  } catch {
    return; // manifest 없음(개발 서버는 index.html을 돌려줘서 JSON 파싱이 실패) → 기존 클립 유지
  }
  if (!Array.isArray(list)) return;

  targetRoot.updateMatrixWorld(true);
  const targetWorldRest = new Map<string, THREE.Quaternion>();
  for (const b of targetBones) {
    const q = new THREE.Quaternion();
    b.getWorldQuaternion(q);
    targetWorldRest.set(normBone(b.name), q);
  }

  for (const e of list) {
    try {
      const url = e.file.startsWith('/') ? e.file : `/mocap/ballet/${e.file}`;
      const isFbx = /\.fbx$/i.test(url);
      let root: THREE.Object3D;
      let anims: THREE.AnimationClip[];
      if (isFbx) {
        const f = await new FBXLoader().loadAsync(url);
        root = f;
        anims = f.animations;
      } else {
        const g = await new GLTFLoader().loadAsync(url);
        root = g.scene;
        anims = g.animations;
      }
      root.updateMatrixWorld(true);
      const sourceWorldRest = new Map<string, THREE.Quaternion>();
      root.traverse((o) => {
        if (o.name) {
          const q = new THREE.Quaternion();
          o.getWorldQuaternion(q);
          sourceWorldRest.set(normBone(o.name), q);
        }
      });
      let clip = (e.clip ? anims.find((a) => a.name === e.clip) : undefined) ?? anims[0];
      if (!clip) throw new Error('애니메이션이 없음');
      if (e.trim) clip = THREE.AnimationUtils.subclip(clip, clip.name, Math.round(e.trim[0] * 30), Math.round(e.trim[1] * 30), 30);
      const mapped = remapToTarget(clip, targetBones, sourceWorldRest, targetWorldRest);
      if (mapped.tracks.length < 10) throw new Error(`본이 ${mapped.tracks.length}개만 매칭됨(Mixamo 리그로 내보냈는지 확인)`);
      clips[e.replaces] = makeSeamlessLoopClip(smoothClipMotion(mapped, 2), 0.35);
      clips[e.replaces].name = e.replaces;
      if (e.baseSpeed) baseSpeed[e.replaces] = e.baseSpeed;
      console.info(`[mocap] ${e.file} → ${e.replaces} (${mapped.tracks.length}본, ${clip.duration.toFixed(1)}초)`);
    } catch (err) {
      console.warn(`[mocap] ${e.file} 교체 실패, 기존 클립 유지:`, err);
    }
  }
}

export async function loadNutcrackerMocapRig(): Promise<LoadedMocapRig> {
  const gltfLoader = new GLTFLoader();
  const bvhLoader = new BVHLoader();

  const [
    xbotGltf,
    bvhIdle,
    bvhPirouette,
    bvhArabesque,
    bvhAlaSeconde,
    bvhGlissade,
    bvhGrandJete,
  ] = await Promise.all([
    gltfLoader.loadAsync('/models/Xbot.glb'),
    bvhLoader.loadAsync('/mocap/05_01.bvh'),
    bvhLoader.loadAsync('/mocap/05_02.bvh'),
    bvhLoader.loadAsync('/mocap/05_03.bvh'),
    bvhLoader.loadAsync('/mocap/05_05.bvh'),
    bvhLoader.loadAsync('/mocap/05_09.bvh'),
    bvhLoader.loadAsync('/mocap/05_17.bvh'),
  ]);

  const baseModel = xbotGltf.scene;
  baseModel.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.visible = false; // Replace cold robot armor with our seamless Korean human SkinnedMesh!
      obj.frustumCulled = false;
    }
  });

  const tempClone = SkeletonUtils.clone(baseModel) as THREE.Group;
  tempClone.traverse((o) => {
    if (o.name === 'Armature') o.scale.set(1, 1, 1);
  });
  tempClone.updateMatrixWorld(true);

  const tempSkin = findPrimarySkinnedMesh(tempClone);
  const nameMap = buildTargetNameMap(tempSkin);
  const hipBone = tempSkin.skeleton.bones.find((b) => nameMap[b.name] === 'Hips') ?? tempSkin.skeleton.bones[0];
  const restHipPos = hipBone.position.clone();

  const findNative = (name: string): THREE.AnimationClip =>
    xbotGltf.animations.find((a) => a.name === name) ?? xbotGltf.animations[0];

  function retargetCMU(
    bvh: { skeleton: THREE.Skeleton; clip: THREE.AnimationClip },
    clipName: string,
    trim: [number, number]
  ): THREE.AnimationClip {
    const localOffsets = buildAutoLocalOffsets(tempClone, tempSkin, bvh.skeleton, nameMap);
    const raw = SkeletonUtils.retargetClip(tempSkin, bvh.skeleton, bvh.clip, {
      hip: 'Hips',
      hipInfluence: new THREE.Vector3(0, 0, 0),
      scale: 1,
      fps: 60,
      trim,
      names: nameMap,
      localOffsets,
    } as Record<string, unknown>);
    raw.name = clipName;
    tempSkin.skeleton.pose();
    tempClone.updateMatrixWorld(true);
    return finalizeRetargetedClip(raw, bvh.clip, hipBone.name, restHipPos, trim);
  }

  const clips: Record<MocapClipId, THREE.AnimationClip> = {
    idle: retargetCMU(bvhIdle, 'idle', [0.4, 4.4]),
    walk: findNative('walk'),
    run: findNative('run'),
    ballet_pirouette: retargetCMU(bvhPirouette, 'ballet_pirouette', [4.0, 9.0]),
    ballet_arabesque: retargetCMU(bvhArabesque, 'ballet_arabesque', [0.35, 3.6]),
    ballet_alaseconde: retargetCMU(bvhAlaSeconde, 'ballet_alaseconde', [1.8, 5.8]),
    ballet_glissade: retargetCMU(bvhGlissade, 'ballet_glissade', [4.7, 9.0]),
    ballet_grand_jete: retargetCMU(bvhGrandJete, 'ballet_grand_jete', [3.2, 7.2]),
  };

  const baseSpeed: Partial<Record<MocapClipId, number>> = {};
  await loadBalletOverrides(clips, baseSpeed, tempClone, tempSkin.skeleton.bones);

  return { baseModel, clips, baseSpeed };
}
