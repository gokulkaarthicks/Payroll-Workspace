import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from 'cn';
import type { PayrollBoard } from '../api/client.ts';
import type { PayrollIndex } from '../domain/indexes.ts';
import { personPeriodKey } from '../domain/indexes.ts';
import { currentContract, describePay } from '../domain/contracts.ts';
import { formatDay, formatDayRange } from '../domain/dates.ts';
import { formatMoney } from '../domain/money.ts';
import { paymentStateLabel, summarizePayments } from '../domain/payments.ts';
import { getPeriodLifecycleState, payStateLabel, periodLifecycle } from '../domain/periodStatus.ts';
import { getPersonPeriods } from '../domain/payroll.ts';
import type { Person } from '../types.ts';
import { periodBadgeClass } from './status.ts';
import { BackToOverview } from './BackLink.tsx';
import { Badge } from './shadcn/badge.tsx';
import { Button } from './shadcn/button.tsx';

type PersonViewProps = {
  person: Person;
  board: PayrollBoard;
  index: PayrollIndex;
};

export function PersonView({ person, board, index }: PersonViewProps) {
  const contract = currentContract(person, board.company.now);
  const calendarName = board.calendars.find((calendar) => calendar.id === contract?.calendar)?.name;
  const periods = getPersonPeriods(board, person.id);

  return (
    <div>
      <BackToOverview />
      <h1 className="mt-4 text-2xl font-semibold leading-tight tracking-tight text-foreground">{person.name}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {person.role} · {person.site}
        {contract ? ` · ${describePay(contract.pay)} · ${calendarName}` : ''}
      </p>
      <PeriodList periods={periods} person={person} board={board} index={index} />
    </div>
  );
}

const VISIBLE_PERIODS = 4;

function PeriodList({
  periods,
  person,
  board,
  index,
}: {
  periods: ReturnType<typeof getPersonPeriods>;
  person: Person;
  board: PayrollBoard;
  index: PayrollIndex;
}) {
  const [expanded, setExpanded] = useState(false);
  const hasMore = periods.length > VISIBLE_PERIODS;
  const shown = expanded ? periods : periods.slice(0, VISIBLE_PERIODS);

  return (
    <>
      <ul className="mt-4 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card shadow-sm">
        {shown.map((period) => {
          const key = personPeriodKey(person.id, period.id);
          const gross = index.grossByKey.get(key);
          const payment = summarizePayments(gross, index.paymentsByKey.get(key) ?? []);
          const sheets = index.timesheetsByPersonPeriod.get(key) ?? [];
          const calendar = board.calendars.find((item) => item.id === period.calendarId);
          const lifecycle = getPeriodLifecycleState({
            lifecycle: periodLifecycle(period, board.company.now),
            calculatedCount: gross ? 1 : 0,
            paidCount: payment.status === 'paid' ? 1 : 0,
          });
          return (
            <li key={period.id}>
              <a
                href={`#/people/${person.id}/periods/${encodeURIComponent(period.id)}`}
                className="flex items-start justify-between gap-4 px-4 py-3 no-underline transition-colors hover:bg-secondary/50"
              >
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-foreground">
                      {calendar?.name} {formatDayRange(period.workFrom, period.workThrough)}
                    </span>
                    <Badge variant="outline" className={cn('rounded-sm', periodBadgeClass(lifecycle))}>
                      {payStateLabel(lifecycle)}
                    </Badge>
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    Pay {formatDay(period.payDate)} · {sheets.length} {sheets.length === 1 ? 'timesheet' : 'timesheets'}
                  </span>
                </span>
                <span className="money shrink-0 text-right text-sm">
                  <span className="block font-medium text-foreground">
                    {gross ? formatMoney(gross.grossCents) : 'No gross yet'}
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {gross || payment.payments.length > 0
                      ? `${paymentStateLabel(payment.status)} · ${formatMoney(payment.paidCents)}`
                      : ''}
                  </span>
                </span>
              </a>
            </li>
          );
        })}
      </ul>
      {hasMore ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-2"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          <ChevronDown
            aria-hidden="true"
            className={cn('transition-transform duration-150', expanded && 'rotate-180')}
          />
          {expanded ? 'Show recent periods only' : `Show all ${periods.length} periods`}
        </Button>
      ) : null}
    </>
  );
}
