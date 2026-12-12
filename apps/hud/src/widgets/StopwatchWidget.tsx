import { useEffect, useRef, useState } from 'react';
import { Flag, Pause, Play, RotateCcw } from 'lucide-react';

function formatMs(ms: number): string {
  const totalCs = Math.floor(ms / 10);
  const cs = String(totalCs % 100).padStart(2, '0');
  const totalSec = Math.floor(totalCs / 100);
  const sec = String(totalSec % 60).padStart(2, '0');
  const min = String(Math.floor(totalSec / 60)).padStart(2, '0');
  return `${min}:${sec}.${cs}`;
}

export function StopwatchWidget() {
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [laps, setLaps] = useState<number[]>([]);
  const baseStartRef = useRef(0);
  const accumulatedRef = useRef(0);

  useEffect(() => {
    if (!running) return;
    baseStartRef.current = performance.now();
    const id = window.setInterval(() => {
      setElapsedMs(accumulatedRef.current + (performance.now() - baseStartRef.current));
    }, 33);
    return () => window.clearInterval(id);
  }, [running]);

  const toggle = () => {
    if (running) {
      accumulatedRef.current += performance.now() - baseStartRef.current;
      setElapsedMs(accumulatedRef.current);
      setRunning(false);
    } else {
      setRunning(true);
    }
  };

  const reset = () => {
    setRunning(false);
    accumulatedRef.current = 0;
    setElapsedMs(0);
    setLaps([]);
  };

  const recordLap = () => {
    if (elapsedMs <= 0) return;
    setLaps((prev) => [elapsedMs, ...prev.slice(0, 14)]);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
      <div
        className="card"
        style={{
          textAlign: 'center',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
          fontSize: 28,
          fontWeight: 800,
          color: 'var(--accent)',
          fontVariantNumeric: 'tabular-nums',
          padding: '10px 8px',
        }}
      >
        {formatMs(elapsedMs)}
      </div>

      <div style={{ display: 'flex', gap: 6 }}>
        <button
          type="button"
          className={`btn-pill${running ? '' : ' on'}`}
          style={{ flex: 1, justifyContent: 'center' }}
          onClick={toggle}
        >
          {running ? <Pause size={13} /> : <Play size={13} />}
          {running ? 'Pause' : 'Start'}
        </button>
        <button type="button" className="btn-pill" onClick={recordLap} disabled={elapsedMs <= 0}>
          <Flag size={13} /> Lap
        </button>
        <button type="button" className="btn-pill" onClick={reset} title="Reset">
          <RotateCcw size={13} />
        </button>
      </div>

      {laps.length > 0 && (
        <div
          style={{
            maxHeight: 110,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {laps.map((lapMs, i) => (
            <div
              key={`${lapMs}_${i}`}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 11.5,
                padding: '4px 8px',
                borderRadius: 8,
                background: 'rgba(255,255,255,0.04)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span style={{ color: 'var(--muted)' }}>Lap {laps.length - i}</span>
              <span style={{ fontWeight: 700 }}>{formatMs(lapMs)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
