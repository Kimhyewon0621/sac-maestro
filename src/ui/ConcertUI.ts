import type { ChoreographyBeatCue } from '../ballet/BalletCommentary';
import { DIFFICULTIES, DIFFICULTY_CONFIG, type Difficulty } from '../game/RhythmGame';
import {
  CLARA_CAST,
  PRINCE_CAST,
  REPERTOIRE,
  SEJONG_SEAT_TIERS,
  type RepertoirePiece,
  type SeatTierId,
} from '../data/repertoire';

export type CameraPreset = SeatTierId;

export interface StartRequest {
  piece: RepertoirePiece;
  seat: SeatTierId;
  clara: string;
  prince: string;
  /** true면 리듬게임 모드(방향키·스페이스로 클라라를 조작) */
  rhythm?: boolean;
  /** 리듬 모드 난이도 */
  difficulty?: Difficulty;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export class ConcertUI {
  private root: HTMLElement;
  private selectedPiece: RepertoirePiece = REPERTOIRE[0];
  private selectedClara: string = CLARA_CAST[0];
  private selectedPrince: string = PRINCE_CAST[0];
  private selectedSeat: SeatTierId = 'vip';
  private selectedDifficulty: Difficulty = 'normal';
  private activeCamera: CameraPreset = 'vip';
  private snowStormOn = false;
  private operaGlassesOn = false;
  private commentaryVisible = true;
  private applauseCount = 0;

  private onStart?: (req: StartRequest) => void;
  private onPauseToggle?: () => void;
  private onExitToLobby?: () => void;
  private onRestart?: () => void;
  private onCameraChange?: (preset: CameraPreset) => void;
  private onLobbySeatPreview?: (preset: CameraPreset) => void;
  private onSnowToggle?: (storm: boolean) => void;
  private onOperaGlassesToggle?: (zoomed: boolean) => void;
  private onApplause?: () => void;

  private hudTimeText: HTMLElement | null = null;
  private hudProgressFill: HTMLElement | null = null;
  private hudSeatTitle: HTMLElement | null = null;
  private commentaryDockEl: HTMLElement | null = null;
  private commentaryFrenchEl: HTMLElement | null = null;
  private commentaryTitleEl: HTMLElement | null = null;
  private commentaryStoryEl: HTMLElement | null = null;
  private commentaryTechEl: HTMLElement | null = null;
  private snowBtnEl: HTMLElement | null = null;
  private zoomBtnEl: HTMLElement | null = null;
  private commBtnEl: HTMLElement | null = null;
  private applauseBtnEl: HTMLElement | null = null;
  private applauseToastEl: HTMLElement | null = null;
  private applauseToastTimer = 0;
  private lastCueTitle = '';
  private currentIsApplauseMoment = false;

  constructor(
    root: HTMLElement,
    handlers: {
      onStart: (req: StartRequest) => void;
      onPauseToggle: () => void;
      onExitToLobby: () => void;
      onRestart: () => void;
      onCameraChange: (preset: CameraPreset) => void;
      onLobbySeatPreview: (preset: CameraPreset) => void;
      onSnowToggle: (storm: boolean) => void;
      onOperaGlassesToggle: (zoomed: boolean) => void;
      onApplause: () => void;
    }
  ) {
    this.root = root;
    this.onStart = handlers.onStart;
    this.onPauseToggle = handlers.onPauseToggle;
    this.onExitToLobby = handlers.onExitToLobby;
    this.onRestart = handlers.onRestart;
    this.onCameraChange = handlers.onCameraChange;
    this.onLobbySeatPreview = handlers.onLobbySeatPreview;
    this.onSnowToggle = handlers.onSnowToggle;
    this.onOperaGlassesToggle = handlers.onOperaGlassesToggle;
    this.onApplause = handlers.onApplause;
  }

  renderLobby(): void {
    const p = this.selectedPiece;
    const seatInfo = SEJONG_SEAT_TIERS.find((s) => s.id === this.selectedSeat) ?? SEJONG_SEAT_TIERS[0];

    this.root.innerHTML = `
      <div class="hall-vignette"></div>
      <div class="lobby-shell">
        <div class="lobby-left">
          <div>
            <div class="hall-eyebrow">2026 세종발레시리즈 · 유니버설발레단 40주년</div>
            <h1 class="hall-title">THE NUTCRACKER</h1>
            <div class="hall-subtitle-ko">2026 유니버설발레단 〈호두까기인형〉</div>
            <div class="venue-meta-strip">
              <span class="venue-badge">세종문화회관 대극장</span>
              <span class="venue-badge">2026.12.17 ~ 12.30</span>
              <span class="venue-badge">바실리 바이노넨 안무</span>
            </div>

            <div class="selected-program-panel">
              <div class="program-meta-row">
                <span>${p.actLabel}</span>
                <span>${p.opus}</span>
              </div>
              <div class="program-piece-title">${p.titleKo}</div>
              <div class="program-piece-en">${p.titleEn} — ${p.subtitle}</div>
              <p class="program-note">${p.programNote}</p>

              <div class="cast-grid">
                <div class="cast-select-box">
                  <label class="cast-select-label" for="sel-clara">클라라 (Clara)</label>
                  <select class="cast-select" id="sel-clara">
                    ${CLARA_CAST.map((c) => `<option value="${c}" ${c === this.selectedClara ? 'selected' : ''}>${c}</option>`).join('')}
                  </select>
                </div>
                <div class="cast-select-box">
                  <label class="cast-select-label" for="sel-prince">호두까기 왕자 (Prince)</label>
                  <select class="cast-select" id="sel-prince">
                    ${PRINCE_CAST.map((c) => `<option value="${c}" ${c === this.selectedPrince ? 'selected' : ''}>${c}</option>`).join('')}
                  </select>
                </div>
              </div>

              <div class="cast-select-label" style="margin-top:12px;">좌석 선택 · ${seatInfo.locationKo}</div>
              <div class="seat-tier-grid">
                ${SEJONG_SEAT_TIERS.map(
                  (s) => `
                  <button class="seat-pill ${s.id === this.selectedSeat ? 'active' : ''}" data-seat="${s.id}">
                    <strong>${s.nameKo}</strong>
                    <span>${s.priceKo}</span>
                  </button>
                `
                ).join('')}
              </div>

              <div class="cast-select-label" style="margin-top:12px;">리듬 모드 난이도 · ${DIFFICULTY_CONFIG[this.selectedDifficulty].descKo}</div>
              <div class="seat-tier-grid rhythm-diff-grid">
                ${DIFFICULTIES.map(
                  (d) => `
                  <button class="seat-pill ${d === this.selectedDifficulty ? 'active' : ''}" data-diff="${d}">
                    <strong>${DIFFICULTY_CONFIG[d].labelKo}</strong>
                  </button>
                `
                ).join('')}
              </div>

              <div class="cta-row">
                <button class="btn-primary" id="btn-start-watch">${seatInfo.nameKo} 착석 · 공연 감상 시작</button>
                <button class="btn-primary rhythm-btn-start" id="btn-start-rhythm">🩰 리듬 모드 · 직접 춤추기</button>
              </div>
            </div>
          </div>

          <div class="hint-caption">
            ${seatInfo.descKo}
          </div>
        </div>

        <div class="lobby-right">
          <div class="repertoire-rail">
            ${REPERTOIRE.map(
              (item) => `
              <button class="rep-card ${item.id === p.id ? 'active' : ''}" data-piece-id="${item.id}">
                <div class="rep-card-top">
                  <span>${item.actLabel}</span>
                  <span>${item.fullDurationLabel}</span>
                </div>
                <div class="rep-card-title">${item.titleKo}</div>
                <div class="rep-card-sub">${item.difficultyKo}</div>
              </button>
            `
            ).join('')}
          </div>
        </div>
      </div>
    `;

    this.root.querySelectorAll<HTMLElement>('[data-piece-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = REPERTOIRE.find((r) => r.id === btn.dataset.pieceId);
        if (found) {
          this.selectedPiece = found;
          this.renderLobby();
        }
      });
    });

    this.root.querySelector<HTMLSelectElement>('#sel-clara')?.addEventListener('change', (e) => {
      this.selectedClara = (e.target as HTMLSelectElement).value;
    });
    this.root.querySelector<HTMLSelectElement>('#sel-prince')?.addEventListener('change', (e) => {
      this.selectedPrince = (e.target as HTMLSelectElement).value;
    });

    this.root.querySelectorAll<HTMLElement>('[data-seat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedSeat = (btn.dataset.seat as SeatTierId) ?? 'vip';
        this.onLobbySeatPreview?.(this.selectedSeat);
        this.renderLobby();
      });
    });

    this.root.querySelector('#btn-start-watch')?.addEventListener('click', () => {
      this.onStart?.({
        piece: this.selectedPiece,
        seat: this.selectedSeat,
        clara: this.selectedClara,
        prince: this.selectedPrince,
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedDifficulty = (btn.dataset.diff as Difficulty) ?? 'normal';
        this.renderLobby();
      });
    });

    this.root.querySelector('#btn-start-rhythm')?.addEventListener('click', () => {
      this.onStart?.({
        piece: this.selectedPiece,
        seat: this.selectedSeat,
        clara: this.selectedClara,
        prince: this.selectedPrince,
        rhythm: true,
        difficulty: this.selectedDifficulty,
      });
    });
  }

  renderLoading(message: string): void {
    this.root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="hall-eyebrow">SEJONG CENTER GRAND THEATER</div>
          <div class="program-piece-title">${this.selectedPiece.titleKo}</div>
          <div class="program-piece-en">클라라 ${this.selectedClara} · 호두까기 왕자 ${this.selectedPrince}</div>
          <p class="program-note" style="margin-top:18px;color:var(--gold-bright);">${message}</p>
        </div>
      </div>
    `;
  }

  renderTheaterHUD(
    piece: RepertoirePiece,
    camera: CameraPreset,
    totalDuration: number,
    clara: string,
    prince: string
  ): void {
    this.activeCamera = camera;
    this.lastCueTitle = '';
    this.applauseCount = 0;
    const seatName = SEJONG_SEAT_TIERS.find((s) => s.id === camera)?.nameKo ?? 'VIP석';

    this.root.innerHTML = `
      <div class="hud-top">
        <div class="hud-card">
          <div class="hud-piece-kicker">${piece.actLabel} · 클라라 ${clara} & 왕자 ${prince}</div>
          <div class="hud-piece-name">${piece.titleKo}</div>
          <div class="hud-progress-wrap">
            <span class="dynamic-badge" id="hud-seat-title">${seatName}</span>
            <div class="hud-progress-bar"><div class="hud-progress-fill" id="hud-prog-fill"></div></div>
            <span id="hud-time-text">00:00 / ${formatTime(totalDuration)}</span>
          </div>
        </div>

        <div class="hud-card hud-score-block">
          <div class="hud-btn-group">
            <button class="hud-icon-btn" id="hud-zoom-btn">오페라글라스 [Z]</button>
            <button class="hud-icon-btn" id="hud-comm-btn">해설 자막 [C]</button>
            <button class="hud-icon-btn" id="hud-snow-btn">눈발 [N]</button>
            <button class="hud-icon-btn" id="hud-pause">일시정지 [Esc]</button>
          </div>
        </div>
      </div>

      <div class="commentary-dock ${this.commentaryVisible ? '' : 'hidden'}" id="commentary-dock">
        <div class="commentary-french" id="comm-french">Vainonen Choreography</div>
        <div class="commentary-title" id="comm-title">무대 해설 준비 중</div>
        <div class="commentary-story" id="comm-story"></div>
        <div class="commentary-tech" id="comm-tech"></div>
      </div>

      <div class="applause-dock">
        <div class="applause-toast" id="applause-toast">👏 브라보! 객석에서 박수가 이어집니다</div>
        <button class="applause-btn" id="btn-applause">👏 박수 · 브라보 [Space]</button>
      </div>

      <div class="hud-bottom">
        <div class="camera-bar">
          ${SEJONG_SEAT_TIERS.map(
            (s) =>
              `<button class="cam-chip ${s.id === this.activeCamera ? 'active' : ''}" data-cam="${s.id}">${s.nameKo}${s.priceKo.includes('원') ? ` (${s.priceKo.replace('원', '')})` : ''}</button>`
          ).join('')}
        </div>

        <div class="hint-caption">
          마우스 드래그: 좌석에서 시선 이동 · 휠 / [Z]: 오페라 글라스 확대 · [Space]: 갈채 박수 · [Tab]: 좌석 변경 · [D]: 디렉터 컷
        </div>
      </div>
    `;

    this.hudTimeText = this.root.querySelector('#hud-time-text');
    this.hudProgressFill = this.root.querySelector('#hud-prog-fill');
    this.hudSeatTitle = this.root.querySelector('#hud-seat-title');
    this.commentaryDockEl = this.root.querySelector('#commentary-dock');
    this.commentaryFrenchEl = this.root.querySelector('#comm-french');
    this.commentaryTitleEl = this.root.querySelector('#comm-title');
    this.commentaryStoryEl = this.root.querySelector('#comm-story');
    this.commentaryTechEl = this.root.querySelector('#comm-tech');
    this.snowBtnEl = this.root.querySelector('#hud-snow-btn');
    this.zoomBtnEl = this.root.querySelector('#hud-zoom-btn');
    this.commBtnEl = this.root.querySelector('#hud-comm-btn');
    this.applauseBtnEl = this.root.querySelector('#btn-applause');
    this.applauseToastEl = this.root.querySelector('#applause-toast');

    this.syncControlStates();

    this.zoomBtnEl?.addEventListener('click', () => this.toggleOperaGlasses());
    this.commBtnEl?.addEventListener('click', () => this.toggleCommentary());
    this.snowBtnEl?.addEventListener('click', () => this.toggleSnow());
    this.root.querySelector('#hud-pause')?.addEventListener('click', () => this.onPauseToggle?.());
    this.root.querySelector('#btn-applause')?.addEventListener('click', () => this.triggerApplause());

    this.root.querySelectorAll<HTMLElement>('[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cam = btn.dataset.cam as CameraPreset;
        this.setActiveCameraPill(cam);
        this.onCameraChange?.(cam);
      });
    });
  }

  private syncControlStates(): void {
    if (this.zoomBtnEl) {
      this.zoomBtnEl.textContent = this.operaGlassesOn ? '글라스 2.2x ON [Z]' : '오페라글라스 [Z]';
      this.zoomBtnEl.style.borderColor = this.operaGlassesOn ? 'var(--gold-bright)' : '';
    }
    if (this.commBtnEl) {
      this.commBtnEl.textContent = this.commentaryVisible ? '해설 자막 ON [C]' : '해설 자막 OFF [C]';
    }
    if (this.snowBtnEl) {
      this.snowBtnEl.textContent = this.snowStormOn ? '폭설 ON [N]' : '눈발 [N]';
      this.snowBtnEl.style.borderColor = this.snowStormOn ? 'var(--gold-bright)' : '';
    }
  }

  toggleOperaGlasses(force?: boolean): void {
    this.operaGlassesOn = force ?? !this.operaGlassesOn;
    this.syncControlStates();
    this.onOperaGlassesToggle?.(this.operaGlassesOn);
  }

  toggleCommentary(): void {
    this.commentaryVisible = !this.commentaryVisible;
    this.commentaryDockEl?.classList.toggle('hidden', !this.commentaryVisible);
    this.syncControlStates();
  }

  toggleSnow(): void {
    this.snowStormOn = !this.snowStormOn;
    this.syncControlStates();
    this.onSnowToggle?.(this.snowStormOn);
  }

  triggerApplause(): void {
    this.applauseCount++;
    this.onApplause?.();
    if (this.applauseToastEl) {
      if (this.currentIsApplauseMoment) {
        this.applauseToastEl.textContent = `👏 브라보! "${this.lastCueTitle}" 고난도 기교에 객석 갈채가 터집니다!`;
      } else if (this.applauseCount >= 4) {
        this.applauseToastEl.textContent = '✨ 브라보! 객석에서 기립 박수와 환호가 쏟아집니다!';
      } else {
        this.applauseToastEl.textContent = '👏 객석에서 따뜻한 갈채가 울려 퍼집니다';
      }
      this.applauseToastEl.classList.add('visible');
      this.applauseToastTimer = 2.4;
    }
  }

  setActiveCameraPill(preset: CameraPreset): void {
    this.activeCamera = preset;
    this.root.querySelectorAll<HTMLElement>('[data-cam]').forEach((b) => {
      b.classList.toggle('active', b.dataset.cam === preset);
    });
    const seatName = SEJONG_SEAT_TIERS.find((s) => s.id === preset)?.nameKo;
    if (this.hudSeatTitle && seatName) {
      this.hudSeatTitle.textContent = seatName;
    }
  }

  updateTheaterHUD(elapsedInRun: number, totalInRun: number, cue: ChoreographyBeatCue, dt: number): void {
    if (this.hudTimeText) {
      this.hudTimeText.textContent = `${formatTime(elapsedInRun)} / ${formatTime(totalInRun)}`;
    }
    if (this.hudProgressFill) {
      const pct = Math.max(0, Math.min(100, (elapsedInRun / Math.max(1, totalInRun)) * 100));
      this.hudProgressFill.style.width = `${pct.toFixed(1)}%`;
    }

    if (cue.titleKo !== this.lastCueTitle) {
      this.lastCueTitle = cue.titleKo;
      this.currentIsApplauseMoment = cue.isApplauseMoment;
      if (this.commentaryFrenchEl) {
        this.commentaryFrenchEl.innerHTML = cue.isApplauseMoment
          ? `${cue.frenchTerm} <span class="commentary-ovation-tag">★ 고난도 기교 · 박수 포인트</span>`
          : cue.frenchTerm;
      }
      if (this.commentaryTitleEl) this.commentaryTitleEl.textContent = cue.titleKo;
      if (this.commentaryStoryEl) this.commentaryStoryEl.textContent = cue.storyNote;
      if (this.commentaryTechEl) this.commentaryTechEl.textContent = `✦ 안무 기교: ${cue.techniqueNote}`;

      if (this.applauseBtnEl) {
        this.applauseBtnEl.classList.toggle('ovation-window', cue.isApplauseMoment);
        this.applauseBtnEl.textContent = cue.isApplauseMoment
          ? '👏 지금! 기교 갈채 [Space]'
          : '👏 박수 · 브라보 [Space]';
      }
    }

    if (this.applauseToastTimer > 0) {
      this.applauseToastTimer -= dt;
      if (this.applauseToastTimer <= 0) {
        this.applauseToastEl?.classList.remove('visible');
        this.applauseCount = 0;
      }
    }
  }

  showPauseOverlay(): void {
    if (this.root.querySelector('#pause-modal')) return;
    const div = document.createElement('div');
    div.id = 'pause-modal';
    div.className = 'modal-backdrop';
    div.innerHTML = `
      <div class="modal-card">
        <div class="hall-eyebrow">INTERMISSION · 세종문화회관 대극장</div>
        <div class="program-piece-title">공연 일시정지</div>
        <p class="program-note" style="margin-top:10px;">무대 위 클라라·호두까기 왕자와 오케스트라가 잠시 멈춰 있습니다.</p>
        <div class="cta-row" style="margin-top:22px;">
          <button class="btn-primary" id="modal-resume">계속 관람하기</button>
          <button class="btn-secondary" id="modal-restart">처음부터</button>
          <button class="btn-secondary" id="modal-lobby">좌석·작품 선택</button>
        </div>
      </div>
    `;
    this.root.appendChild(div);
    div.querySelector('#modal-resume')?.addEventListener('click', () => {
      div.remove();
      this.onPauseToggle?.();
    });
    div.querySelector('#modal-restart')?.addEventListener('click', () => {
      div.remove();
      this.onRestart?.();
    });
    div.querySelector('#modal-lobby')?.addEventListener('click', () => {
      div.remove();
      this.onExitToLobby?.();
    });
  }

  hidePauseOverlay(): void {
    this.root.querySelector('#pause-modal')?.remove();
  }

  renderCurtainCall(piece: RepertoirePiece, clara: string, prince: string): void {
    this.root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="hall-eyebrow">CURTAIN CALL · BRAVO! · 세종문화회관 대극장</div>
          <div class="program-piece-title">${piece.titleKo}</div>
          <div class="program-piece-en">클라라 ${clara} · 호두까기 왕자 ${prince}</div>
          <div class="modal-rank" style="font-size:38px;">STANDING OVATION</div>
          <p class="program-note" style="margin-top:12px;">
            무대 위 모든 무용수들이 객석을 향해 레베랑스(Révérence) 인사를 올립니다.
          </p>
          <div class="cta-row" style="margin-top:22px;">
            <button class="btn-primary" id="btn-encore">앙코르 · 다시 관람</button>
            <button class="btn-secondary" id="btn-back-program">좌석·작품 선택</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-encore')?.addEventListener('click', () => this.onRestart?.());
    this.root.querySelector('#btn-back-program')?.addEventListener('click', () => this.onExitToLobby?.());
  }
}
