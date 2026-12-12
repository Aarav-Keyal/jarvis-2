import { useEffect, useState } from 'react';
import type { MilestoneItem } from '../types/jarvis';

interface ClockRadarWidgetProps {
  milestones: MilestoneItem[];
}

export function ClockRadarWidget({ milestones }: ClockRadarWidgetProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const timeStr = now.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const dateStr = now.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  // Compute day progress in IST
  const istParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(now)
    .split(':');
  const minsToday = Number(istParts[0] || 0) * 60 + Number(istParts[1] || 0);
  const dayPct = Math.round((minsToday / 1440) * 100);

  const nextMilestone = [...milestones]
    .filter((m) => m.days_left >= 0)
    .sort((a, b) => a.days_left - b.days_left)[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="card" style={{ textAlign: 'center', padding: '10px 10px' }}>
        <div style={{ fontSize: 10, color: 'var(--accent)', fontWeight: 700, letterSpacing: '1.4px' }}>
          IST • INDIA STANDARD TIME
        </div>
        <div
          style={{
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
            fontSize: 24,
            fontWeight: 800,
            color: '#fff',
            marginTop: 2,
          }}
        >
          {timeStr}
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>{dateStr}</div>

        <div style={{ marginTop: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--muted)' }}>
            <span>Day Progress</span>
            <span>{dayPct}%</span>
          </div>
          <div className="vital-bar-bg">
            <div className="vital-bar-fill" style={{ width: `${dayPct}%` }} />
          </div>
        </div>
      </div>

      {nextMilestone ? (
        <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>{nextMilestone.label}</div>
            <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>
              {nextMilestone.date} • {nextMilestone.tag.toUpperCase()}
            </div>
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, color: nextMilestone.days_left <= 3 ? '#ef4444' : 'var(--accent)' }}>
            {nextMilestone.days_left}d
          </div>
        </div>
      ) : (
        <div className="card" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
          Countdown Radar synced — open Vault → Radar for full milestones.
        </div>
      )}
    </div>
  );
}
