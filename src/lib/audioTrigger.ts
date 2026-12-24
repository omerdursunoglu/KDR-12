import type { AudioConfig } from '../types';

export interface AudioTriggerSample {
  level: number; // 0..1 raw peak
  displayLevel: number; // 0..1 visually amplified meter level for distant mics
  noiseFloor: number; // 0..1 raw rolling floor
  db: number; // approx dBFS
  triggered: boolean;
}

export const AUDIO_PRESETS: Record<
  AudioConfig['preset'],
  Omit<AudioConfig, 'preset'> & { label: string; desc: string }
> = {
  voice_test: {
    label: 'Uzak "TAK" Testi',
    desc: 'Laptop 2–5 m karşıdayken ağızdan "TAK", alkış veya parmak şıklatma için yüksek hassasiyet.',
    threshold: 0.055,
    cooldownMs: 360,
  },
  dry_fire: {
    label: 'Kuru Tetik',
    desc: 'Metalik iğne/horoz sesi için keskin transient algılama.',
    threshold: 0.085,
    cooldownMs: 350,
  },
  quiet_room: {
    label: 'Çok Hassas',
    desc: 'Sessiz odada uzak ve kısık sesleri yakalamak için maksimum duyarlılık.',
    threshold: 0.025,
    cooldownMs: 300,
  },
};

/**
 * Web Audio microphone transient detector tuned for BOTH close dry-fire clicks
 * AND built-in laptop mics across a room (2–5 meters away).
 */
export class AudioTriggerEngine {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private data: Float32Array<ArrayBuffer> | null = null;
  private rafId: number | null = null;
  private lastTriggerAt = 0;
  private noiseFloor = 0.008;
  private config: AudioConfig;
  private onTrigger: ((peakDb: number, ts: number) => void) | null = null;
  private onMeter: ((sample: AudioTriggerSample) => void) | null = null;
  private running = false;

  constructor(config: AudioConfig) {
    this.config = { ...config };
  }

  public setConfig(config: AudioConfig) {
    this.config = { ...config };
  }

  public isRunning() {
    return this.running;
  }

  public getNoiseFloor() {
    return this.noiseFloor;
  }

  public async start(
    onTrigger: (peakDb: number, ts: number) => void,
    onMeter?: (sample: AudioTriggerSample) => void,
  ): Promise<void> {
    this.onTrigger = onTrigger;
    this.onMeter = onMeter || null;

    if (this.running) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(
        'Tarayıcı mikrofon erişimini engelledi. Mobil cihazda HTTPS bağlantısı veya localhost gerekir.',
      );
    }

    const useAgc = this.config.preset === 'voice_test' || this.config.preset === 'quiet_room';
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: false,
        autoGainControl: useAgc,
      },
      video: false,
    });

    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const source = ctx.createMediaStreamSource(stream);
    // Gentle high-pass cuts rumble/HVAC while preserving "TAK" voice punch & clicks
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(this.config.preset === 'dry_fire' ? 620 : 180, ctx.currentTime);

    // Extra +8dB soft preamp boost for distant laptop mics
    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(useAgc ? 2.4 : 1.7, ctx.currentTime);

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0;

    source.connect(hp);
    hp.connect(gainNode);
    gainNode.connect(analyser);

    this.stream = stream;
    this.ctx = ctx;
    this.analyser = analyser;
    this.data = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
    this.noiseFloor = 0.008;
    this.running = true;

    let ready = false;
    let quietSince = performance.now();
    const tick = () => {
      if (!this.running || !this.analyser || !this.data) return;
      this.analyser.getFloatTimeDomainData(this.data);

      let peak = 0;
      let sumSq = 0;
      for (let i = 0; i < this.data.length; i++) {
        const v = Math.abs(this.data[i]);
        if (v > peak) peak = v;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / this.data.length);
      const now = performance.now();

      // Adaptive noise floor (fast drop on silence, gentle rise on steady fan noise)
      if (rms < this.noiseFloor) {
        this.noiseFloor = this.noiseFloor * 0.88 + rms * 0.12;
      } else if (peak < this.config.threshold) {
        this.noiseFloor = this.noiseFloor * 0.985 + rms * 0.015;
      }

      const inCooldown = now - this.lastTriggerAt < this.config.cooldownMs;
      const db = peak > 0.00001 ? Math.max(-72, Math.round(20 * Math.log10(peak))) : -72;

      // Require peak over user threshold AND meaningful rise over steady background hum
      const aboveFloor = peak >= Math.max(this.config.threshold, this.noiseFloor * 5);

      let triggered = false;
      if (peak < Math.max(this.config.threshold * 0.62, this.noiseFloor * 3)) {
        if (now - quietSince >= 90) ready = true;
      } else quietSince = now;
      if (ready && !inCooldown && aboveFloor && peak > rms * 2.5) {
        triggered = true;
        this.lastTriggerAt = now;
        this.onTrigger?.(db, Date.now());
      }

      if (aboveFloor) ready = false;
      // Visually amplify meter with sqrt curve so distant laptop signals clearly move the bar
      const displayLevel = Math.min(1, Math.sqrt(peak / 0.45));

      this.onMeter?.({
        level: Math.min(1, peak),
        displayLevel,
        noiseFloor: Math.min(1, this.noiseFloor),
        db,
        triggered,
      });

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  public stop() {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
    this.analyser = null;
    this.data = null;
  }
}
