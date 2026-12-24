import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Volume2,
  ArrowLeft,
  X,
  Check,
  Crosshair,
  Users,
  Lock,
  Eye,
  Layers,
} from 'lucide-react';
import type { SafetyChecklistState } from '../types';

interface SafetyGateModalProps {
  open: boolean;
  initialState: SafetyChecklistState;
  onConfirm: (state: SafetyChecklistState) => void;
  onCancel: () => void;
}

interface SafetyStep {
  key: Exclude<keyof SafetyChecklistState, 'voiceTestOnly' | 'fourRulesAccepted'>;
  headline: string;
  actionLabel: string;
  icon: React.FC<{ className?: string }>;
}

const STEPS: SafetyStep[] = [
  {
    key: 'magRemoved',
    headline: 'Şarjörü silahtan tamamen çıkardım.',
    actionLabel: 'Evet, çıkardım',
    icon: Layers,
  },
  {
    key: 'chamberChecked',
    headline: 'Fişek yatağı boş. Gözle ve parmakla kontrol ettim.',
    actionLabel: 'Boş, doğruladım',
    icon: Eye,
  },
  {
    key: 'ammoIsolated',
    headline: 'Tüm canlı mühimmat ayrı odada.',
    actionLabel: 'Ayrı odada',
    icon: Lock,
  },
  {
    key: 'roomClear',
    headline: 'Odada benden başka kimse yok.',
    actionLabel: 'Alan güvenli',
    icon: Users,
  },
  {
    key: 'safeDirection',
    headline: 'Güvenli yönü ve arka alanı kontrol ettim. Projeksiyon perdesini koruyucu engel saymıyorum.',
    actionLabel: 'Yön güvenli',
    icon: Crosshair,
  },
];

const STEP_READ_DELAY_MS = 850; // Prevents blind rapid tap-tap-tap skipping

export const SafetyGateModal: React.FC<SafetyGateModalProps> = ({
  open,
  initialState,
  onConfirm,
  onCancel,
}) => {
  const [modeChoice, setModeChoice] = useState<'weapon' | 'voice'>(
    initialState.voiceTestOnly ? 'voice' : 'weapon',
  );
  const [stepIndex, setStepIndex] = useState(0); // 0..STEPS.length-1 = rules, STEPS.length = final hold
  const [locked, setLocked] = useState(true);
  const [holdProgress, setHoldProgress] = useState(0);
  const lockTimerRef = useRef<number | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const holdStartRef = useRef(0);

  useEffect(() => {
    if (holdRafRef.current !== null) cancelAnimationFrame(holdRafRef.current);
    if (open) {
      setModeChoice(initialState.voiceTestOnly ? 'voice' : 'weapon');
      setStepIndex(0);
      setHoldProgress(0);
      setLocked(true);
    }
  }, [open, initialState.voiceTestOnly]);

  // Brief deliberate read lock every time a new safety rule appears
  useEffect(() => {
    if (!open || modeChoice === 'voice' || stepIndex >= STEPS.length) {
      setLocked(false);
      return;
    }
    setLocked(true);
    if (lockTimerRef.current !== null) window.clearTimeout(lockTimerRef.current);
    lockTimerRef.current = window.setTimeout(() => {
      setLocked(false);
    }, STEP_READ_DELAY_MS);
    return () => {
      if (lockTimerRef.current !== null) window.clearTimeout(lockTimerRef.current);
    };
  }, [open, modeChoice, stepIndex]);

  useEffect(() => {
    return () => {
      if (lockTimerRef.current !== null) window.clearTimeout(lockTimerRef.current);
      if (holdRafRef.current !== null) cancelAnimationFrame(holdRafRef.current);
    };
  }, []);

  if (!open) return null;

  const stopHold = () => {
    if (holdRafRef.current !== null) {
      cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    setHoldProgress(0);
  };

  const confirmAll = (voiceTestOnly: boolean) => {
    onConfirm({
      magRemoved: !voiceTestOnly,
      chamberChecked: !voiceTestOnly,
      roomClear: !voiceTestOnly,
      ammoIsolated: !voiceTestOnly,
      safeDirection: !voiceTestOnly,
      fourRulesAccepted: !voiceTestOnly,
      voiceTestOnly,
    });
  };

  const startHold = () => {
    stopHold();
    holdStartRef.current = performance.now();
    const duration = 1200;
    const tick = () => {
      const pct = Math.min(1, (performance.now() - holdStartRef.current) / duration);
      setHoldProgress(pct);
      if (pct >= 1) {
        stopHold();
        confirmAll(false);
        return;
      }
      holdRafRef.current = requestAnimationFrame(tick);
    };
    holdRafRef.current = requestAnimationFrame(tick);
  };

  const isFinalStep = stepIndex >= STEPS.length;
  const activeStep = STEPS[Math.min(stepIndex, STEPS.length - 1)];
  const StepIcon = activeStep.icon;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0D10]/94 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="safety-gate-title"
    >
      <div className="w-full max-w-xl rounded-2xl border border-[#28323E] bg-[#12161B] p-6 sm:p-8 shadow-2xl">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                isFinalStep && modeChoice === 'weapon'
                  ? 'bg-[#4E9A6F]/15 text-[#8EC8A6]'
                  : 'bg-[#C94A4A]/15 text-[#E57373]'
              }`}
            >
              {isFinalStep && modeChoice === 'weapon' ? (
                <ShieldCheck className="h-5 w-5" />
              ) : (
                <ShieldAlert className="h-5 w-5" />
              )}
            </span>
            <h2 id="safety-gate-title" className="text-lg font-semibold text-[#F1F5F9]">
              Emniyet Kontrolü
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-2 text-[#96A2AF] hover:bg-[#1A2028] hover:text-[#F1F5F9]"
            aria-label="Kapat"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Clean mode switcher */}
        <div className="mt-5 grid grid-cols-2 gap-2 rounded-xl border border-[#28323E] bg-[#0A0D10] p-1">
          <button
            type="button"
            onClick={() => {
              setModeChoice('weapon');
              setStepIndex(0);
              stopHold();
            }}
            className={`min-h-[42px] rounded-lg text-xs sm:text-sm font-semibold btn-tactile ${
              modeChoice === 'weapon'
                ? 'bg-[#C94A4A] text-[#F8FAFC]'
                : 'text-[#96A2AF] hover:text-[#F1F5F9]'
            }`}
          >
            Gerçek Silahla
          </button>
          <button
            type="button"
            onClick={() => {
              setModeChoice('voice');
              stopHold();
            }}
            className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg text-xs sm:text-sm font-semibold btn-tactile ${
              modeChoice === 'voice' ? 'bg-[#D99B26] text-[#0A0D10]' : 'text-[#96A2AF] hover:text-[#F1F5F9]'
            }`}
          >
            <Volume2 className="h-4 w-4" /> Silahsız Ses Testi
          </button>
        </div>

        {modeChoice === 'voice' ? (
          /* Voice test mode: honest, uncluttered single step */
          <div className="mt-7 space-y-6 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#D99B26]/15 text-[#D99B26]">
              <Volume2 className="h-8 w-8" />
            </div>
            <div>
              <p className="text-2xl sm:text-[28px] font-bold leading-snug tracking-tight text-[#F1F5F9]">
                Yanımda silah yok.
                <br />
                Sesle (&quot;TAK&quot;) test edeceğim.
              </p>
              <p className="mt-2.5 text-sm text-[#96A2AF]">
                Bu oturum raporda <span className="font-mono-num text-[#F2C15B]">SES TESTİ</span> olarak
                işaretlenir.
              </p>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[54px] flex-1 rounded-xl border border-[#28323E] bg-[#1A2028] text-sm font-semibold text-[#F1F5F9] btn-tactile"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={() => confirmAll(true)}
                className="min-h-[54px] flex-1 rounded-xl bg-[#D99B26] text-base font-bold text-[#0A0D10] hover:bg-[#E6AE3F] btn-tactile"
              >
                Silahsız testi seç
              </button>
            </div>
          </div>
        ) : !isFinalStep ? (
          /* STEP-BY-STEP GIANT READABLE SAFETY CHECK (anti-spam-click!) */
          <div className="mt-6">
            {/* Step progress bars */}
            <div className="flex items-center gap-1.5">
              {STEPS.map((s, idx) => (
                <div
                  key={s.key}
                  className={`h-1.5 flex-1 rounded-full transition-colors ${
                    idx < stepIndex ? 'bg-[#4E9A6F]' : idx === stepIndex ? 'bg-[#D99B26]' : 'bg-[#28323E]'
                  }`}
                />
              ))}
              <span className="ml-2 font-mono-num text-xs font-semibold text-[#96A2AF]">
                {stepIndex + 1}/{STEPS.length}
              </span>
            </div>

            {/* Giant high-contrast single rule */}
            <div className="mt-7 flex min-h-[190px] flex-col items-center justify-center rounded-2xl border border-[#28323E] bg-[#0A0D10] px-6 py-8 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#D99B26]/12 text-[#D99B26]">
                <StepIcon className="h-7 w-7" />
              </div>
              <p className="mt-5 text-2xl sm:text-[30px] font-bold leading-tight tracking-tight text-[#F1F5F9]">
                {activeStep.headline}
              </p>
            </div>

            {/* Action row */}
            <div className="mt-6 flex items-center gap-3">
              {stepIndex > 0 ? (
                <button
                  type="button"
                  onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                  className="flex h-[56px] w-[56px] shrink-0 items-center justify-center rounded-xl border border-[#28323E] bg-[#1A2028] text-[#F1F5F9] btn-tactile"
                  aria-label="Önceki madde"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onCancel}
                  className="min-h-[56px] rounded-xl border border-[#28323E] bg-[#1A2028] px-5 text-sm font-semibold text-[#96A2AF] hover:text-[#F1F5F9] btn-tactile"
                >
                  Vazgeç
                </button>
              )}

              <button
                type="button"
                disabled={locked}
                onClick={() => setStepIndex((i) => i + 1)}
                className={`min-h-[56px] flex-1 rounded-xl text-base font-bold btn-tactile ${
                  locked
                    ? 'cursor-wait border border-[#28323E] bg-[#1A2028] text-[#6C7885]'
                    : 'bg-[#D99B26] text-[#0A0D10] hover:bg-[#E6AE3F]'
                }`}
              >
                {locked ? 'Oku...' : activeStep.actionLabel}
              </button>
            </div>
          </div>
        ) : (
          /* Final Hold-to-Confirm Gate */
          <div className="mt-7 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#4E9A6F]/15 text-[#4E9A6F]">
              <Check className="h-9 w-9 stroke-[2.5]" />
            </div>
            <p className="mt-4 text-2xl sm:text-[28px] font-bold tracking-tight text-[#F1F5F9]">
              5 / 5 Emniyet Doğrulandı
            </p>
            <p className="mt-2 text-sm text-[#96A2AF]">Başlatmak için aşağıdaki butona basılı tut.</p>

            <div className="mt-7 flex gap-3">
              <button
                type="button"
                onClick={() => setStepIndex(0)}
                className="min-h-[56px] rounded-xl border border-[#28323E] bg-[#1A2028] px-4 text-sm font-medium text-[#96A2AF] hover:text-[#F1F5F9] btn-tactile"
              >
                Baştan Bak
              </button>
              <button
                type="button"
                onPointerDown={startHold}
                onPointerUp={stopHold}
                onPointerLeave={stopHold}
                onPointerCancel={stopHold}
                onKeyDown={(e) => {
                  if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) startHold();
                }}
                onKeyUp={stopHold}
                className="relative min-h-[56px] flex-1 overflow-hidden rounded-xl bg-[#4E9A6F] text-base font-bold text-[#0A0D10] tap-no-delay btn-tactile"
              >
                {holdProgress > 0 && (
                  <span
                    className="pointer-events-none absolute inset-y-0 left-0 bg-[#D99B26]/80"
                    style={{ width: `${Math.round(holdProgress * 100)}%` }}
                  />
                )}
                <span className="relative z-10">
                  {holdProgress > 0 ? 'Onaylanıyor...' : 'Basılı tut ve onayla'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
