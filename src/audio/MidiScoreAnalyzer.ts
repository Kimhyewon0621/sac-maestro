import { Midi } from '@tonejs/midi';
import type { RepertoirePiece, SectionId } from '../data/repertoire';

export interface BeatEvent {
  index: number;
  time: number;
  measure: number;
  beatInMeasure: number;
  beatsPerMeasure: number;
  isDownbeat: boolean;
  bpm: number;
  /** Normalized conducting plane target (-1..1 X, -1..1 Y) */
  targetX: number;
  targetY: number;
}

export interface SectionCue {
  id: number;
  time: number;
  section: SectionId;
  labelKo: string;
  intensity: number;
}

export type DynamicMarking = 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff';

export interface ScoreAnalysis {
  duration: number;
  firstNoteTime: number;
  channelSections: Record<number, SectionId>;
  beats: BeatEvent[];
  cues: SectionCue[];
  /** 10 Hz sampled energy (0..1) per section */
  sectionEnergyBins: Record<SectionId, Float32Array>;
  /** 10 Hz sampled onset impulse (0..1) per section */
  sectionOnsetBins: Record<SectionId, Float32Array>;
  /** 10 Hz sampled normalized pitch height (0..1) per section */
  sectionPitchBins: Record<SectionId, Float32Array>;
  /** 10 Hz overall orchestral intensity (0..1) */
  overallEnergyBins: Float32Array;
  binRate: number;
}

const SECTION_LABELS_KO: Record<SectionId, string> = {
  strings: '현악기군 (Strings)',
  soloist: '협연 솔리스트 (Soloist)',
  woodwinds: '목관악기 (Woodwinds)',
  brass: '금관악기 (Brass)',
  percussion: '팀파니 · 타악기 (Percussion)',
};

function classifyProgram(
  program: number,
  channel: number,
  trackName: string,
  piece: RepertoirePiece
): SectionId {
  const lower = trackName.toLowerCase();
  if (channel === 9 || program === 47 || /timpani|snare|cymbal|drum|perc|kit|tam/.test(lower)) {
    return 'percussion';
  }
  if (
    program === 8 ||
    program === 9 ||
    program === 10 ||
    program === 11 ||
    program === 46 ||
    /celesta|glock|music box|harp|vibraphone/.test(lower)
  ) {
    return 'soloist';
  }
  if (piece.soloist !== 'orchestra' && (program <= 7 || /piano|klavier|pianoforte/.test(lower))) {
    return 'soloist';
  }
  if (program >= 56 && program <= 63) {
    return 'brass';
  }
  if ((program >= 64 && program <= 85) || /flute|oboe|clarinet|bassoon|piccolo|sax|hautbois|cor anglais|fagott/.test(lower)) {
    return 'woodwinds';
  }
  if (program >= 40 && program <= 55) {
    return 'strings';
  }
  if (program <= 15) {
    return 'soloist';
  }
  return 'strings';
}

/** Standard conducting geometry on a (-1..1, -1..1) plane */
function conductingPatternXY(beatInMeasure: number, beatsPerMeasure: number): [number, number] {
  if (beatsPerMeasure === 3) {
    switch (beatInMeasure % 3) {
      case 0: return [0.0, -0.58];   // 1: Down
      case 1: return [0.64, 0.04];   // 2: Out right
      default: return [0.0, 0.62];   // 3: Up
    }
  }
  if (beatsPerMeasure === 2) {
    return beatInMeasure % 2 === 0 ? [0.0, -0.56] : [0.22, 0.58];
  }
  // 4/4 pattern
  switch (beatInMeasure % 4) {
    case 0: return [0.0, -0.60];   // 1: Down
    case 1: return [-0.62, -0.05]; // 2: In left
    case 2: return [0.64, 0.05];   // 3: Out right
    default: return [0.0, 0.62];   // 4: Up
  }
}

export function analyzeMidiScore(buffer: ArrayBuffer, piece: RepertoirePiece): ScoreAnalysis {
  const midi = new Midi(buffer);
  const binRate = 10;
  const duration = Math.max(10, midi.duration);
  const binCount = Math.ceil(duration * binRate) + 2;

  const sections: SectionId[] = ['strings', 'soloist', 'woodwinds', 'brass', 'percussion'];
  const sectionEnergyBins = {} as Record<SectionId, Float32Array>;
  const sectionOnsetBins = {} as Record<SectionId, Float32Array>;
  const sectionPitchBins = {} as Record<SectionId, Float32Array>;
  const pitchWeightSum = {} as Record<SectionId, Float32Array>;

  for (const s of sections) {
    sectionEnergyBins[s] = new Float32Array(binCount);
    sectionOnsetBins[s] = new Float32Array(binCount);
    sectionPitchBins[s] = new Float32Array(binCount);
    pitchWeightSum[s] = new Float32Array(binCount);
  }
  const overallEnergyBins = new Float32Array(binCount);

  const channelVote: Record<number, Record<SectionId, number>> = {};
  let firstNoteTime = duration;

  for (const track of midi.tracks) {
    if (track.notes.length === 0) continue;
    const sec = classifyProgram(track.instrument.number, track.channel, track.name || '', piece);
    if (!channelVote[track.channel]) {
      channelVote[track.channel] = { strings: 0, soloist: 0, woodwinds: 0, brass: 0, percussion: 0 };
    }
    channelVote[track.channel][sec] += track.notes.length;

    for (const note of track.notes) {
      if (note.time < firstNoteTime) firstNoteTime = note.time;
      const startBin = Math.max(0, Math.min(binCount - 1, Math.floor(note.time * binRate)));
      const endBin = Math.max(startBin, Math.min(binCount - 1, Math.floor((note.time + Math.min(2.5, note.duration)) * binRate)));
      const vel = Math.max(0.15, note.velocity);

      sectionOnsetBins[sec][startBin] += vel;
      const normPitch = Math.max(0, Math.min(1, (note.midi - 36) / 60));

      for (let b = startBin; b <= endBin; b++) {
        const decay = b === startBin ? 1.0 : Math.exp(-(b - startBin) * 0.18);
        sectionEnergyBins[sec][b] += vel * decay;
        sectionPitchBins[sec][b] += normPitch * vel;
        pitchWeightSum[sec][b] += vel;
      }
    }
  }

  if (firstNoteTime >= duration) firstNoteTime = 0;

  const channelSections: Record<number, SectionId> = {};
  for (let ch = 0; ch < 16; ch++) {
    const votes = channelVote[ch];
    if (!votes) {
      channelSections[ch] = ch === 9 ? 'percussion' : 'strings';
      continue;
    }
    let best: SectionId = 'strings';
    let bestCount = -1;
    for (const s of sections) {
      if (votes[s] > bestCount) {
        bestCount = votes[s];
        best = s;
      }
    }
    channelSections[ch] = best;
  }

  // Normalize energy & pitch bins smoothly
  for (const s of sections) {
    const e = sectionEnergyBins[s];
    const o = sectionOnsetBins[s];
    const p = sectionPitchBins[s];
    const pw = pitchWeightSum[s];
    let p95 = 0.001;
    const sorted: number[] = [];
    for (let i = 0; i < binCount; i++) {
      if (e[i] > 0.01) sorted.push(e[i]);
      if (pw[i] > 0) p[i] /= pw[i];
      else p[i] = 0.5;
    }
    if (sorted.length > 0) {
      sorted.sort((a, b) => a - b);
      p95 = Math.max(0.5, sorted[Math.floor(sorted.length * 0.92)]);
    }
    for (let i = 0; i < binCount; i++) {
      e[i] = Math.min(1, e[i] / p95);
      o[i] = Math.min(1, o[i] / Math.max(0.8, p95 * 0.7));
      overallEnergyBins[i] += e[i] * (s === 'strings' ? 0.3 : s === 'soloist' ? 0.25 : 0.15);
    }
  }
  for (let i = 0; i < binCount; i++) {
    overallEnergyBins[i] = Math.min(1, overallEnergyBins[i]);
  }

  // Generate musical conducting beats aligned to the real MIDI tempo & time signatures
  const beats: BeatEvent[] = [];
  const ppq = midi.header.ppq || 480;
  const tsList = midi.header.timeSignatures.length > 0
    ? midi.header.timeSignatures
    : [{ ticks: 0, timeSignature: [4, 4] }];
  const tempoList = midi.header.tempos.length > 0
    ? midi.header.tempos
    : [{ ticks: 0, bpm: 100 }];

  const totalTicks = Math.max(ppq * 4, ...midi.tracks.flatMap((t) => t.notes.map((n) => n.ticks + n.durationTicks)));

  let tick = 0;
  let measure = 0;
  let beatIdx = 0;

  while (tick < totalTicks) {
    // Active time signature
    let activeTS = tsList[0];
    for (const ts of tsList) {
      if (ts.ticks <= tick) activeTS = ts;
      else break;
    }
    // Active tempo
    let activeTempo = tempoList[0];
    for (const tp of tempoList) {
      if (tp.ticks <= tick) activeTempo = tp;
      else break;
    }

    const num = activeTS.timeSignature[0] || 4;
    const den = activeTS.timeSignature[1] || 4;
    const bpm = activeTempo.bpm || 100;

    // Choose a human conducting beat unit in ticks
    let beatTicks = Math.round(ppq * (4 / den));
    let beatsPerMeasure = num;

    // Group fast 3/8, 6/8 or ultra-fast Beethoven 2/4 into comfortable conducting gestures
    const rawBeatSec = (60 / bpm) * (4 / den);
    if (num === 6 && den === 8) {
      beatTicks = Math.round(ppq * 1.5);
      beatsPerMeasure = 2;
    } else if (rawBeatSec < 0.36 && num >= 2) {
      beatTicks = beatTicks * 2;
      beatsPerMeasure = Math.max(1, Math.round(num / 2));
    }

    const measureStartTime = midi.header.ticksToSeconds(tick);
    if (measureStartTime > duration + 1) break;

    for (let b = 0; b < beatsPerMeasure; b++) {
      const bTick = tick + b * beatTicks;
      const bTime = midi.header.ticksToSeconds(bTick);
      if (bTime >= firstNoteTime - 0.5 && bTime <= duration - 0.5) {
        const [tx, ty] = conductingPatternXY(b, beatsPerMeasure);
        beats.push({
          index: beatIdx++,
          time: bTime,
          measure,
          beatInMeasure: b,
          beatsPerMeasure,
          isDownbeat: b === 0,
          bpm,
          targetX: tx,
          targetY: ty,
        });
      }
    }

    tick += beatsPerMeasure * beatTicks;
    measure++;
  }

  // Generate Section Cues where a section rises sharply after quiet or leads a prominent phrase
  const cues: SectionCue[] = [];
  let cueId = 1;
  let lastCueTime = -10;
  const lastSectionCue: Record<SectionId, number> = {
    strings: -20,
    soloist: -20,
    woodwinds: -20,
    brass: -20,
    percussion: -20,
  };

  for (let b = Math.floor(firstNoteTime * binRate) + 12; b < binCount - 10; b += 2) {
    const time = b / binRate;
    if (time - lastCueTime < 5.5) continue;

    let bestSec: SectionId | null = null;
    let bestScore = 0;

    for (const s of sections) {
      if (time - lastSectionCue[s] < 13) continue;
      const prevAvg =
        (sectionEnergyBins[s][Math.max(0, b - 10)] +
          sectionEnergyBins[s][Math.max(0, b - 6)] +
          sectionEnergyBins[s][Math.max(0, b - 3)]) / 3;
      const curr = sectionEnergyBins[s][b];
      const onset = sectionOnsetBins[s][b];
      const jump = curr - prevAvg;

      const weight = s === 'brass' || s === 'percussion' || s === 'soloist' ? 1.2 : 1.0;
      const score = (jump * 0.9 + onset * 0.65) * weight;

      if ((prevAvg < 0.25 && curr > 0.34 && score > bestScore) || (jump > 0.24 && curr > 0.44 && score > bestScore)) {
        bestScore = score;
        bestSec = s;
      }
    }

    if (bestSec && bestScore > 0.34) {
      cues.push({
        id: cueId++,
        time,
        section: bestSec,
        labelKo: SECTION_LABELS_KO[bestSec],
        intensity: Math.min(1, bestScore),
      });
      lastCueTime = time;
      lastSectionCue[bestSec] = time;
    }
  }

  return {
    duration,
    firstNoteTime,
    channelSections,
    beats,
    cues,
    sectionEnergyBins,
    sectionOnsetBins,
    sectionPitchBins,
    overallEnergyBins,
    binRate,
  };
}

export function sampleBin(bins: Float32Array, time: number, binRate: number): number {
  const f = time * binRate;
  const i0 = Math.max(0, Math.min(bins.length - 1, Math.floor(f)));
  const i1 = Math.max(0, Math.min(bins.length - 1, i0 + 1));
  const t = Math.max(0, Math.min(1, f - i0));
  return bins[i0] * (1 - t) + bins[i1] * t;
}

export function getDynamicMarking(energy: number): DynamicMarking {
  if (energy < 0.16) return 'pp';
  if (energy < 0.30) return 'p';
  if (energy < 0.48) return 'mp';
  if (energy < 0.66) return 'mf';
  if (energy < 0.84) return 'f';
  return 'ff';
}
