import { Sequencer, WorkletSynthesizer } from 'spessasynth_lib';
import type { SectionId } from '../data/repertoire';

/** Synthesizes a realistic 2.2s Seoul Arts Center shoebox/vineyard hall impulse response */
function createConcertHallIR(ctx: AudioContext, durationSec = 2.25): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * durationSec);
  const buffer = ctx.createBuffer(2, length, rate);

  const earlyTapTimesMs = [14, 23, 31, 44, 58, 72, 91];
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lpState = 0;

    for (const ms of earlyTapTimesMs) {
      const idx = Math.floor(((ms + ch * 2.7) / 1000) * rate);
      if (idx < length) {
        data[idx] += (ch === 0 ? 1 : -1) * 0.24 * Math.exp(-ms / 85);
      }
    }

    for (let i = 0; i < length; i++) {
      const t = i / rate;
      // Smooth onset after pre-delay (~18ms)
      const preDelay = Math.min(1, Math.max(0, (t - 0.018) / 0.045));
      const env = preDelay * Math.exp(-t * 2.35);
      const white = Math.random() * 2 - 1;
      // Cedar hall high-frequency absorption low-pass
      const alpha = Math.max(0.08, 0.42 * Math.exp(-t * 0.8));
      lpState = lpState + alpha * (white - lpState);
      data[i] += lpState * env * 0.28;
    }
  }
  return buffer;
}

export class OrchestraAudioEngine {
  private ctx: AudioContext | null = null;
  private synth: WorkletSynthesizer | null = null;
  private sequencer: Sequencer | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(256));
  private timeData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(256));

  private soundFontLoaded = false;
  private initPromise: Promise<void> | null = null;
  private channelSections: Record<number, SectionId> = {};
  private sectionGains: Record<SectionId, number> = {
    strings: 1,
    soloist: 1,
    woodwinds: 1,
    brass: 1,
    percussion: 1,
  };
  private masterExpression = 1.0;

  async ensureInitialized(onProgress?: (label: string) => void): Promise<void> {
    if (this.soundFontLoaded && this.ctx && this.synth && this.sequencer) {
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      return;
    }
    if (this.initPromise) {
      await this.initPromise;
      return;
    }

    this.initPromise = (async () => {
      onProgress?.('콘서트홀 음향 엔진 초기화 중...');
      const ctx = new AudioContext({ latencyHint: 'interactive' });
      this.ctx = ctx;

      await ctx.audioWorklet.addModule('/spessasynth_processor.min.js');
      const synth = new WorkletSynthesizer(ctx);
      this.synth = synth;

      // Acoustic bus: Dry + Concert Hall Convolver -> Warmth Shelf -> Mastering Limiter -> Analyser -> Output
      const masterGain = ctx.createGain();
      masterGain.gain.value = 0.92;
      this.masterGain = masterGain;

      const dryGain = ctx.createGain();
      dryGain.gain.value = 0.86;
      this.dryGain = dryGain;

      const wetGain = ctx.createGain();
      wetGain.gain.value = 0.34;
      this.wetGain = wetGain;

      const convolver = ctx.createConvolver();
      convolver.buffer = createConcertHallIR(ctx);

      const warmthFilter = ctx.createBiquadFilter();
      warmthFilter.type = 'lowshelf';
      warmthFilter.frequency.value = 195;
      warmthFilter.gain.value = 3.2;

      const presenceFilter = ctx.createBiquadFilter();
      presenceFilter.type = 'peaking';
      presenceFilter.frequency.value = 2400;
      presenceFilter.Q.value = 0.85;
      presenceFilter.gain.value = 1.8;

      const airSmoothing = ctx.createBiquadFilter();
      airSmoothing.type = 'lowpass';
      airSmoothing.frequency.value = 13500;
      airSmoothing.Q.value = 0.7;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -11;
      compressor.knee.value = 14;
      compressor.ratio.value = 3.0;
      compressor.attack.value = 0.006;
      compressor.release.value = 0.22;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.78;
      this.analyser = analyser;
      this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.timeData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

      synth.connect(dryGain);
      synth.connect(convolver);
      dryGain.connect(warmthFilter);
      convolver.connect(wetGain);
      wetGain.connect(warmthFilter);
      warmthFilter.connect(presenceFilter);
      presenceFilter.connect(airSmoothing);
      airSmoothing.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(analyser);
      analyser.connect(ctx.destination);

      onProgress?.('오케스트라 사운드뱅크 로딩 중 (GeneralUser GS)...');
      const sfResp = await fetch('/audio/GeneralUser-GS.sf2');
      if (!sfResp.ok) throw new Error('사운드폰트(/audio/GeneralUser-GS.sf2)를 불러올 수 없습니다.');
      const sfBuf = await sfResp.arrayBuffer();
      await synth.soundBankManager.addSoundBank(sfBuf, 'main');
      await synth.isReady;

      const seq = new Sequencer(synth, { skipToFirstNoteOn: false, initialPlaybackRate: 1.0 });
      seq.loopCount = 0;
      this.sequencer = seq;
      this.soundFontLoaded = true;
    })();

    try {
      await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      throw err;
    }
  }

  async loadMidi(
    midiBuffer: ArrayBuffer,
    channelSections: Record<number, SectionId>,
    startTime = 0
  ): Promise<void> {
    await this.ensureInitialized();
    if (!this.sequencer || !this.synth) return;

    this.channelSections = channelSections;
    this.resetSectionGains();

    // Clone buffer because postMessage may transfer/detach ArrayBuffer
    const copy = midiBuffer.slice(0);
    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      this.sequencer!.eventHandler.addEvent('songChange', 'sac-song-change', () => {
        finish();
      });
      this.sequencer!.loadNewSongList([{ binary: copy }]);
      setTimeout(finish, 450);
    });

    if (startTime > 0.1) {
      this.sequencer.currentTime = startTime;
    }
    this.applyChannelGains();
  }

  async play(): Promise<void> {
    if (!this.ctx || !this.sequencer) return;
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    this.sequencer.play();
  }

  pause(): void {
    this.sequencer?.pause();
  }

  stop(): void {
    if (!this.sequencer) return;
    this.sequencer.pause();
    this.sequencer.currentTime = 0;
  }

  seek(seconds: number): void {
    if (!this.sequencer) return;
    this.sequencer.currentTime = Math.max(0, seconds);
  }

  setPlaybackRate(rate: number): void {
    if (!this.sequencer) return;
    this.sequencer.playbackRate = Math.max(0.75, Math.min(1.3, rate));
  }

  get currentTime(): number {
    return this.sequencer?.currentHighResolutionTime ?? 0;
  }

  get isPlaying(): boolean {
    return this.sequencer ? !this.sequencer.paused : false;
  }

  get isFinished(): boolean {
    return this.sequencer?.isFinished ?? false;
  }

  get activeVoices(): number {
    return this.synth?.voiceCount ?? 0;
  }

  setSectionGain(section: SectionId, gain: number): void {
    this.sectionGains[section] = Math.max(0.2, Math.min(1.35, gain));
    this.applyChannelGains();
  }

  setMasterExpression(expr: number): void {
    this.masterExpression = Math.max(0.65, Math.min(1.22, expr));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0.88 * this.masterExpression, this.ctx.currentTime, 0.08);
    }
    if (this.wetGain && this.ctx) {
      const wet = 0.28 + Math.max(0, this.masterExpression - 0.8) * 0.28;
      this.wetGain.gain.setTargetAtTime(wet, this.ctx.currentTime, 0.12);
    }
  }

  resetSectionGains(): void {
    this.sectionGains = { strings: 1, soloist: 1, woodwinds: 1, brass: 1, percussion: 1 };
    this.masterExpression = 1.0;
    this.applyChannelGains();
  }

  private applyChannelGains(): void {
    if (!this.synth) return;
    const channels = this.synth.midiChannels;
    for (let ch = 0; ch < Math.min(16, channels.length); ch++) {
      const sec = this.channelSections[ch] ?? (ch === 9 ? 'percussion' : 'strings');
      channels[ch].setSystemParameter('gain', this.sectionGains[sec]);
    }
  }

  /** Returns live { rms, bass, mid, high } normalized 0..1 from the WebAudio Analyser */
  getSpectrumEnergy(): { rms: number; bass: number; mid: number; high: number } {
    if (!this.analyser) return { rms: 0, bass: 0, mid: 0, high: 0 };
    this.analyser.getByteFrequencyData(this.freqData);
    this.analyser.getByteTimeDomainData(this.timeData);

    let sumSq = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      const v = (this.timeData[i] - 128) / 128;
      sumSq += v * v;
    }
    const rms = Math.min(1, Math.sqrt(sumSq / this.timeData.length) * 2.4);

    let bass = 0;
    let mid = 0;
    let high = 0;
    const n = this.freqData.length;
    for (let i = 0; i < n; i++) {
      const v = this.freqData[i] / 255;
      if (i < 10) bass += v;
      else if (i < 48) mid += v;
      else high += v;
    }
    return {
      rms,
      bass: Math.min(1, bass / 10),
      mid: Math.min(1, mid / 38),
      high: Math.min(1, high / Math.max(1, n - 48)),
    };
  }

  /** Subtle warm woody podium tap / harmonic shimmer for tactile conducting feel */
  playBeatTap(isDownbeat: boolean, sublime: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isDownbeat ? (sublime ? 330 : 280) : 220, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.045);

    const vol = isDownbeat ? (sublime ? 0.032 : 0.02) : 0.012;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  /** Soft warm concert bell / resonance chime when landing a section cue */
  playCueResonance(intensity = 0.7): void {
    if (!this.ctx || !this.wetGain || !this.dryGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.14);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.032 * intensity, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    osc.connect(gain);
    gain.connect(this.wetGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  /** Warm procedural Concert Hall Curtain Call Applause */
  playConcertApplause(durationSec = 4.2): void {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const t = i / ctx.sampleRate;
        const swell = Math.min(1, t / 0.65) * Math.min(1, Math.max(0, (durationSec - t) / 1.4));
        // Rapidly modulated crowd clap bursts
        const burst = 0.65 + 0.35 * Math.sin(t * 21 + ch * 1.4) * Math.sin(t * 7.3);
        data[i] = (Math.random() * 2 - 1) * swell * burst * 0.22;
      }
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1450;
    bp.Q.value = 0.65;

    const g = ctx.createGain();
    g.gain.value = 0.85;

    src.connect(bp);
    bp.connect(g);
    if (this.wetGain) g.connect(this.wetGain);
    g.connect(this.masterGain);
    src.start(now);
  }
}
