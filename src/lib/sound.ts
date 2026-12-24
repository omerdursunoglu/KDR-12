const keys = ['range-crack', 'range-pass', 'steel238923', 'steel237444', 'signal', 'tick', 'lock'] as const;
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
      const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
      for (const k of keys)
        fetch(`${base}sfx/${k}.wav`)
          .then((r) => r.arrayBuffer())
          .then((a) => ctx.decodeAudioData(a))
          .then((b) => this.buffers.set(k, b))
          .catch(() => {});
    }
    void this.ctx.resume().catch(() => {});
  }
  private play(key: Key, rate = 1, level = 0.7, metres = 0, pan = 0, offset = 0) {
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
    } else if (pan) {
      const stereo = c.createStereoPanner();
      stereo.pan.setValueAtTime(-pan, c.currentTime + offset);
      stereo.pan.linearRampToValueAtTime(pan, c.currentTime + offset + b.duration);
      s.connect(g).connect(stereo).connect(this.master);
    } else s.connect(g).connect(this.master);
    s.start(c.currentTime + offset + mix.delay);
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
  playForestHit(pan: number) {
    this.play('range-crack', 0.96, 0.48);
    this.play('range-pass', 1.02, 0.36, 0, pan || 0.2, 0.028);
  }
  private take = 0;
  impact(metres: number, pan: number) {
    this.take = (this.take + 1) % 3;
    // Keep the initial transient immediate. Let the short pass clear before the steel ring.
    this.play('range-crack', 1, 0.53);
    this.play('range-pass', 1, 0.42, 0, pan || 0.22, 0.032);
    this.play('steel238923', 1, 0.46, metres, pan, 0.103);
    this.play('steel237444', 1, [0.43, 0.36, 0.48][this.take], metres, pan, 0.103);
  }
}
export const soundEngine = new SoundEngine();
