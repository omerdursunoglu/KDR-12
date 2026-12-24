import React, { useRef, useState } from 'react';
import { Lock, Eye, EyeOff, ChevronRight, AlertCircle, Shield } from 'lucide-react';
import { setWelcomeAuthenticated, verifyWelcomePassword } from '../lib/access';

interface WelcomeGateProps {
  onUnlock: () => void;
}

export const WelcomeGate: React.FC<WelcomeGateProps> = ({ onUnlock }) => {
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setError('Lütfen şifreni gir.');
      setShakeKey((k) => k + 1);
      inputRef.current?.focus();
      return;
    }

    if (verifyWelcomePassword(password)) {
      setError(null);
      setWelcomeAuthenticated(true);
      onUnlock();
      return;
    }

    setError('Şifre hatalı. Lütfen tekrar dene.');
    setShakeKey((k) => k + 1);
    setPassword('');
    inputRef.current?.focus();
  };

  return (
    <div className="kdr min-h-dvh h-dvh overflow-hidden">
      <header className="bar">
        <b className="brand">
          <i />
          KDR<span>12</span>
        </b>
        <small className="subtitle">REFLEKS SİSTEMİ</small>
        <div className="spacer" />
        <small className="welcomeBadge">
          <em />
          KİLİTLİ
        </small>
      </header>

      <main className="welcomeStage">
        <div
          className="welcomeBg"
          style={{ backgroundImage: `url(${import.meta.env.BASE_URL}range.png)` }}
          aria-hidden="true"
        />
        <div className="shade" aria-hidden="true" />
        <div className="frame" aria-hidden="true" />

        <section
          key={shakeKey}
          className={`welcomeCard ${shakeKey > 0 && error ? 'welcomeShake' : ''}`}
          aria-labelledby="welcome-title"
        >
          <div className="welcomeHeader">
            <div className="welcomeIcon">
              <Lock className="h-6 w-6" />
            </div>
            <small className="welcomeEyebrow">
              <Shield className="h-3.5 w-3.5" />
              GÜVENLİ ERİŞİM
            </small>
            <h1 id="welcome-title" className="welcomeTitle">
              KDR-12&apos;ye hoşgeldin Kadir
            </h1>
            <p className="welcomeDesc">
              Atış talim ekranına devam etmek için erişim şifreni gir.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="welcomeForm" noValidate>
            {error && (
              <div className="welcomeError" role="alert">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <label className="block space-y-2">
              <span className="welcomeLabel">Erişim Şifresi</span>
              <div className="relative">
                <input
                  ref={inputRef}
                  type={showPw ? 'text' : 'password'}
                  autoFocus
                  autoComplete="current-password"
                  autoCorrect="off"
                  spellCheck={false}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Şifreni gir"
                  className="welcomeInput"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="welcomeEyeBtn"
                  aria-label={showPw ? 'Şifreyi gizle' : 'Şifreyi göster'}
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <button type="submit" className="launch flex items-center justify-center gap-2 rounded-lg px-4">
              <span>Giriş Yap</span>
              <ChevronRight className="h-5 w-5" />
            </button>
          </form>

          <div className="welcomeFoot">
            <small>KDR-12 · ÖZEL TALİM OTURUMU</small>
          </div>
        </section>
      </main>
    </div>
  );
};
