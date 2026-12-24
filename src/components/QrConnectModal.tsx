import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Smartphone, Copy, Check, Wifi, WifiOff, X, RefreshCw } from 'lucide-react';
import type { LatencyStats, ServerInfo } from '../types';
import { isStaticHost } from '../lib/sync';

interface QrConnectModalProps {
  open: boolean;
  roomId: string;
  remoteCount: number;
  latency: LatencyStats;
  onClose: () => void;
  onOpenRemoteHere: () => void;
  onRetry?: () => void;
}

export const QrConnectModal: React.FC<QrConnectModalProps> = ({
  open,
  roomId,
  remoteCount,
  latency,
  onClose,
  onOpenRemoteHere,
  onRetry,
}) => {
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [useHttps, setUseHttps] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (isStaticHost(window.location.hostname)) return;
    fetch('/api/info')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setServerInfo(data);
      })
      .catch(() => undefined);
  }, [open]);

  const buildTargetUrl = () => {
    if (typeof window === 'undefined') return '';
    const lanIp = serverInfo?.lanIps?.[0];
    if (lanIp) {
      if (useHttps && serverInfo?.httpsPort) {
        return `https://${lanIp}:${serverInfo.httpsPort}/?role=remote&room=${roomId}`;
      }
      const activePort = window.location.port || (serverInfo?.httpPort ? String(serverInfo.httpPort) : '');
      const portPart = activePort ? `:${activePort}` : '';
      return `${window.location.protocol}//${lanIp}${portPart}/?role=remote&room=${roomId}`;
    }
    const baseUrl = new URL('./', window.location.href);
    baseUrl.search = '';
    baseUrl.hash = '';
    return `${baseUrl.href}?role=remote&room=${roomId}`;
  };

  const targetUrl = buildTargetUrl();

  useEffect(() => {
    if (!open || !targetUrl) return;
    QRCode.toDataURL(targetUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0A0D10', light: '#F1F5F9' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [open, targetUrl]);

  if (!open) return null;

  const isConnecting = !latency.connected && latency.status === 'connecting';

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0D10]/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
    >
      <div className="max-h-[94dvh] overflow-y-auto w-full max-w-lg rounded-2xl border border-[#28323E] bg-[#12161B] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#28323E] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#D99B26]/15 text-[#D99B26]">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <h2 id="qr-modal-title" className="text-lg font-semibold text-[#F1F5F9]">
                Telefonu Bağla (PWA Kumanda)
              </h2>
              <p className="text-xs text-[#96A2AF]">
                QR kodunu telefonunla okut; bağlandığında bu pencere otomatik kapanır. (Aynı Wi-Fi veya mobil veri üzerinden WebRTC ile bağlanır.)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-[#96A2AF] hover:bg-[#1A2028] hover:text-[#F1F5F9]"
            aria-label="Kapat"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
          <div className="flex h-[200px] w-[200px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#28323E] bg-[#F1F5F9] p-2">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="Mobil kumanda QR kodu" className="h-full w-full object-contain" />
            ) : (
              <span className="text-xs text-[#0A0D10]">QR hazırlanıyor...</span>
            )}
          </div>

          <div className="flex-1 space-y-3 w-full">
            <div className="rounded-xl border border-[#28323E] bg-[#1A2028] p-3">
              <div className="text-[11px] uppercase tracking-wider text-[#96A2AF]">Oda Kodu</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="font-mono-num text-2xl font-bold tracking-widest text-[#D99B26]">
                  {roomId}
                </span>
                <span
                  className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                    latency.connected
                      ? 'bg-[#4E9A6F]/15 text-[#8EC8A6]'
                      : isConnecting
                        ? 'bg-[#D99B26]/15 text-[#F2C15B]'
                        : 'bg-[#C94A4A]/15 text-[#FCA5A5]'
                  }`}
                >
                  {latency.connected ? (
                    <Wifi className="h-3.5 w-3.5" />
                  ) : isConnecting ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <WifiOff className="h-3.5 w-3.5" />
                  )}
                  {remoteCount > 0
                    ? `${remoteCount} Telefon Bağlı`
                    : latency.connected
                      ? 'Bekliyor'
                      : isConnecting
                        ? 'Bağlanıyor'
                        : 'Çevrimdışı'}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#96A2AF]">
                <span>
                  Ping:{' '}
                  <span className="font-mono-num text-[#F1F5F9]">
                    {latency.rttMs !== null ? `${latency.rttMs} ms` : '—'}
                  </span>
                </span>
                <span>
                  Jitter:{' '}
                  <span className="font-mono-num text-[#F1F5F9]">
                    {latency.jitterMs !== null ? `±${latency.jitterMs} ms` : '—'}
                  </span>
                </span>
                {latency.transport && (
                  <span className="uppercase tracking-wider text-[#96A2AF]/80">
                    {latency.transport === 'ws' ? 'Yerel Ağ' : 'WebRTC'}
                  </span>
                )}
              </div>
              {!latency.connected && latency.error && (
                <p className="mt-2 text-[11px] leading-snug text-[#FCA5A5]">{latency.error}</p>
              )}
              {!latency.connected && onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#394656] bg-[#12161B] py-1.5 text-[11px] font-medium text-[#F1F5F9] hover:border-[#D99B26] btn-tactile"
                >
                  <RefreshCw className="h-3 w-3" />
                  Bağlantıyı Yeniden Dene
                </button>
              )}
            </div>

            {serverInfo?.httpsPort && (
              <label className="flex items-center gap-2 text-xs text-[#96A2AF]">
                <input
                  type="checkbox"
                  checked={useHttps}
                  onChange={(e) => setUseHttps(e.target.checked)}
                  className="accent-[#D99B26]"
                />
                <span>HTTPS kullan (PWA kurulumu için)</span>
              </label>
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={targetUrl}
                className="w-full min-w-0 rounded-lg border border-[#28323E] bg-[#0A0D10] px-3 py-2 font-mono-num text-[11px] text-[#F1F5F9]"
              />
              <button
                type="button"
                onClick={copyUrl}
                className="flex h-[36px] shrink-0 items-center justify-center rounded-lg border border-[#28323E] bg-[#1A2028] px-3 text-xs text-[#F1F5F9] hover:border-[#D99B26] btn-tactile"
                aria-label="Bağlantıyı kopyala"
              >
                {copied ? <Check className="h-4 w-4 text-[#4E9A6F]" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenRemoteHere}
              className="w-full min-h-[42px] rounded-xl border border-[#28323E] bg-[#1A2028] text-xs font-medium text-[#F1F5F9] hover:border-[#D99B26] btn-tactile"
            >
              Kumanda Görünümünü Bu Cihazda Önizle
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
