export type InputMode = 'dry_fire' | 'touch';

export type AppRole = 'host' | 'remote';

export type RangeEnvironment = 'indoor_rail' | 'number_bay' | 'bullseye' | 'cqb_mixed';

export type DrillId =
  | 'sequential_numbers'
  | 'rail_range'
  | 'forest'
  | 'cadence'
  | 'bullseye_rhythm'
  | 'mozambique'
  | 'popup_tactical'
  | 'shoot_no_shoot'
  | 'bill_drill'
  | 'multi_depth'
  | 'stress_command'
  | 'moving_target';

export type TargetKind = 'threat' | 'friendly' | 'bullseye' | 'number' | 'popper' | 'zone';

export interface TargetSpec {
  id: string;
  label: string;
  /** World coordinates in meters (x: left/right, y: vertical center offset, z: distance from shooter, negative away) */
  x: number;
  y: number;
  z: number;
  distanceLabel: string;
  kind: TargetKind;
  zone?: 'chest' | 'head';
  scale?: number;
}

export interface SequenceStep {
  stepIndex: number;
  targetId: string;
  label: string;
  action: 'shoot' | 'hold'; // hold = NO-SHOOT (Dost / Bekle)
  parMs?: number;
  zoneHighlight?: 'chest' | 'head' | 'full';
  cueText: string;
  variant?: number;
}

export interface DrillConfig {
  id: DrillId;
  order: number;
  name: string;
  shortDesc: string;
  category: 'temel' | 'hiz' | 'karar' | 'takip';
  environment: RangeEnvironment;
  distanceSummary: string;
  shotCount: number;
  defaultParMs: number | null;
  commandIntervalMs?: number;
  instructionTr: string;
  realisticNoteTr: string;
  targets: TargetSpec[];
  buildSequence: () => SequenceStep[];
}

export type ShotOutcome = 'hit' | 'timeout' | 'false_trigger' | 'correct_hold' | 'manual_miss';

export type TriggerSource = 'audio_local' | 'audio_remote' | 'touch_local' | 'touch_remote' | 'keyboard';

export interface ShotRecord {
  stepIndex: number;
  targetId: string;
  label: string;
  actionExpected: 'shoot' | 'hold';
  outcome: ShotOutcome;
  reactionMs: number; // Raw or local measured time from cue to trigger
  netReactionMs: number; // Network-offset compensated reaction time
  splitMs: number | null; // Time since previous fired shot
  parMs: number | null;
  source: TriggerSource;
  networkRttMs: number | null;
  networkJitterMs: number | null;
  peakDb: number | null;
  timestamp: number;
}

export type SelfEvalChoice = 'all_on_target' | 'mostly_on_target' | 'drift_detected' | 'unverified';

export interface SessionReport {
  id: string;
  createdAt: number;
  drillId: DrillId;
  drillName: string;
  environment: RangeEnvironment;
  inputMode: InputMode;
  voiceTestMode: boolean; // True when user ran dry_fire with "TAK" / voice test
  totalDurationMs: number;
  totalSteps: number;
  shotsFired: number;
  hits: number;
  timeouts: number;
  falseTriggers: number;
  correctHolds: number;
  manualMisses: number;
  firstShotMs: number | null;
  avgReactionMs: number | null;
  bestReactionMs: number | null;
  worstReactionMs: number | null;
  avgSplitMs: number | null;
  rhythmStdDevMs: number | null;
  avgNetworkRttMs: number | null;
  avgNetworkJitterMs: number | null;
  usedRemote: boolean;
  shots: ShotRecord[];
  selfEval: SelfEvalChoice | null;
  selfEvalNote: string;
}

export interface SafetyChecklistState {
  magRemoved: boolean;
  chamberChecked: boolean;
  roomClear: boolean;
  ammoIsolated: boolean;
  safeDirection: boolean;
  fourRulesAccepted: boolean;
  voiceTestOnly: boolean;
}

export interface AudioConfig {
  preset: 'voice_test' | 'dry_fire' | 'quiet_room';
  threshold: number; // 0.04 - 0.85 normalized jump/peak
  cooldownMs: number; // 180 - 900 ms
}

export interface LatencyStats {
  connected: boolean;
  rttMs: number | null;
  jitterMs: number | null;
  offsetMs: number; // serverTime - clientTime
  samples: number;
  status?: 'connecting' | 'online' | 'offline' | 'error';
  error?: string | null;
  transport?: 'ws' | 'p2p' | null;
}

export type DrillPhase = 'idle' | 'countdown' | 'active' | 'paused' | 'report';

export interface LiveDrillSnapshot {
  speed: number;
  flow: number;
  volume: number;
  sound: boolean;
  phase: DrillPhase;
  drillId: DrillId;
  drillName: string;
  inputMode: InputMode;
  voiceTestMode: boolean;
  safetyConfirmed: boolean;
  currentStepIndex: number;
  totalSteps: number;
  activeTargetLabel: string;
  activeTargetAction: 'shoot' | 'hold' | null;
  activeCueText: string;
  elapsedMs: number;
  lastReactionMs: number | null;
  lastOutcome: ShotOutcome | null;
  hits: number;
  timeouts: number;
  falseTriggers: number;
  correctHolds: number;
  parMs: number | null;
  countdownValue: number;
  cueIssuedAtServer: number | null;
}

export interface ServerInfo {
  lanIps: string[];
  httpPort: number;
  httpsPort: number | null;
  clientDevPort: number;
  mode: string;
  activeRooms: number;
}
