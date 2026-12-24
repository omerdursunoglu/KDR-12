import type { SessionReport } from '../types';

const HISTORY_KEY = 'kdr12_reports_v1';
const MAX_REPORTS = 80;

export function loadReports(): SessionReport[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveReport(report: SessionReport): SessionReport[] {
  const existing = loadReports().filter((r) => r.id !== report.id);
  const next = [report, ...existing].slice(0, MAX_REPORTS);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}

export function clearReports() {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // ignore
  }
}

export function formatMs(ms: number | null | undefined, showUnit = true): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  const rounded = Math.round(ms);
  return showUnit ? `${rounded} ms` : String(rounded);
}

export function formatSec(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  return `${(ms / 1000).toFixed(2)} sn`;
}

export function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportReportCsv(report: SessionReport) {
  const headers = [
    'Sira',
    'Hedef',
    'Beklenen',
    'Sonuc',
    'Ham_Sure_ms',
    'Net_Sure_ms',
    'Split_ms',
    'Par_ms',
    'Kaynak',
    'Ag_RTT_ms',
    'Ag_Jitter_ms',
    'Tepe_dB',
  ];
  const rows = report.shots.map((s) => [
    s.stepIndex + 1,
    `"${s.label}"`,
    s.actionExpected,
    s.outcome,
    Math.round(s.reactionMs),
    Math.round(s.netReactionMs),
    s.splitMs !== null ? Math.round(s.splitMs) : '',
    s.parMs ?? '',
    s.source,
    s.networkRttMs ?? '',
    s.networkJitterMs ?? '',
    s.peakDb ?? '',
  ]);
  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  downloadTextFile(`kdr12-rapor-${report.drillId}-${report.id}.csv`, csv, 'text/csv;charset=utf-8');
}

export function exportReportJson(report: SessionReport) {
  downloadTextFile(
    `kdr12-rapor-${report.drillId}-${report.id}.json`,
    JSON.stringify(report, null, 2),
    'application/json;charset=utf-8'
  );
}
