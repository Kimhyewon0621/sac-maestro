import * as THREE from 'three';
import type { NutcrackerActTheme, SectionId } from '../data/repertoire';
import { createDustMotesSystem, createSnowfallSystem, createVolumetricBeamMaterial } from './HallShaders';
import type { HallTextures } from './Textures';

export interface SectionLightRig {
  spot: THREE.SpotLight;
  beamMat: THREE.ShaderMaterial;
  beamMesh: THREE.Mesh;
  targetPos: THREE.Vector3;
  baseIntensity: number;
  pulse: number;
}

export interface ConcertHallRig {
  root: THREE.Group;
  sectionLights: Record<SectionId, SectionLightRig>;
  setActTheme: (theme: NutcrackerActTheme, snowOverride: number | null) => void;
  setCurtainOpen: (openAmount: number) => void;
  updateAtmosphere: (elapsed: number, energy: number, houseLightsBoost: number) => void;
  pulseSection: (section: SectionId, amount?: number) => void;
}

/** Coordinates inside the sunken Sejong Orchestra Pit for section cues & spotlights */
export const SECTION_STAGE_TARGETS: Record<SectionId, THREE.Vector3> = {
  strings: new THREE.Vector3(-4.2, -0.2, 1.3),
  soloist: new THREE.Vector3(0.0, 2.2, -4.4), // Stage center spotlight on Clara & Prince / Celesta!
  woodwinds: new THREE.Vector3(-0.2, -0.1, 0.5),
  brass: new THREE.Vector3(4.2, -0.1, 0.6),
  percussion: new THREE.Vector3(-3.4, -0.1, 0.2),
};

function createStarSkyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#070b1e');
  g.addColorStop(0.55, '#111c3d');
  g.addColorStop(1, '#22335d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle aurora / winter mist
  const mist = ctx.createRadialGradient(512, 260, 40, 512, 260, 480);
  mist.addColorStop(0, 'rgba(135, 195, 255, 0.22)');
  mist.addColorStop(1, 'rgba(15, 25, 55, 0)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, 0, 1024, 512);

  // Crisp twinkling winter stars
  for (let i = 0; i < 420; i++) {
    const x = ((i * 397) % 1010) + 7;
    const y = ((i * 211) % 380) + 12;
    const r = i % 11 === 0 ? 2.2 : i % 3 === 0 ? 1.3 : 0.8;
    ctx.fillStyle = i % 7 === 0 ? 'rgba(255, 232, 175, 0.92)' : 'rgba(230, 245, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft glowing winter moon
  ctx.fillStyle = 'rgba(235, 246, 255, 0.92)';
  ctx.beginPath();
  ctx.arc(240, 118, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0e1736';
  ctx.beginPath();
  ctx.arc(252, 112, 26, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildConcertHall(textures: HallTextures): ConcertHallRig {
  const root = new THREE.Group();

  // Architectural Materials
  // 마를리(무광 PVC 리노륨): 02_STAGE_AND_PHYSICS_CONFIG.json floor_material_pbr
  const balletFloorMat = new THREE.MeshStandardMaterial({
    color: 0x2a2c30,
    roughness: 0.88,
    metalness: 0.02,
  });

  const stageWoodMat = new THREE.MeshStandardMaterial({
    map: textures.stageWoodMap,
    roughnessMap: textures.stageWoodRoughness,
    roughness: 0.44,
    metalness: 0.04,
  });

  const cedarMat = new THREE.MeshStandardMaterial({
    map: textures.flutedWallMap,
    bumpMap: textures.flutedWallBump,
    bumpScale: 0.09,
    roughness: 0.56,
    metalness: 0.06,
  });

  const darkMahoganyMat = new THREE.MeshStandardMaterial({
    color: 0x361b12,
    roughness: 0.36,
    metalness: 0.1,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xdfb766,
    roughness: 0.22,
    metalness: 0.88,
  });

  const velvetMat = new THREE.MeshStandardMaterial({
    map: textures.velvetMap,
    roughness: 0.85,
    metalness: 0.03,
  });

  // 1. MAIN BALLET PROSCENIUM STAGE (Sejong Grand Theater: wide & deep, y = 1.0)
  const mainStage = new THREE.Mesh(new THREE.BoxGeometry(24, 2.0, 12.6), balletFloorMat);
  mainStage.position.set(0, 0.0, -7.4);
  mainStage.receiveShadow = true;
  root.add(mainStage);

  // 마를리 시트 이음새 테이프(2m 간격, 불투명도 0.12)
  const seamMat = new THREE.MeshBasicMaterial({ color: 0xcfd2d8, transparent: true, opacity: 0.12, depthWrite: false });
  const seamGeo = new THREE.PlaneGeometry(0.05, 12.6);
  seamGeo.rotateX(-Math.PI / 2);
  for (let sx = -10; sx <= 10; sx += 2) {
    const seam = new THREE.Mesh(seamGeo, seamMat);
    seam.position.set(sx, 1.003, -7.4);
    root.add(seam);
  }

  // 오케스트라 피트 추락 방지 파울 라인(앞 가장자리에서 0.25m 안쪽)
  const foulLine = new THREE.Mesh(
    new THREE.BoxGeometry(20.6, 0.01, 0.06),
    new THREE.MeshBasicMaterial({ color: 0xd93838 })
  );
  foulLine.position.set(0, 1.004, -1.35);
  root.add(foulLine);

  // Stage front apron lip over Orchestra Pit
  const stageLip = new THREE.Mesh(new THREE.BoxGeometry(24, 0.16, 0.45), darkMahoganyMat);
  stageLip.position.set(0, 0.96, -1.0);
  root.add(stageLip);

  const stageFootlightTrim = new THREE.Mesh(new THREE.BoxGeometry(21, 0.05, 0.08), brassMat);
  stageFootlightTrim.position.set(0, 1.03, -0.84);
  root.add(stageFootlightTrim);

  // 2. GRAND PROSCENIUM ARCH & RETRACTABLE CRIMSON CURTAINS
  const archMat = darkMahoganyMat;
  const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(3.2, 12.2, 1.4), archMat);
  leftPillar.position.set(-11.8, 5.2, -1.1);
  const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(3.2, 12.2, 1.4), archMat);
  rightPillar.position.set(11.8, 5.2, -1.1);
  const topValance = new THREE.Mesh(new THREE.BoxGeometry(27, 2.6, 1.4), archMat);
  topValance.position.set(0, 10.6, -1.1);
  root.add(leftPillar, rightPillar, topValance);

  // Gilded proscenium inner trim
  const archTrimTop = new THREE.Mesh(new THREE.BoxGeometry(20.6, 0.22, 1.5), brassMat);
  archTrimTop.position.set(0, 9.3, -1.1);
  const archTrimL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 9.4, 1.5), brassMat);
  archTrimL.position.set(-10.2, 4.7, -1.1);
  const archTrimR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 9.4, 1.5), brassMat);
  archTrimR.position.set(10.2, 4.7, -1.1);
  root.add(archTrimTop, archTrimL, archTrimR);

  // Grand Crimson Velvet Valance & Animated Main Curtains
  const upperDrape = new THREE.Mesh(new THREE.BoxGeometry(20.4, 1.35, 0.35), velvetMat);
  upperDrape.position.set(0, 8.65, -1.4);
  root.add(upperDrape);

  const curtainLeft = new THREE.Mesh(new THREE.BoxGeometry(10.4, 8.6, 0.22), velvetMat);
  curtainLeft.position.set(-5.1, 4.7, -1.45);
  const curtainRight = new THREE.Mesh(new THREE.BoxGeometry(10.4, 8.6, 0.22), velvetMat);
  curtainRight.position.set(5.1, 4.7, -1.45);
  root.add(curtainLeft, curtainRight);

  // Stage Side Wing Legs (무대 날개막/소대막) framing genuine offstage wing entrances & exits
  const wingMat = new THREE.MeshStandardMaterial({ color: 0x1e0911, roughness: 0.92, metalness: 0.04 });
  const wingLegGeo = new THREE.BoxGeometry(2.8, 8.8, 0.18);
  for (const wz of [-2.9, -5.3, -7.8, -10.2]) {
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(wingLegGeo, wingMat);
      leg.position.set(side * 10.35, 5.1, wz);
      leg.rotation.y = side * -0.14;
      leg.castShadow = true;
      leg.receiveShadow = true;
      root.add(leg);
    }
  }

  // 3. NUTCRACKER WINTER BACKDROP, CHRISTMAS TREE & PALACE ARCHES
  const skyTex = createStarSkyTexture();
  const backdropMat = new THREE.MeshBasicMaterial({ map: skyTex });
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(24, 10.8), backdropMat);
  backdrop.position.set(0, 5.8, -13.4);
  root.add(backdrop);

  // Snowy winter floor glow rim along the rear stage
  const snowBankMat = new THREE.MeshStandardMaterial({ color: 0xdcebf8, roughness: 0.65 });
  const rearSnowDrift = new THREE.Mesh(new THREE.CylinderGeometry(11.8, 12.4, 0.45, 32), snowBankMat);
  rearSnowDrift.scale.set(1.1, 1, 0.25);
  rearSnowDrift.position.set(0, 1.05, -12.3);
  root.add(rearSnowDrift);

  // Giant Illuminated Christmas Tree (Act I / Gala landmark, right-rear stage)
  const treeGroup = new THREE.Group();
  treeGroup.position.set(5.8, 1.0, -8.5);
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x133824, roughness: 0.78 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 1.1, 10), darkMahoganyMat);
  trunk.position.y = 0.55;
  treeGroup.add(trunk);

  const tiers = [
    { r: 2.15, h: 2.2, y: 1.9 },
    { r: 1.75, h: 2.0, y: 3.1 },
    { r: 1.32, h: 1.8, y: 4.25 },
    { r: 0.9, h: 1.5, y: 5.25 },
    { r: 0.48, h: 1.1, y: 6.1 },
  ];
  for (const t of tiers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 16), pineMat);
    cone.position.y = t.y;
    cone.castShadow = true;
    treeGroup.add(cone);
  }

  // Twinkling ornaments & golden star topper
  const ornamentGoldMat = new THREE.MeshStandardMaterial({
    color: 0xffd578,
    emissive: new THREE.Color('#ffb840'),
    emissiveIntensity: 1.1,
    roughness: 0.2,
  });
  const ornamentRedMat = new THREE.MeshStandardMaterial({
    color: 0xd62b39,
    emissive: new THREE.Color('#7a1019'),
    emissiveIntensity: 0.6,
    roughness: 0.25,
  });
  const bulbGeo = new THREE.SphereGeometry(0.08, 8, 8);
  for (let i = 0; i < 42; i++) {
    const hFrac = (i % 42) / 42;
    const y = 1.45 + hFrac * 4.7;
    const radius = (1 - hFrac) * 1.85 + 0.2;
    const ang = i * 2.399;
    const orn = new THREE.Mesh(bulbGeo, i % 3 === 0 ? ornamentRedMat : ornamentGoldMat);
    orn.position.set(Math.cos(ang) * radius, y, Math.sin(ang) * radius);
    treeGroup.add(orn);
  }
  const starTopper = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), ornamentGoldMat);
  starTopper.position.y = 6.85;
  treeGroup.add(starTopper);

  const treeGlow = new THREE.PointLight(0xffcb78, 18, 15, 1.5);
  treeGlow.position.set(0, 3.8, 1.4);
  treeGroup.add(treeGlow);
  root.add(treeGroup);

  // Enchanted Winter Palace Pillars (Left-rear stage symmetry)
  const palaceMat = new THREE.MeshStandardMaterial({
    color: 0x3b4d78,
    roughness: 0.38,
    metalness: 0.22,
  });
  for (const px of [-6.6, -4.6, -2.6]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 6.2, 12), palaceMat);
    col.position.set(px, 4.1, -9.8);
    root.add(col);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.28, 0.65), brassMat);
    cap.position.set(px, 7.2, -9.8);
    root.add(cap);
  }
  const palaceArchBeam = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.65, 0.7), palaceMat);
  palaceArchBeam.position.set(-4.6, 7.6, -9.8);
  root.add(palaceArchBeam);

  // 4. SUNKEN ORCHESTRA PIT & MAESTRO'S PODIUM (y = -1.05)
  const pitFloor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.4, 5.4), stageWoodMat);
  pitFloor.position.set(0, -1.25, 1.6);
  pitFloor.receiveShadow = true;
  root.add(pitFloor);

  // Curved Pit Parapet Wall between Pit and 1st Row Auditorium
  const pitWall = new THREE.Mesh(new THREE.BoxGeometry(20.6, 1.25, 0.28), darkMahoganyMat);
  pitWall.position.set(0, -0.45, 4.35);
  root.add(pitWall);
  const pitBrassRail = new THREE.Mesh(new THREE.BoxGeometry(20.6, 0.08, 0.32), brassMat);
  pitBrassRail.position.set(0, 0.18, 4.35);
  root.add(pitBrassRail);

  // Maestro's Podium inside the Pit (facing Stage + Pit Orchestra)
  const podiumGroup = new THREE.Group();
  podiumGroup.position.set(0, -1.05, 3.45);
  const podiumBase = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.22, 1.25), darkMahoganyMat);
  podiumBase.position.y = 0.11;
  podiumGroup.add(podiumBase);
  const podiumCarpet = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.03, 1.08), velvetMat);
  podiumCarpet.position.y = 0.235;
  podiumGroup.add(podiumCarpet);

  // Maestro Score Stand
  const standStem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.04, 0.92, 10), brassMat);
  standStem.position.set(0, 0.68, -0.42);
  const standDesk = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.44, 0.024), darkMahoganyMat);
  standDesk.position.set(0, 1.14, -0.42);
  standDesk.rotation.x = -0.58;
  const scoreSheet = new THREE.Mesh(
    new THREE.PlaneGeometry(0.66, 0.39),
    new THREE.MeshStandardMaterial({
      map: textures.sheetMusicMap,
      roughness: 0.72,
      emissive: new THREE.Color('#403018'),
      emissiveIntensity: 0.35,
    })
  );
  scoreSheet.position.set(0, 1.152, -0.405);
  scoreSheet.rotation.x = -0.58;
  const standLight = new THREE.PointLight(0xffd27d, 0.9, 2.4, 2);
  standLight.position.set(0, 1.32, -0.44);
  podiumGroup.add(standStem, standDesk, scoreSheet, standLight);
  root.add(podiumGroup);

  // 5. SEJONG CENTER GRAND AUDITORIUM (1F, 2F, 3F Balconies + Subtitle Monitors)
  const hallFloor = new THREE.Mesh(new THREE.BoxGeometry(34, 1, 30), darkMahoganyMat);
  hallFloor.position.set(0, -1.5, 17);
  hallFloor.receiveShadow = true;
  root.add(hallFloor);

  // Side Acoustic Walls
  for (const sx of [-15.2, 15.2]) {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(1.2, 18, 42), cedarMat);
    sw.position.set(sx, 7.2, 8.5);
    sw.receiveShadow = true;
    root.add(sw);
  }

  // Instanced 1st Floor Auditorium Seats (VIP / R rows)
  const seatBackGeo = new THREE.BoxGeometry(0.56, 0.62, 0.14);
  const headGeo = new THREE.SphereGeometry(0.125, 10, 8);
  const audienceMat = new THREE.MeshStandardMaterial({ color: 0x16141d, roughness: 0.85 });

  const total1F = 16 * 24;
  const seatInstances = new THREE.InstancedMesh(seatBackGeo, velvetMat, total1F);
  const headInstances = new THREE.InstancedMesh(headGeo, audienceMat, total1F);
  const dummy = new THREE.Object3D();
  let sIdx = 0;
  for (let row = 0; row < 16; row++) {
    const z = 5.4 + row * 1.1;
    const y = -0.78 + row * 0.14;
    for (let col = 0; col < 24; col++) {
      const aisleOffset = col < 6 ? -1.1 : col >= 18 ? 1.1 : 0;
      const x = (col - 11.5) * 0.86 + aisleOffset;
      dummy.position.set(x, y, z + Math.abs(x) * 0.03);
      dummy.rotation.set(0.08, -x * 0.015, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      seatInstances.setMatrixAt(sIdx, dummy.matrix);

      if ((row * 17 + col * 5) % 9 !== 0) {
        dummy.position.set(x, y + 0.34, z + Math.abs(x) * 0.03 - 0.06);
      } else {
        dummy.scale.set(0, 0, 0);
      }
      dummy.updateMatrix();
      headInstances.setMatrixAt(sIdx, dummy.matrix);
      sIdx++;
    }
  }
  root.add(seatInstances, headInstances);

  // 2nd & 3rd Tier Sweeping Balconies (R / S / A / B tiers)
  const sconceMaterials: THREE.MeshStandardMaterial[] = [];
  const subtitleMat = new THREE.MeshBasicMaterial({ color: 0x26344a });

  const balconyConfigs = [
    { y: 4.3, zRear: 20.5, depth: 8.0, label: '2F' },
    { y: 8.2, zRear: 23.2, depth: 7.6, label: '3F' },
  ];

  for (const b of balconyConfigs) {
    // Wide front-facing grand balcony deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(28.5, 0.72, b.depth), darkMahoganyMat);
    deck.position.set(0, b.y, b.zRear);
    root.add(deck);

    const fascia = new THREE.Mesh(new THREE.BoxGeometry(28.5, 0.18, 0.16), brassMat);
    fascia.position.set(0, b.y + 0.42, b.zRear - b.depth * 0.5);
    root.add(fascia);

    // Side balcony wings & Sejong-style side wall subtitle monitors + sconces
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.7, 17), darkMahoganyMat);
      wing.position.set(side * 13.4, b.y, 11.5);
      root.add(wing);

      const wingTrim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 17), brassMat);
      wingTrim.position.set(side * 12.0, b.y + 0.36, 11.5);
      root.add(wingTrim);

      // Sejong Center wall-mounted LCD subtitle monitor box
      const mon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 1.3), subtitleMat);
      mon.position.set(side * 14.5, b.y + 1.5, 4.2);
      root.add(mon);

      for (let sz = 0; sz < 4; sz++) {
        const scMat = new THREE.MeshStandardMaterial({
          color: 0xffdf9a,
          emissive: new THREE.Color('#ffb84d'),
          emissiveIntensity: 1.15,
          roughness: 0.2,
        });
        sconceMaterials.push(scMat);
        const sconce = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), scMat);
        sconce.position.set(side * 14.4, b.y + 1.3, 6.8 + sz * 4.2);
        root.add(sconce);
      }
    }
  }

  // Auditorium Ceiling & Starburst Chandelier Lights
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 42),
    new THREE.MeshStandardMaterial({ color: 0x110e14, roughness: 0.9 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, 14.8, 7.5);
  root.add(ceiling);

  // 6. THEATRICAL STAGE & PIT LIGHTING + SNOWFALL
  const ambient = new THREE.AmbientLight(0x3a486e, 0.45);
  root.add(ambient);

  const hemi = new THREE.HemisphereLight(0xcce2ff, 0x261418, 0.5);
  root.add(hemi);

  // 정면 키 라이트는 최소(고증: 정면광 ≤ 20%). 입체감은 아래 측면 붐 라이트가 만든다.
  const stageKeySpot = new THREE.SpotLight(0xfff0d4, 32, 38, Math.PI * 0.34, 0.52, 1.25);
  stageKeySpot.position.set(0, 12.8, 3.2);
  stageKeySpot.target.position.set(0, 1.6, -6.2);
  stageKeySpot.castShadow = true;
  stageKeySpot.shadow.mapSize.set(1024, 1024);
  stageKeySpot.shadow.bias = -0.0004;
  root.add(stageKeySpot, stageKeySpot.target);

  // Cool Ice-Blue Winter Rim Light for Snowflakes & Stage Depth
  const winterRimSpot = new THREE.SpotLight(0x9bd2ff, 85, 34, Math.PI * 0.42, 0.68, 1.2);
  winterRimSpot.position.set(-4.5, 11.2, -10.5);
  winterRimSpot.target.position.set(0, 1.8, -4.5);
  root.add(winterRimSpot, winterRimSpot.target);

  // 붐 사이드 라이트: 윙 안쪽 낮은 높이(스테이지 위 1.2m/2.2m)에서 수평으로 쏜다. 좌우 3개씩.
  // decay 0 = 거리 감쇠 없음(윙 쪽 무용수만 과노출되는 것 방지).
  const sideLeft: THREE.SpotLight[] = [];
  const sideRight: THREE.SpotLight[] = [];
  for (const [h, z, beamDeg] of [
    [1.2, -2.35, 32],
    [2.2, -5.85, 36],
    [2.2, -9.35, 36],
  ] as const) {
    for (const side of [-1, 1] as const) {
      const sl = new THREE.SpotLight(0xffffff, 2.6, 0, THREE.MathUtils.degToRad(beamDeg) * 0.8, 0.6, 0);
      sl.position.set(side * 9.6, 1.0 + h, z);
      sl.target.position.set(0, 1.0 + h - 0.2, z);
      root.add(sl, sl.target);
      (side < 0 ? sideLeft : sideRight).push(sl);
    }
  }

  // Warm House Light over Auditorium
  const houseLight = new THREE.PointLight(0xffbe7a, 14, 42, 1.3);
  houseLight.position.set(0, 11.8, 15.0);
  root.add(houseLight);

  // Pit Warm Glow Light
  const pitLight = new THREE.PointLight(0xffcb80, 12, 14, 1.4);
  pitLight.position.set(0, 1.4, 1.8);
  root.add(pitLight);

  // 5 Section Accent Spotlights + Volumetric Cones
  const sectionColors: Record<SectionId, number> = {
    strings: 0xffd58a,
    soloist: 0xdff2ff,
    woodwinds: 0xffdca0,
    brass: 0xffba63,
    percussion: 0xff9f59,
  };

  const sectionLights = {} as Record<SectionId, SectionLightRig>;
  (Object.keys(SECTION_STAGE_TARGETS) as SectionId[]).forEach((sec) => {
    const targetPos = SECTION_STAGE_TARGETS[sec];
    const originPos =
      sec === 'soloist'
        ? new THREE.Vector3(0, 11.8, -1.6)
        : new THREE.Vector3(targetPos.x * 0.72, 9.5, targetPos.z + 2.4);
    const baseIntensity = sec === 'soloist' ? 75 : 22;

    const spot = new THREE.SpotLight(sectionColors[sec], baseIntensity, 24, Math.PI * 0.18, 0.65, 1.35);
    spot.position.copy(originPos);
    spot.target.position.copy(targetPos);
    root.add(spot, spot.target);

    const beamLen = originPos.distanceTo(targetPos);
    const beamGeo = new THREE.CylinderGeometry(0.25, sec === 'soloist' ? 2.4 : 1.5, beamLen, 24, 1, true);
    const beamMat = createVolumetricBeamMaterial(sectionColors[sec], sec === 'soloist' ? 0.14 : 0.055);
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    const mid = originPos.clone().add(targetPos).multiplyScalar(0.5);
    beamMesh.position.copy(mid);
    beamMesh.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, -1, 0),
      targetPos.clone().sub(originPos).normalize()
    );
    root.add(beamMesh);

    sectionLights[sec] = { spot, beamMat, beamMesh, targetPos, baseIntensity, pulse: 0 };
  });

  // Snowfall (strictly inside Proscenium stage) & subtle Pit Dust
  const dust = createDustMotesSystem(320);
  const snow = createSnowfallSystem(2000);
  root.add(dust.points, snow.points);

  let activeTheme: NutcrackerActTheme = 'snow';
  let activeSnowTarget = 1.0;
  let currentSnow = 0.85;
  let currentCurtainOpen = 1.0;

  return {
    root,
    sectionLights,
    setActTheme(theme: NutcrackerActTheme, snowOverride: number | null) {
      activeTheme = theme;
      activeSnowTarget = snowOverride ?? (theme === 'snow' ? 1.0 : theme === 'flowers' ? 0.75 : theme === 'party' ? 0.55 : 0.35);

      // 장면 팔레트: 02_STAGE_AND_PHYSICS_CONFIG.json scene_palettes (바닥색은 무광 회색 고정)
      const [sideL, sideR, rim, key] =
        theme === 'snow'
          ? [0xa8d5ff, 0xe6f2ff, 0xcfe8ff, 0xe8f3ff]
          : theme === 'party'
          ? [0xffd9a8, 0xffc890, 0xffcb82, 0xffe8c2]
          : theme === 'sweets'
          ? [0xf7c8e0, 0xe2d1f9, 0xfff9f0, 0xfff0dd]
          : [0xffd6e0, 0xffe8b6, 0xfff5e4, 0xffe7c9];
      for (const sl of sideLeft) sl.color.setHex(sideL);
      for (const sl of sideRight) sl.color.setHex(sideR);
      winterRimSpot.color.setHex(rim);
      stageKeySpot.color.setHex(key);
    },
    setCurtainOpen(openAmount: number) {
      currentCurtainOpen += (openAmount - currentCurtainOpen) * 0.08;
      const offset = currentCurtainOpen * 8.6;
      const widthScale = Math.max(0.24, 1.0 - currentCurtainOpen * 0.76);
      curtainLeft.scale.x = widthScale;
      curtainRight.scale.x = widthScale;
      curtainLeft.position.x = -5.1 - offset * 0.58;
      curtainRight.position.x = 5.1 + offset * 0.58;
    },
    pulseSection(section: SectionId, amount = 1.0) {
      sectionLights[section].pulse = Math.min(1.5, sectionLights[section].pulse + amount);
    },
    updateAtmosphere(elapsed: number, energy: number, houseLightsBoost: number) {
      dust.update(elapsed, energy);
      currentSnow += (activeSnowTarget - currentSnow) * 0.04;
      const snowColor =
        activeTheme === 'snow' ? 0xeaf5ff : activeTheme === 'flowers' ? 0xffeef4 : 0xfff5e4;
      // Constant gentle snowfall density — independent of music amplitude!
      snow.update(elapsed, currentSnow, snowColor);

      // Christmas Tree sparkle
      treeGlow.intensity = 15 + energy * 14 + Math.sin(elapsed * 3.1) * 2.5;
      starTopper.rotation.y = elapsed * 0.8;

      houseLight.intensity = 8 + houseLightsBoost * 32;
      for (const sm of sconceMaterials) {
        sm.emissiveIntensity = 0.65 + houseLightsBoost * 1.45;
      }

      (Object.keys(sectionLights) as SectionId[]).forEach((sec) => {
        const rig = sectionLights[sec];
        rig.pulse = Math.max(0, rig.pulse - 0.025);
        rig.spot.intensity = rig.baseIntensity * (0.85 + energy * 0.45 + rig.pulse * 1.6);
        rig.beamMat.uniforms.uTime.value = elapsed;
        rig.beamMat.uniforms.uOpacity.value =
          (sec === 'soloist' ? 0.13 : 0.045) + energy * 0.045 + rig.pulse * 0.11;
      });
    },
  };
}
