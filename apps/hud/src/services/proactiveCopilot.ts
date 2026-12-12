import type { LaptopVitalsResponse, MilestoneItem } from '../types/jarvis';

export interface CopilotAlert {
  id: string;
  toastText: string;
  spokenText: string;
  tone: 'warn' | 'info' | 'err';
}

export class ProactiveCopilotMonitor {
  private lastBatteryAlertAt = 0;
  private lastCpuAlertAt = 0;
  private highCpuStreak = 0;
  private alertedMilestones = new Set<string>();

  public evaluateVitals(vitals: LaptopVitalsResponse | null): CopilotAlert | null {
    if (!vitals || !vitals.ok) return null;
    const now = Date.now();

    // 1. Battery < 20% unplugged alert (10 min cooldown)
    if (
      vitals.battery !== null &&
      vitals.battery < 20 &&
      !vitals.plugged &&
      now - this.lastBatteryAlertAt > 10 * 60 * 1000
    ) {
      this.lastBatteryAlertAt = now;
      return {
        id: 'battery_low',
        toastText: `Power Reserve Low (${vitals.battery}%) — Connect charger`,
        spokenText: `Sir, power reserves have dropped to ${vitals.battery} percent. I recommend connecting external power.`,
        tone: 'warn',
      };
    }

    // 2. Sustained CPU > 92% for 30s+ (3+ consecutive high polls, 5 min cooldown)
    if (vitals.cpu > 92) {
      this.highCpuStreak += 1;
      if (this.highCpuStreak >= 3 && now - this.lastCpuAlertAt > 5 * 60 * 1000) {
        this.lastCpuAlertAt = now;
        this.highCpuStreak = 0;
        return {
          id: 'cpu_spike',
          toastText: `Sustained CPU Load ${vitals.cpu}% on laptop`,
          spokenText: `Sir, processor load has exceeded ${vitals.cpu} percent continuously. Telemetry advisory logged.`,
          tone: 'warn',
        };
      }
    } else {
      this.highCpuStreak = 0;
    }

    return null;
  }

  public evaluateMilestones(milestones: MilestoneItem[] | undefined): CopilotAlert | null {
    if (!milestones || milestones.length === 0) return null;
    for (const m of milestones) {
      const key = `${m.label}_${m.date}`;
      if (m.days_left >= 0 && m.days_left <= 2 && !this.alertedMilestones.has(key)) {
        this.alertedMilestones.add(key);
        const when = m.days_left === 0 ? 'today' : m.days_left === 1 ? 'tomorrow' : 'in 2 days';
        return {
          id: `milestone_${key}`,
          toastText: `Deadline ${when}: ${m.label}`,
          spokenText: `Proactive reminder, Sir: ${m.label} is scheduled ${when}.`,
          tone: 'info',
        };
      }
    }
    return null;
  }
}

export const proactiveCopilot = new ProactiveCopilotMonitor();
