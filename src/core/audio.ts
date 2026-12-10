import { SettingsState, SubtitleItem } from '../types';

export type SoundId =
  | 'step'
  | 'door_open'
  | 'door_bang'
  | 'zombie_growl'
  | 'metal_drop'
  | 'consume'
  | 'hammer'
  | 'radio'
  | 'hit'
  | 'glass'
  | 'alarm'
  | 'gunshot'
  | 'ui';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private ambientOsc1: OscillatorNode | null = null;
  private ambientOsc2: OscillatorNode | null = null;
  private ambientMode: 'none' | 'day' | 'night' = 'none';
  private settings: SettingsState;
  public subtitles: SubtitleItem[] = [];

  constructor(settings: SettingsState) {
    this.settings = settings;
  }

  public updateSettings(settings: SettingsState): void {
    this.settings = settings;
    if (this.sfxGain) {
      this.sfxGain.gain.value = settings.sfxVolume;
    }
    if (this.musicGain) {
      this.musicGain.gain.value = settings.musicVolume * 0.25;
    }
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.settings.sfxVolume;
      this.musicGain.gain.value = this.settings.musicVolume * 0.25;
      this.sfxGain.connect(this.ctx.destination);
      this.musicGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setAmbient(mode: 'none' | 'day' | 'night'): void {
    if (this.ambientMode === mode) return;
    this.ambientMode = mode;
    if (!this.ctx || !this.musicGain) return;

    this.stopAmbient();
    if (mode === 'none') return;

    const now = this.ctx.currentTime;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';

    if (mode === 'day') {
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(55, now);
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(82.41, now);
      filter.frequency.setValueAtTime(180, now);
    } else {
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(43.65, now);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(46.2, now);
      filter.frequency.setValueAtTime(130, now);
    }

    const droneGain = this.ctx.createGain();
    droneGain.gain.setValueAtTime(0.001, now);
    droneGain.gain.linearRampToValueAtTime(0.35, now + 1.5);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(droneGain);
    droneGain.connect(this.musicGain);

    osc1.start();
    osc2.start();
    this.ambientOsc1 = osc1;
    this.ambientOsc2 = osc2;
  }

  private stopAmbient(): void {
    try {
      this.ambientOsc1?.stop();
      this.ambientOsc2?.stop();
    } catch {
      // ignore if already stopped
    }
    this.ambientOsc1 = null;
    this.ambientOsc2 = null;
  }

  public addSubtitle(text: string, duration = 2.6): void {
    if (!this.settings.subtitles) return;
    this.subtitles.push({ text, ttl: duration });
    if (this.subtitles.length > 4) {
      this.subtitles.shift();
    }
  }

  public update(dt: number): void {
    for (const sub of this.subtitles) {
      sub.ttl -= dt;
    }
    this.subtitles = this.subtitles.filter((s) => s.ttl > 0);
  }

  public play(id: SoundId, pan = 0, volumeScale = 1, subtitle?: string): void {
    if (subtitle) {
      const dir = pan < -0.25 ? ' (bên trái)' : pan > 0.25 ? ' (bên phải)' : '';
      this.addSubtitle(`${subtitle}${dir}`);
    }
    if (!this.ctx || !this.sfxGain || this.settings.sfxVolume <= 0.01) return;

    const now = this.ctx.currentTime;
    const clampedPan = Math.max(-1, Math.min(1, pan));
    const gainNode = this.ctx.createGain();
    gainNode.gain.value = Math.max(0.02, Math.min(1, volumeScale));

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(clampedPan, now);
      gainNode.connect(panner);
      panner.connect(this.sfxGain);
    } else {
      gainNode.connect(this.sfxGain);
    }

    switch (id) {
      case 'step':
        this.synthTone(gainNode, 'triangle', 95, 55, 0.06, 0.25);
        break;
      case 'door_open':
        this.synthTone(gainNode, 'sawtooth', 160, 230, 0.22, 0.22);
        break;
      case 'door_bang':
        this.synthTone(gainNode, 'square', 90, 35, 0.16, 0.45);
        this.synthNoise(gainNode, 0.12, 0.35, 420);
        break;
      case 'zombie_growl':
        this.synthTone(gainNode, 'sawtooth', 115, 72, 0.38, 0.3);
        break;
      case 'metal_drop':
        this.synthTone(gainNode, 'square', 680, 420, 0.18, 0.3);
        this.synthTone(gainNode, 'sine', 1020, 880, 0.2, 0.2);
        break;
      case 'consume':
        this.synthTone(gainNode, 'sine', 340, 520, 0.12, 0.25);
        break;
      case 'hammer':
        this.synthTone(gainNode, 'triangle', 260, 85, 0.11, 0.4);
        break;
      case 'radio':
        this.synthNoise(gainNode, 0.28, 0.25, 1800);
        this.synthTone(gainNode, 'sine', 880, 880, 0.08, 0.15);
        break;
      case 'hit':
        this.synthTone(gainNode, 'sawtooth', 180, 60, 0.11, 0.42);
        break;
      case 'glass':
        this.synthNoise(gainNode, 0.22, 0.4, 3400);
        this.synthTone(gainNode, 'sine', 1650, 920, 0.15, 0.22);
        break;
      case 'alarm':
        this.synthTone(gainNode, 'sawtooth', 440, 580, 0.35, 0.35);
        break;
      case 'gunshot':
        this.synthTone(gainNode, 'sawtooth', 220, 40, 0.14, 0.55);
        this.synthNoise(gainNode, 0.16, 0.55, 2800);
        break;
      case 'ui':
        this.synthTone(gainNode, 'sine', 520, 640, 0.06, 0.16);
        break;
    }
  }

  private synthTone(
    dest: AudioNode,
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    peak: number
  ): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.01);
    env.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(env);
    env.connect(dest);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private synthNoise(dest: AudioNode, duration: number, peak: number, cutoffHz: number): void {
    if (!this.ctx) return;
    const sampleCount = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoffHz;

    const now = this.ctx.currentTime;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(peak, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(dest);
    src.start(now);
  }
}
