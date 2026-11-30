import * as THREE from 'three';
import './style.css';
import { analyzeMidiScore, sampleBin, type ScoreAnalysis } from './audio/MidiScoreAnalyzer';
import { OrchestraAudioEngine } from './audio/OrchestraAudioEngine';
import { getActiveChoreographyCue } from './ballet/BalletCommentary';
import { SEJONG_SEAT_TIERS, type RepertoirePiece, type SeatTierId, type SectionId } from './data/repertoire';
import { DIFFICULTY_CONFIG, generateChart, RhythmGame, type Difficulty, type Lane } from './game/RhythmGame';
import { RhythmHUD } from './game/RhythmHUD';
import { buildBalletCompany, type BalletCompanyRig, type PlayerActionKind } from './scene/BalletCompany';
import { buildConcertHall } from './scene/ConcertHallBuilder';
import { validateChoreography } from './scene/Choreography';
import { validateJumps } from './scene/Jump';
import { directorShot } from './scene/DirectorCamera';
import { loadNutcrackerMocapRig } from './scene/MocapLibrary';
import { buildOrchestraEnsemble, type SectionActivityFrame } from './scene/OrchestraEnsemble';
import { createHallTextures } from './scene/Textures';
import { ConcertUI, type CameraPreset, type StartRequest } from './ui/ConcertUI';

type AppState = 'lobby' | 'loading' | 'playing' | 'paused' | 'curtain';

/** Authentic Sejong Center Grand Theater seat sightlines + Front OP + Stage Eye-level */
const SEJONG_CAMERA_PRESETS: Record<SeatTierId, { pos: THREE.Vector3; look: THREE.Vector3 }> = {
  vip: { pos: new THREE.Vector3(0, 1.48, 11.4), look: new THREE.Vector3(0, 2.25, -4.8) },
  r: { pos: new THREE.Vector3(0, 5.25, 16.9), look: new THREE.Vector3(0, 2.05, -5.0) },
  s: { pos: new THREE.Vector3(2.8, 5.85, 19.6), look: new THREE.Vector3(0, 2.05, -4.8) },
  a: { pos: new THREE.Vector3(-3.2, 9.2, 20.1), look: new THREE.Vector3(0, 1.85, -4.6) },
  b: { pos: new THREE.Vector3(0, 10.6, 23.6), look: new THREE.Vector3(0, 1.75, -4.2) },
  front: { pos: new THREE.Vector3(0, 0.92, 5.15), look: new THREE.Vector3(0, 2.15, -4.6) },
  wing: { pos: new THREE.Vector3(-6.4, 2.45, -1.6), look: new THREE.Vector3(0.4, 1.85, -5.2) },
};

/** 디버그: 로비 미리보기를 특정 시각부터 보기(주소에 ?t0=90). 동선·포즈 검증용 */
const LOBBY_T0 = Number(new URLSearchParams(location.search).get('t0') ?? 0) || 0;

const Y_AXIS = new THREE.Vector3(0, 1, 0);

/** 리듬 모드 키 → 레인 */
const KEY_TO_LANE: Record<string, Lane> = {
  ArrowLeft: 'left',
  ArrowDown: 'down',
  Space: 'space',
  ArrowUp: 'up',
  ArrowRight: 'right',
};

/** 레인 → 클라라 동작 */
const LANE_ACTION: Record<Lane, { kind: PlayerActionKind; side: 1 | -1 }> = {
  left: { kind: 'arabesque', side: 1 },
  right: { kind: 'arabesque', side: -1 },
  up: { kind: 'jump', side: 1 },
  down: { kind: 'plie', side: 1 },
  space: { kind: 'pirouette', side: 1 },
};

class NutcrackerBalletApp {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private audio = new OrchestraAudioEngine();
  private hall: ReturnType<typeof buildConcertHall>;
  private orchestra: ReturnType<typeof buildOrchestraEnsemble>;
  private ballet: BalletCompanyRig | null = null;
  private ui: ConcertUI;

  private state: AppState = 'lobby';
  private activePiece: RepertoirePiece | null = null;
  private activeAnalysis: ScoreAnalysis | null = null;
  private activeCast = { clara: '강미선', prince: '콘스탄틴 노보셀로프' };
  private snowStormOverride: number | null = null;
  private startOffset = 0;
  private targetDuration = 130;

  private cameraPreset: CameraPreset = 'vip';
  private lobbyPreviewSeat: CameraPreset = 'vip';
  private targetFov = 50;
  private camOrbitYaw = 0;
  private camOrbitPitch = 0;
  private isOrbitDragging = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private currentCamPos = new THREE.Vector3(0, 2.2, 12.2);
  private currentCamLook = new THREE.Vector3(0, 2.1, -4.8);
  /** 프레임마다 새로 만들지 않는 임시 벡터(GC 스파이크 방지) */
  private tmpPos = new THREE.Vector3();
  private tmpLook = new THREE.Vector3();
  private tmpOff = new THREE.Vector3();

  private clock = new THREE.Clock();
  private bowAmount = 0;
  private runTime = 0;
  private directorMode = false;
  private curtainTarget = 0.78;
  private houseLightsBoost = 0.32;
  private midiCache = new Map<string, { buf: ArrayBuffer; analysis: ScoreAnalysis }>();
  /** 리듬 모드 */
  private rhythmMode = false;
  private game: RhythmGame | null = null;
  private rhythmHud = new RhythmHUD();
  /** 리듬 모드 기본 카메라: 클라라를 따라가며 가까이 잡는다. 좌석을 직접 고르면 해제 */
  private rhythmFollowCam = false;
  private rhythmDifficulty: Difficulty = 'normal';
  /** 시작/종료마다 증가: 카운트다운 중 로비로 나가면 이전 시작 흐름을 중단시키는 토큰 */
  private startToken = 0;
  private tmpProj = new THREE.Vector3();

  constructor() {
    const canvas = document.getElementById('stage-canvas') as HTMLCanvasElement;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.16;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090a14);
    this.scene.fog = new THREE.FogExp2(0x0d1022, 0.0135);

    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
    this.camera.position.copy(this.currentCamPos);

    const textures = createHallTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.hall = buildConcertHall(textures);
    this.orchestra = buildOrchestraEnsemble(textures);

    this.scene.add(this.hall.root);
    this.scene.add(this.orchestra.root);

    this.hall.setActTheme('snow', null);
    void loadNutcrackerMocapRig().then((mocap) => {
      this.ballet = buildBalletCompany(mocap);
      this.ballet.setTheme(this.activePiece?.theme ?? 'snow');
      this.ballet.setPiece(this.activePiece?.id ?? 'nut_suite_medley', this.activePiece ? 0 : 110);
      this.scene.add(this.ballet.root);
    });

    const uiRoot = document.getElementById('ui-root')!;
    this.ui = new ConcertUI(uiRoot, {
      onStart: (req) => void this.startPerformance(req),
      onPauseToggle: () => this.togglePause(),
      onExitToLobby: () => this.exitToLobby(),
      onRestart: () => {
        if (this.activePiece) {
          void this.startPerformance({
            piece: this.activePiece,
            seat: this.cameraPreset,
            clara: this.activeCast.clara,
            prince: this.activeCast.prince,
            rhythm: this.rhythmMode,
            difficulty: this.rhythmDifficulty,
          });
        }
      },
      onCameraChange: (preset) => {
        this.rhythmFollowCam = false;
        this.setDirector(false);
        this.cameraPreset = preset;
        this.camOrbitYaw = 0;
        this.camOrbitPitch = 0;
      },
      onLobbySeatPreview: (preset) => {
        this.lobbyPreviewSeat = preset;
      },
      onSnowToggle: (storm) => {
        this.snowStormOverride = storm ? 1.15 : null;
        this.hall.setActTheme(this.activePiece?.theme ?? 'snow', this.snowStormOverride);
      },
      onOperaGlassesToggle: (zoomed) => {
        this.targetFov = zoomed ? 23 : 50;
      },
      onApplause: () => {
        this.audio.playConcertApplause(2.6);
      },
    });

    this.ui.renderLobby();
    this.bindInputEvents(canvas);
    this.animate();
  }

  private bindInputEvents(canvas: HTMLCanvasElement): void {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.isOrbitDragging) return;
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      this.camOrbitYaw = Math.max(-0.95, Math.min(0.95, this.camOrbitYaw - dx * 0.003));
      this.camOrbitPitch = Math.max(-0.4, Math.min(0.42, this.camOrbitPitch - dy * 0.0024));
    });

    window.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement)?.closest('button, select, .hud-card, .commentary-dock, .applause-dock, .camera-bar, .modal-card, .lobby-shell')) {
        return;
      }
      this.isOrbitDragging = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
    });

    window.addEventListener('pointerup', () => {
      this.isOrbitDragging = false;
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.state !== 'playing' && this.state !== 'paused') return;
        const nextZoom = e.deltaY < 0;
        this.ui.toggleOperaGlasses(nextZoom);
      },
      { passive: true }
    );

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (this.state !== 'playing' && this.state !== 'paused') return;
      // 리듬 모드: 방향키·스페이스는 게임 입력(스크롤·박수 방지). 일시정지 중엔 무시
      const lane = KEY_TO_LANE[e.code];
      if (this.rhythmMode && lane) {
        e.preventDefault();
        if (this.state === 'playing' && !e.repeat) this.pressLane(lane);
        return;
      }
      if (e.code === 'Escape') {
        this.togglePause();
      } else if (e.code === 'Space' && this.state === 'playing') {
        e.preventDefault();
        this.ui.triggerApplause();
      } else if (e.code === 'Tab') {
        e.preventDefault();
        const idx = SEJONG_SEAT_TIERS.findIndex((s) => s.id === this.cameraPreset);
        const next = SEJONG_SEAT_TIERS[(idx + 1) % SEJONG_SEAT_TIERS.length].id;
        this.rhythmFollowCam = false;
        this.setDirector(false);
        this.cameraPreset = next;
        this.camOrbitYaw = 0;
        this.camOrbitPitch = 0;
        this.ui.setActiveCameraPill(next);
      } else if (e.key.toLowerCase() === 'n') {
        this.ui.toggleSnow();
      } else if (e.key.toLowerCase() === 'z') {
        this.ui.toggleOperaGlasses();
      } else if (e.key.toLowerCase() === 'c') {
        this.ui.toggleCommentary();
      } else if (e.key.toLowerCase() === 'd') {
        this.setDirector(!this.directorMode);
      }
    });
  }

  /** 리듬 모드 입력: 판정 + 클라라가 해당 동작을 수행(헛누름도 동작은 한다) */
  private pressLane(lane: Lane): void {
    if (!this.game) return;
    const result = this.game.hit(lane, this.audio.currentTime);
    this.rhythmHud.onPress(lane, result);
    const act = LANE_ACTION[lane];
    this.ballet?.playerAction(act.kind, act.side);
    if (result) this.ballet?.pulse(result.judgement === 'perfect' ? 1 : 0.5);
  }

  private async startPerformance(req: StartRequest): Promise<void> {
    this.state = 'loading';
    const token = ++this.startToken;
    this.rhythmMode = req.rhythm === true;
    this.rhythmDifficulty = req.difficulty ?? 'normal';
    this.rhythmFollowCam = this.rhythmMode;
    this.game = null;
    this.rhythmHud.hide();
    this.ballet?.clearPlayerAction();
    this.activePiece = req.piece;
    this.activeCast = { clara: req.clara, prince: req.prince };
    this.bowAmount = 0;
    this.runTime = 0;
    this.setDirector(false);
    this.cameraPreset = req.seat;
    this.camOrbitYaw = 0;
    this.camOrbitPitch = 0;
    this.targetFov = 50;

    this.hall.setActTheme(req.piece.theme, this.snowStormOverride);
    this.ballet?.setTheme(req.piece.theme);
    this.ballet?.setPiece(req.piece.id, 0);
    this.curtainTarget = 0.15;

    try {
      await this.audio.ensureInitialized((msg) => this.ui.renderLoading(msg));

      let cached = this.midiCache.get(req.piece.id);
      if (!cached) {
        this.ui.renderLoading(`악보 불러오는 중 (${req.piece.titleKo})...`);
        const resp = await fetch(req.piece.midiUrl);
        if (!resp.ok) throw new Error('MIDI 악보를 불러올 수 없습니다.');
        const buf = await resp.arrayBuffer();
        const analysis = analyzeMidiScore(buf, req.piece);
        cached = { buf, analysis };
        this.midiCache.set(req.piece.id, cached);
      }

      this.activeAnalysis = cached.analysis;
      this.startOffset = Math.max(0, cached.analysis.firstNoteTime - 0.5);
      this.targetDuration = Math.max(10, cached.analysis.duration - this.startOffset);

      this.ui.renderLoading('세종문화회관 대극장 오케스트라 조율 및 막 올림 준비 중...');
      await this.audio.loadMidi(cached.buf, cached.analysis.channelSections, this.startOffset);
      this.audio.resetSectionGains();

      this.ui.renderTheaterHUD(req.piece, this.cameraPreset, this.targetDuration, req.clara, req.prince);
      this.curtainTarget = 1.0;
      if (this.rhythmMode) {
        this.game = new RhythmGame(generateChart(cached.analysis, req.piece.id, this.rhythmDifficulty), this.rhythmDifficulty);
        this.game.onJudge = (r) => {
          if (r.judgement === 'miss') this.rhythmHud.onAutoMiss(r);
        };
        this.rhythmHud.show();
        // 3-2-1 카운트다운: 음악은 아직 멈춘 채, 노트 띠는 이미 보여서 타이밍을 잡을 수 있다
        const started = await this.rhythmHud.countdown(
          (n) => (n === 0 ? this.audio.playCueResonance(1) : this.audio.playBeatTap(true, n === 1)),
          () => token !== this.startToken
        );
        if (!started) return;
      }
      this.state = 'playing';
      await this.audio.play();
    } catch (err) {
      console.error(err);
      this.ui.renderLoading(`오류가 발생했습니다: ${(err as Error).message}`);
      setTimeout(() => this.exitToLobby(), 2400);
    }
  }

  /** 디렉터 컷은 D키로 직접 켤 때만. 켜져 있으면 화면 위에 표시하고, 좌석을 고르면 즉시 꺼서 좌석 시선을 고정한다. */
  private setDirector(on: boolean): void {
    this.directorMode = on;
    let badge = document.getElementById('director-badge');
    if (on && !badge) {
      badge = document.createElement('div');
      badge.id = 'director-badge';
      badge.textContent = '디렉터 컷 ON · [D]로 끄기';
      badge.style.cssText =
        'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:50;padding:6px 14px;border-radius:999px;background:rgba(0,0,0,.72);color:#f5d273;font-size:13px;pointer-events:none';
      document.body.appendChild(badge);
    }
    if (!on) badge?.remove();
  }

  private togglePause(): void {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.audio.pause();
      this.ui.showPauseOverlay();
    } else if (this.state === 'paused') {
      this.state = 'playing';
      this.ui.hidePauseOverlay();
      void this.audio.play();
    }
  }

  private finishCurtainCall(): void {
    if (this.state === 'curtain' || !this.activePiece) return;
    this.state = 'curtain';
    this.audio.pause();
    this.audio.playConcertApplause(4.8);
    this.ui.renderCurtainCall(this.activePiece, this.activeCast.clara, this.activeCast.prince);
    if (this.rhythmMode && this.game) {
      this.ballet?.clearPlayerAction();
      this.rhythmHud.showResult(this.game, `${this.activePiece.titleKo} · ${DIFFICULTY_CONFIG[this.rhythmDifficulty].labelKo}`, {
        onRetry: () => {
          if (this.activePiece) {
            void this.startPerformance({
              piece: this.activePiece,
              seat: this.cameraPreset,
              clara: this.activeCast.clara,
              prince: this.activeCast.prince,
              rhythm: true,
              difficulty: this.rhythmDifficulty,
            });
          }
        },
        onExit: () => this.exitToLobby(),
      });
    }
  }

  private exitToLobby(): void {
    this.startToken++;
    this.audio.stop();
    this.rhythmHud.hide();
    this.game = null;
    this.rhythmMode = false;
    this.ballet?.clearPlayerAction();
    this.state = 'lobby';
    this.targetFov = 50;
    this.hall.setActTheme('snow', this.snowStormOverride);
    this.ballet?.setTheme('snow');
    this.ballet?.setPiece('nut_suite_medley', 110);
    this.curtainTarget = 0.78;
    this.bowAmount = 0;
    this.runTime = 0;
    this.setDirector(false);
    this.ui.renderLobby();
  }

  /** 프레임마다 새 객체를 만들지 않도록 재사용(GC 스파이크 방지) */
  private activityFrame: SectionActivityFrame = {
    energy: {} as Record<SectionId, number>,
    onset: {} as Record<SectionId, number>,
    pitch: {} as Record<SectionId, number>,
  };
  private static SECTIONS: SectionId[] = ['strings', 'soloist', 'woodwinds', 'brass', 'percussion'];

  private sampleActivity(time: number): SectionActivityFrame {
    const { energy, onset, pitch } = this.activityFrame;

    if (!this.activeAnalysis || this.state !== 'playing') {
      for (const s of NutcrackerBalletApp.SECTIONS) {
        energy[s] = this.state === 'lobby' ? 0.3 : 0.08;
        onset[s] = 0;
        pitch[s] = 0.5;
      }
      return this.activityFrame;
    }

    const { sectionEnergyBins, sectionOnsetBins, sectionPitchBins, binRate } = this.activeAnalysis;
    for (const s of NutcrackerBalletApp.SECTIONS) {
      energy[s] = sampleBin(sectionEnergyBins[s], time, binRate);
      onset[s] = sampleBin(sectionOnsetBins[s], time, binRate);
      pitch[s] = sampleBin(sectionPitchBins[s], time, binRate);
    }
    return this.activityFrame;
  }

  private animate = (): void => {
    requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    const songTime = this.audio.currentTime;
    const spectrum = this.audio.getSpectrumEnergy();
    const activity = this.sampleActivity(songTime);

    let overallEnergy = spectrum.rms;
    if (this.activeAnalysis && this.state === 'playing') {
      const scoreE = sampleBin(this.activeAnalysis.overallEnergyBins, songTime, this.activeAnalysis.binRate);
      overallEnergy = Math.max(spectrum.rms * 0.8, scoreE * 0.85);
    } else if (this.state === 'lobby') {
      overallEnergy = 0.32 + Math.sin(elapsed * 0.7) * 0.08;
    }

    const targetHouseBoost = this.state === 'curtain' ? 1.0 : this.state === 'lobby' ? 0.34 : 0.04;
    this.houseLightsBoost += (targetHouseBoost - this.houseLightsBoost) * Math.min(1, dt * 2.2);

    const targetBow = this.state === 'curtain' ? 1.0 : 0.0;
    this.bowAmount += (targetBow - this.bowAmount) * Math.min(1, dt * 2.5);

    const elapsedInRun = this.state === 'playing' ? Math.max(0, songTime - this.startOffset) : 0;
    if (this.state === 'playing') this.runTime = elapsedInRun;
    // 군무·큐의 단일 마스터 클락: 곡 시간. 일시정지 땐 마지막 값에서 멈춘다.
    const masterTime = this.state === 'lobby' ? (elapsed + LOBBY_T0) % 110 : this.state === 'curtain' ? 0 : this.runTime;
    const activeCue = getActiveChoreographyCue(this.activePiece?.id ?? 'nut_suite_medley', masterTime);

    this.hall.setCurtainOpen(this.curtainTarget);
    this.hall.updateAtmosphere(elapsed, overallEnergy, this.houseLightsBoost);
    this.orchestra.update(elapsed, dt, activity, this.bowAmount);
    this.ballet?.update(
      masterTime,
      this.state === 'paused' ? 0 : dt,
      overallEnergy,
      activity.onset.soloist,
      this.bowAmount
    );

    // 카운트다운 중(state==='loading')에도 노트 띠는 보여 준다
    if (this.game && (this.state === 'playing' || this.state === 'paused' || this.state === 'loading')) {
      if (this.state === 'playing') this.game.update(songTime);
      this.rhythmHud.render(this.game, songTime, this.state === 'paused' ? 0 : dt);
    }

    if (this.state === 'playing' && this.activeAnalysis) {
      this.ui.updateTheaterHUD(elapsedInRun, this.targetDuration, activeCue, dt);
      if (elapsedInRun >= this.targetDuration || this.audio.isFinished) {
        this.finishCurtainCall();
      }
    }

    // Smooth Theater Camera & Opera Glasses Zoom
    if (Math.abs(this.camera.fov - this.targetFov) > 0.05) {
      this.camera.fov += (this.targetFov - this.camera.fov) * Math.min(1, dt * 6.5);
      this.camera.updateProjectionMatrix();
    }

    const targetPos = this.tmpPos;
    const targetLook = this.tmpLook;

    if (this.state === 'lobby') {
      const base = SEJONG_CAMERA_PRESETS[this.lobbyPreviewSeat];
      const sway = Math.sin(elapsed * 0.22) * 1.1;
      targetPos.set(base.pos.x + sway, base.pos.y, base.pos.z);
      targetLook.copy(base.look);
    } else if (this.state === 'curtain') {
      targetPos.set(Math.sin(elapsed * 0.22) * 3.2, 2.2, 10.6);
      targetLook.set(0, 1.85, -3.0);
    } else {
      const preset = SEJONG_CAMERA_PRESETS[this.cameraPreset];
      targetPos.copy(preset.pos);
      targetLook.copy(preset.look);

      // 디렉터 컷(D키): 장면별 카메라가 있으면 좌석 카메라 대신 쓴다
      const shot =
        this.directorMode && this.ballet
          ? directorShot(this.activePiece?.theme ?? 'snow', activeCue.skill, masterTime, this.ballet.focus)
          : null;
      if (shot) {
        targetPos.copy(shot.pos);
        targetLook.copy(shot.look);
      } else if (this.rhythmMode && this.rhythmFollowCam && this.ballet && this.camOrbitYaw === 0 && this.camOrbitPitch === 0) {
        // 클라라를 화면 중앙에서 따라가는 근접 카메라(리듬 띠는 상단 중앙이라 위쪽만 쓴다)
        const c = this.ballet.focus.clara;
        targetPos.set(c.x, 1.9, c.z + 7.6);
        targetLook.set(c.x, 1.7, c.z);
      } else if (this.camOrbitYaw !== 0 || this.camOrbitPitch !== 0) {
        const offset = this.tmpOff.copy(targetLook).sub(targetPos);
        offset.applyAxisAngle(Y_AXIS, this.camOrbitYaw);
        offset.y += this.camOrbitPitch * 5.0;
        targetLook.copy(targetPos).add(offset);
      }
    }

    const camLerp = Math.min(1, dt * (this.state === 'lobby' ? 2.4 : 5.5));
    this.currentCamPos.lerp(targetPos, camLerp);
    this.currentCamLook.lerp(targetLook, camLerp);
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentCamLook);

    // 판정 팝업 위치: 클라라 머리 위를 화면 좌표로 투영
    if (this.rhythmMode && this.ballet) {
      const c = this.ballet.focus.clara;
      this.camera.updateMatrixWorld();
      const p = this.tmpProj.set(c.x, c.y + 2.3, c.z).project(this.camera);
      this.rhythmHud.setPopAnchor(((p.x + 1) / 2) * window.innerWidth, ((1 - p.y) / 2) * window.innerHeight);
    }

    this.renderer.render(this.scene, this.camera);
  };
}

// 동선 검사기: 콘솔에서 validateChoreography() 호출, 또는 주소에 ?validate 를 붙이면 로드 시 1회 실행
(window as unknown as Record<string, unknown>).validateChoreography = validateChoreography;
(window as unknown as Record<string, unknown>).validateJumps = validateJumps;
if (location.search.includes('validate')) validateChoreography();

new NutcrackerBalletApp();
