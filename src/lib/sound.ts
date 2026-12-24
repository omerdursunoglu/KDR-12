const keys = ['steel238923', 'steel237444', 'signal', 'tick', 'lock'] as const;
type Key = (typeof keys)[number];
export function distanceMix(metres: number) {
  return { delay: metres / 343, cutoff: 16000 / (1 + metres * 0.038), gain: Math.sqrt(12 / (metres + 5)) };
}
class SoundEngine {
  private ctx?: AudioContext;
  private buffers = new Map<Key, AudioBuffer>();
  private master?: GainNode;
  private level = 1;
  private active = true;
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
    if (!this.enabled || !window.AudioContext) return;
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext());
      this.master = ctx.createGain();
      this.master.gain.value = this.level;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -5;
      limiter.knee.value = 4;
      limiter.ratio.value = 15;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.13;
      this.master.connect(limiter).connect(ctx.destination);
      for (const k of keys)
        fetch('/sfx/' + k + '.wav')
          .then((r) => r.arrayBuffer())
          .then((a) => ctx.decodeAudioData(a))
          .then((b) => this.buffers.set(k, b))
          .catch(() => {});
    }
    void this.ctx.resume().catch(() => {});
  }
  private play(key: Key, rate = 1, level = 0.7, metres = 0, pan = 0) {
    const c = this.ctx,
      b = this.buffers.get(key);
    if (!this.enabled || !c || !b || !this.master) return;
    const s = c.createBufferSource(),
      g = c.createGain();
    s.buffer = b;
    s.playbackRate.value = rate;
    g.gain.value = level;
    const mix = distanceMix(metres);
    if (metres) {
      const tone = c.createBiquadFilter(),
        stereo = c.createStereoPanner();
      tone.type = 'lowpass';
      tone.frequency.value = mix.cutoff;
      tone.Q.value = -3;
      g.gain.value = level * mix.gain;
      stereo.pan.value = pan;
      s.connect(tone).connect(g).connect(stereo).connect(this.master);
    } else s.connect(g).connect(this.master);
    s.start(c.currentTime + mix.delay);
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
  impact(metres: number, pan: number) {
    this.take = (this.take + 1) % 3;
    this.play('steel238923', 1, 0.68, metres, pan);
    this.play('steel237444', 1, [0.44, 0.32, 0.52][this.take], metres, pan);
  }
}
export const soundEngine = new SoundEngine();
