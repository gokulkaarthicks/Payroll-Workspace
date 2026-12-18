import { cn } from 'cn';
import type { PayrollIndex } from '../domain/indexes.ts';
import { personPeriodKey } from '../domain/indexes.ts';
import { contractOn, currentContract, describePay } from '../domain/contracts.ts';
import { formatDay, formatDayRange } from '../domain/dates.ts';
import { formatMoney } from '../domain/money.ts';
import { paymentStateLabel, summarizePayments } from '../domain/payments.ts';
import { getPeriodLifecycleState, payStateLabel, type PeriodSummary } from '../domain/periodStatus.ts';
import type { Person } from '../types.ts';
import { periodBadgeClass } from './status.ts';
import { BackToOverview } from './BackLink.tsx';
import { Badge } from './shadcn/badge.tsx';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './shadcn/table.tsx';

type PeriodViewProps = {
  summary: PeriodSummary;
  calendarName: string;
  people: Person[];
  index: PayrollIndex;
  now: string;
};

const HEAD = 'h-9 px-3 text-xs font-medium text-muted-foreground';

export function PeriodView({ summary, calendarName, people, index, now }: PeriodViewProps) {
  const lifecycle = getPeriodLifecycleState(summary);
  const periodPeople = people.filter((person) => {
    const hasSheet = (index.timesheetsByPersonPeriod.get(personPeriodKey(person.id, summary.period.id)) ?? [])
      .length;
    const hasGross = index.grossByKey.has(personPeriodKey(person.id, summary.period.id));
    const contract = contractOn(person, summary.period.workThrough);
    const hasPayment = index.paymentsByKey.has(personPeriodKey(person.id, summary.period.id));
    return hasSheet > 0 || hasGross || hasPayment || contract?.calendar === summary.period.calendarId;
  });

  return (
    <div>
      <BackToOverview />

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">{calendarName}</span>
        <Badge variant="outline" className={cn('rounded-sm', periodBadgeClass(lifecycle))}>
          {payStateLabel(lifecycle)}
        </Badge>
        {summary.payState !== lifecycle ? (
          <Badge variant="outline" className={cn('rounded-sm', periodBadgeClass(summary.payState))}>
            {payStateLabel(summary.payState)}
          </Badge>
        ) : null}
      </div>
      <h1 className="mt-1 text-2xl font-semibold leading-tight tracking-tight text-foreground">
        {formatDayRange(summary.period.workFrom, summary.period.workThrough)}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Pay date {formatDay(summary.period.payDate)}
      </p>

      <dl className="mt-4 grid gap-4 rounded-lg border border-border bg-card px-4 py-3.5 shadow-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-muted-foreground">Timesheets</dt>
          <dd className="money mt-0.5 text-lg font-semibold">{summary.timesheetCount}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Waiting review</dt>
          <dd className={cn('money mt-0.5 text-lg font-semibold', summary.pendingReview ? 'text-amber' : 'text-foreground')}>
            {summary.pendingReview}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Calculated</dt>
          <dd className="money mt-0.5 text-lg font-semibold">
            {summary.calculatedCount}{' '}
            <span className="text-sm font-normal text-muted-foreground">· {formatMoney(summary.grossCents)}</span>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Paid</dt>
          <dd className="money mt-0.5 text-lg font-semibold">
            {summary.paidCount}{' '}
            <span className="text-sm font-normal text-muted-foreground">· {formatMoney(summary.paidCents)}</span>
          </dd>
        </div>
      </dl>

      <div className="mt-4 overflow-hidden rounded-lg border border-border bg-card shadow-sm">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted hover:bg-muted">
              <TableHead className={`${HEAD} pl-4 pr-3`}>Person</TableHead>
              <TableHead className={HEAD}>Arrangement</TableHead>
              <TableHead className={HEAD}>Timesheets</TableHead>
              <TableHead className={`${HEAD} text-right`}>Calculated gross</TableHead>
              <TableHead className={`${HEAD} px-4`}>Payment</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {periodPeople.map((person) => {
              const key = personPeriodKey(person.id, summary.period.id);
              const sheets = index.timesheetsByPersonPeriod.get(key) ?? [];
              const pending = sheets.filter((sheet) => sheet.approval === null).length;
              const gross = index.grossByKey.get(key);
              const payment = summarizePayments(gross, index.paymentsByKey.get(key) ?? []);
              const contract = contractOn(person, summary.period.workThrough) ?? currentContract(person, now);
              const mismatch = payment.status === 'partially-paid' || payment.status === 'overpaid';
              return (
                <TableRow key={person.id} className="whitespace-normal">
                  <TableCell className="py-2.5 pl-4 pr-3 align-middle">
                    <a
                      href={`#/people/${person.id}/periods/${encodeURIComponent(summary.period.id)}`}
                      className="text-sm font-medium text-foreground no-underline underline-offset-4 hover:underline"
                    >
                      {person.name}
                    </a>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {person.role} · {person.site}
                    </div>
                  </TableCell>
                  <TableCell className="px-3 py-2.5 align-middle text-sm text-muted-foreground">
                    {contract ? describePay(contract.pay) : '-'}
                  </TableCell>
                  <TableCell className="px-3 py-2.5 align-middle text-sm">
                    {sheets.length}
                    {pending ? <span className="text-amber"> · {pending} unapproved</span> : null}
                  </TableCell>
                  <TableCell className="money px-3 py-2.5 text-right align-middle text-sm font-medium">
                    {gross ? formatMoney(gross.grossCents) : '-'}
                  </TableCell>
                  <TableCell className="py-2.5 pl-4 pr-3 align-middle text-sm">
                    {gross || payment.payments.length > 0 ? (
                      <span className={cn('money', mismatch ? 'font-medium text-overdue' : '')}>
                        {paymentStateLabel(payment.status)} · {formatMoney(payment.paidCents)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
