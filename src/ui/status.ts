import type { PaymentState } from '../domain/payments.ts';
import type { PeriodPayState } from '../domain/periodStatus.ts';

const TONE_BADGE = {
  overdue: 'border-overdue/25 bg-red-50 text-overdue',
  amber: 'border-amber/25 bg-amber-50 text-amber',
  settled: 'border-settled/25 bg-teal-50 text-settled',
  neutral: 'border-primary/20 bg-secondary text-secondary-foreground',
  neutralMuted: 'border-border bg-muted text-muted-foreground',
  quiet: 'border-border bg-card text-muted-foreground',
} as const;

const TONE_TEXT = {
  overdue: 'text-overdue',
  amber: 'text-amber',
  settled: 'text-settled',
  neutral: 'text-foreground',
  neutralMuted: 'text-muted-foreground',
  quiet: 'text-muted-foreground',
} as const;

type BadgeTone = keyof typeof TONE_BADGE;

export function badgeToneClass(tone: BadgeTone): string {
  return TONE_BADGE[tone];
}

function periodTone(state: PeriodPayState): BadgeTone {
  switch (state) {
    case 'overdue': return 'overdue';
    case 'needs-attention': return 'amber';
    case 'paid': return 'settled';
    case 'calculated':
    case 'in-progress': return 'neutral';
    default: return 'quiet';
  }
}

/** Text-only status tone, used where a full badge would be too heavy. */
export function statusClass(state: PeriodPayState): string {
  return TONE_TEXT[periodTone(state)];
}

/** Border and fill classes for shadcn Badge statuses. */
export function periodBadgeClass(state: PeriodPayState): string {
  return TONE_BADGE[periodTone(state)];
}

function paymentTone(state: PaymentState | 'mixed' | null): BadgeTone {
  if (state === 'paid') return 'settled';
  if (state === 'partially-paid' || state === 'overpaid') return 'overdue';
  if (state === 'unpaid' || state === 'mixed') return 'amber';
  return 'quiet';
}

export function paymentBadgeClass(state: PaymentState | 'mixed' | null): string {
  return TONE_BADGE[paymentTone(state)];
}

export function paymentStateClass(state: PaymentState | null): string {
  return TONE_TEXT[paymentTone(state)];
}
