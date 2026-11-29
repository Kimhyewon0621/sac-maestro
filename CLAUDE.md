# sac-maestro — 3D 호두까기인형 연주회/발레 (three.js + Vite + TypeScript)

## 실행·검증 (고친 뒤 반드시)
- `npm run dev` (기본 5174) / `npx tsc --noEmit`
- `node scripts/check-formations.ts`, `check-jump.ts`, `check-loop.ts` — 모두 통과해야 함
- 브라우저 콘솔: `validateChoreography()`(겹침·순간이동), `validateJumps()`(점프 위반 0이어야 함). URL `?validate`, `?t0=NN`(로비 시간 오프셋)
- 마지막 상태: 9곡 순간이동 0건, 점프 위반 0, 겹침 223건(긴 겹침 6·나무 침범 3은 X자 대각선 기하 한계)

## 구조 (건드리기 전에 읽을 것)
- `src/scene/Choreography.ts` — 안무 = **곡 시간 masterTime의 순수 함수** `getFrame(ctx,t)`. 누적 이동·충돌 해소 없음. 같은 t면 항상 같은 결과여야 한다.
  - 큐 전환은 이전 *실제* 위치(`positionsFixed`)에서 베지어로 이동. 전환 시간·교차 곡률은 `groupMaxAt`(T0 시점 고정)로 정해 전환 중 바뀌지 않는다. 시각 t에 따라 값이 바뀌는 입력을 여기 넣으면 위치가 튄다.
  - 영구 캐시(`fixedCache`, `fixedPosCache`, `groupMaxCache`, `exitCache`, `permCache`)가 있다. 키에 곡·테마·인원·loopPeriod·시각이 다 들어가야 한다.
- `src/scene/Formations.ts` 대형 슬롯(눈송이 16 / 꽃 12), `Jump.ts`+`JumpPhysics.ts` 중력 점프, `BalletPose.ts` 포즈 레이어(IK·무릎 힌지·스냅샷 블렌드, 할당 없음), `BalletCompany.ts` 매 프레임 update(클립 선택·접지), `MocapLibrary.ts` 모캡 로더, `ballet/BalletCommentary.ts` 곡별 큐 타임라인.
- 이동 중(`speed>0.15`)엔 이동 클립(walk, 속도 연동 `timeScale=speed/baseSpeed`), 정지일 때만 아라베스크 등 프로시저럴 포즈.
- 프레임 루프에서 `new Vector3/Quaternion` 금지(풀링). 그림자 캐스터는 최소로.

## 규칙
- 요청한 것만 수술하듯 수정. UI·좌석 시스템·아키텍처 변경 금지.
- 고친 뒤 위 검증 전부 통과 확인. 안 돌렸으면 "미검증"이라고 적을 것.
- `public/mocap/ballet/waltz_step.glb`는 DeepMotion 무료 플랜 산출물 — 공개 전 약관 확인. repo는 비공개 유지.
- 답변·주석·문서는 한국어.
