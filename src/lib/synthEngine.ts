/**
 * Deterministic Web Audio API musical synthesizer for the built-in Studio Pack.
 * Plays exact time-indexed excerpts (e.g., 28s..36s) so every player hears the exact same
 * musical phrase simultaneously across all four segments of a round.
 */

interface TrackArrangement {
  bpm: number;
  rootMidi: number;
  swing?: number;
  meter?: 3 | 4;
  chords: number[][]; // semi-tone offsets from rootMidi per bar
  bassPattern: number[]; // step indices (16th notes) -> degree/offset or -1
  leadMotif: Array<{ step: number; offset: number; len: number }>;
  leadWave: OscillatorType;
  bassWave: OscillatorType;
  padVolume: number;
  drumStyle: 'four' | 'break' | 'lofi' | 'jazz' | 'waltz' | 'chip' | 'none';
}

const ARRANGEMENTS: Record<string, TrackArrangement> = {
  synthwave: {
    bpm: 108,
    rootMidi: 57, // A3
    chords: [
      [0, 3, 7, 10],
      [-4, 0, 3, 7],
      [-2, 2, 5, 10],
      [-5, -1, 2, 7],
    ],
    bassPattern: [0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 0, 10, 12, 0],
    leadMotif: [
      { step: 0, offset: 12, len: 2 },
      { step: 3, offset: 15, len: 2 },
      { step: 6, offset: 19, len: 3 },
      { step: 10, offset: 17, len: 2 },
      { step: 12, offset: 15, len: 4 },
    ],
    leadWave: 'sawtooth',
    bassWave: 'sawtooth',
    padVolume: 0.08,
    drumStyle: 'four',
  },
  chiptune: {
    bpm: 142,
    rootMidi: 60, // C4
    chords: [
      [0, 4, 7],
      [7, 11, 14],
      [9, 12, 16],
      [5, 9, 12],
    ],
    bassPattern: [0, 12, 0, 12, 7, 12, 7, 12, 0, 12, 0, 12, 5, 7, 12, 7],
    leadMotif: [
      { step: 0, offset: 12, len: 1 },
      { step: 2, offset: 16, len: 1 },
      { step: 4, offset: 19, len: 2 },
      { step: 6, offset: 24, len: 2 },
      { step: 8, offset: 21, len: 2 },
      { step: 10, offset: 19, len: 2 },
      { step: 12, offset: 16, len: 1 },
      { step: 14, offset: 19, len: 2 },
    ],
    leadWave: 'square',
    bassWave: 'triangle',
    padVolume: 0.03,
    drumStyle: 'chip',
  },
  lofi: {
    bpm: 78,
    rootMidi: 53, // F3
    swing: 0.08,
    chords: [
      [0, 4, 7, 11],
      [-3, 0, 4, 7],
      [2, 5, 9, 12],
      [-5, -1, 2, 5],
    ],
    bassPattern: [0, -1, -1, 0, -1, -1, 7, -1, -1, 0, -1, -1, 5, -1, 3, -1],
    leadMotif: [
      { step: 2, offset: 16, len: 3 },
      { step: 6, offset: 14, len: 2 },
      { step: 9, offset: 12, len: 4 },
      { step: 14, offset: 9, len: 2 },
    ],
    leadWave: 'triangle',
    bassWave: 'sine',
    padVolume: 0.11,
    drumStyle: 'lofi',
  },
  jazz: {
    bpm: 118,
    rootMidi: 58, // Bb3
    swing: 0.12,
    chords: [
      [2, 5, 9, 12],
      [-5, -1, 2, 5],
      [0, 4, 7, 11],
      [0, 3, 7, 10],
    ],
    bassPattern: [0, -1, -1, -1, 4, -1, -1, -1, 7, -1, -1, -1, 9, -1, -1, -1],
    leadMotif: [
      { step: 0, offset: 14, len: 2 },
      { step: 3, offset: 17, len: 1 },
      { step: 5, offset: 19, len: 3 },
      { step: 10, offset: 15, len: 2 },
      { step: 13, offset: 14, len: 2 },
    ],
    leadWave: 'triangle',
    bassWave: 'triangle',
    padVolume: 0.06,
    drumStyle: 'jazz',
  },
  disco: {
    bpm: 124,
    rootMidi: 62, // D4
    chords: [
      [0, 3, 7, 10],
      [-7, -4, 0, 3],
      [-5, -2, 2, 5],
      [-2, 2, 5, 9],
    ],
    bassPattern: [0, 12, -1, 0, 12, -1, 7, 10, 12, -1, 0, 12, -1, 5, 7, 10],
    leadMotif: [
      { step: 0, offset: 12, len: 1 },
      { step: 2, offset: 12, len: 1 },
      { step: 4, offset: 15, len: 2 },
      { step: 6, offset: 19, len: 2 },
      { step: 10, offset: 17, len: 1 },
      { step: 12, offset: 15, len: 2 },
      { step: 14, offset: 14, len: 2 },
    ],
    leadWave: 'sawtooth',
    bassWave: 'sawtooth',
    padVolume: 0.06,
    drumStyle: 'four',
  },
  house: {
    bpm: 126,
    rootMidi: 55, // G3
    chords: [
      [0, 3, 7, 10],
      [0, 3, 7, 10],
      [-4, 0, 3, 7],
      [-2, 2, 5, 9],
    ],
    bassPattern: [-1, -1, 0, -1, -1, 0, -1, 7, -1, -1, 0, -1, 3, -1, 5, -1],
    leadMotif: [
      { step: 2, offset: 12, len: 2 },
      { step: 6, offset: 15, len: 2 },
      { step: 11, offset: 19, len: 2 },
      { step: 14, offset: 17, len: 2 },
    ],
    leadWave: 'triangle',
    bassWave: 'sawtooth',
    padVolume: 0.09,
    drumStyle: 'four',
  },
  funk: {
    bpm: 106,
    rootMidi: 52, // E3
    chords: [
      [0, 4, 7, 10],
      [5, 9, 12, 15],
      [0, 4, 7, 10],
      [7, 11, 14, 17],
    ],
    bassPattern: [0, -1, 0, 3, -1, 4, -1, 7, -1, 10, -1, 7, 5, -1, 3, -1],
    leadMotif: [
      { step: 0, offset: 16, len: 1 },
      { step: 3, offset: 19, len: 1 },
      { step: 6, offset: 22, len: 2 },
      { step: 8, offset: 19, len: 1 },
      { step: 12, offset: 16, len: 1 },
      { step: 14, offset: 15, len: 1 },
    ],
    leadWave: 'square',
    bassWave: 'sawtooth',
    padVolume: 0.04,
    drumStyle: 'break',
  },
  ambient: {
    bpm: 64,
    rootMidi: 59, // B3
    chords: [
      [0, 4, 7, 11],
      [-5, -1, 4, 7],
      [-3, 0, 4, 9],
      [-8, -5, 0, 4],
    ],
    bassPattern: [0, -1, -1, -1, -1, -1, -1, -1, 0, -1, -1, -1, -1, -1, -1, -1],
    leadMotif: [
      { step: 0, offset: 19, len: 5 },
      { step: 6, offset: 16, len: 4 },
      { step: 11, offset: 14, len: 5 },
    ],
    leadWave: 'sine',
    bassWave: 'sine',
    padVolume: 0.14,
    drumStyle: 'none',
  },
  waltz: {
    bpm: 132,
    rootMidi: 60, // C4
    meter: 3,
    chords: [
      [0, 4, 7],
      [5, 9, 12],
      [7, 11, 14],
      [0, 4, 7],
    ],
    bassPattern: [0, -1, -1, -1, 7, -1, -1, -1, 7, -1, -1, -1],
    leadMotif: [
      { step: 0, offset: 12, len: 3 },
      { step: 4, offset: 16, len: 3 },
      { step: 8, offset: 19, len: 4 },
    ],
    leadWave: 'triangle',
    bassWave: 'triangle',
    padVolume: 0.06,
    drumStyle: 'waltz',
  },
  breakbeat: {
    bpm: 134,
    rootMidi: 50, // D3
    chords: [
      [0, 3, 7, 10],
      [-4, 0, 3, 7],
      [-7, -4, 0, 5],
      [-2, 2, 5, 10],
    ],
    bassPattern: [0, -1, 0, -1, -1, 7, -1, 10, 0, -1, -1, 0, 5, -1, 3, -1],
    leadMotif: [
      { step: 0, offset: 12, len: 1 },
      { step: 3, offset: 19, len: 2 },
      { step: 6, offset: 17, len: 1 },
      { step: 8, offset: 15, len: 2 },
      { step: 11, offset: 14, len: 2 },
      { step: 14, offset: 12, len: 2 },
    ],
    leadWave: 'sawtooth',
    bassWave: 'sawtooth',
    padVolume: 0.05,
    drumStyle: 'break',
  },
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class SynthEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private scheduleTimer: number | null = null;
  private activeSessionId = 0;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.7;
  private muted = false;
  private playing = false;

  ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);

      // Create reusable short noise buffer for snares & hi-hats
      const length = Math.floor(this.ctx.sampleRate * 0.25);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  async unlock(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }
    return ctx.state === 'running';
  }

  isUnlocked(): boolean {
    return this.ctx?.state === 'running';
  }

  setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  isPlaying(): boolean {
    return this.playing;
  }

  stop() {
    this.activeSessionId += 1;
    this.playing = false;
    if (this.scheduleTimer !== null) {
      window.clearTimeout(this.scheduleTimer);
      this.scheduleTimer = null;
    }
  }

  playSegment(preset: string, startSec: number, durationSec: number, onEnded?: () => void) {
    this.stop();
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') {
      return false;
    }

    const arrangement = ARRANGEMENTS[preset] || ARRANGEMENTS.synthwave;
    const sessionId = ++this.activeSessionId;
    this.playing = true;

    const stepsPerBar = arrangement.meter === 3 ? 12 : 16;
    const stepDur = 60 / arrangement.bpm / 4;
    const totalSteps = Math.max(1, Math.ceil(durationSec / stepDur));
    const startStepOffset = Math.floor(startSec / stepDur);

    const originCtxTime = ctx.currentTime + 0.04;
    let nextStepIdx = 0;

    const scheduleAhead = () => {
      if (this.activeSessionId !== sessionId || !this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      const lookahead = 0.25;

      while (nextStepIdx < totalSteps) {
        const scheduledBase = originCtxTime + nextStepIdx * stepDur;
        if (scheduledBase > now + lookahead) break;

        const absStep = startStepOffset + nextStepIdx;
        const barIdx = Math.floor(absStep / stepsPerBar);
        const stepInBar = absStep % stepsPerBar;
        const chordIdx = barIdx % arrangement.chords.length;
        const chord = arrangement.chords[chordIdx];

        // Vary arrangement across song sections so different segments sound like distinct parts of the track!
        const sectionPhase = Math.floor(barIdx / 4) % 4; // 0=intro groove, 1=verse, 2=chorus, 3=bridge

        const swingOffset = arrangement.swing && stepInBar % 2 === 1 ? stepDur * arrangement.swing : 0;
        const t = scheduledBase + swingOffset;

        // 1. Pad / Chords on start of each bar
        if (stepInBar === 0) {
          this.triggerPad(chord, arrangement.rootMidi, t, stepDur * stepsPerBar, arrangement.padVolume, sectionPhase);
        }

        // 2. Bassline
        const bassOffset = arrangement.bassPattern[stepInBar % arrangement.bassPattern.length];
        if (bassOffset !== undefined && bassOffset >= 0) {
          const octaveShift = sectionPhase === 3 ? 12 : 0;
          const chordRoot = chord[0];
          this.triggerBass(
            midiToFreq(arrangement.rootMidi - 12 + chordRoot + bassOffset + octaveShift),
            arrangement.bassWave,
            t,
            stepDur * 1.4
          );
        }

        // 3. Lead motif (plays with melodic variation in chorus/bridge)
        const note = arrangement.leadMotif.find((n) => n.step === stepInBar);
        if (note && sectionPhase !== 0) {
          const transpose = sectionPhase === 2 ? 12 : sectionPhase === 3 ? 7 : 0;
          const midi = arrangement.rootMidi + chord[0] + note.offset + (transpose === 12 ? 0 : transpose);
          const leadVol = sectionPhase === 2 ? 0.14 : 0.1;
          this.triggerLead(
            midiToFreq(midi),
            arrangement.leadWave,
            t,
            stepDur * note.len * 0.92,
            leadVol
          );
        } else if (note && sectionPhase === 0 && stepInBar % 4 === 0) {
          // Subtle teaser motif even in section 0
          this.triggerLead(
            midiToFreq(arrangement.rootMidi + chord[0] + note.offset),
            arrangement.leadWave,
            t,
            stepDur * note.len * 0.8,
            0.07
          );
        }

        // 4. Drums
        this.triggerDrums(arrangement.drumStyle, stepInBar, t);

        nextStepIdx += 1;
      }

      if (nextStepIdx < totalSteps) {
        this.scheduleTimer = window.setTimeout(scheduleAhead, 60);
      } else {
        const remainingMs = Math.max(0, (originCtxTime + durationSec - this.ctx.currentTime) * 1000);
        this.scheduleTimer = window.setTimeout(() => {
          if (this.activeSessionId === sessionId) {
            this.playing = false;
            onEnded?.();
          }
        }, remainingMs);
      }
    };

    scheduleAhead();
    return true;
  }

  private triggerPad(chord: number[], rootMidi: number, t: number, dur: number, vol: number, section: number) {
    if (!this.ctx || !this.masterGain) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = section === 2 ? 1600 : 950;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.08);
    gain.gain.setValueAtTime(vol * 0.85, t + Math.max(0.1, dur - 0.12));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    filter.connect(gain);
    gain.connect(this.masterGain);

    for (const semi of chord) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = midiToFreq(rootMidi + semi);
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
  }

  private triggerBass(freq: number, wave: OscillatorType, t: number, dur: number) {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = wave;
    osc.frequency.value = freq;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(wave === 'sawtooth' ? 900 : 480, t);
    filter.frequency.exponentialRampToValueAtTime(190, t + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private triggerLead(freq: number, wave: OscillatorType, t: number, dur: number, vol: number) {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = wave;
    osc.frequency.value = freq;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(wave === 'sine' ? 2800 : 2100, t);
    filter.frequency.exponentialRampToValueAtTime(700, t + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private triggerDrums(style: TrackArrangement['drumStyle'], step: number, t: number) {
    if (style === 'none') return;
    if (style === 'four') {
      if (step % 4 === 0) this.triggerKick(t, 0.28);
      if (step % 8 === 4) this.triggerSnare(t, 0.12);
      if (step % 4 === 2) this.triggerHat(t, 0.06, 0.06);
    } else if (style === 'break') {
      if (step === 0 || step === 10) this.triggerKick(t, 0.26);
      if (step === 4 || step === 12) this.triggerSnare(t, 0.14);
      if (step % 2 === 0) this.triggerHat(t, 0.045, 0.04);
    } else if (style === 'lofi') {
      if (step === 0 || step === 7) this.triggerKick(t, 0.2);
      if (step === 4 || step === 12) this.triggerSnare(t, 0.08);
      if (step % 2 === 0) this.triggerHat(t, 0.025, 0.03);
    } else if (style === 'jazz') {
      if (step === 0 || step === 6 || step === 10) this.triggerHat(t, 0.045, 0.07);
      if (step % 4 === 0) this.triggerHat(t, 0.05, 0.04);
      if (step === 0) this.triggerKick(t, 0.1);
    } else if (style === 'waltz') {
      if (step === 0) this.triggerKick(t, 0.16);
      if (step === 4 || step === 8) this.triggerHat(t, 0.04, 0.04);
    } else if (style === 'chip') {
      if (step % 4 === 0) this.triggerKick(t, 0.18);
      if (step % 8 === 4) this.triggerSnare(t, 0.09);
      if (step % 2 === 1) this.triggerHat(t, 0.03, 0.02);
    }
  }

  private triggerKick(t: number, vol: number) {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  private triggerSnare(t: number, vol: number) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.12);
  }

  private triggerHat(t: number, vol: number, dur: number) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 7200;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(t);
    src.stop(t + dur + 0.01);
  }

  // Short UI game feedback chimes
  playSfx(kind: 'correct' | 'wrong' | 'segment' | 'win') {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const freqs =
      kind === 'correct'
        ? [523.25, 659.25, 783.99]
        : kind === 'wrong'
          ? [220, 196]
          : kind === 'win'
            ? [523.25, 659.25, 783.99, 1046.5]
            : [440, 554.37];

    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = kind === 'wrong' ? 'sawtooth' : 'triangle';
      osc.frequency.value = f;
      const g = ctx.createGain();
      const start = t + i * 0.075;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(kind === 'wrong' ? 0.06 : 0.1, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.26);
    });
  }
}

export const synthEngine = new SynthEngine();
