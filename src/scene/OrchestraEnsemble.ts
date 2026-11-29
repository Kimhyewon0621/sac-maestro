import * as THREE from 'three';
import type { SectionId } from '../data/repertoire';
import type { HallTextures } from './Textures';

interface StringPlayer {
  torso: THREE.Group;
  bowArm: THREE.Group;
  phaseOffset: number;
}

interface WindBrassPlayer {
  torso: THREE.Group;
  instrumentGroup: THREE.Group;
  phaseOffset: number;
  section: 'woodwinds' | 'brass';
}

interface PercPlayer {
  torso: THREE.Group;
  leftMallet: THREE.Group;
  rightMallet: THREE.Group;
}

export interface SectionActivityFrame {
  energy: Record<SectionId, number>;
  onset: Record<SectionId, number>;
  pitch: Record<SectionId, number>;
}

export interface OrchestraRig {
  root: THREE.Group;
  update: (elapsed: number, dt: number, activity: SectionActivityFrame, bowAmount: number) => void;
}

function createStringBodyGeometry(length: number, width: number, thickness: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hl = length * 0.5;
  const s = new THREE.Shape();
  s.moveTo(0, hl);
  s.bezierCurveTo(hw * 0.72, hl, hw * 0.85, hl * 0.45, hw * 0.5, hl * 0.14);
  s.bezierCurveTo(hw * 0.34, 0, hw * 0.44, -hl * 0.22, hw * 0.85, -hl * 0.38);
  s.bezierCurveTo(hw * 1.05, -hl * 0.75, hw * 0.72, -hl, 0, -hl);
  s.bezierCurveTo(-hw * 0.72, -hl, -hw * 1.05, -hl * 0.75, -hw * 0.85, -hl * 0.38);
  s.bezierCurveTo(-hw * 0.44, -hl * 0.22, -hw * 0.34, 0, -hw * 0.5, hl * 0.14);
  s.bezierCurveTo(-hw * 0.85, hl * 0.45, -hw * 0.72, hl, 0, hl);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.25,
    bevelSize: width * 0.04,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.center();
  return geo;
}

/** Builds the Symphony Orchestra seated cleanly inside Sejong Center's sunken Orchestra Pit (y = -1.05) */
export function buildOrchestraEnsemble(textures: HallTextures): OrchestraRig {
  const root = new THREE.Group();
  const PIT_Y = -1.05;
  const podiumFocus = new THREE.Vector3(0, PIT_Y + 1.0, 3.45);

  const suitMat = new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.68, metalness: 0.1 });
  const chairMat = new THREE.MeshStandardMaterial({ color: 0x221c1a, roughness: 0.78 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xf1ece1, roughness: 0.62 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xdcb698, roughness: 0.55 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x231812, roughness: 0.82 });
  const violinWoodMat = new THREE.MeshStandardMaterial({ color: 0x9b4319, roughness: 0.24, metalness: 0.14 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xe3bd68, roughness: 0.2, metalness: 0.92 });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xdbe0e6, roughness: 0.18, metalness: 0.92 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x22140d, roughness: 0.38 });
  const standShadeMat = new THREE.MeshStandardMaterial({
    color: 0xdab563,
    emissive: new THREE.Color('#ffbe55'),
    emissiveIntensity: 0.9,
    roughness: 0.32,
  });
  const scoreMat = new THREE.MeshStandardMaterial({
    map: textures.sheetMusicMap,
    roughness: 0.7,
    emissive: new THREE.Color('#3d2f18'),
    emissiveIntensity: 0.3,
  });

  const seatGeo = new THREE.CylinderGeometry(0.18, 0.16, 0.05, 10);
  const jacketGeo = new THREE.CylinderGeometry(0.16, 0.125, 0.48, 12);
  const headGeo = new THREE.SphereGeometry(0.095, 12, 10);
  const violinGeo = createStringBodyGeometry(0.32, 0.18, 0.032);
  const celloGeo = createStringBodyGeometry(0.64, 0.36, 0.075);

  const standPostGeo = new THREE.CylinderGeometry(0.012, 0.018, 0.75, 8);
  const standBoardGeo = new THREE.PlaneGeometry(0.36, 0.24);
  const lampBarGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.2, 8);

  function addPitStand(pos: THREE.Vector3, lookTarget: THREE.Vector3) {
    const g = new THREE.Group();
    g.position.copy(pos);
    g.lookAt(lookTarget.x, pos.y, lookTarget.z);
    const post = new THREE.Mesh(standPostGeo, suitMat);
    post.position.y = 0.38;
    const board = new THREE.Mesh(standBoardGeo, scoreMat);
    board.position.set(0, 0.78, -0.02);
    board.rotation.x = -0.55;
    board.rotation.y = Math.PI;
    const lamp = new THREE.Mesh(lampBarGeo, standShadeMat);
    lamp.rotation.z = Math.PI / 2;
    lamp.position.set(0, 0.91, -0.08);
    g.add(post, board, lamp);
    root.add(g);
  }

  function createPitPlayer(): { root: THREE.Group; torso: THREE.Group } {
    const pRoot = new THREE.Group();
    const seat = new THREE.Mesh(seatGeo, chairMat);
    seat.position.y = 0.38;
    pRoot.add(seat);

    const torso = new THREE.Group();
    torso.position.y = 0.44;
    const body = new THREE.Mesh(jacketGeo, suitMat);
    body.scale.set(1.12, 1, 0.72);
    body.position.y = 0.24;
    torso.add(body);

    const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.2, 0.035), shirtMat);
    shirt.position.set(0, 0.36, 0.1);
    torso.add(shirt);

    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.set(0, 0.58, 0.015);
    torso.add(head);

    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.099, 10, 8), hairMat);
    hair.position.set(0, 0.6, -0.015);
    torso.add(hair);

    pRoot.add(torso);
    return { root: pRoot, torso };
  }

  const stringPlayers: StringPlayer[] = [];
  const windBrassPlayers: WindBrassPlayer[] = [];
  const percPlayers: PercPlayer[] = [];

  // 1. Pit Strings (Left & Front Center of Pit)
  const stringCoords: Array<[number, number, boolean]> = [
    [-6.2, 1.8, false], [-5.2, 1.4, false], [-4.2, 1.1, false], [-3.2, 0.9, false],
    [-5.8, 2.6, false], [-4.7, 2.3, false], [-3.6, 2.0, false], [-2.5, 1.8, false],
    [-1.4, 1.5, false], [-0.4, 1.3, false],
    [1.6, 1.6, true], [2.8, 1.9, true], [4.0, 2.2, true],
  ];
  stringCoords.forEach(([x, z, isCello], i) => {
    const { root: pRoot, torso } = createPitPlayer();
    pRoot.position.set(x, PIT_Y, z);
    pRoot.lookAt(podiumFocus.x, PIT_Y, podiumFocus.z);

    const bowArm = new THREE.Group();
    if (!isCello) {
      const v = new THREE.Mesh(violinGeo, violinWoodMat);
      v.position.set(-0.14, 0.44, 0.22);
      v.rotation.set(-Math.PI * 0.46, 0.28, -0.45);
      torso.add(v);
      bowArm.position.set(0.18, 0.42, 0.15);
    } else {
      const c = new THREE.Mesh(celloGeo, violinWoodMat);
      c.position.set(0.04, 0.2, 0.24);
      c.rotation.x = -0.24;
      torso.add(c);
      bowArm.position.set(0.18, 0.32, 0.22);
    }
    const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.56, 6), darkWoodMat);
    bow.rotation.z = Math.PI / 2;
    bow.position.set(-0.2, 0.02, 0.14);
    bowArm.add(bow);
    torso.add(bowArm);

    root.add(pRoot);
    stringPlayers.push({ torso, bowArm, phaseOffset: i * 0.55 });
    if (i % 2 === 0) addPitStand(new THREE.Vector3(x * 0.93, PIT_Y, z + 0.55), new THREE.Vector3(x, PIT_Y, z));
  });

  // 2. Pit Woodwinds (Center Pit)
  for (let i = 0; i < 5; i++) {
    const x = -1.8 + i * 0.9;
    const z = 0.25;
    const { root: pRoot, torso } = createPitPlayer();
    pRoot.position.set(x, PIT_Y, z);
    pRoot.lookAt(podiumFocus.x, PIT_Y, podiumFocus.z);

    const inst = new THREE.Group();
    inst.position.set(0, 0.48, 0.12);
    if (i < 2) {
      const flute = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.48, 8), silverMat);
      flute.rotation.z = Math.PI / 2;
      flute.position.set(0.18, 0.05, 0.04);
      inst.add(flute);
    } else {
      const reed = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.45, 8), darkWoodMat);
      reed.rotation.x = Math.PI * 0.32;
      reed.position.set(0, -0.06, 0.15);
      inst.add(reed);
    }
    torso.add(inst);
    root.add(pRoot);
    windBrassPlayers.push({ torso, instrumentGroup: inst, phaseOffset: i * 0.7, section: 'woodwinds' });
    if (i % 2 === 0) addPitStand(new THREE.Vector3(x, PIT_Y, z + 0.52), new THREE.Vector3(x, PIT_Y, z));
  }

  // 3. Pit Brass (Right Pit)
  for (let i = 0; i < 5; i++) {
    const x = 3.2 + i * 0.92;
    const z = 0.35 + (i % 2) * 0.4;
    const { root: pRoot, torso } = createPitPlayer();
    pRoot.position.set(x, PIT_Y, z);
    pRoot.lookAt(podiumFocus.x, PIT_Y, podiumFocus.z);

    const inst = new THREE.Group();
    inst.position.set(0, 0.48, 0.12);
    if (i < 3) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.02, 8, 16), brassMat);
      coil.position.set(0.06, -0.04, 0.12);
      inst.add(coil);
    } else {
      const bell = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 10, 1, true), brassMat);
      bell.rotation.x = -Math.PI / 2;
      bell.position.set(0, 0.02, 0.28);
      inst.add(bell);
    }
    torso.add(inst);
    root.add(pRoot);
    windBrassPlayers.push({ torso, instrumentGroup: inst, phaseOffset: i * 0.6, section: 'brass' });
  }

  // 4. Pit Timpani & Harp/Celesta (Left-Rear Pit)
  const copperMat = new THREE.MeshStandardMaterial({ color: 0xb86634, roughness: 0.25, metalness: 0.85 });
  const { root: timpRoot, torso: timpTorso } = createPitPlayer();
  timpRoot.position.set(-4.2, PIT_Y, 0.15);
  timpRoot.lookAt(podiumFocus.x, PIT_Y, podiumFocus.z);
  const lM = new THREE.Group();
  const rM = new THREE.Group();
  lM.position.set(-0.16, 0.28, 0.14);
  rM.position.set(0.16, 0.28, 0.14);
  for (const m of [lM, rM]) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.32, 6), darkWoodMat);
    s.rotation.x = Math.PI * 0.42;
    s.position.z = 0.15;
    m.add(s);
    timpTorso.add(m);
  }
  root.add(timpRoot);
  percPlayers.push({ torso: timpTorso, leftMallet: lM, rightMallet: rM });

  for (let k = -1; k <= 1; k++) {
    const kettle = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 14, 10, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52),
      copperMat
    );
    kettle.position.set(-4.2 + k * 0.58, PIT_Y + 0.72, 0.65);
    root.add(kettle);
  }

  // Concert Harp in Left Pit (iconic for Nutcracker Snow & Waltz of the Flowers!)
  const harpGroup = new THREE.Group();
  harpGroup.position.set(-6.9, PIT_Y, 0.65);
  harpGroup.rotation.y = 0.55;
  const harpPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.55, 10), brassMat);
  harpPillar.position.set(0, 0.78, 0.35);
  const harpBox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.35, 0.28), brassMat);
  harpBox.position.set(0, 0.65, -0.15);
  harpBox.rotation.x = -0.35;
  const harpNeck = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.72), brassMat);
  harpNeck.position.set(0, 1.44, 0.1);
  harpNeck.rotation.x = 0.25;
  harpGroup.add(harpPillar, harpBox, harpNeck);
  root.add(harpGroup);

  let bowAccum = 0;

  return {
    root,
    update(elapsed: number, dt: number, activity: SectionActivityFrame, bowAmount: number) {
      const strE = activity.energy.strings;
      const strOn = activity.onset.strings;
      const wwE = activity.energy.woodwinds;
      const brE = activity.energy.brass;
      const percE = Math.max(activity.energy.percussion, activity.onset.percussion);

      bowAccum += dt * (2.2 + strE * 6.5 + strOn * 4.5);
      const bowAngle = bowAmount * 0.32;

      for (const p of stringPlayers) {
        p.bowArm.rotation.y = Math.sin(bowAccum + p.phaseOffset * 0.25) * (0.14 + strE * 0.4);
        p.torso.rotation.x = bowAngle + Math.sin(elapsed * 1.8 + p.phaseOffset) * (0.02 + strE * 0.06);
      }
      for (const wb of windBrassPlayers) {
        const e = wb.section === 'brass' ? brE : wwE;
        wb.torso.rotation.x = bowAngle + Math.sin(elapsed * 2.1 + wb.phaseOffset) * (0.02 + e * 0.08);
        wb.instrumentGroup.rotation.x = -(e * 0.25);
      }
      for (const pp of percPlayers) {
        const amp = 0.04 + percE * 0.42;
        pp.leftMallet.rotation.x = Math.max(0, Math.sin(elapsed * 8.5)) * amp;
        pp.rightMallet.rotation.x = Math.max(0, Math.sin(elapsed * 8.5 + Math.PI)) * amp;
        pp.torso.rotation.x = bowAngle + percE * 0.1;
      }
    },
  };
}
