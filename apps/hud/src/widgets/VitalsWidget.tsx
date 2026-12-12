import { useEffect, useState } from 'react';
import { Zap } from 'lucide-react';
import { fetchLaptopVitals } from '../services/laptopAgentClient';
import type { JarvisConfig, LaptopVitalsResponse } from '../types/jarvis';

interface VitalsWidgetProps {
  config: JarvisConfig;
  laptopOnline: boolean;
  initialVitals: LaptopVitalsResponse | null;
}

function GaugeArc({
  label,
  value,
  sub,
}: {
  label: string;
  value: number | null;
  sub?: string;
}) {
  const pct = value === null ? 0 : Math.max(0, Math.min(100, value));
  const r = 22;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - pct / 100);

  return (
    <div
      className="card"
      style={{
        padding: '8px 6px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 3,
      }}
    >
      <div style={{ position: 'relative', width: 54, height: 54, display: 'grid', placeItems: 'center' }}>
        <svg width="54" height="54" viewBox="0 0 54 54">
          <circle cx="27" cy="27" r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="4.5" />
          <circle
            cx="27"
            cy="27"
            r={r}
            fill="none"
            stroke={pct > 85 ? '#ef4444' : 'var(--accent)'}
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={c.toFixed(2)}
            strokeDashoffset={offset.toFixed(2)}
            transform="rotate(-90 27 27)"
            style={{ transition: 'stroke-dashoffset 0.4s ease' }}
          />
        </svg>
        <span style={{ position: 'absolute', fontSize: 11.5, fontWeight: 800, color: '#fff' }}>
          {value === null ? 'AC' : `${Math.round(pct)}%`}
        </span>
      </div>
      <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--accent)' }}>{label}</div>
      {sub && <div style={{ fontSize: 9.5, color: 'var(--muted)' }}>{sub}</div>}
    </div>
  );
}

export function VitalsWidget({
  config,
  laptopOnline,
  initialVitals,
}: VitalsWidgetProps) {
  const [vitals, setVitals] = useState<LaptopVitalsResponse | null>(initialVitals);

  useEffect(() => {
    if (initialVitals) setVitals(initialVitals);
  }, [initialVitals]);

  useEffect(() => {
    if (!laptopOnline || !config.localAgent) return;
    let active = true;
    const poll = async () => {
      const v = await fetchLaptopVitals(config);
      if (active && v) setVitals(v);
    };
    void poll();
    const id = window.setInterval(() => void poll(), 5000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [config, laptopOnline]);

  if (!laptopOnline) {
    return (
      <div className="card" style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
        Windows Laptop Agent (port 8000) is offline. Launch{' '}
        <code>Start_JARVIS_2.0_Complete.bat</code> or link Cloudflare Tunnel in Settings.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 7 }}>
        <GaugeArc label="CPU" value={vitals?.cpu ?? 0} />
        <GaugeArc label="RAM" value={vitals?.ram ?? 0} />
        <GaugeArc label="DISK" value={vitals?.disk ?? 0} />
        <GaugeArc
          label="BATTERY"
          value={vitals?.battery ?? null}
          sub={vitals?.plugged ? 'Charging ⚡' : 'On Battery'}
        />
      </div>

      <div
        className="card"
        style={{
          padding: '7px 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          fontSize: 11,
        }}
      >
        <span style={{ color: 'var(--muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <Zap size={12} style={{ color: 'var(--accent)' }} /> Active:
        </span>
        <span
          style={{
            color: '#fff',
            fontWeight: 600,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {vitals?.active_window || 'Desktop'}
        </span>
      </div>
    </div>
  );
}
