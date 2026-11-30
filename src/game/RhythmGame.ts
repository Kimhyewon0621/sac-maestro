import { sampleBin, type ScoreAnalysis } from '../audio/MidiScoreAnalyzer';

/** 리듬 모드 로직(DOM·three.js 의존 없음). 시간 기준은 전부 "곡 시간(초)". */

export type Lane = 'left' | 'down' | 'space' | 'up' | 'right';
export const LANES: Lane[] = ['left', 'down', 'space', 'up', 'right'];

export type Judgement = 'perfect' | 'good' | 'miss';

export interface Note {
  id: number;
  time: number;
  lane: Lane;
  judged: Judgement | null;
}

/** 음악 시작 후 첫 노트가 나오기까지의 최소 여유(초) */
export const LEAD_IN_SEC = 4.5;

export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];

export interface DifficultyConfig {
  labelKo: string;
  descKo: string;
  /** 노트 최소 간격(초) */
  minGap: number;
  /** 판정 창(초). 노트 시각 ± 값 */
  window: { perfect: number; good: number };
  /** true면 에너지 높은 구간에서 박자 사이(엇박)에도 노트를 넣는다 */
  offbeats: boolean;
  /** 짝수 박만 쓰고 플리에(↓)는 빼는 등 단순화 */
  simple: boolean;
}

export const DIFFICULTY_CONFIG: Record<Difficulty, DifficultyConfig> = {
  easy: { labelKo: '쉬움', descKo: '박자 위주 · 판정 넉넉', minGap: 0.8, window: { perfect: 0.095, good: 0.19 }, offbeats: false, simple: true },
  normal: { labelKo: '보통', descKo: '모든 박자', minGap: 0.42, window: { perfect: 0.075, good: 0.15 }, offbeats: false, simple: false },
  hard: { labelKo: '어려움', descKo: '엇박 추가 · 판정 빡빡', minGap: 0.27, window: { perfect: 0.06, good: 0.12 }, offbeats: true, simple: false },
};

export interface HitResult {
  note: Note;
  judgement: Judgement;
  /** 입력 - 노트 시각(초). 음수면 빠름 */
  delta: number;
}

/** 문자열 → 32비트 시드 */
function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** 같은 곡이면 항상 같은 차트가 나오도록 하는 시드 난수 */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * MIDI 박자(beats)와 에너지로 차트 생성.
 * - 다운비트: 4마디에 한 번은 피루엣(스페이스), 나머지는 점프(↑)
 * - 그 외 박자: 좌우 화살표 번갈아(아라베스크), 다운비트 직전 박자엔 가끔 플리에(↓)
 * - 너무 빠른 템포는 최소 간격(MIN_GAP)으로 솎아낸다
 */
export function generateChart(analysis: ScoreAnalysis, pieceId: string, difficulty: Difficulty = 'normal'): Note[] {
  const cfg = DIFFICULTY_CONFIG[difficulty];
  // 난이도가 달라도 같은 곡이면 같은 패턴 계열이 나오도록 시드에 난이도를 섞는다
  const rnd = mulberry32(hashSeed(`${pieceId}|${difficulty}`));
  const notes: Note[] = [];
  let lastTime = -10;
  let side: 'left' | 'right' = rnd() < 0.5 ? 'left' : 'right';
  let sparse = 0;

  const push = (time: number, lane: Lane) => {
    notes.push({ id: notes.length, time, lane, judged: null });
    lastTime = time;
  };

  // 도입부: 음악이 시작하고 LEAD_IN초 동안은 노트가 없다(박자를 먼저 듣고 준비). 첫 노트는 그 뒤 첫 다운비트.
  const musicStart = Math.max(0, analysis.firstNoteTime - 0.5);
  const firstNoteAt = musicStart + LEAD_IN_SEC;
  let started = false;

  for (let i = 0; i < analysis.beats.length; i++) {
    const beat = analysis.beats[i];
    if (!started) {
      if (beat.time < firstNoteAt || !beat.isDownbeat) continue;
      started = true;
    }
    const energy = sampleBin(analysis.overallEnergyBins, beat.time, analysis.binRate);

    // 쉬움: 다운비트와 짝수 박만 사용
    if (cfg.simple && !beat.isDownbeat && beat.beatInMeasure % 2 !== 0) continue;
    // 조용한 구간은 박자를 하나 건너뛰어 숨 쉴 틈을 준다
    if (energy < 0.14 && !beat.isDownbeat) {
      sparse++;
      if (sparse % 2 === 1) continue;
    }
    if (beat.time - lastTime < cfg.minGap) continue;

    let lane: Lane;
    if (beat.isDownbeat) {
      lane = beat.measure % 4 === 0 && energy > 0.3 ? 'space' : 'up';
    } else {
      const next = analysis.beats[i + 1];
      const beforeDownbeat = next?.isDownbeat === true;
      if (!cfg.simple && beforeDownbeat && rnd() < 0.5) {
        lane = 'down';
      } else {
        if (rnd() < 0.8) side = side === 'left' ? 'right' : 'left';
        lane = side;
      }
    }
    push(beat.time, lane);

    // 어려움: 에너지가 높고 다음 박까지 충분히 길면 박 사이 중간에 좌우 노트 추가
    if (cfg.offbeats && energy > 0.4) {
      const next = analysis.beats[i + 1];
      if (next && next.time - beat.time >= cfg.minGap * 2) {
        side = side === 'left' ? 'right' : 'left';
        push(beat.time + (next.time - beat.time) / 2, side);
      }
    }
  }
  return notes;
}

export type Grade = 'S' | 'A' | 'B' | 'C' | 'D';

export class RhythmGame {
  readonly notes: Note[];
  score = 0;
  combo = 0;
  maxCombo = 0;
  readonly counts: Record<Judgement, number> = { perfect: 0, good: 0, miss: 0 };
  /** 아직 판정 안 된 첫 노트 인덱스(자동 Miss 검사용 포인터) */
  private cursor = 0;

  onJudge?: (r: HitResult) => void;
  readonly difficulty: Difficulty;
  private readonly window: { perfect: number; good: number };

  constructor(notes: Note[], difficulty: Difficulty = 'normal') {
    this.notes = notes;
    this.difficulty = difficulty;
    this.window = DIFFICULTY_CONFIG[difficulty].window;
  }

  get total(): number {
    return this.notes.length;
  }

  /** 정확도 0..1 (Perfect=1, Good=0.6) */
  get accuracy(): number {
    if (this.total === 0) return 0;
    return (this.counts.perfect + this.counts.good * 0.6) / this.total;
  }

  get grade(): Grade {
    const a = this.accuracy;
    if (a >= 0.95) return 'S';
    if (a >= 0.85) return 'A';
    if (a >= 0.7) return 'B';
    if (a >= 0.5) return 'C';
    return 'D';
  }

  /** 입력: 같은 레인에서 판정 창 안의 가장 가까운 노트를 맞춘다. 없으면 null(헛누름은 감점 없음) */
  hit(lane: Lane, songTime: number): HitResult | null {
    let best: Note | null = null;
    let bestAbs = Infinity;
    for (let i = this.cursor; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.time - songTime > this.window.good) break; // 노트는 시간순 → 더 볼 필요 없음
      if (n.judged || n.lane !== lane) continue;
      const abs = Math.abs(n.time - songTime);
      if (abs <= this.window.good && abs < bestAbs) {
        best = n;
        bestAbs = abs;
      }
    }
    if (!best) return null;
    const delta = songTime - best.time;
    return this.judge(best, bestAbs <= this.window.perfect ? 'perfect' : 'good', delta);
  }

  /** 매 프레임: 판정 창을 지나친 노트는 Miss */
  update(songTime: number): void {
    while (this.cursor < this.notes.length) {
      const n = this.notes[this.cursor];
      if (n.judged) {
        this.cursor++;
        continue;
      }
      if (songTime - n.time > this.window.good) {
        this.judge(n, 'miss', songTime - n.time);
        this.cursor++;
        continue;
      }
      break;
    }
    // cursor 뒤쪽에서 먼저 맞춘 노트가 있어도 cursor는 앞의 미판정 노트에서 멈춘다(위 루프가 건너뜀)
  }

  private judge(note: Note, j: Judgement, delta: number): HitResult {
    note.judged = j;
    this.counts[j]++;
    if (j === 'miss') {
      this.combo = 0;
    } else {
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      const base = j === 'perfect' ? 1000 : 600;
      this.score += Math.round(base * (1 + Math.min(this.combo, 50) * 0.02));
    }
    const r = { note, judgement: j, delta };
    this.onJudge?.(r);
    return r;
  }
}
