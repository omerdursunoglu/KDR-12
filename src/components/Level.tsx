export function Level({
  flow = false,
  value,
  set,
}: {
  flow?: boolean;
  value: number;
  set: (v: number) => void;
}) {
  return (
    <label className="level">
      <span>
        {flow ? 'Görüntü akışı' : 'Efekt sesi'}
        <b>%{value}</b>
      </span>
      <input
        type="range"
        min={flow ? 50 : 0}
        max={flow ? 150 : 200}
        step="5"
        value={value}
        onChange={(e) => set(+e.target.value)}
      />
    </label>
  );
}
