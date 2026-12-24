const keys = [
  'range-crack',
  'range-pass',
  'steel238923',
  'steel237444',
  'plate',
  'soft0.48',
  'soft1.92',
  'soft3.28',
  'signal',
  'tick',
  'lock',
  'steel_ping',
  'steel_knockdown',
  'brass_clink',
  'paper_hit',
  'target_drop',
] as const;

type Key = (typeof keys)[number];

const keyFiles: Record<Key, string> = {
  'range-crack': 'range-crack.wav',
  'range-pass': 'range-pass.wav',
  steel238923: 'steel238923.wav',
  steel237444: 'steel237444.wav',
  plate: 'plate.wav',
  'soft0.48': 'soft0.48.wav',
  'soft1.92': 'soft1.92.wav',
  'soft3.28': 'soft3.28.wav',
  signal: 'signal.wav',
  tick: 'tick.wav',
  lock: 'lock.wav',
  steel_ping: 'steel_ping.mp3',
  steel_knockdown: 'steel_knockdown.mp3',
  brass_clink: 'brass_clink.mp3',
  paper_hit: 'paper_hit.mp3',
  target_drop: 'target_drop.mp3',
};

export type SteelSoundId = 'classic' | 'heavy_plate' | 'crisp_ping' | 'knockdown' | 'distant_rifle';
export type ForestSoundId = 'rifle_body' | 'subsonic' | 'rifle_only' | 'steel_confirm' | 'dry_tick';

export const STEEL_SOUNDS: { id: SteelSoundId; label: string }[] = [
  { id: 'classic', label: 'Klasik Poligon' },
  { id: 'heavy_plate', label: 'Ağır Çelik' },
  { id: 'crisp_ping', label: 'Keskin Ping' },
  { id: 'knockdown', label: 'Devrilen Çelik' },
  { id: 'distant_rifle', label: 'Uzak Tüfek' },
];

export const FOREST_SOUNDS: { id: ForestSoundId; label: string }[] = [
  { id: 'rifle_body', label: 'Tüfek + Vuruş' },
  { id: 'subsonic', label: 'Tok / Bastırılmış' },
  { id: 'rifle_only', label: 'Yalnız Tüfek' },
  { id: 'steel_confirm', label: 'Çelik Onay' },
  { id: 'dry_tick', label: 'Sade Klik' },
];

export function distanceMix(metres: number) {
  return { delay: metres / 343, cutoff: 16000 / (1 + metres * 0.038), gain: Math.sqrt(12 / (metres + 5)) };
}

class SoundEngine {
  private ctx?: AudioContext;
  private buffers = new Map<Key, AudioBuffer>();
  private master?: GainNode;
  private level = 1;
  private active = true;
  public steelProfile: SteelSoundId = 'classic';
  public forestProfile: ForestSoundId = 'rifle_body';

  get enabled() {
    return this.active;
  }
  set enabled(v: boolean) {
    this.active = v;
    this.apply();
  }
  set volume(v: number) {
    this.level = Math.max(0, Math.min(2, v / 100));
    this.apply();
  }
  private apply() {
    if (this.master && this.ctx)
      this.master.gain.setTargetAtTime(this.active ? this.level : 0, this.ctx.currentTime, 0.012);
  }
  unlock() {
    if (!window.AudioContext) return;
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext());
      this.master = ctx.createGain();
      this.master.gain.value = this.active ? this.level : 0;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -5;
      limiter.knee.value = 4;
      limiter.ratio.value = 15;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.13;
      this.master.connect(limiter).connect(ctx.destination);
      const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
      for (const k of keys)
        fetch(`${base}sfx/${keyFiles[k]}`)
          .then((r) => r.arrayBuffer())
          .then((a) => ctx.decodeAudioData(a))
          .then((b) => this.buffers.set(k, b))
          .catch(() => {});
    }
    void this.ctx.resume().catch(() => {});
  }
  private play(key: Key, rate = 1, level = 0.7, metres = 0, pan = 0, offset = 0, maxCutoff = 0) {
    const c = this.ctx,
      b = this.buffers.get(key);
    if (!this.active || !c || !b || !this.master) return;
    const s = c.createBufferSource(),
      g = c.createGain();
    s.buffer = b;
    s.playbackRate.value = rate;
    g.gain.value = level;
    const mix = distanceMix(metres);
    let node: AudioNode = s;
    if (metres || maxCutoff) {
      const tone = c.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.value = maxCutoff && metres ? Math.min(mix.cutoff, maxCutoff) : maxCutoff || mix.cutoff;
      tone.Q.value = -3;
      if (metres) g.gain.value = level * mix.gain;
      node = node.connect(tone);
    }
    node = node.connect(g);
    if (pan && metres) {
      const stereo = c.createStereoPanner();
      stereo.pan.value = pan;
      node.connect(stereo).connect(this.master);
    } else if (pan) {
      const stereo = c.createStereoPanner();
      stereo.pan.setValueAtTime(-pan, c.currentTime + offset);
      stereo.pan.linearRampToValueAtTime(pan, c.currentTime + offset + b.duration);
      node.connect(stereo).connect(this.master);
    } else {
      node.connect(this.master);
    }
    s.start(c.currentTime + offset + (metres ? mix.delay : 0));
  }
  playCountdownTick() {
    this.play('tick', 1, 0.42);
  }
  playStartBeep() {
    this.play('signal');
  }
  playErrorBuzz() {
    this.play('signal', 0.5);
  }
  playRangeHorn() {
    this.play('lock');
  }
  private take = 0;
  playForestHit(pan: number, profile: ForestSoundId = this.forestProfile) {
    this.take = (this.take + 1) % 3;
    const softKeys: Key[] = ['soft0.48', 'soft1.92', 'soft3.28'];
    const soft = softKeys[this.take];
    const dir = pan || 0.2;
    switch (profile) {
      case 'subsonic':
        this.play('range-pass', 0.85, 0.28, 0, dir, 0.01, 2800);
        this.play(soft, 0.92 + this.take * 0.04, 0.72, 10, dir, 0.032, 3200);
        this.play('paper_hit', 0.82, 0.34, 10, dir, 0.042, 2400);
        break;
      case 'rifle_only':
        this.play('range-crack', 0.96 + this.take * 0.03, 0.56);
        this.play('range-pass', 1.0 + this.take * 0.04, 0.4, 0, dir, 0.028);
        break;
      case 'steel_confirm':
        this.play('range-crack', 0.97, 0.46);
        this.play('range-pass', 1.03, 0.32, 0, dir, 0.026);
        this.play('steel_ping', 1.0 + this.take * 0.025, 0.52, 10, dir, 0.088);
        break;
      case 'dry_tick':
        this.play('tick', 1.02, 0.46);
        break;
      case 'rifle_body':
      default:
        this.play('range-crack', 0.96 + this.take * 0.02, 0.5);
        this.play('range-pass', 1.02, 0.38, 0, dir, 0.028);
        this.play(soft, 0.96 + this.take * 0.03, 0.58, 10, dir, 0.085);
        break;
    }
  }
  impact(metres: number, pan: number, profile: SteelSoundId = this.steelProfile) {
    this.take = (this.take + 1) % 3;
    switch (profile) {
      case 'heavy_plate':
        this.play('range-crack', 0.92, 0.5);
        this.play('plate', 0.88 + this.take * 0.03, 0.62, metres, pan, 0.082);
        this.play('steel237444', 0.82, 0.42, metres, pan, 0.09);
        break;
      case 'crisp_ping':
        this.play('range-crack', 1.03, 0.45);
        this.play('steel_ping', 0.98 + this.take * 0.035, 0.64, metres, pan, 0.075);
        this.play('brass_clink', 1.0, 0.32, 0, pan || 0.25, 0.16);
        break;
      case 'knockdown':
        this.play('range-crack', 0.95, 0.48);
        this.play('steel_knockdown', 0.96 + this.take * 0.03, 0.65, metres, pan, 0.078);
        this.play('target_drop', 1.0, 0.4, metres, pan, 0.22);
        break;
      case 'distant_rifle':
        this.play('range-crack', 0.88 + this.take * 0.03, 0.62);
        this.play('range-pass', 0.95, 0.46, 0, pan || 0.22, 0.03);
        this.play('steel238923', 0.9, 0.34, Math.max(metres, 25), pan, 0.14, 4800);
        break;
      case 'classic':
      default:
        // Keep the initial transient immediate. Let the short pass clear before the steel ring.
        this.play('range-crack', 1, 0.53);
        this.play('range-pass', 1, 0.42, 0, pan || 0.22, 0.032);
        this.play('steel238923', 1, 0.46, metres, pan, 0.103);
        this.play('steel237444', 1, [0.43, 0.36, 0.48][this.take], metres, pan, 0.103);
        break;
    }
  }
}
export const soundEngine = new SoundEngine();
