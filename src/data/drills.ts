import type { DrillConfig, SequenceStep } from '../types';

function drill(
  id: DrillConfig['id'],
  name: string,
  shortDesc: string,
  lanes: number,
  par: number | null,
  category: DrillConfig['category'],
): DrillConfig {
  const distances =
    id === 'multi_depth'
      ? [25, 50, 75, 40, 60]
      : id === 'forest'
        ? [9, 12]
        : lanes === 5
          ? [8, 12, 16, 12, 8]
          : lanes === 3
            ? [10, 15, 10]
            : [10];
  const targets = Array.from({ length: lanes }, (_, i) => ({
    id: String(i + 1),
    label: String(i + 1),
    x: (i - (lanes - 1) / 2) / Math.max(1, (lanes - 1) / 2),
    y: 0,
    z: -distances[i],
    distanceLabel: distances[i] + ' m',
    kind: 'number' as const,
  }));
  return {
    id,
    name,
    shortDesc,
    category,
    targets,
    defaultParMs: par,
    environment: 'number_bay',
    distanceSummary: '',
    order: 0,
    shotCount: 10,
    instructionTr: shortDesc,
    realisticNoteTr: '',
    buildSequence() {
      const steps: SequenceStep[] = [];
      for (let i = 0; i < (id === 'cadence' ? 9 : 10); i++) {
        let lane = id === 'sequential_numbers' ? i % lanes : Math.floor(Math.random() * lanes);
        if (id === 'multi_depth') lane = [0, 2, 3, 4, 1, 3, 2, 0, 1, 4][i];
        if (id === 'cadence') lane = [0, 0, 2, 1, 1, 0, 2, 2, 1][i];
        else if (lanes > 2 && String(lane + 1) === steps.at(-1)?.targetId) lane = (lane + 1) % lanes;
        const prevHold = steps.at(-1)?.action === 'hold';
        const hold =
          category === 'karar' &&
          Math.random() < (id === 'forest' ? (prevHold ? 0.1 : 0.24) : 0.34);
        const variant = Math.floor(Math.random() * 4);
        steps.push({
          stepIndex: i,
          variant: id === 'forest' ? variant : undefined,
          targetId: String(lane + 1),
          label:
            (id === 'forest' ? (hold ? 'Hedef A · ' : 'Hedef B · ') : 'Plaka ') +
            (lane + 1) +
            ' · ' +
            targets[lane].distanceLabel,
          action: hold ? 'hold' : 'shoot',
          parMs: par ?? undefined,
          cueText:
            id === 'forest'
              ? ''
              : id === 'cadence'
                ? ['A', 'B', 'C'][lane]
                : id === 'multi_depth'
                  ? targets[lane].distanceLabel
                  : hold
                    ? 'BEKLE'
                    : 'ATEŞ',
        });
      }
      return steps;
    },
  };
}
export const DRILLS = [
  drill('rail_range', 'Çelik Hat', 'Turuncu yanan plakaya tepki ver. Süre sınırı yok.', 5, null, 'temel'),
  drill(
    'sequential_numbers',
    'Sıralı Geçiş',
    'Soldan sağa yanan plakaları sırayla takip et.',
    5,
    null,
    'temel',
  ),
  drill(
    'popup_tactical',
    'Ani Hedef',
    'Rastgele beliren plakaya 1,9 saniye içinde tepki ver.',
    5,
    1900,
    'hiz',
  ),
  drill('stress_command', 'Karar Testi', 'Turuncuda tepki ver, kırmızı çarpıda bekle.', 3, 1800, 'karar'),
  drill('bill_drill', 'Seri Ritim', 'Merkez plakası her yandığında tekrar tepki ver.', 1, null, 'hiz'),
  drill(
    'forest',
    'Orman Parkuru',
    'B hedefinde dokun veya sesle ("TAK") tepki ver, A hedefinde bekle.',
    2,
    2400,
    'karar',
  ),
  drill(
    'multi_depth',
    'Uzak Hat',
    '25–75 m · Farklı derinliklerde yanan plakayı takip et.',
    5,
    null,
    'takip',
  ),
  drill(
    'cadence',
    'Çift Ritim',
    'Aynı çelik levha iki kez yanar, ardından diğer levhaya geçilir.',
    3,
    1600,
    'hiz',
  ),
];
export const DRILL_MAP: Record<string, DrillConfig> = Object.fromEntries(DRILLS.map((d) => [d.id, d]));
export function series(d: DrillConfig, count: number) {
  const list: SequenceStep[] = [];
  while (list.length < (count || 10)) list.push(...d.buildSequence());
  return list.slice(0, count || 10).map((s, stepIndex) => ({ ...s, stepIndex }));
}
