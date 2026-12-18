import { useMemo } from 'react';
import { Check, X } from 'lucide-react';
import { cn } from 'cn';
import type { AttentionItem, CalendarColumn } from '../domain/attention.ts';
import { formatDay, formatDayRange, formatFullDate, formatSnapshotAsOf } from '../domain/dates.ts';
import { formatMoney } from '../domain/money.ts';
import { paymentStateLabel } from '../domain/payments.ts';
import type { PeriodSummary } from '../domain/periodStatus.ts';
import { CalendarBoard } from './CalendarBoard.tsx';
import {
  matchesSummaryStatus,
  SUMMARY_STATUSES,
  summarizeStatuses,
  type SummaryStatus,
  type SummaryStatusFilter,
} from './payrollSummary.ts';
import { badgeToneClass, paymentBadgeClass } from './status.ts';
import { Badge } from './shadcn/badge.tsx';
import { Button } from './shadcn/button.tsx';
import { ScrollArea } from './shadcn/scroll-area.tsx';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './shadcn/table.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from './shadcn/tooltip.tsx';

const PRIORITY_LABELS: Record<AttentionItem['rank'], string> = {
  1: 'Overdue payroll',
  2: 'Ended shift',
  3: 'Payment difference',
  4: 'Upcoming payday',
  5: 'Clock closing',
};

const PRIORITY_HINTS: Record<AttentionItem['rank'], string> = {
  1: 'The pay date has passed and payment is outstanding.',
  2: 'An ended shift still needs approval, a missing clock, or recalculation.',
  3: 'The payment total does not match the latest calculation.',
  4: 'Payday is scheduled and unresolved shifts remain.',
  5: 'The shift is about to end and clock-out has not been recorded.',
};

const PRIORITY_BADGES: Record<AttentionItem['rank'], string> = {
  1: badgeToneClass('overdue'),
  2: badgeToneClass('amber'),
  3: badgeToneClass('overdue'),
  4: badgeToneClass('amber'),
  5: badgeToneClass('neutralMuted'),
};

const STATUS_HINTS: Record<SummaryStatus, string> = {
  calculated: 'Calculated periods',
  paid: 'Fully paid periods',
  overdue: 'Overdue periods',
  'in-progress': 'Open periods',
  upcoming: 'Upcoming periods',
};

const ATTENTION_HEADER_PX = 40;
// Row height includes the 1px bottom border so the viewport height never clips the last visible row.
const ATTENTION_ROW_PX = 73;
const ATTENTION_MAX_ROWS = 5;

const STATUS_ACCENT: Record<SummaryStatus, string> = {
  calculated: 'border-l-primary',
  paid: 'border-l-settled',
  overdue: 'border-l-overdue',
  'in-progress': 'border-l-slate-400',
  upcoming: 'border-l-amber',
};

const HEAD_CELL = 'sticky top-0 z-10 h-10 border-b border-border bg-muted px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground';

type OverviewProps = {
  now: string;
  attention: AttentionItem[];
  calendars: CalendarColumn[];
  summaries: PeriodSummary[];
  peopleCount: number;
  statusFilter: SummaryStatusFilter;
  onStatusFilterChange: (filter: SummaryStatusFilter) => void;
  calendarId: string | 'all';
  onCalendarIdChange: (calendarId: string | 'all') => void;
};

function PaymentStatus({ item }: { item: AttentionItem }) {
  const label = item.paymentState === 'mixed' ? 'Mixed payments' : paymentStateLabel(item.paymentState);
  return (
    <Badge
      variant="outline"
      className={cn('px-2 py-0 text-[11px] font-medium', paymentBadgeClass(item.paymentState))}
    >
      {label}
    </Badge>
  );
}

export function Overview({
  now,
  attention,
  calendars,
  summaries,
  peopleCount,
  statusFilter,
  onStatusFilterChange,
  calendarId,
  onCalendarIdChange,
}: OverviewProps) {
  const tiles = useMemo(() => summarizeStatuses(summaries), [summaries]);
  const statusPeriodIds = useMemo(
    () => new Set(
      summaries
        .filter((summary) => matchesSummaryStatus(summary, statusFilter))
        .map((summary) => summary.period.id),
    ),
    [summaries, statusFilter],
  );
  const scopedAttention = useMemo(
    () => (statusFilter === 'all'
      ? attention
      : attention.filter((item) => statusPeriodIds.has(item.periodId))),
    [attention, statusFilter, statusPeriodIds],
  );
  const visible = scopedAttention;
  const activeStatusLabel = statusFilter === 'all'
    ? null
    : SUMMARY_STATUSES.find((item) => item.status === statusFilter)?.label ?? null;
  const attentionHeight = visible.length === 0
    ? 0
    : ATTENTION_HEADER_PX + Math.min(visible.length, ATTENTION_MAX_ROWS) * ATTENTION_ROW_PX;

  function toggleStatus(status: SummaryStatus) {
    onStatusFilterChange(statusFilter === status ? 'all' : status);
  }

  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pb-1">
        <h1 className="text-2xl font-semibold leading-tight tracking-tight text-foreground">
          {formatFullDate(now)}
        </h1>
        <p className="text-sm text-muted-foreground">{formatSnapshotAsOf(now)}</p>
      </div>

      <section aria-label="Payroll status summary" className="mt-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {tiles.map((tile) => {
            const active = statusFilter === tile.status;
            return (
              <Tooltip key={tile.status}>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    aria-pressed={active}
                    onClick={() => toggleStatus(tile.status)}
                    className={cn(
                      'relative h-auto w-full flex-col items-start gap-1 overflow-hidden rounded-md border-l-4 border-y border-r px-3.5 py-3 text-left transition-shadow',
                      STATUS_ACCENT[tile.status],
                      active
                        ? 'border-y-primary/40 border-r-primary/40 bg-secondary text-foreground shadow-sm ring-1 ring-inset ring-primary/40 hover:bg-secondary hover:text-foreground'
                        : 'border-y-border border-r-border bg-card text-foreground hover:border-y-border hover:border-r-border hover:bg-muted/60 hover:shadow-sm',
                    )}
                  >
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {tile.label}
                    </span>
                    <span className="flex items-baseline gap-1.5">
                      <span className="money text-2xl font-semibold leading-none text-foreground">{tile.count}</span>
                      <span className="text-xs font-normal text-muted-foreground">
                        {tile.count === 1 ? 'period' : 'periods'}
                      </span>
                    </span>
                    <span className="mt-0.5 text-[11px] font-normal leading-tight text-muted-foreground">{tile.detail}</span>
                    {active ? (
                      <Check aria-hidden="true" className="absolute right-2.5 top-2.5 size-3.5 text-primary" />
                    ) : null}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">{STATUS_HINTS[tile.status]}</TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="attention-heading" className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="attention-heading" className="text-base font-semibold tracking-tight">Start here</h2>
            {activeStatusLabel ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    className="text-xs"
                    onClick={() => onStatusFilterChange('all')}
                  >
                    {activeStatusLabel} periods
                    <X aria-hidden="true" />
                    <span className="sr-only">Clear status filter</span>
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Clear status filter</TooltipContent>
              </Tooltip>
            ) : null}
          </div>
          <p role="status" className="text-sm text-muted-foreground">
            {scopedAttention.length} {scopedAttention.length === 1 ? 'item' : 'items'}
          </p>
        </div>

        <div className="mt-2.5 overflow-hidden rounded-lg border border-border bg-card shadow-sm">
          {visible.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted-foreground">
              {attention.length === 0
                ? 'No payroll items need attention.'
                : 'No attention items for the selected period status.'}
            </p>
          ) : (
            <ScrollArea
              key={`${statusFilter}-${calendarId}`}
              className="w-full"
              style={{ height: attentionHeight }}
              horizontal
              scrollRegion="attention"
              viewportClassName="snap-y snap-proximity [scroll-padding-top:2.5rem]"
              viewportProps={{ role: 'region', 'aria-label': 'Ranked attention queue', tabIndex: 0 }}
            >
              <Table className="min-w-[60rem] table-fixed" containerClassName="overflow-visible">
                <colgroup>
                  <col className="w-[44%]" />
                  <col className="w-[16%]" />
                  <col className="w-[12%]" />
                  <col className="w-[14%]" />
                  <col className="w-[14%]" />
                </colgroup>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className={cn(HEAD_CELL, 'px-4')}>Problem and reason</TableHead>
                    <TableHead className={HEAD_CELL}>Calendar / work period</TableHead>
                    <TableHead className={cn(HEAD_CELL, 'text-right')}>Calculated gross</TableHead>
                    <TableHead className={HEAD_CELL}>Payment state</TableHead>
                    <TableHead className={HEAD_CELL}>Pay date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map((item) => (
                    <TableRow key={item.id} className="h-[73px] snap-start hover:bg-secondary/40">
                      <TableCell className="px-4 py-2 align-middle whitespace-normal">
                        <a
                          href={item.href}
                          aria-label={`${item.title} · ${item.why}`}
                          className="group block text-foreground no-underline"
                        >
                        <div className="flex items-center gap-2">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Badge
                                variant="outline"
                                className={cn(
                                  'shrink-0 cursor-default px-2 py-0 text-[11px] font-medium',
                                  PRIORITY_BADGES[item.rank],
                                )}
                              >
                                {PRIORITY_LABELS[item.rank]}
                              </Badge>
                            </TooltipTrigger>
                            <TooltipContent>{PRIORITY_HINTS[item.rank]}</TooltipContent>
                          </Tooltip>
                          <p className="min-w-0 flex-1 truncate text-sm font-medium text-foreground" title={item.title}>
                            {item.title}
                          </p>
                        </div>
                        <p
                          className="mt-1 line-clamp-2 text-xs leading-4 text-muted-foreground"
                          title={item.why}
                        >
                          {item.why}
                        </p>
                        </a>
                      </TableCell>
                      <TableCell className="px-3 py-2 align-middle whitespace-normal">
                        <span className="block truncate text-sm font-medium">{item.calendarName}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {formatDayRange(item.period.workFrom, item.period.workThrough)}
                        </span>
                      </TableCell>
                      <TableCell className="money px-3 py-2 text-right align-middle">
                        {item.grossCents === null ? (
                          <span className="text-xs text-muted-foreground">Pending</span>
                        ) : (
                          <span className="whitespace-nowrap text-sm font-semibold">{formatMoney(item.grossCents)}</span>
                        )}
                      </TableCell>
                      <TableCell className="px-3 py-2 align-middle">
                        <PaymentStatus item={item} />
                      </TableCell>
                      <TableCell className="px-3 py-2 align-middle">
                        <time
                          dateTime={item.payDate}
                          className={cn('text-sm', item.rank === 1 ? 'font-medium text-overdue' : 'text-foreground')}
                        >
                          {formatDay(item.payDate)}
                        </time>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ScrollArea>
          )}
        </div>
      </section>

      <CalendarBoard
        calendars={calendars}
        attention={attention}
        peopleCount={peopleCount}
        statusFilter={statusFilter}
        onClearStatusFilter={() => onStatusFilterChange('all')}
        calendarId={calendarId}
        onCalendarIdChange={onCalendarIdChange}
      />
    </div>
  );
}
