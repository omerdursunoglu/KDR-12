import { Level } from './components/Level';
import { preference, setting } from './lib/settings';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Play,
  Square,
  RotateCcw,
  QrCode,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  History,
  SlidersHorizontal,
  Mic,
  Smartphone,
  Trees,
  Timer,
  ScanLine,
  Focus,
  Layers,
  AudioLines,
  ChevronRight,
  Infinity as Infinite,
  Minus,
  Plus,
  Radio,
  Trash2,
} from 'lucide-react';
import { series } from './data/drills';
import type {
  AudioConfig,
  DrillConfig,
  DrillPhase,
  InputMode,
  LatencyStats,
  LiveDrillSnapshot,
  SafetyChecklistState,
  SequenceStep,
  SessionReport,
  ShotOutcome,
  ShotRecord,
  TriggerSource,
} from './types';
import { DRILL_MAP, DRILLS } from './data/drills';
import { RangeViewport } from './scene/RangeViewport';
import { SafetyGateModal } from './components/SafetyGateModal';
import { AudioCalibrator } from './components/AudioCalibrator';
import { QrConnectModal } from './components/QrConnectModal';
import { ReportView } from './components/ReportView';
import { MobileRemote } from './components/MobileRemote';
import { AudioTriggerEngine } from './lib/audioTrigger';
import { RoomSyncClient, type RemoteCommandPayload, type RemoteTriggerPayload } from './lib/sync';
import {
  FOREST_SOUNDS,
  STEEL_SOUNDS,
  soundEngine,
  type ForestSoundId,
  type SteelSoundId,
} from './lib/sound';
import { clearReports, loadReports, saveReport } from './lib/storage';
import { AdminPanel } from './components/AdminPanel';
import { isAdminRoute, loadAdminConfig, saveAdminConfig, type AdminConfig } from './lib/admin';
import { WelcomeGate } from './components/WelcomeGate';
import { isWelcomeAuthenticated } from './lib/access';

const DEFAULT_SAFETY: SafetyChecklistState = {
  magRemoved: false,
  chamberChecked: false,
  roomClear: false,
  ammoIsolated: false,
  safeDirection: false,
  fourRulesAccepted: false,
  voiceTestOnly: true,
};

function getInitialRoomCode(): string {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get('room');
  if (fromUrl)
    return fromUrl
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function computeStdDev(values: number[]): number | null {
  if (values.length < 2) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

export const App: React.FC = () => {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const [role, setRole] = useState<'host' | 'remote'>(params.get('role') === 'remote' ? 'remote' : 'host');
  const [welcomeAuthed, setWelcomeAuthed] = useState<boolean>(() => isWelcomeAuthenticated());
  const [roomId] = useState<string>(() => getInitialRoomCode());

  const [selectedDrillId, setSelectedDrillId] = useState<DrillConfig['id']>('rail_range');
  const [inputMode, setInputMode] = useState<InputMode>('touch');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(() => window.innerWidth > 760);
  const [immersive, setImmersive] = useState(false);
  const [speed, setSpeed] = useState(() => preference('speed', 3, 5, 5));
  const [volume, setVolume] = useState(() => preference('volume', 0, 200, 125));
  const [flow, setFlow] = useState(() => preference('flow', 50, 150, 100));
  const [adminView, setAdminView] = useState<boolean>(() => isAdminRoute());
  const [adminConfig, setAdminConfig] = useState<AdminConfig>(() => loadAdminConfig());
  const [steelSound, setSteelSound] = useState<SteelSoundId>(() => {
    try {
      const saved = localStorage.getItem('kdr12.steelSound') as SteelSoundId | null;
      return STEEL_SOUNDS.some((s) => s.id === saved) ? saved! : 'classic';
    } catch {
      return 'classic';
    }
  });
  const [forestSound, setForestSound] = useState<ForestSoundId>(() => {
    try {
      const saved = localStorage.getItem('kdr12.forestSound') as ForestSoundId | null;
      return FOREST_SOUNDS.some((s) => s.id === saved) ? saved! : 'body_entry';
    } catch {
      return 'body_entry';
    }
  });
  useEffect(() => {
    soundEngine.volume = volume;
    soundEngine.steelProfile = steelSound;
    soundEngine.forestProfile = forestSound;
    try {
      for (const [name, v] of Object.entries({ flow, volume, speed }))
        localStorage.setItem('kdr12.' + name, String(v));
      localStorage.setItem('kdr12.steelSound', steelSound);
      localStorage.setItem('kdr12.forestSound', forestSound);
    } catch {}
  }, [volume, flow, speed, steelSound, forestSound]);
  useEffect(() => {
    const onPop = () => {
      setAdminView(isAdminRoute());
      setAdminConfig(loadAdminConfig());
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'kdr12.admin.v1') setAdminConfig(loadAdminConfig());
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const [retry, setRetry] = useState(false);
  const [limit, setLimit] = useState(10);
  const limitRef = useRef(10);
  limitRef.current = limit;
  const [pending, setPending] = useState(false);
  const starting = useRef(false);

  const [down, setDown] = useState(false);

  const blocked = useRef(false);
  const [calibrate, setCalibrate] = useState(false);

  // Safety gate state
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [safetyState, setSafetyState] = useState<SafetyChecklistState>(DEFAULT_SAFETY);
  const [safetyConfirmed, setSafetyConfirmed] = useState(false);

  // Audio calibration state
  const [audioConfig, setAudioConfig] = useState<AudioConfig>({
    preset: 'voice_test',
    threshold: 0.055,
    cooldownMs: 360,
  });
  const [localMicActive, setLocalMicActive] = useState(false);
  const [localMicError, setLocalMicError] = useState<string | null>(null);

  // Sync & QR modal
  const [qrOpen, setQrOpen] = useState(false);
  const [remoteCount, setRemoteCount] = useState(0);
  const [latency, setLatency] = useState<LatencyStats>({
    connected: false,
    rttMs: null,
    jitterMs: null,
    offsetMs: 0,
    samples: 0,
    status: 'connecting',
    error: null,
    transport: null,
  });

  // Active drill state
  const [phase, setPhase] = useState<DrillPhase>('idle');
  const [sequence, setSequence] = useState<SequenceStep[]>([]);
  const [stepIdx, setStepIdx] = useState(0);
  const [countdownVal, setCountdownVal] = useState(3);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [stepElapsedMs, setStepElapsedMs] = useState(0);
  const [shots, setShots] = useState<ShotRecord[]>([]);
  const [lastReactionMs, setLastReactionMs] = useState<number | null>(null);
  const [lastOutcome, setLastOutcome] = useState<ShotOutcome | null>(null);

  // Reports
  const [history, setHistory] = useState<SessionReport[]>(() => loadReports());
  const [activeReport, setActiveReport] = useState<SessionReport | null>(null);
  const [showReportModal, setShowReportModal] = useState(false);

  const drill = DRILL_MAP[selectedDrillId] || DRILLS[0];
  const activeStep = phase === 'active' ? sequence[stepIdx] || null : null;

  const syncRef = useRef<RoomSyncClient | null>(null);
  const micRef = useRef<AudioTriggerEngine | null>(null);
  const phaseRef = useRef<DrillPhase>('idle');
  const drillRef = useRef<DrillConfig>(drill);
  const inputModeRef = useRef<InputMode>(inputMode);
  const safetyRef = useRef({ confirmed: false, voiceTestOnly: true });
  const seqRef = useRef<SequenceStep[]>([]);
  const stepIdxRef = useRef(0);
  const shotsRef = useRef<ShotRecord[]>([]);
  const drillStartPerfRef = useRef(0);
  const cueStartPerfRef = useRef(0);
  const cueStartServerRef = useRef(0);
  const lastShotPerfRef = useRef<number | null>(null);
  const stepTimeoutRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);

  const activeStepLockRef = useRef(false);

  phaseRef.current = phase;
  drillRef.current = drill;
  inputModeRef.current = inputMode;
  safetyRef.current = { confirmed: safetyConfirmed, voiceTestOnly: safetyState.voiceTestOnly };
  seqRef.current = sequence;
  stepIdxRef.current = stepIdx;
  shotsRef.current = shots;

  useEffect(() => {
    soundEngine.enabled = soundEnabled && !safetyOpen;
    if (soundEngine.enabled) soundEngine.unlock();
  }, [soundEnabled, safetyOpen]);

  useEffect(() => {
    micRef.current?.setConfig(audioConfig);
  }, [audioConfig]);

  // Sync immersive state with browser fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setImmersive(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleImmersiveFullscreen = useCallback(async () => {
    setCalibrate(false);
    if (!immersive) {
      setImmersive(true);
      setDrawerOpen(false);

      try {
        if (!document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
        }
      } catch {
        // still runs borderless immersive inside browser window!
      }
    } else {
      setImmersive(false);
      setDrawerOpen(true);
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        }
      } catch {
        // ignore
      }
    }
  }, [immersive]);

  const clearTimers = useCallback(() => {
    if (stepTimeoutRef.current !== null) {
      window.clearTimeout(stepTimeoutRef.current);
      stepTimeoutRef.current = null;
    }
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
  }, []);

  const stopLocalMic = useCallback(() => {
    micRef.current?.stop();
    micRef.current = null;
    setLocalMicActive(false);
  }, []);

  const triggerFlash = useCallback((outcome: ShotOutcome) => {
    setLastOutcome(outcome);
  }, []);

  const finishDrill = useCallback(
    (finalShots: ShotRecord[]) => {
      if (phaseRef.current !== 'active') return;
      clearTimers();
      stopLocalMic();
      if (finalShots.at(-1)?.outcome !== 'hit') soundEngine.playRangeHorn();
      const curDrill = drillRef.current;
      const curMode = inputModeRef.current;
      const totalDurationMs = Math.max(
        0,
        Math.round(performance.now() - (drillStartPerfRef.current || performance.now())),
      );
      const hitShots = finalShots.filter((s) => s.outcome === 'hit');
      const reactionValues = hitShots.map((s) => s.netReactionMs);
      const splitValues = hitShots.map((s) => s.splitMs).filter((v): v is number => v !== null);
      const rttValues = finalShots.map((s) => s.networkRttMs).filter((v): v is number => v !== null);
      const jitterValues = finalShots.map((s) => s.networkJitterMs).filter((v): v is number => v !== null);

      const report: SessionReport = {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: Date.now(),
        drillId: curDrill.id,
        drillName: curDrill.name,
        environment: curDrill.environment,
        inputMode: curMode,
        voiceTestMode: curMode === 'dry_fire' && safetyRef.current.voiceTestOnly,
        totalDurationMs,
        totalSteps: finalShots.length,
        shotsFired: finalShots.filter((s) => s.outcome !== 'timeout' && s.outcome !== 'correct_hold')
          .length,
        hits: hitShots.length,
        timeouts: finalShots.filter((s) => s.outcome === 'timeout').length,
        falseTriggers: finalShots.filter((s) => s.outcome === 'false_trigger').length,
        correctHolds: finalShots.filter((s) => s.outcome === 'correct_hold').length,
        manualMisses: finalShots.filter((s) => s.outcome === 'manual_miss').length,
        firstShotMs: reactionValues.length > 0 ? Math.round(reactionValues[0]) : null,
        avgReactionMs:
          reactionValues.length > 0
            ? Math.round(reactionValues.reduce((a, b) => a + b, 0) / reactionValues.length)
            : null,
        bestReactionMs: reactionValues.length > 0 ? Math.round(Math.min(...reactionValues)) : null,
        worstReactionMs: reactionValues.length > 0 ? Math.round(Math.max(...reactionValues)) : null,
        avgSplitMs:
          splitValues.length > 0
            ? Math.round(splitValues.reduce((a, b) => a + b, 0) / splitValues.length)
            : null,
        rhythmStdDevMs:
          splitValues.length >= 2 ? computeStdDev(splitValues) : computeStdDev(reactionValues),
        avgNetworkRttMs:
          rttValues.length > 0
            ? Math.round((rttValues.reduce((a, b) => a + b, 0) / rttValues.length) * 10) / 10
            : null,
        avgNetworkJitterMs:
          jitterValues.length > 0
            ? Math.round((jitterValues.reduce((a, b) => a + b, 0) / jitterValues.length) * 10) / 10
            : null,
        usedRemote: finalShots.some((s) => s.source === 'audio_remote' || s.source === 'touch_remote'),
        shots: finalShots,
        selfEval: null,
        selfEvalNote: '',
      };

      const nextHistory = saveReport(report);
      setHistory(nextHistory);
      setActiveReport(report);
      setShowReportModal(true);
      phaseRef.current = 'report';
      setSafetyConfirmed(false);
      setPhase('report');
      syncRef.current?.sendReport({ ...report, shots: [] });
    },
    [clearTimers, stopLocalMic],
  );

  const armStep = useCallback(
    (index: number, list: SequenceStep[]) => {
      if (stepTimeoutRef.current !== null) {
        window.clearTimeout(stepTimeoutRef.current);
        stepTimeoutRef.current = null;
      }
      if (index >= list.length && limitRef.current === 0) {
        list = [
          ...list,
          ...series(drillRef.current, drillRef.current.id === 'cadence' ? 9 : 10).map((s, i) => ({
            ...s,
            stepIndex: index + i,
          })),
        ];
        seqRef.current = list;
        setSequence(list);
      }
      if (index >= list.length) {
        finishDrill(shotsRef.current);
        return;
      }
      setDown(false);
      activeStepLockRef.current = false;
      const step = list[index];
      setStepIdx(index);
      stepIdxRef.current = index;
      cueStartPerfRef.current = performance.now();
      cueStartServerRef.current = syncRef.current?.getSynchronizedNow() || Date.now();
      setStepElapsedMs(0);

      if (index === 0) soundEngine.playStartBeep();
      const par = step.parMs;
      if (par && par > 0) {
        stepTimeoutRef.current = window.setTimeout(() => {
          if (phaseRef.current !== 'active' || stepIdxRef.current !== index || activeStepLockRef.current)
            return;
          activeStepLockRef.current = true;

          const outcome: ShotOutcome = step.action === 'hold' ? 'correct_hold' : 'timeout';
          if (outcome === 'timeout') soundEngine.playErrorBuzz();
          setDown(true);
          triggerFlash(outcome);

          const rec: ShotRecord = {
            stepIndex: index,
            targetId: step.targetId,
            label: step.label,
            actionExpected: step.action,
            outcome,
            reactionMs: par,
            netReactionMs: par,
            splitMs: null,
            parMs: par,
            source: inputModeRef.current === 'dry_fire' ? 'audio_local' : 'touch_local',
            networkRttMs: null,
            networkJitterMs: null,
            peakDb: null,
            timestamp: Date.now(),
          };
          const updated = [...shotsRef.current, rec];
          shotsRef.current = updated;
          setShots(updated);
          if (index + 1 === list.length && limitRef.current) {
            finishDrill(updated);
            return;
          }
          stepTimeoutRef.current = window.setTimeout(() => {
            if (phaseRef.current === 'active') armStep(index + 1, list);
          }, 340);
        }, par);
      }
    },
    [finishDrill, triggerFlash],
  );

  const registerShot = useCallback(
    (
      source: TriggerSource,
      meta?: {
        peakDb?: number | null;
        rttMs?: number | null;
        jitterMs?: number | null;
        eventTimestamp?: number;
        outcomeOverride?: 'hit' | 'manual_miss';
      },
    ) => {
      if (phaseRef.current !== 'active' || activeStepLockRef.current) return;
      if (
        inputModeRef.current === 'dry_fire'
          ? source !== 'audio_local'
          : !['touch_local', 'touch_remote', 'keyboard'].includes(source)
      )
        return;
      if (
        drillRef.current.id === 'forest' &&
        inputModeRef.current !== 'dry_fire' &&
        source !== 'touch_remote'
      )
        return;
      if (meta?.eventTimestamp && meta.eventTimestamp < cueStartServerRef.current - 25) return;
      const list = seqRef.current;
      const idx = stepIdxRef.current;
      const step = list[idx];
      if (!step) return;

      activeStepLockRef.current = true;
      if (stepTimeoutRef.current !== null) {
        window.clearTimeout(stepTimeoutRef.current);
        stepTimeoutRef.current = null;
      }

      const nowPerf = performance.now();
      const rawMs = Math.max(40, nowPerf - cueStartPerfRef.current);
      let netMs = rawMs;
      if (meta?.eventTimestamp && cueStartServerRef.current > 0) {
        const syncedDelta = meta.eventTimestamp - cueStartServerRef.current;
        if (syncedDelta >= 35 && syncedDelta < rawMs + 400) netMs = syncedDelta;
      }

      const splitMs =
        lastShotPerfRef.current !== null ? Math.max(40, nowPerf - lastShotPerfRef.current) : null;
      lastShotPerfRef.current = nowPerf;

      let outcome: ShotOutcome;
      if (step.action === 'hold') {
        outcome = 'false_trigger';
        soundEngine.playErrorBuzz();
      } else if (meta?.outcomeOverride === 'manual_miss') {
        outcome = 'manual_miss';
        soundEngine.playErrorBuzz();
      } else {
        outcome = 'hit';
        const target = drillRef.current.targets.find((t) => t.id === step.targetId);
        if (drillRef.current.id === 'forest') {
          soundEngine.playForestHit(target ? target.x * 0.55 : 0);
        } else if (target) soundEngine.impact(-target.z, target.x * 0.55);
      }
      setDown(true);
      triggerFlash(outcome);
      setLastReactionMs(Math.round(netMs));

      const rec: ShotRecord = {
        stepIndex: idx,
        targetId: step.targetId,
        label: step.label,
        actionExpected: step.action,
        outcome,
        reactionMs: Math.round(rawMs),
        netReactionMs: Math.round(netMs),
        splitMs: splitMs !== null ? Math.round(splitMs) : null,
        parMs: step.parMs ?? null,
        source,
        networkRttMs: meta?.rttMs ?? null,
        networkJitterMs: meta?.jitterMs ?? null,
        peakDb: meta?.peakDb ?? null,
        timestamp: Date.now(),
      };

      const updated = [...shotsRef.current, rec];
      shotsRef.current = updated;
      setShots(updated);

      if (idx + 1 === list.length && limitRef.current) {
        finishDrill(updated);
        return;
      }
      const delay =
        drillRef.current.id === 'cadence'
          ? 310
          : drillRef.current.id === 'bill_drill'
            ? 215
            : 410 + Math.random() * 410;
      stepTimeoutRef.current = window.setTimeout(() => {
        if (phaseRef.current === 'active') armStep(idx + 1, list);
      }, delay);
    },
    [armStep, triggerFlash, finishDrill],
  );

  const startLocalMicIfNeeded = useCallback(async () => {
    setLocalMicError(null);
    if (inputModeRef.current !== 'dry_fire') return;
    if (micRef.current?.isRunning()) return;
    const engine = new AudioTriggerEngine(configRef.current);
    try {
      await engine.start((db) => registerShot('audio_local', { peakDb: db }));
      micRef.current = engine;
      setLocalMicActive(true);
    } catch (err) {
      setLocalMicError(err instanceof Error ? `${err.message}` : 'Mikrofon açılamadı.');
    }
  }, [registerShot]);

  const configRef = useRef(audioConfig);
  configRef.current = audioConfig;
  blocked.current =
    role !== 'host' ||
    !welcomeAuthed ||
    adminView ||
    qrOpen ||
    safetyOpen ||
    showReportModal ||
    calibrate ||
    (!remoteCount && drill.id === 'forest' && inputMode !== 'dry_fire');
  const startDrill = useCallback(async () => {
    if (starting.current || blocked.current || phaseRef.current !== 'idle') return;
    starting.current = true;
    setPending(true);
    soundEngine.unlock();
    if (inputModeRef.current === 'dry_fire' && !safetyRef.current.confirmed) {
      starting.current = false;
      setPending(false);
      setSafetyOpen(true);
      return;
    }

    clearTimers();
    const built = series(
      drillRef.current,
      limitRef.current || (drillRef.current.id === 'cadence' ? 9 : 10),
    );
    setSequence(built);
    seqRef.current = built;
    setStepIdx(0);
    stepIdxRef.current = 0;
    setShots([]);
    shotsRef.current = [];

    setLastReactionMs(null);
    setLastOutcome(null);
    setElapsedMs(0);
    setStepElapsedMs(0);
    setShowReportModal(false);

    // Auto-collapse drawer when shooting starts so wall projection is huge & uncluttered!
    setDrawerOpen(false);
    lastShotPerfRef.current = null;

    if (inputModeRef.current === 'dry_fire') {
      await startLocalMicIfNeeded();
      if (!micRef.current?.isRunning() || document.hidden || !safetyRef.current.confirmed) {
        stopLocalMic();
        setDrawerOpen(true);
        starting.current = false;
        setPending(false);
        return;
      }
    }

    starting.current = false;
    setPending(false);
    setDown(false);
    phaseRef.current = 'countdown';
    setCountdownVal(3);
    setPhase('countdown');
    soundEngine.playCountdownTick();
    let c = 3;
    countdownTimerRef.current = window.setInterval(() => {
      c -= 1;
      if (c <= 0) {
        if (countdownTimerRef.current !== null) {
          window.clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        drillStartPerfRef.current = performance.now();
        setPhase('active');
        phaseRef.current = 'active';
        armStep(0, built);
      } else {
        setCountdownVal(c);
        soundEngine.playCountdownTick();
      }
    }, 820);
  }, [armStep, clearTimers, startLocalMicIfNeeded]);

  useEffect(() => {
    if (retry && phase === 'idle') {
      setRetry(false);
      void startDrill();
    }
  }, [retry, phase, startDrill]);
  const resetDrill = useCallback(() => {
    clearTimers();
    stopLocalMic();
    phaseRef.current = 'idle';
    setPhase('idle');
    setSafetyConfirmed(false);
    setDrawerOpen(window.innerWidth > 760);
    setDown(false);
    setSequence([]);
    setStepIdx(0);
    setShots([]);
    shotsRef.current = [];

    setLastReactionMs(null);
    setLastOutcome(null);
    setElapsedMs(0);
    setStepElapsedMs(0);
    lastShotPerfRef.current = null;
  }, [clearTimers, stopLocalMic]);

  useEffect(() => {
    if (phase !== 'active') return;
    let raf = 0;
    const tick = () => {
      if (phaseRef.current !== 'active') return;
      setElapsedMs(Math.max(0, performance.now() - drillStartPerfRef.current));
      setStepElapsedMs(Math.max(0, performance.now() - cueStartPerfRef.current));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  // Keyboard shortcuts: Space = trigger, F = fullscreen saha, R = reset
  useEffect(() => {
    if (role !== 'host' || !welcomeAuthed || adminView) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space' && phaseRef.current === 'active') {
        e.preventDefault();
        if (!e.repeat) registerShot('keyboard');
      } else if (e.key.toLowerCase() === 'f' && !safetyOpen && !showReportModal && !qrOpen) {
        e.preventDefault();
        toggleImmersiveFullscreen();
      } else if (
        e.key.toLowerCase() === 'r' &&
        phaseRef.current !== 'idle' &&
        !safetyOpen &&
        !showReportModal
      ) {
        resetDrill();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [adminView, qrOpen, registerShot, resetDrill, role, safetyOpen, showReportModal, toggleImmersiveFullscreen, welcomeAuthed]);

  useEffect(() => {
    if (role !== 'host' || !welcomeAuthed || adminView) return;
    const client = new RoomSyncClient(roomId, 'host', {
      onLatency: (stats) => setLatency(stats),
      onPresence: (p) => {
        setRemoteCount(p.remoteCount);
        if (p.remoteCount) setQrOpen(false);
      },
      onTrigger: (payload: RemoteTriggerPayload) => {
        if (payload.source !== 'touch_remote') return;
        registerShot(payload.source, {
          peakDb: payload.peakDb,
          rttMs: payload.rttMs,
          jitterMs: payload.jitterMs,
          eventTimestamp: payload.eventTimestamp,
          outcomeOverride: payload.outcomeOverride,
        });
      },
      onCommand: (cmd: RemoteCommandPayload) => {
        if (starting.current) return;
        if (cmd.command === 'dismiss' || cmd.command === 'retry') {
          if (phaseRef.current !== 'report') return;
          setShowReportModal(false);
          resetDrill();
          if (cmd.command === 'retry' && inputModeRef.current === 'touch') setRetry(true);
          return;
        }
        if (cmd.command === 'configure') {
          if (setting(cmd.volume, 0, 200)) {
            setVolume(cmd.volume!);
            setSoundEnabled(cmd.volume! > 0);
          }
          if (setting(cmd.flow, 50, 150)) setFlow(cmd.flow!);
          if (typeof cmd.sound === 'boolean') setSoundEnabled(cmd.sound);
          if (cmd.speed !== undefined && [3, 4, 5].includes(cmd.speed)) setSpeed(cmd.speed);
          if (phaseRef.current !== 'idle' || inputModeRef.current !== 'touch') return;
          if (cmd.drillId && DRILLS.some((d) => d.id === cmd.drillId))
            setSelectedDrillId(cmd.drillId as DrillConfig['id']);
          if (
            typeof cmd.limit === 'number' &&
            Number.isInteger(cmd.limit) &&
            cmd.limit >= 0 &&
            cmd.limit <= 999
          )
            setLimit(cmd.limit);
          return;
        }
        if (cmd.command === 'set_mode' && cmd.inputMode === 'touch' && phaseRef.current === 'idle') {
          setSafetyOpen(false);
          setSafetyConfirmed(false);
          setCalibrate(false);
          setInputMode('touch');
          return;
        }
        if (cmd.command === 'start' && inputModeRef.current === 'touch') startDrill();
        else if (cmd.command === 'stop' && ['active', 'countdown'].includes(phaseRef.current)) {
          if (phaseRef.current === 'active' && shotsRef.current.length > 0) finishDrill(shotsRef.current);
          else resetDrill();
        } else if (cmd.command === 'reset' && ['active', 'countdown'].includes(phaseRef.current))
          resetDrill();
      },
    });
    client.connect();
    syncRef.current = client;
    return () => {
      client.disconnect();
      syncRef.current = null;
    };
  }, [adminView, finishDrill, registerShot, resetDrill, role, roomId, startDrill, welcomeAuthed]);

  useEffect(() => {
    if (role !== 'host' || !welcomeAuthed || adminView) return;
    const snapshot: LiveDrillSnapshot = {
      speed,
      sound: soundEnabled,
      volume,
      flow,
      phase,
      drillId: drill.id,
      drillName: drill.name,
      inputMode,
      voiceTestMode: inputMode === 'dry_fire' && safetyState.voiceTestOnly,
      safetyConfirmed,
      currentStepIndex: stepIdx,
      totalSteps: limit,
      activeTargetLabel: activeStep?.label || '',
      activeTargetAction: activeStep?.action || null,
      activeCueText: activeStep?.cueText || '',
      elapsedMs: Math.round(elapsedMs),
      lastReactionMs,
      lastOutcome,
      hits: shots.filter((s) => s.outcome === 'hit').length,
      timeouts: shots.filter((s) => s.outcome === 'timeout').length,
      falseTriggers: shots.filter((s) => s.outcome === 'false_trigger').length,
      correctHolds: shots.filter((s) => s.outcome === 'correct_hold').length,
      parMs: activeStep?.parMs ?? drill.defaultParMs,
      countdownValue: countdownVal,
      cueIssuedAtServer: cueStartServerRef.current || null,
    };
    syncRef.current?.sendDrillState(snapshot);
  }, [
    activeStep,
    countdownVal,
    drill,
    Math.floor(elapsedMs / 250),
    inputMode,
    lastOutcome,
    lastReactionMs,
    phase,
    role,
    safetyConfirmed,
    safetyState.voiceTestOnly,
    limit,
    speed,
    flow,
    volume,
    soundEnabled,
    remoteCount,
    latency.connected,
    shots,
    stepIdx,
    adminView,
    welcomeAuthed,
  ]);

  useEffect(() => {
    if (role !== 'host') return;
    const suspend = () => {
      if (!document.hidden) return;
      setCalibrate(false);
      setSafetyOpen(false);
      setSafetyConfirmed(false);
      if (inputModeRef.current === 'dry_fire' && ['active', 'countdown'].includes(phaseRef.current))
        resetDrill();
    };
    document.addEventListener('visibilitychange', suspend);
    return () => document.removeEventListener('visibilitychange', suspend);
  }, [role, resetDrill]);
  useEffect(() => {
    if (
      drill.id === 'forest' &&
      inputMode !== 'dry_fire' &&
      (!remoteCount || !latency.connected) &&
      (phase === 'active' || phase === 'countdown')
    ) {
      if (shotsRef.current.length) finishDrill(shotsRef.current);
      else resetDrill();
    }
  }, [drill, inputMode, remoteCount, latency.connected, phase, finishDrill, resetDrill]);
  const handleModeSwitch = (target: InputMode) => {
    soundEngine.unlock();
    if (target === 'dry_fire') {
      if (!adminConfig.dryFireEnabled) return;
      setCalibrate(false);
      setSafetyConfirmed(false);
      starting.current = false;
      setPending(false);
      setSafetyOpen(true);
      return;
    }
    if (target === 'touch') {
      setLocalMicError(null);
      stopLocalMic();
      setSafetyConfirmed(false);
      setCalibrate(false);
      if (inputMode === 'dry_fire') setSoundEnabled(true);
    }
    setInputMode(target);
  };
  useEffect(() => {
    if (!adminConfig.dryFireEnabled && inputMode === 'dry_fire') {
      setLocalMicError(null);
      stopLocalMic();
      setSafetyConfirmed(false);
      setSafetyOpen(false);
      setCalibrate(false);
      setInputMode('touch');
      setSoundEnabled(true);
    }
  }, [adminConfig.dryFireEnabled, inputMode, stopLocalMic]);
  const handleResetReports = useCallback(() => {
    clearReports();
    setHistory([]);
    setActiveReport(null);
    setShowReportModal(false);
  }, []);
  const handleUpdateAdminConfig = useCallback((next: AdminConfig) => {
    saveAdminConfig(next);
    setAdminConfig(next);
  }, []);
  const handleExitAdmin = useCallback(() => {
    const cleanUrl = new URL('./', window.location.href);
    cleanUrl.search = '';
    cleanUrl.hash = '';
    window.history.pushState({}, '', cleanUrl.href);
    setAdminView(false);
  }, []);

  const forest = drill.id === 'forest',
    dry = inputMode === 'dry_fire',
    running = phase === 'active' || phase === 'countdown';
  const stop = () => (shotsRef.current.length ? finishDrill(shotsRef.current) : resetDrill());
  const errors = useMemo(
    () =>
      shots.filter(
        (s) => s.outcome === 'false_trigger' || s.outcome === 'timeout' || s.outcome === 'manual_miss',
      ).length,
    [shots],
  );
  const icons = [Crosshair, Layers, ScanLine, Focus, AudioLines, Trees, Radio, Layers];
  const connectPhone = () => {
    soundEngine.unlock();
    if (!latency.connected && latency.status !== 'connecting') syncRef.current?.reconnect();
    setQrOpen(true);
  };
  const play = (
    <button
      className="launch"
      disabled={pending}
      onClick={() => (forest && !dry && !remoteCount ? connectPhone() : startDrill())}
    >
      <Play fill="currentColor" />
      {pending
        ? 'Mikrofon bekleniyor'
        : forest && !dry && !remoteCount
          ? 'Telefon bağla'
          : dry && !safetyConfirmed
            ? 'Emniyeti doğrula'
            : 'Talimi başlat'}
      <ChevronRight />
    </button>
  );
  if (adminView) {
    return (
      <AdminPanel
        config={adminConfig}
        reportCount={history.length}
        onUpdateConfig={handleUpdateAdminConfig}
        onResetReports={handleResetReports}
        onExit={handleExitAdmin}
      />
    );
  }
  if (role === 'remote') return <MobileRemote roomId={roomId} onSwitchToHost={() => setRole('host')} />;
  if (!welcomeAuthed) return <WelcomeGate onUnlock={() => setWelcomeAuthed(true)} />;
  return (
    <div className={'kdr ' + (running ? 'running ' : '') + (immersive ? 'immersive' : '')}>
      <header className="bar">
        <b className="brand">
          <i />
          KDR<span>12</span>
        </b>
        <small className="subtitle">REFLEKS SİSTEMİ</small>
        <div className="spacer" />
        <button disabled={pending || running || calibrate} onClick={connectPhone}>
          <QrCode />
          {remoteCount ? remoteCount + ' bağlı' : 'Telefon bağla'}
        </button>
        <button
          disabled={!history.length || running || pending}
          title="Raporlar"
          onClick={() => {
            setActiveReport(history[0]);
            setShowReportModal(true);
          }}
        >
          <History />
          <span>Raporlar</span>
        </button>
        <button
          disabled={!history.length || running || pending}
          title="Raporları ve en iyi atışları sıfırla"
          onClick={() => {
            if (window.confirm('Tüm kayıtlı raporlar ve en iyi atış rekorları silinsin mi?')) {
              handleResetReports();
            }
          }}
        >
          <Trash2 />
          <span>Sıfırla</span>
        </button>
        <button
          className={dry && soundEnabled && volume > 0 ? 'chosen' : ''}
          title={
            dry
              ? soundEnabled && volume > 0
                ? 'Efektleri kapat (mikrofon açık)'
                : 'Efektleri aç (mikrofon yankısı yapabilir)'
              : soundEnabled && volume > 0
                ? 'Efektleri kapat'
                : 'Efektleri aç'
          }
          onClick={() => {
            soundEngine.unlock();
            if (!volume) setVolume(100);
            setSoundEnabled(!soundEnabled || !volume);
          }}
        >
          {!soundEnabled || !volume ? <VolumeX /> : <Volume2 />}
        </button>
        <button title="Tam ekran (F)" onClick={toggleImmersiveFullscreen}>
          {immersive ? <Minimize2 /> : <Maximize2 />}
        </button>
        <button
          title="Ayarlar"
          className={drawerOpen ? 'chosen' : ''}
          onClick={() => {
            setCalibrate(false);
            setDrawerOpen(!drawerOpen);
          }}
        >
          <SlidersHorizontal />
        </button>
      </header>
      <main className="layout">
        <section className="field">
          <div className="stage">
            <RangeViewport
              drill={drill}
              phase={phase}
              step={activeStep}
              down={down}
              lastOutcome={lastOutcome}
              speed={speed}
              flow={flow}
            />
            <div className="shade" />
            <div className="frame" />
            <div className="caption">
              <small>
                <Radio /> {forest ? 'DIŞ SAHA' : 'KAPALI POLİGON'} &nbsp; / &nbsp; 0
                {DRILLS.indexOf(drill) + 1}
              </small>
              <h1>{drill.name}</h1>
            </div>
            <small className="status">
              <em />
              {localMicActive ? 'DİNLİYOR' : running ? 'AKTİF' : 'HAZIR'}
            </small>
            {phase === 'countdown' && <strong className="count">{countdownVal}</strong>}
            {activeStep && (!forest || down) && (
              <div className={'cue ' + (activeStep.action === 'hold' ? 'red' : '')}>
                {down
                  ? {
                      hit: '✓',
                      timeout: 'SÜRE DOLDU',
                      correct_hold: '✓',
                      false_trigger: 'ERKEN TEPKİ',
                      manual_miss: 'KAÇTI',
                    }[lastOutcome!]
                  : activeStep.cueText}
              </div>
            )}
            <div className="guidance">
              {drill.id === 'multi_depth' && !running
                ? '25 m    ·    50 m    ·    75 m    ·    40 m    ·    60 m'
                : running
                  ? forest
                    ? dry
                      ? speed + ' km/sa · B hedefinde "TAK" de, A hedefinde bekle'
                      : speed + ' km/sa · B hedefinde dokun, A hedefinde bekle'
                    : dry
                      ? soundEnabled && volume
                        ? 'Mikrofon açık · Efektler açık'
                        : 'Mikrofon açık · Sessiz talim'
                      : 'Telefon veya boşluk tuşu'
                  : drill.shortDesc}
            </div>
            {activeStep?.parMs && (
              <div
                className="timerline"
                style={{ width: 100 - (100 * stepElapsedMs) / activeStep.parMs + '%' }}
              />
            )}
          </div>
          <div className="meters">
            <div>
              <small>
                <Timer /> SÜRE
              </small>
              <b>
                {String(Math.floor(elapsedMs / 60000)).padStart(2, '0')}:
                {String(Math.floor(elapsedMs / 1000) % 60).padStart(2, '0')}
                <span>.{String(Math.floor(elapsedMs / 10) % 100).padStart(2, '0')}</span>
              </b>
            </div>
            <div>
              <small>
                <Crosshair /> ADIM
              </small>
              <b>
                {shots.length}
                <span> / {limit || '∞'}</span>
              </b>
            </div>
            <div>
              <small>
                <AudioLines /> SON TEPKİ
              </small>
              <b>
                {lastReactionMs ?? '—'}
                <span> ms</span>
              </b>
            </div>
            <div>
              <small>
                <Focus /> HATA
              </small>
              <b>{errors}</b>
            </div>
            {running ? (
              <>
                <button className="end" onClick={stop}>
                  <Square />
                  Bitir
                </button>
                <button title="Sıfırla" onClick={resetDrill}>
                  <RotateCcw />
                </button>
              </>
            ) : (
              !drawerOpen && play
            )}
          </div>
        </section>
        {drawerOpen && (
          <aside className="setup">
            <div className="paneltitle">
              <SlidersHorizontal /> Talim ayarları
              <button
                onClick={() => {
                  setCalibrate(false);
                  setDrawerOpen(false);
                }}
                title="Gizle"
              >
                <ChevronRight />
              </button>
            </div>
            <div className="scroll">
              {(!dry || soundEnabled) && (
                <Level
                  value={volume}
                  set={(v) => {
                    soundEngine.unlock();
                    setVolume(v);
                    setSoundEnabled(v > 0);
                  }}
                />
              )}
              {forest && <Level flow value={flow} set={setFlow} />}
              <fieldset disabled={pending || running}>
                {adminConfig.dryFireEnabled && (
                  <>
                    <small>GİRİŞ YÖNTEMİ</small>
                    <div className="toggle">
                      <button className={!dry ? 'chosen' : ''} onClick={() => handleModeSwitch('touch')}>
                        <Smartphone />
                        Telefon
                      </button>
                      <button
                        className={dry ? 'chosen' : ''}
                        onClick={() => handleModeSwitch('dry_fire')}
                      >
                        <Mic />
                        Kuru tetik
                      </button>
                    </div>
                  </>
                )}
                {dry && (
                  <>
                    <button className="adjust" onClick={() => setCalibrate(!calibrate)}>
                      {safetyConfirmed && safetyState.voiceTestOnly ? 'Silahsız test' : 'Kuru tetik'} ·{' '}
                      {calibrate ? 'Kapat' : 'Ses ayarı'}
                    </button>
                    {calibrate && <AudioCalibrator config={audioConfig} onChange={setAudioConfig} />}
                    <p>
                      {soundEnabled && volume
                        ? 'Efektler açık — hoparlör mikrofonu tetiklerse sağ üstten kapatın.'
                        : 'Geri sayım ve hedefler sessizdir. İsterseniz sağ üstteki ses tuşundan açabilirsiniz.'}{' '}
                      {safetyState.voiceTestOnly ? 'Yalnızca silahsız test.' : ''}
                    </p>
                    {localMicError && <p>{localMicError}</p>}
                  </>
                )}
                <small>TALİM MODU</small>
                <div className="modes">
                  {DRILLS.map((d, i) => {
                    const Icon = icons[i];
                    return (
                      <button
                        key={d.id}
                        className={d === drill ? 'chosen' : ''}
                        onClick={() => {
                          setSelectedDrillId(d.id);
                        }}
                      >
                        <Icon />
                        {d.name}
                        <small>0{i + 1}</small>
                      </button>
                    );
                  })}
                </div>
                {forest && (
                  <>
                    <small>PARKUR TEMPOSU · KM/SA</small>
                    <div className="toggle">
                      {[3, 4, 5].map((v) => (
                        <button key={v} className={speed === v ? 'chosen' : ''} onClick={() => setSpeed(v)}>
                          {v}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {forest && (
                  <p>
                    {dry
                      ? 'B hedefinde sesle ("TAK") tepki ver, A hedefinde bekle. Yalnızca silahsız test veya emniyet onaylı kullanım.'
                      : 'Telefonla dokunarak veya "Kuru tetik" modunda sesle ("TAK") kullanabilirsin.'}
                  </p>
                )}
                <small>{forest ? 'ORMAN ATIŞ SESİ' : 'ÇELİK LEVHA ATIŞ SESİ'}</small>
                <div className="soundGrid">
                  {forest
                    ? FOREST_SOUNDS.map((s) => (
                        <button
                          key={s.id}
                          className={forestSound === s.id ? 'chosen' : ''}
                          onClick={() => {
                            setForestSound(s.id);
                            soundEngine.forestProfile = s.id;
                            soundEngine.unlock();
                            if (soundEngine.enabled && volume > 0) soundEngine.playForestHit(0.18, s.id);
                          }}
                        >
                          {s.label}
                        </button>
                      ))
                    : STEEL_SOUNDS.map((s) => (
                        <button
                          key={s.id}
                          className={steelSound === s.id ? 'chosen' : ''}
                          onClick={() => {
                            setSteelSound(s.id);
                            soundEngine.steelProfile = s.id;
                            soundEngine.unlock();
                            if (soundEngine.enabled && volume > 0) soundEngine.impact(12, 0.15, s.id);
                          }}
                        >
                          {s.label}
                        </button>
                      ))}
                </div>
                <small>{drill.category === 'karar' ? 'ADIM SAYISI · BEKLE DAHİL' : 'ATIŞ SAYISI'}</small>
                <div className="amount">
                  <button disabled={limit <= 1} aria-label="Azalt" onClick={() => setLimit(limit - 1)}>
                    <Minus />
                  </button>
                  <input
                    type="number"
                    min="1"
                    max="999"
                    aria-label="Tur uzunluğu"
                    value={limit || ''}
                    placeholder="∞"
                    onChange={(e) => setLimit(Math.min(999, Math.max(0, Math.floor(+e.target.value))))}
                  />
                  <button disabled={limit === 999} aria-label="Artır" onClick={() => setLimit(limit + 1)}>
                    <Plus />
                  </button>
                  <button className={!limit ? 'chosen' : ''} onClick={() => setLimit(limit ? 0 : 10)}>
                    <Infinite />
                    Sınırsız
                  </button>
                </div>
              </fieldset>
              <a className="credits" href={`${import.meta.env.BASE_URL}credits.txt`} target="_blank" rel="noreferrer">
                Ses ve görüntü kaynakları
              </a>
              {running && <p>Modu veya giriş yöntemini değiştirmek için turu bitir.</p>}
            </div>
            {!running && (
              <div className="foot">
                {calibrate ? (
                  <button className="launch" onClick={() => setCalibrate(false)}>
                    Ses ayarını bitir
                  </button>
                ) : (
                  play
                )}
              </div>
            )}
          </aside>
        )}
      </main>

      <SafetyGateModal
        open={safetyOpen}
        initialState={safetyState}
        onCancel={() => setSafetyOpen(false)}
        onConfirm={(next) => {
          setSafetyState(next);
          if (next.voiceTestOnly !== safetyState.voiceTestOnly)
            setAudioConfig(
              next.voiceTestOnly
                ? { preset: 'voice_test', threshold: 0.055, cooldownMs: 360 }
                : { preset: 'dry_fire', threshold: 0.085, cooldownMs: 350 },
            );
          setSafetyConfirmed(true);
          setSafetyOpen(false);
          if (inputMode !== 'dry_fire') setSoundEnabled(false);
          setInputMode('dry_fire');
        }}
      />

      <QrConnectModal
        open={qrOpen}
        roomId={roomId}
        remoteCount={remoteCount}
        latency={latency}
        onClose={() => setQrOpen(false)}
        onRetry={() => syncRef.current?.reconnect()}
        onOpenRemoteHere={() => {
          setQrOpen(false);
          setSafetyConfirmed(false);
          setRole('remote');
        }}
      />

      {showReportModal && activeReport && (
        <ReportView
          report={activeReport}
          history={history}
          onSelectHistory={setActiveReport}
          onClose={() => {
            setShowReportModal(false);
            resetDrill();
          }}
        />
      )}
    </div>
  );
};

export default App;
