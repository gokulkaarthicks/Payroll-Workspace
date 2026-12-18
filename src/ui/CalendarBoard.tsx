import { useMemo, useRef } from 'react';
import { cn } from 'cn';
import type { AttentionItem, CalendarColumn } from '../domain/attention.ts';
import { getCalendarLanes, type CalendarBoardPeriod } from '../domain/calendarBoard.ts';
import { formatDay, formatDayRange } from '../domain/dates.ts';
import { formatMoney } from '../domain/money.ts';
import { payStateLabel, type PeriodPayState } from '../domain/periodStatus.ts';
import { matchesSummaryStatus, SUMMARY_STATUSES, type SummaryStatusFilter } from './payrollSummary.ts';
import { periodBadgeClass } from './status.ts';
import { Badge } from './shadcn/badge.tsx';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './shadcn/select.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from './shadcn/tooltip.tsx';

/* Top edge marks the period's pay state; upcoming/ended periods carry no mark. */
const PERIOD_TOP: Record<PeriodPayState, string> = {
  paid: 'border-t-settled',
  calculated: 'border-t-input',
  overdue: 'border-t-overdue',
  'needs-attention': 'border-t-amber',
  'in-progress': 'border-t-ink',
  upcoming: 'border-t-border',
  ended: 'border-t-border',
};

const LABEL_COLORS: Record<PeriodPayState, string> = {
  paid: 'text-settled',
  calculated: 'text-foreground',
  overdue: 'text-overdue',
  'needs-attention': 'text-amber',
  'in-progress': 'text-foreground',
  upcoming: 'text-muted-foreground',
  ended: 'text-muted-foreground',
};

type CalendarBoardProps = {
  calendars: CalendarColumn[];
  attention: AttentionItem[];
  peopleCount: number;
  statusFilter: SummaryStatusFilter;
  onClearStatusFilter: () => void;
  calendarId: string | 'all';
  onCalendarIdChange: (calendarId: string | 'all') => void;
};

function CalendarPeriod({ item, calendarName }: { item: CalendarBoardPeriod; calendarName: string }) {
  const { summary, lifecycleState, attentionState, preferredAttention } = item;
  const { period } = summary;
  const range = formatDayRange(period.workFrom, period.workThrough);
  const displayState = attentionState ?? lifecycleState;

  return (
    <li className="w-[15.5rem] shrink-0">
      <a
        href={item.href}
        aria-label={`${calendarName} ${range}${preferredAttention ? `, ${preferredAttention.title}` : ''}`}
        className={cn(
          'group flex h-full flex-col border-t-[3px] bg-card px-3.5 pb-3 pt-2.5 text-foreground no-underline transition-colors hover:bg-secondary/50 focus-visible:outline-offset-[-3px]',
          PERIOD_TOP[displayState],
        )}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <h4 className="text-sm font-semibold">{range}</h4>
          <time
            dateTime={period.payDate}
            className={cn('text-xs', attentionState === 'overdue' ? 'font-medium text-overdue' : 'text-muted-foreground')}
          >
            Pay {formatDay(period.payDate)}
          </time>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span className={cn('text-xs font-medium', LABEL_COLORS[lifecycleState])}>
            {payStateLabel(lifecycleState)}
          </span>
          {attentionState ? (
            <Badge
              variant="outline"
              className={cn(
                'rounded-sm px-1.5 py-0 text-[11px] font-medium',
                periodBadgeClass(attentionState),
              )}
            >
              {payStateLabel(attentionState)}
            </Badge>
          ) : null}
        </div>

        <dl className="mt-2.5 grid grid-cols-2 gap-2 border-y border-border py-2">
          <div>
            <dt className="text-[11px] text-muted-foreground">Gross total</dt>
            <dd className="money mt-0.5 text-sm font-semibold">{formatMoney(summary.grossCents)}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-muted-foreground">Payment total</dt>
            <dd className="money mt-0.5 text-sm font-semibold">{formatMoney(summary.paidCents)}</dd>
          </div>
        </dl>
        <dl className="mt-2 grid grid-cols-3 gap-1.5 text-xs">
          <div>
            <dt className="min-h-7 text-[11px] leading-tight text-muted-foreground">Unpaid</dt>
            <dd className={cn(
              'money font-semibold',
              summary.unpaidCount ? (attentionState === 'overdue' ? 'text-overdue' : 'text-amber') : 'text-muted-foreground',
            )}>
              {summary.unpaidCount}
            </dd>
          </div>
          <div>
            <dt className="min-h-7 text-[11px] leading-tight text-muted-foreground">Differences</dt>
            <dd className={cn('money font-semibold', summary.mismatchCount ? 'text-overdue' : 'text-muted-foreground')}>
              {summary.mismatchCount}
            </dd>
          </div>
          <div>
            <dt className="min-h-7 text-[11px] leading-tight text-muted-foreground">Unapproved shifts</dt>
            <dd className={cn('money font-semibold', summary.pendingReview ? 'text-amber' : 'text-muted-foreground')}>
              {summary.pendingReview}
            </dd>
          </div>
        </dl>

        {preferredAttention ? (
          <div className="mt-auto pt-2.5">
            <p className="text-[11px] leading-tight text-muted-foreground">{preferredAttention.title}</p>
            <p className="mt-0.5 text-xs font-medium text-primary underline-offset-4 group-hover:underline">
              {preferredAttention.why}
            </p>
          </div>
        ) : null}
      </a>
    </li>
  );
}

export function CalendarBoard({
  calendars,
  attention,
  peopleCount,
  statusFilter,
  onClearStatusFilter,
  calendarId,
  onCalendarIdChange,
}: CalendarBoardProps) {
  const lanes = useMemo(() => getCalendarLanes(calendars, attention), [calendars, attention]);
  const scopedLanes = useMemo(
    () => lanes
      .filter((lane) => calendarId === 'all' || lane.calendar.id === calendarId)
      .map((lane) => ({
        ...lane,
        periods: lane.periods.filter((period) => matchesSummaryStatus(period.summary, statusFilter)),
      })),
    [lanes, calendarId, statusFilter],
  );
  const visibleLanes = scopedLanes;
  const viewport = useRef<HTMLDivElement>(null);
  const statusLabel = statusFilter === 'all'
    ? null
    : SUMMARY_STATUSES.find((item) => item.status === statusFilter)?.label ?? null;

  function changeCalendar(value: string) {
    if (viewport.current) viewport.current.scrollLeft = 0;
    onCalendarIdChange(value);
  }

  return (
    <section aria-labelledby="calendars-heading" className="mt-9 scroll-mt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h2 id="calendars-heading" className="text-base font-semibold tracking-tight">Across the calendars</h2>
          {statusLabel ? (
            <span className="flex items-center gap-1 text-sm text-muted-foreground">
              · {statusLabel} periods
              <button
                type="button"
                onClick={onClearStatusFilter}
                className="ml-1 rounded-sm text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring/70"
              >
                Clear
              </button>
            </span>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">
          {peopleCount} people on {calendars.length} pay calendars
        </p>
      </div>

      {calendars.length > 1 ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <Select value={calendarId} onValueChange={changeCalendar}>
            <SelectTrigger
              size="sm"
              aria-label="Filter calendar overview by pay calendar"
              className="w-[12.5rem] bg-card text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All calendars</SelectItem>
              {calendars.map(({ calendar }) => (
                <SelectItem key={calendar.id} value={calendar.id}>
                  {calendar.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      <div
        ref={viewport}
        role="region"
        aria-label="Calendar lanes"
        data-payroll-scroll-region="calendars"
        tabIndex={0}
        className="mt-2.5 max-h-[36rem] overflow-auto scroll-pl-40 rounded-lg border border-border bg-card shadow-sm focus-visible:outline-offset-[-2px] sm:scroll-pl-48"
      >
        <div className="w-max min-w-full">
          {visibleLanes.map((lane) => (
            <section key={lane.calendar.id} aria-label={lane.calendar.name} className="flex border-b border-border last:border-b-0">
              <header className="sticky left-0 z-20 w-40 shrink-0 border-r border-border bg-muted px-3.5 py-3.5 sm:w-48">
                <h3 className="text-sm font-semibold text-foreground">{lane.calendar.name}</h3>
                <p className="mt-2.5 text-xs font-medium text-muted-foreground">
                  {lane.periods.length} {lane.periods.length === 1 ? 'period' : 'periods'}
                </p>
              </header>
              {lane.periods.length > 0 ? (
                <ul className="flex divide-x divide-border">
                  {lane.periods.map((item) => (
                    <CalendarPeriod key={item.summary.period.id} item={item} calendarName={lane.calendar.name} />
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-6 text-sm text-muted-foreground">No periods match the current filters.</p>
              )}
            </section>
          ))}
        </div>
      </div>
    </section>
  );
}
