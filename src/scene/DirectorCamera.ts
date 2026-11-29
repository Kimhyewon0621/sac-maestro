import * as THREE from 'three';
import type { BalletSkillMode } from '../ballet/BalletCommentary';
import type { NutcrackerActTheme } from '../data/repertoire';
import { pickFormation, STAGE_CZ, type FormationId } from './Formations';

/**
 * 디렉터 컷(옵션, D키): 03_CHOREOGRAPHY_TIMELINES.json의 장면별 카메라 타입을 구현한다.
 * 좌석 시스템은 그대로 두고, 이 값이 null이면 평소 좌석 카메라를 쓴다.
 */
export interface DirectorFocus {
  clara: THREE.Vector3;
  prince: THREE.Vector3;
}
export interface DirectorShot {
  pos: THREE.Vector3;
  look: THREE.Vector3;
}

const CENTER = new THREE.Vector3(0, 2.0, STAGE_CZ);
const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

function orbit(target: THREE.Vector3, azimuth: number, elevationDeg: number, dist: number): DirectorShot {
  const el = THREE.MathUtils.degToRad(elevationDeg);
  return {
    look: target.clone(),
    pos: new THREE.Vector3(
      target.x + dist * Math.sin(azimuth) * Math.cos(el),
      target.y + dist * Math.sin(el),
      target.z + dist * Math.cos(azimuth) * Math.cos(el)
    ),
  };
}

const FORMATION_SHOTS: Record<FormationId, (t: number) => DirectorShot> = {
  dual_columns: () => orbit(CENTER, 0, 8, 17), // wide_proscenium
  interlocking_diagonals: () => orbit(CENTER, 0.5, 24, 15), // high_angle_diagonal
  concentric_circles: () => orbit(CENTER, 0, 42, 13), // overhead_tilt_down
  v_frame: (t) => orbit(CENTER, 0, 10, 18 - 3 * smooth((t % 30) / 30)), // wide_proscenium_slow_zoom
  static_tableau: () => orbit(CENTER, 0, 12, 17),
  expanding_star: () => orbit(CENTER, 0, 35, 14), // high_angle_symmetry
};

export function directorShot(
  theme: NutcrackerActTheme,
  skill: BalletSkillMode,
  t: number,
  focus: DirectorFocus
): DirectorShot | null {
  const form = pickFormation(theme, skill, t);
  if (form) return FORMATION_SHOTS[form.id](t);

  switch (skill) {
    case 'gpdd_adagio': {
      // medium_orbit: 두 사람 사이를 중심으로 천천히 공전
      const mid = focus.clara.clone().add(focus.prince).multiplyScalar(0.5);
      mid.y = 2.1;
      return orbit(mid, 0.7 * Math.sin(t * 0.25), 6, 7.5);
    }
    case 'gpdd_prince': {
      // dynamic_tracking_low: 왕자를 낮게 따라간다
      const tgt = focus.prince.clone();
      tgt.y = 2.0;
      return orbit(tgt, 0.3, 4, 7);
    }
    case 'gpdd_fairy': {
      // medium_close: 발끝과 팔이 보이는 중간 클로즈
      const tgt = focus.clara.clone();
      tgt.y = 1.9;
      return orbit(tgt, 0, 5, 5.5);
    }
    case 'gpdd_coda':
      return orbit(CENTER, 0, 8, 17); // wide_dramatic_finale
    default:
      return null;
  }
}
