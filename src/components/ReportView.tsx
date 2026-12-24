import type { SessionReport } from '../types';
import { formatMs, exportReportCsv, exportReportJson } from '../lib/storage';
import { X, History } from 'lucide-react';
export function ReportView({
  report: r,
  history,
  onClose,
  onSelectHistory,
}: {
  report: SessionReport;
  history: SessionReport[];
  onClose: () => void;
  onSelectHistory: (r: SessionReport) => void;
}) {
  const prior = history.filter(
    (p) =>
      p.createdAt < r.createdAt &&
      p.drillId === r.drillId &&
      p.inputMode === r.inputMode &&
      p.voiceTestMode === r.voiceTestMode &&
      p.totalSteps === r.totalSteps &&
      p.avgReactionMs !== null &&
      p.hits + p.correctHolds === p.totalSteps,
  );
  const best = Math.min(...prior.map((p) => p.avgReactionMs!));
  const record =
    r.hits + r.correctHolds === r.totalSteps &&
    prior.length > 0 &&
    r.avgReactionMs !== null &&
    r.avgReactionMs < best;
  return (
    <div className="backdrop">
      <section className="summary" role="dialog" aria-label="Talim raporu">
        <button style={{ float: 'right' }} onClick={onClose}>
          <X />
          Kapat
        </button>
        <small>
          TALİM RAPORU ·{' '}
          {r.voiceTestMode ? 'SES TESTİ' : r.inputMode === 'touch' ? 'DOKUNMA' : 'KURU TETİK'}
        </small>
        <h1>{r.drillName}</h1>
        <p>
          {r.totalSteps} adımı {(r.totalDurationMs / 1000).toFixed(2)} saniyede tamamladın.
        </p>
        <h2>
          {record
            ? 'En hızlı hatasız turun!'
            : r.avgReactionMs === null
              ? 'Geçerli tepki yok'
              : formatMs(r.avgReactionMs) + ' ortalama'}
        </h2>
        {record && <p>Önceki hatasız tur rekorundan {best - r.avgReactionMs!} ms hızlısın.</p>}
        <div className="stats">
          {[
            ['En hızlı tepki', formatMs(r.bestReactionMs)],
            ['Doğru karar', r.hits + r.correctHolds],
            ['Yanlış tepki', r.falseTriggers + r.manualMisses],
            ['Süre aşımı', r.timeouts],
          ].map(([label, value]) => (
            <div key={label}>
              <small>{label}</small>
              <b>{value}</b>
            </div>
          ))}
        </div>
        {r.totalSteps > 0 && (
          <p>
            {Math.round((100 * (r.hits + r.correctHolds)) / r.totalSteps)}% doğru karar · {r.hits} doğru
            tepki, {r.correctHolds} doğru bekleme
          </p>
        )}
        <p>Yalnızca komuta verilen tepki ölçüldü. Fiziksel isabet ölçülmedi.</p>
        <small>
          <History /> GEÇMİŞ
        </small>
        <select
          aria-label="Geçmiş raporlar"
          value={r.id}
          onChange={(e) => onSelectHistory(history.find((p) => p.id === e.target.value)!)}
        >
          {history.map((p) => (
            <option key={p.id} value={p.id}>
              {new Date(p.createdAt).toLocaleString('tr-TR')} · {p.drillName} · {p.totalSteps}
            </option>
          ))}
        </select>
        <div className="toggle">
          <button onClick={() => exportReportCsv(r)}>CSV indir</button>
          <button onClick={() => exportReportJson(r)}>JSON indir</button>
        </div>
      </section>
    </div>
  );
}
