const keys = [
  'range-pass',
  'steel238923',
  'steel237444',
  'plate',
  'soft0.48',
  'soft1.92',
  'soft3.28',
  'body-heavy',
  'body-mid',
  'body-snap',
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
  'range-pass': 'range-pass.wav',
  steel238923: 'steel238923.wav',
  steel237444: 'steel237444.wav',
  plate: 'plate.wav',
  'soft0.48': 'soft0.48.wav',
  'soft1.92': 'soft1.92.wav',
  'soft3.28': 'soft3.28.wav',
  'body-heavy': 'body-heavy.wav',
  'body-mid': 'body-mid.wav',
  'body-snap': 'body-snap.wav',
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
export type ForestSoundId = 'body_entry' | 'rifle_body' | 'heavy_body' | 'rifle_only' | 'steel_confirm';

export const STEEL_SOUNDS: { id: SteelSoundId; label: string }[] = [
  { id: 'classic', label: 'Klasik Poligon' },
  { id: 'heavy_plate', label: 'Ağır Çelik' },
  { id: 'crisp_ping', label: 'Keskin Ping' },
  { id: 'knockdown', label: 'Devrilen Çelik' },
  { id: 'distant_rifle', label: 'Uzak Tüfek' },
];

export const FOREST_SOUNDS: { id: ForestSoundId; label: string }[] = [
  { id: 'body_entry', label: 'Gövde Vuruşu' },
  { id: 'rifle_body', label: 'Tüfek + Gövde' },
  { id: 'heavy_body', label: 'Ağır Tok Darbe' },
  { id: 'rifle_only', label: 'Yalnız Tüfek' },
  { id: 'steel_confirm', label: 'Çelik Onay' },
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
  public forestProfile: ForestSoundId = 'body_entry';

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
    const bodyKeys: Key[] = ['body-snap', 'body-mid', 'body-heavy'];
    const rawSoftKeys: Key[] = ['soft0.48', 'soft1.92', 'soft3.28'];
    const body = bodyKeys[this.take];
    const soft = rawSoftKeys[this.take];
    const dir = pan || 0.2;
    switch (profile) {
      case 'rifle_body':
        // Crisp real gunshot transient + directional bullet flyby + immediate realistic body entry impact
        this.play('steel238923', 1.04 + this.take * 0.03, 0.62, 0, 0, 0, 5200);
        this.play('range-pass', 1.05, 0.46, 0, dir, 0.015);
        this.play(body, 0.96 + this.take * 0.04, 0.95, 0, dir, 0.038);
        this.play(soft, 0.95, 0.52, 0, dir, 0.042);
        break;
      case 'heavy_body':
        // Deep close-range chest/torso thud with muffled punch
        this.play('range-pass', 0.88, 0.34, 0, dir, 0.008, 2800);
        this.play('body-heavy', 0.88 + this.take * 0.04, 1.0, 0, dir, 0.014, 3400);
        this.play(soft, 0.86, 0.68, 0, dir, 0.02, 2600);
        this.play('paper_hit', 0.82, 0.38, 0, dir, 0.024, 2100);
        break;
      case 'rifle_only':
        this.play('steel238923', 0.98 + this.take * 0.03, 0.82, 0, 0, 0, 9000);
        this.play('range-pass', 1.0 + this.take * 0.04, 0.55, 0, dir, 0.024);
        break;
      case 'steel_confirm':
        this.play('steel238923', 1.02, 0.55, 0, 0, 0, 6200);
        this.play('range-pass', 1.03, 0.36, 0, dir, 0.02);
        this.play('steel_ping', 1.0 + this.take * 0.025, 0.62, 10, dir, 0.068);
        break;
      case 'body_entry':
      default:
        // Direct close-range realistic bullet-into-body entry recordings (rotated across 3 takes)
        this.play('range-pass', 1.08, 0.42, 0, dir, 0.0);
        this.play(body, 0.98 + this.take * 0.04, 1.0, 0, dir, 0.016);
        this.play(soft, 1.0, 0.62, 0, dir, 0.02);
        this.play('body-heavy', 0.94, 0.42, 0, dir, 0.024, 1200);
        break;
    }
  }
  impact(metres: number, pan: number, profile: SteelSoundId = this.steelProfile) {
    this.take = (this.take + 1) % 3;
    switch (profile) {
      case 'heavy_plate':
        this.play('range-pass', 0.96, 0.45, 0, pan || 0.2, 0.012);
        this.play('plate', 0.88 + this.take * 0.03, 0.78, metres, pan, 0.035);
        this.play('steel237444', 0.82, 0.55, metres, pan, 0.045);
        break;
      case 'crisp_ping':
        this.play('range-pass', 1.06, 0.42, 0, pan || 0.2, 0.01);
        this.play('steel_ping', 0.98 + this.take * 0.035, 0.76, metres, pan, 0.035);
        this.play('brass_clink', 1.0, 0.42, 0, pan || 0.25, 0.12);
        break;
      case 'knockdown':
        this.play('range-pass', 0.98, 0.42, 0, pan || 0.2, 0.01);
        this.play('steel_knockdown', 0.96 + this.take * 0.03, 0.78, metres, pan, 0.038);
        this.play('target_drop', 1.0, 0.52, metres, pan, 0.18);
        break;
      case 'distant_rifle':
        this.play('range-pass', 0.95, 0.55, 0, pan || 0.22, 0.01);
        this.play('steel238923', 0.9 + this.take * 0.03, 0.78, Math.max(metres, 18), pan, 0.045, 5800);
        break;
      case 'classic':
      default:
        this.play('range-pass', 1, 0.5, 0, pan || 0.22, 0.012);
        this.play('steel238923', 1, 0.65, metres, pan, 0.045);
        this.play('steel237444', 1, [0.55, 0.46, 0.6][this.take], metres, pan, 0.045);
        break;
    }
  }
}
export const soundEngine = new SoundEngine();
