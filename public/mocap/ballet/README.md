# 진짜 발레 모캡 드롭인 교체

1. Rokoko Video / DeepMotion에서 5~8초 클립을 뽑아 **FBX 또는 GLB, Mixamo 리그**로 내보낸다.
2. 이 폴더에 파일을 넣는다 (예: `waltz_step.fbx`).
3. `manifest.example.json`을 `manifest.json`으로 복사해서 파일명·교체 대상·속도를 맞춘다.
4. 개발 서버를 새로고침한다. 콘솔에 `[mocap] waltz_step.fbx → walk (N본, X초)`가 뜨면 성공.
   실패하면 `[mocap] … 교체 실패, 기존 클립 유지`가 뜨고 기존 클립으로 계속 동작한다.

## manifest 항목
| 필드 | 의미 |
|---|---|
| `file` | 이 폴더 기준 파일명(또는 `/`로 시작하는 절대 경로) |
| `replaces` | 바꿀 클립: `walk` `run` `ballet_glissade` `ballet_arabesque` `ballet_pirouette` `ballet_alaseconde` `idle` |
| `baseSpeed` | 이 클립을 1.0배속으로 재생했을 때 무용수가 실제로 이동하는 속도(m/s). 발 미끄러짐 방지용 `timeScale = 이동속도 / baseSpeed`에 쓰인다 |
| `trim` | `[시작초, 끝초]` 구간만 사용 |
| `clip` | 파일 안에 애니메이션이 여럿일 때 이름 지정(생략하면 첫 번째) |

## 참고
- 회전(quaternion) 트랙만 쓴다. 이동은 안무 코드(`Choreography.ts`)가 담당한다.
- 무릎 1축 힌지 클램프와 0.45초 전환 블렌딩은 클립과 무관하게 항상 적용된다.
- `walk`가 교체되면 눈송이·꽃의 왈츠 군무 이동에 바로 쓰인다(`baseSpeed` 꼭 맞출 것).
- 피루엣·아라베스크·점프는 프로시저럴이라 모캡 교체의 영향을 받지 않는다.

## 현재 들어 있는 클립 (출처 기록)
| 파일 | 교체 대상 | 출처 |
|---|---|---|
| `waltz_step.glb` | `walk` | DeepMotion SayMotion(텍스트→모션), 2026-11-30 생성. 프롬프트: "A classical ballet dancer performs a waltz step, pas de valse in three-quarter time, traveling forward with light balance steps, upright posture, turned-out feet, rounded arms in first position, head lifted". 10초, Hips 평균 이동 0.63m/s(실측), `baseSpeed`는 빠른 대형에서 허둥대지 않게 0.9로 타협 |

- 상업 출시 전에 DeepMotion 이용약관에서 Freemium 생성물의 상업 이용 조건을 확인할 것.
- 이 로더는 본 이름이 같아도 휴지 회전 규약이 다른 리그를 `q_target = R_target·R_source⁻¹·q_anim`으로 옮긴다(소스 휴지 회전을 GLB/FBX 노드에서 읽음).
- 무료 계정은 내려받기가 1회라 더 받으려면 유료 플랜이 필요하다.
