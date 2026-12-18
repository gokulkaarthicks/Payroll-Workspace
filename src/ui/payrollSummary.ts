import type { PeriodSummary } from '../domain/periodStatus.ts';

export type SummaryStatus = 'calculated' | 'paid' | 'overdue' | 'in-progress' | 'upcoming';

export type SummaryStatusFilter = SummaryStatus | 'all';

export type SummaryTile = {
  status: SummaryStatus;
  label: string;
  count: number;
  detail: string;
};

export const SUMMARY_STATUSES: { status: SummaryStatus; label: string; detail: string }[] = [
  { status: 'calculated', label: 'Calculated', detail: 'Gross on file' },
  { status: 'paid', label: 'Paid', detail: 'Payment sent' },
  { status: 'overdue', label: 'Overdue', detail: 'Past pay date' },
  { status: 'in-progress', label: 'In progress', detail: 'Open period' },
  { status: 'upcoming', label: 'Upcoming', detail: 'Scheduled ahead' },
];

/** Whether a period belongs to a summary status, using the existing summary selectors. */
export function matchesSummaryStatus(summary: PeriodSummary, status: SummaryStatus | 'all'): boolean {
  switch (status) {
    case 'all':
      return true;
    case 'calculated':
      return summary.calculatedCount > 0;
    case 'paid':
      return summary.payState === 'paid';
    case 'overdue':
      return summary.payState === 'overdue';
    case 'in-progress':
      return summary.payState === 'in-progress';
    case 'upcoming':
      return summary.payState === 'upcoming';
  }
}

export function summarizeStatuses(summaries: PeriodSummary[]): SummaryTile[] {
  return SUMMARY_STATUSES.map(({ status, label, detail }) => ({
    status,
    label,
    detail,
    count: summaries.filter((summary) => matchesSummaryStatus(summary, status)).length,
  }));
}
