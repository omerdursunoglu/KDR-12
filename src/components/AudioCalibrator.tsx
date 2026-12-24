import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Volume2, RotateCcw, Wand2 } from 'lucide-react';
import type { AudioConfig } from '../types';
import { AUDIO_PRESETS, AudioTriggerEngine, type AudioTriggerSample } from '../lib/audioTrigger';

interface AudioCalibratorProps {
  config: AudioConfig;
  onChange: (next: AudioConfig) => void;
  compact?: boolean;
  onTestDetected?: (db: number) => void;
}

const MAX_SLIDER_THRESH = 0.45;
const threshToDisplayPct = (t: number) => Math.min(100, Math.round(Math.sqrt(t / MAX_SLIDER_THRESH) * 100));

export const AudioCalibrator: React.FC<AudioCalibratorProps> = ({
  config,
  onChange,
  compact = false,
  onTestDetected,
}) => {
  const [testing, setTesting] = useState(false);
  const [autoCalibrating, setAutoCalibrating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sample, setSample] = useState<AudioTriggerSample>({
    level: 0,
    displayLevel: 0,
    noiseFloor: 0.008,
    db: -60,
    triggered: false,
  });
  const [testHits, setTestHits] = useState(0);
  const [lastPeakDb, setLastPeakDb] = useState<number | null>(null);
  const [flash, setFlash] = useState(false);
  const engineRef = useRef<AudioTriggerEngine | null>(null);
  const floorSamplesRef = useRef<number[]>([]);

  useEffect(() => {
    engineRef.current?.setConfig(config);
  }, [config]);

  useEffect(() => {
    return () => {
      engineRef.current?.stop();
      engineRef.current = null;
    };
  }, []);

  const ensureRunning = async () => {
    if (engineRef.current?.isRunning()) return true;
    setError(null);
    const engine = new AudioTriggerEngine(config);
    if (engineRef.current) return false;
    engineRef.current = engine;
    try {
      await engine.start(
        (db) => {
          setTestHits((h) => h + 1);
          setLastPeakDb(db);
          setFlash(true);
          window.setTimeout(() => setFlash(false), 260);
          onTestDetected?.(db);
        },
        (s) => {
          setSample(s);
          if (floorSamplesRef.current.length < 600) floorSamplesRef.current.push(s.level);
        },
      );
      if (engineRef.current !== engine) {
        engine.stop();
        return false;
      }
      setTesting(true);
      return true;
    } catch (err) {
      engineRef.current = null;
      setError(err instanceof Error ? err.message : 'Mikrofon açılamadı.');
      return false;
    }
  };

  const toggleMicTest = async () => {
    if (testing) {
      engineRef.current?.stop();
      engineRef.current = null;
      setTesting(false);
      return;
    }
    await ensureRunning();
  };

  const runAutoCalibrate = async () => {
    const ok = await ensureRunning();
    if (!ok) return;
    setAutoCalibrating(true);
    floorSamplesRef.current = [];
    window.setTimeout(() => {
      if (!engineRef.current) return;
      const vals = floorSamplesRef.current.sort((a, b) => a - b);
      // Use 85th percentile of quiet room ambient noise, set trigger slightly above it
      const ambient = vals.length > 0 ? vals[Math.floor(vals.length * 0.85)] : 0.015;
      const smart = Math.min(0.32, Math.max(0.04, Math.round(ambient * 2.1 * 200) / 200));
      onChange({ ...config, threshold: smart });
      setAutoCalibrating(false);
    }, 1200);
  };

  const applyPreset = (preset: AudioConfig['preset']) => {
    if (engineRef.current) {
      engineRef.current.stop();
      engineRef.current = null;
      setTesting(false);
      setAutoCalibrating(false);
    }
    const p = AUDIO_PRESETS[preset];
    onChange({
      preset,
      threshold: p.threshold,
      cooldownMs: p.cooldownMs,
    });
  };

  const levelPct = Math.min(100, Math.round(sample.displayLevel * 100));
  const floorPct = threshToDisplayPct(sample.noiseFloor);
  const threshPct = threshToDisplayPct(config.threshold);

  return (
    <div
      className={`rounded-xl border bg-[#12161B] ${flash ? 'border-[#D99B26]' : 'border-[#28323E]'} ${compact ? 'p-3' : 'p-4'}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Volume2 className="h-4 w-4 text-[#D99B26]" />
          <span className="text-xs font-semibold text-[#F1F5F9]">Ses Algılama</span>
        </div>
        <button
          type="button"
          onClick={toggleMicTest}
          className={`flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold btn-tactile ${
            testing
              ? 'bg-[#C94A4A]/20 text-[#FCA5A5] border border-[#C94A4A]/50'
              : 'bg-[#D99B26] text-[#0A0D10] hover:bg-[#E6AE3F]'
          }`}
        >
          {testing ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
          {testing ? 'Durdur' : 'Test Et'}
        </button>
      </div>

      {/* Presets */}
      <div className="mt-2.5 grid grid-cols-3 gap-1">
        {(Object.keys(AUDIO_PRESETS) as Array<AudioConfig['preset']>).map((key) => {
          const active = config.preset === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => applyPreset(key)}
              className={`min-h-[34px] rounded-lg border px-1.5 py-1 text-[10px] font-medium leading-tight btn-tactile ${
                active
                  ? 'border-[#D99B26] bg-[#D99B26]/15 text-[#F1F5F9]'
                  : 'border-[#28323E] bg-[#1A2028] text-[#96A2AF] hover:border-[#394656]'
              }`}
            >
              {AUDIO_PRESETS[key].label}
            </button>
          );
        })}
      </div>

      {/* Visually amplified live level meter */}
      <div className="mt-2.5">
        <div className="mb-1 flex items-center justify-between text-[11px] text-[#96A2AF]">
          <span className="font-mono-num text-[#F1F5F9]">{sample.db} dB</span>
          <span>
            Algılanan: <span className="font-mono-num font-bold text-[#D99B26]">{testHits}</span>
            {lastPeakDb !== null && (
              <span className="ml-1 font-mono-num text-[#96A2AF]">({lastPeakDb} dB)</span>
            )}
          </span>
        </div>
        <div className="relative h-5 w-full overflow-hidden rounded-md border border-[#28323E] bg-[#0A0D10]">
          <div className="absolute inset-y-0 left-0 bg-[#394656]/55" style={{ width: `${floorPct}%` }} />
          <div
            className={`absolute inset-y-0 left-0 transition-[width] duration-75 ${
              flash ? 'bg-[#D99B26]' : sample.level >= config.threshold ? 'bg-[#4E9A6F]' : 'bg-[#64748B]'
            }`}
            style={{ width: `${levelPct}%` }}
          />
          <div
            className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#D99B26]"
            style={{ left: `${threshPct}%` }}
          />
        </div>
      </div>

      {/* Ultra-low-capable sensitivity slider + 1-click Auto-Calibrate */}
      <div className="mt-2.5 space-y-2">
        <label className="block">
          <div className="mb-1 flex justify-between text-[11px] text-[#96A2AF]">
            <span>Tetik Eşiği (Sola çek = Daha Hassas)</span>
            <span className="font-mono-num text-[#F1F5F9]">{(config.threshold * 100).toFixed(1)}%</span>
          </div>
          <input
            type="range"
            min={0.01}
            max={0.4}
            step={0.005}
            value={config.threshold}
            onChange={(e) => onChange({ ...config, threshold: Number(e.target.value) })}
            className="h-2 w-full accent-[#D99B26]"
          />
        </label>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={autoCalibrating}
            onClick={runAutoCalibrate}
            className="flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#28323E] bg-[#1A2028] px-2.5 text-[11px] font-medium text-[#F1F5F9] hover:border-[#D99B26] disabled:opacity-60 btn-tactile"
          >
            <Wand2 className="h-3.5 w-3.5 text-[#D99B26]" />
            {autoCalibrating ? 'Sessizce ölçülüyor...' : 'Ortamı Otomatik Ayarla'}
          </button>

          {testHits > 0 && (
            <button
              type="button"
              onClick={() => {
                setTestHits(0);
                setLastPeakDb(null);
              }}
              className="flex h-[34px] items-center justify-center rounded-lg border border-[#28323E] bg-[#1A2028] px-2.5 text-[11px] text-[#96A2AF] hover:text-[#F1F5F9]"
              aria-label="Sayacı sıfırla"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mt-2 rounded-lg border border-[#C94A4A]/50 bg-[#C94A4A]/10 px-2.5 py-1.5 text-[11px] text-[#FCA5A5]">
          {error}
        </div>
      )}
    </div>
  );
};
