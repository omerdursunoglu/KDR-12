import { Level } from './Level';
import { useEffect, useRef, useState } from 'react';
import type { LiveDrillSnapshot, SessionReport } from '../types';
import { RoomSyncClient, type RemoteCommandPayload } from '../lib/sync';
import { DRILLS } from '../data/drills';
import { Crosshair, Monitor, Wifi, Volume2, VolumeX } from 'lucide-react';
export function MobileRemote({ roomId, onSwitchToHost }: { roomId: string; onSwitchToHost: () => void }) {
  const client = useRef<RoomSyncClient | null>(null);
  const [state, set] = useState<LiveDrillSnapshot | null>(null),
    [online, connect] = useState(false),
    [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [report, show] = useState<SessionReport | null>(null);
  const [edit, change] = useState<string | null>(null);
  useEffect(() => {
    const c = (client.current = new RoomSyncClient(roomId, 'remote', {
      onDrillState: set,
      onReport: show,
      onPresence: (p) => connect(p.hostConnected),
      onLatency: (l) => {
        if (!l.connected) connect(false);
        setErrorMsg(l.connected ? null : l.error || null);
      },
    }));
    c.connect();
    return () => c.disconnect();
  }, [roomId]);
  const running = state?.phase === 'active' || state?.phase === 'countdown';
  const send = (command: RemoteCommandPayload) => {
    if (online) client.current?.sendCommand(command);
  };
  const adjust = (args: Omit<RemoteCommandPayload, 'command'>) => send({ ...args, command: 'configure' });
  const dry = state?.inputMode === 'dry_fire';
  return (
    <section className="hand">
      <small>
        <Wifi /> KDR 12 · {roomId} · {online ? 'BAĞLI' : 'BAĞLANIYOR'}
      </small>
      {state && online ? (
        <>
          <h1>{state.drillName}</h1>
          {state.phase === 'report' ? (
            <>
              {report && (
                <div className="stats">
                  {[
                    ['Süre', (report.totalDurationMs / 1000).toFixed(1) + ' sn'],
                    ['Ortalama', report.avgReactionMs === null ? '—' : report.avgReactionMs + ' ms'],
                    ['Yanlış tepki', report.falseTriggers],
                    ['Süre aşımı', report.timeouts],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <small>{label}</small>
                      <b>{value}</b>
                    </div>
                  ))}
                </div>
              )}
              {!dry && (
                <button className="launch" onClick={() => send({ command: 'retry' })}>
                  Tekrar başlat
                </button>
              )}
              <button onClick={() => send({ command: 'dismiss' })}>Talim seçimine dön</button>
            </>
          ) : (
            <>
              {!running && !dry && (
                <>
                  <div className="remoteList">
                    {DRILLS.map((d) => (
                      <button
                        key={d.id}
                        aria-pressed={d.id === state.drillId}
                        onClick={() => adjust({ drillId: d.id })}
                      >
                        {d.name}
                      </button>
                    ))}
                  </div>
                  <small>
                    {DRILLS.find((d) => d.id === state.drillId)?.category === 'karar' ? 'ADIM' : 'ATIŞ'}{' '}
                    SAYISI
                  </small>
                  <div className="toggle">
                    <input
                      type="number"
                      min={1}
                      max={999}
                      inputMode="numeric"
                      aria-label="Tur uzunluğu"
                      value={edit ?? (state.totalSteps || '')}
                      placeholder="∞"
                      onChange={(e) => {
                        change(e.target.value);
                        const limit = Number(e.target.value);
                        if (Number.isInteger(limit) && limit > 0 && limit <= 999) adjust({ limit });
                      }}
                      onBlur={() => change(null)}
                    />
                    <button
                      aria-pressed={!state.totalSteps}
                      onClick={() => adjust({ limit: state.totalSteps ? 0 : 10 })}
                    >
                      ∞ Sınırsız
                    </button>
                  </div>
                </>
              )}
              {state.drillId === 'forest' && (
                <>
                  <div className="toggle">
                    {[3, 4, 5].map((speed) => (
                      <button
                        key={speed}
                        aria-pressed={speed === state.speed}
                        onClick={() => adjust({ speed })}
                      >
                        {speed} km/sa
                      </button>
                    ))}
                  </div>
                  <Level flow value={state.flow} set={(flow) => adjust({ flow })} />
                  {!running && <p>Yalnızca silahsız kullanım · B hedefinde dokun, A hedefinde bekle.</p>}
                </>
              )}
              {running && (
                <>
                  <p>
                    {state.currentStepIndex + 1} / {state.totalSteps || '∞'}
                  </p>
                  {!dry && (
                    <button
                      className="pad"
                      disabled={state.phase !== 'active'}
                      onContextMenu={(e) => e.preventDefault()}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        if (e.isPrimary)
                          client.current?.sendTrigger({ source: 'touch_remote', peakDb: null });
                      }}
                    >
                      <Crosshair size={84} />
                      {state.phase === 'countdown'
                        ? state.countdownValue
                        : state.drillId === 'forest'
                          ? 'DOKUN'
                          : 'ATEŞ'}
                    </button>
                  )}
                </>
              )}
              {(!dry || state.sound) && <Level value={state.volume} set={(volume) => adjust({ volume })} />}
              {dry && !running ? (
                <>
                  <p>Mikrofon ve emniyet onayı bilgisayardan yönetilir.</p>
                  <button onClick={() => send({ command: 'set_mode', inputMode: 'touch' })}>
                    Telefon moduna geç
                  </button>
                </>
              ) : (
                <button
                  className={running ? 'end' : 'launch'}
                  onClick={() => send({ command: running ? 'stop' : 'start' })}
                >
                  {running ? 'Turu bitir' : 'Talimi başlat'}
                </button>
              )}
              <div className="toggle">
                <button
                  onClick={() =>
                    adjust({ sound: !state.sound, ...(!state.volume ? { volume: 100 } : {}) })
                  }
                >
                  {state.sound ? <Volume2 /> : <VolumeX />}
                  {state.sound ? 'Sesi kapat' : 'Sesi aç'}
                </button>
                {running && <button onClick={() => send({ command: 'reset' })}>Sıfırla</button>}
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <p>{errorMsg || 'Bilgisayardaki oturum bekleniyor.'}</p>
          <button onClick={() => client.current?.reconnect()}>Yeniden dene</button>
        </>
      )}
      {!running && !online && (
        <button onClick={onSwitchToHost}>
          <Monitor />
          Ana ekran
        </button>
      )}
    </section>
  );
}
