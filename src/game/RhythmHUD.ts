import { LANES, type Grade, type HitResult, type Judgement, type Lane, type RhythmGame } from './RhythmGame';

/** 노트가 오른쪽 끝에서 판정 구간까지 흘러오는 시간(초) */
const APPROACH = 2.2;
/** 상단 중앙 가로 띠: 높이·판정 구간 x·노트 크기 */
const STRIP_H = 112;
const HIT_X = 74;
const ROW_Y = 62;
const GLYPH = 15;

const JUDGE_STYLE: Record<Judgement, { text: string; color: string }> = {
  perfect: { text: 'PERFECT', color: '#ffe38a' },
  good: { text: 'GOOD', color: '#8fd3ff' },
  miss: { text: 'MISS', color: '#ff7a8a' },
};

const LANE_COLOR: Record<Lane, string> = {
  left: '#f7b9ce',
  down: '#b8a4ff',
  space: '#f5d273',
  up: '#8fd3ff',
  right: '#f7b9ce',
};

/** 리듬 모드 오버레이(2D 캔버스 하이웨이 + 점수/콤보 + 결과창). ConcertUI의 innerHTML 교체와 무관하게 body에 붙는다. */
export class RhythmHUD {
  private wrap: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private resultEl: HTMLDivElement | null = null;
  private pop: HTMLDivElement;
  private flash: Record<Lane, number> = { left: 0, down: 0, space: 0, up: 0, right: 0 };
  private width = 560;
  private height = STRIP_H;

  constructor() {
    this.wrap = document.createElement('div');
    this.wrap.className = 'rhythm-hud';
    this.wrap.style.display = 'none';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'rhythm-canvas';
    this.wrap.appendChild(this.canvas);
    document.body.appendChild(this.wrap);
    // 판정 팝업은 클라라 머리 위(화면 좌표)에 띄운다
    this.pop = document.createElement('div');
    this.pop.className = 'rhythm-judge';
    this.pop.style.display = 'none';
    document.body.appendChild(this.pop);
    this.ctx = this.canvas.getContext('2d')!;
    window.addEventListener('resize', () => this.resize());
  }

  show(): void {
    this.hideResult();
    this.wrap.style.display = 'block';
    this.resize();
  }

  hide(): void {
    this.wrap.style.display = 'none';
    this.pop.style.display = 'none';
    this.hideResult();
  }

  /**
   * 시작 카운트다운 3 → 2 → 1 → GO!. 한 칸마다 onTick(남은 수, 0이면 GO)을 부르고 약 0.9초씩 기다린다.
   * cancelled()가 true가 되면 즉시 중단하고 false를 돌려준다.
   */
  async countdown(onTick: (n: number) => void, cancelled: () => boolean): Promise<boolean> {
    const el = document.createElement('div');
    el.className = 'rhythm-countdown';
    document.body.appendChild(el);
    try {
      for (const n of [3, 2, 1, 0]) {
        if (cancelled()) return false;
        el.textContent = n === 0 ? 'GO!' : String(n);
        el.style.animation = 'none';
        void el.offsetWidth;
        el.style.animation = '';
        onTick(n);
        await new Promise((r) => setTimeout(r, n === 0 ? 500 : 900));
      }
      return !cancelled();
    } finally {
      el.remove();
    }
  }

  /** 클라라 머리 위 화면 좌표(px)로 팝업 위치 갱신 */
  setPopAnchor(x: number, y: number): void {
    this.pop.style.left = `${x}px`;
    this.pop.style.top = `${y}px`;
  }

  private showJudge(j: Judgement, delta: number): void {
    const st = JUDGE_STYLE[j];
    const ms = Math.round(delta * 1000);
    this.pop.innerHTML =
      `<b style="color:${st.color}">${st.text}</b>` +
      (j === 'miss' ? '' : `<small>${ms === 0 ? '±0ms' : ms < 0 ? `빠름 ${-ms}ms` : `느림 ${ms}ms`}</small>`);
    this.pop.style.display = 'block';
    // CSS 애니메이션 재시작
    this.pop.style.animation = 'none';
    void this.pop.offsetWidth;
    this.pop.style.animation = '';
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.round(Math.min(640, Math.max(420, window.innerWidth * 0.46)));
    this.height = STRIP_H;
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** 키를 눌렀을 때 레인 반짝임 + 판정 표시 */
  onPress(lane: Lane, result: HitResult | null): void {
    this.flash[lane] = 1;
    if (result) this.showJudge(result.judgement, result.delta);
  }

  onAutoMiss(result: HitResult): void {
    this.showJudge(result.judgement, result.delta);
  }

  render(game: RhythmGame, songTime: number, dt: number): void {
    const { ctx, width: W, height: H } = this;
    ctx.clearRect(0, 0, W, H);
    // 띠 배경(투명도 낮게 — 무대가 비친다)
    ctx.fillStyle = 'rgba(8,10,24,0.42)';
    ctx.fillRect(0, 0, W, H);

    // 가장 최근 누른 키의 색으로 판정 구간이 번쩍
    let flashLane: Lane | null = null;
    let flashVal = 0;
    for (const l of LANES) {
      if (this.flash[l] > flashVal) {
        flashVal = this.flash[l];
        flashLane = l;
      }
      this.flash[l] *= Math.exp(-dt * 9);
    }
    if (flashLane && flashVal > 0.02) {
      const g = ctx.createRadialGradient(HIT_X, ROW_Y, 4, HIT_X, ROW_Y, 60);
      g.addColorStop(0, hexA(LANE_COLOR[flashLane], flashVal * 0.7));
      g.addColorStop(1, hexA(LANE_COLOR[flashLane], 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 160, H);
    }

    // 레일 + 판정 구간(링)
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(HIT_X, ROW_Y);
    ctx.lineTo(W - 12, ROW_Y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(245,210,115,0.8)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(HIT_X, ROW_Y, GLYPH + 9, 0, Math.PI * 2);
    ctx.stroke();

    // 노트: 오른쪽 → 왼쪽으로 흘러 링에 닿는다(시간순이라 보이는 구간만 순회)
    const span = W - HIT_X - 22;
    const notes = game.notes;
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      const until = n.time - songTime;
      if (until > APPROACH) break;
      if (n.judged === 'perfect' || n.judged === 'good') continue;
      if (until < -0.3) continue;
      const x = HIT_X + (until / APPROACH) * span;
      const alpha = n.judged === 'miss' ? 0.25 : Math.min(1, (APPROACH - until) / 0.35 + 0.15);
      drawGlyph(ctx, n.lane, x, ROW_Y, hexA(LANE_COLOR[n.lane], alpha), false);
    }

    // 점수(오른쪽 위) · 콤보(왼쪽 위)
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f5d273';
    ctx.font = '700 17px sans-serif';
    ctx.fillText(game.score.toLocaleString(), W - 14, 24);
    ctx.textAlign = 'left';
    if (game.combo >= 2) {
      ctx.fillStyle = '#fff';
      ctx.font = '800 17px sans-serif';
      ctx.fillText(`${game.combo} COMBO`, 14, 24);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '600 11px sans-serif';
    ctx.fillText('←  ↓  SPACE  ↑  →', W / 2, H - 10);
  }

  showResult(game: RhythmGame, titleKo: string, handlers: { onRetry: () => void; onExit: () => void }): void {
    this.hideResult();
    const grade: Grade = game.grade;
    const el = document.createElement('div');
    el.className = 'rhythm-result';
    el.innerHTML = `
      <div class="rhythm-result-card">
        <div class="hall-eyebrow">CURTAIN CALL</div>
        <div class="rhythm-result-title">${titleKo}</div>
        <div class="rhythm-grade grade-${grade}">${grade}</div>
        <div class="rhythm-result-score">${game.score.toLocaleString()}</div>
        <div class="rhythm-result-grid">
          <span>PERFECT</span><b>${game.counts.perfect}</b>
          <span>GOOD</span><b>${game.counts.good}</b>
          <span>MISS</span><b>${game.counts.miss}</b>
          <span>MAX COMBO</span><b>${game.maxCombo}</b>
          <span>정확도</span><b>${(game.accuracy * 100).toFixed(1)}%</b>
        </div>
        <div class="rhythm-result-btns">
          <button class="btn-primary" id="rr-retry">다시 도전</button>
          <button class="btn-primary rhythm-btn-ghost" id="rr-exit">로비로</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    el.querySelector('#rr-retry')?.addEventListener('click', () => handlers.onRetry());
    el.querySelector('#rr-exit')?.addEventListener('click', () => handlers.onExit());
    this.resultEl = el;
  }

  hideResult(): void {
    this.resultEl?.remove();
    this.resultEl = null;
  }
}

function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function drawGlyph(
  ctx: CanvasRenderingContext2D,
  lane: Lane,
  cx: number,
  cy: number,
  color: string,
  outline: boolean
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  if (lane === 'space') {
    const w = GLYPH * 2.5;
    const h = GLYPH * 1.1;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 7);
    outline ? ctx.stroke() : ctx.fill();
  } else {
    const rot = lane === 'left' ? -Math.PI / 2 : lane === 'right' ? Math.PI / 2 : lane === 'down' ? Math.PI : 0;
    ctx.rotate(rot);
    const s = GLYPH;
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s, 2);
    ctx.lineTo(s * 0.4, 2);
    ctx.lineTo(s * 0.4, s * 0.8);
    ctx.lineTo(-s * 0.4, s * 0.8);
    ctx.lineTo(-s * 0.4, 2);
    ctx.lineTo(-s, 2);
    ctx.closePath();
    outline ? ctx.stroke() : ctx.fill();
  }
  ctx.restore();
}
