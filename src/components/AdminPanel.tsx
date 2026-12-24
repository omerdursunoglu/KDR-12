import React, { useState } from 'react';
import {
  ShieldCheck,
  Lock,
  Eye,
  EyeOff,
  Mic,
  MicOff,
  Trash2,
  LogOut,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  isAdminAuthenticated,
  setAdminAuthenticated,
  verifyAdminCredentials,
  type AdminConfig,
} from '../lib/admin';

interface AdminPanelProps {
  config: AdminConfig;
  reportCount: number;
  onUpdateConfig: (next: AdminConfig) => void;
  onResetReports: () => void;
  onExit: () => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  config,
  reportCount,
  onUpdateConfig,
  onResetReports,
  onExit,
}) => {
  const [authed, setAuthed] = useState<boolean>(() => isAdminAuthenticated());
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2600);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const ok = await verifyAdminCredentials(username, password);
      if (ok) {
        setAdminAuthenticated(true);
        setAuthed(true);
        setPassword('');
      } else {
        setError('Kullanıcı adı veya şifre hatalı.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = () => {
    setAdminAuthenticated(false);
    setAuthed(false);
    setUsername('');
    setPassword('');
  };

  const toggleDryFire = () => {
    const next = { ...config, dryFireEnabled: !config.dryFireEnabled };
    onUpdateConfig(next);
    flash(next.dryFireEnabled ? 'Kuru tetik modu açıldı.' : 'Kuru tetik modu kapatıldı.');
  };

  const handleReset = () => {
    if (!reportCount) return;
    if (window.confirm('Tüm kayıtlı raporlar ve en iyi atış rekorları silinsin mi?')) {
      onResetReports();
      flash('Tüm raporlar sıfırlandı.');
    }
  };

  return (
    <div className="kdr min-h-dvh h-auto overflow-y-auto">
      <header className="bar">
        <b className="brand">
          <i />
          KDR<span>12</span>
        </b>
        <small className="subtitle">YÖNETİCİ PANELİ</small>
        <div className="spacer" />
        <button onClick={onExit}>
          <ArrowLeft />
          <span>Ana ekran</span>
        </button>
        {authed && (
          <button onClick={handleLogout}>
            <LogOut />
            <span>Çıkış</span>
          </button>
        )}
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        {!authed ? (
          <form
            onSubmit={handleLogin}
            className="w-full max-w-md rounded-xl border border-[#2d353b] bg-[#13191e] p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-center gap-3 border-b border-[#2d353b] pb-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#ffb32b]/15 text-[#ffb32b]">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight">Yönetici Girişi</h1>
                <p className="text-xs text-[#9daab3]">
                  Sistem ayarlarını değiştirmek için giriş yapın.
                </p>
              </div>
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-lg border border-[#c94a4a]/60 bg-[#c94a4a]/15 px-3 py-2 text-xs text-[#fca5a5]">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-3">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#9daab3]">
                  Kullanıcı Adı
                </span>
                <input
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Kullanıcı adı"
                  className="w-full rounded-lg border border-[#2d353b] bg-[#0c1115] px-3.5 py-2.5 text-sm text-[#eef1f2] focus:border-[#ffb32b] focus:outline-none"
                  required
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#9daab3]">
                  Şifre
                </span>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-[#2d353b] bg-[#0c1115] px-3.5 py-2.5 pr-10 text-sm text-[#eef1f2] focus:border-[#ffb32b] focus:outline-none"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9daab3] hover:text-[#eef1f2]"
                    aria-label={showPw ? 'Şifreyi gizle' : 'Şifreyi göster'}
                  >
                    {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[46px] rounded-lg bg-[#ffb32b] text-[#15130c] font-bold text-sm hover:bg-[#ffca61] transition disabled:opacity-50"
            >
              {busy ? 'Kontrol ediliyor...' : 'Giriş Yap'}
            </button>
          </form>
        ) : (
          <div className="w-full max-w-xl rounded-xl border border-[#2d353b] bg-[#13191e] p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between gap-4 border-b border-[#2d353b] pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#4e9a6f]/20 text-[#71eab0]">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="text-lg font-bold tracking-tight">Sistem Yönetimi</h1>
                  <p className="text-xs text-[#9daab3]">Hoş geldiniz, nazenin</p>
                </div>
              </div>
              {notice && (
                <div className="flex items-center gap-1.5 rounded-full border border-[#4e9a6f]/60 bg-[#4e9a6f]/15 px-3 py-1 text-xs text-[#c5f5d9]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{notice}</span>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[#2d353b] bg-[#0c1115] p-4 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    config.dryFireEnabled
                      ? 'bg-[#ffb32b]/15 text-[#ffb32b]'
                      : 'bg-[#c94a4a]/15 text-[#ff7262]'
                  }`}
                >
                  {config.dryFireEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                </div>
                <div>
                  <div className="font-semibold text-sm flex items-center gap-2">
                    Kuru Tetik Modu
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        config.dryFireEnabled
                          ? 'bg-[#4e9a6f]/20 text-[#71eab0]'
                          : 'bg-[#c94a4a]/20 text-[#ff8b80]'
                      }`}
                    >
                      {config.dryFireEnabled ? 'Açık' : 'Kapalı'}
                    </span>
                  </div>
                  <p className="text-xs text-[#9daab3] mt-1 leading-relaxed">
                    Kapatıldığında ana ekranda kuru tetik seçeneği devre dışı kalır ve aktifse telefon
                    moduna geçilir.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={toggleDryFire}
                className={`shrink-0 min-h-[40px] px-4 rounded-lg text-xs font-bold border transition ${
                  config.dryFireEnabled
                    ? 'border-[#a93529] bg-[#a93529]/20 text-[#ff9b90] hover:bg-[#a93529]/35'
                    : 'border-[#4e9a6f] bg-[#4e9a6f]/20 text-[#9df2c4] hover:bg-[#4e9a6f]/35'
                }`}
              >
                {config.dryFireEnabled ? 'Kapat' : 'Aç'}
              </button>
            </div>

            <div className="rounded-xl border border-[#2d353b] bg-[#0c1115] p-4 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#1a2127] text-[#9daab3]">
                  <Trash2 className="h-4 w-4" />
                </div>
                <div>
                  <div className="font-semibold text-sm">Kayıtlı Raporlar ve Rekorlar</div>
                  <p className="text-xs text-[#9daab3] mt-1">
                    {reportCount > 0
                      ? `Toplam ${reportCount} oturum raporu kayıtlı.`
                      : 'Kayıtlı rapor bulunmuyor.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={!reportCount}
                onClick={handleReset}
                className="shrink-0 min-h-[40px] px-4 rounded-lg text-xs font-bold border border-[#2d353b] bg-[#1a2127] text-[#eef1f2] hover:border-[#c94a4a] hover:text-[#ff9b90] disabled:opacity-40 transition"
              >
                Tümünü Sıfırla
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
