import type { PayCalendar } from '../types.ts';
import type { AttentionItem, CalendarColumn } from './attention.ts';
import { getPeriodLifecycleState, type PeriodLifecycleState, type PeriodSummary } from './periodStatus.ts';

export type CalendarBoardPeriod = {
  summary: PeriodSummary;
  lifecycleState: PeriodLifecycleState;
  attentionState: 'overdue' | 'needs-attention' | null;
  preferredAttention: AttentionItem | undefined;
  href: string;
};

export type CalendarLane = {
  calendar: PayCalendar;
  periods: CalendarBoardPeriod[];
};

/** The queue is already ranked. Each period inherits its first relevant attention item. */
export function getCalendarLanes(
  columns: CalendarColumn[],
  attention: AttentionItem[],
): CalendarLane[] {
  const preferredByPeriod = new Map<string, AttentionItem>();
  for (const item of attention) {
    if (!preferredByPeriod.has(item.periodId)) preferredByPeriod.set(item.periodId, item);
  }

  return columns.map(({ calendar, periods }) => ({
    calendar,
    periods: periods.map((summary) => {
      const preferredAttention = preferredByPeriod.get(summary.period.id);
      const attentionState = summary.payState === 'overdue'
        ? 'overdue'
        : summary.needsAttention || preferredAttention ? 'needs-attention' : null;
      return {
        summary,
        lifecycleState: getPeriodLifecycleState(summary),
        attentionState,
        preferredAttention,
        href: preferredAttention?.href ?? `#/periods/${encodeURIComponent(summary.period.id)}`,
      };
    }),
  }));
}

export function filterCalendarLanes(lanes: CalendarLane[], attentionOnly: boolean): CalendarLane[] {
  if (!attentionOnly) return lanes;
  return lanes.map((lane) => ({
    ...lane,
    periods: lane.periods.filter((period) => period.attentionState !== null),
  }));
}
