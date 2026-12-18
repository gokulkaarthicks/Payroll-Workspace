import { useLayoutEffect, useMemo, type RefObject } from 'react';
import { cn } from 'cn';
import { formatDay, formatDayRange, isOvernight, timePart } from '../domain/dates.ts';
import { formatMoney } from '../domain/money.ts';
import { payStateLabel } from '../domain/periodStatus.ts';
import { searchPayroll } from '../domain/search.ts';
import type { PayrollSnapshot } from '../types.ts';
import { statusClass } from './status.ts';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from './shadcn/command.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './shadcn/dialog.tsx';

type SearchDialogProps = {
  snapshot: PayrollSnapshot;
  query: string;
  onQueryChange: (query: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  onClose: () => void;
  onSelect: (href: string) => void;
};

const ITEM_CLASS =
  'flex cursor-pointer items-start justify-between gap-3 rounded-md px-3 py-2.5 data-[selected=true]:bg-secondary';
const GROUP_CLASS =
  'px-2 py-1.5 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground';

export function SearchDialog({ snapshot, query, onQueryChange, inputRef, onClose, onSelect }: SearchDialogProps) {
  const results = useMemo(() => searchPayroll(snapshot, query), [snapshot, query]);
  const trimmed = query.trim();
  const count = results.people.length + results.periods.length + results.payments.length;

  useLayoutEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, [inputRef]);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="gap-0 overflow-hidden p-0 sm:max-w-3xl"
        showCloseButton
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          inputRef.current?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader className="border-b border-border px-4 py-3 pr-12 text-left">
          <DialogTitle className="text-base font-semibold tracking-tight">Search payroll</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Search people, pay periods, shifts, and payments.
          </DialogDescription>
        </DialogHeader>

        <Command shouldFilter={false} className="h-auto bg-transparent">
          <CommandInput
            ref={inputRef}
            id="payroll-search-input"
            autoComplete="off"
            value={query}
            onValueChange={onQueryChange}
            placeholder="Name, role, site, calendar, date, or payment ID"
            className="h-11 text-sm placeholder:text-muted-foreground"
            aria-label="Search by name, role, site, calendar, work or shift date, or payment ID"
          />

          <p role="status" className="border-b border-border px-4 py-1.5 text-xs text-muted-foreground">
            {trimmed
              ? `${count} ${count === 1 ? 'result' : 'results'}`
              : 'Try a name, role, site, calendar, date, or payment ID such as pay018.'}
          </p>

          {trimmed ? (
            <CommandList className="max-h-[min(58vh,32rem)]">
              {count === 0 ? (
                <CommandEmpty className="py-10 text-sm text-muted-foreground">
                  No payroll records match your search.
                </CommandEmpty>
              ) : null}

              {results.people.length > 0 ? (
                <CommandGroup
                  heading={`People (${results.people.length})`}
                  className={GROUP_CLASS}
                >
                  {results.people.map((result) => {
                    const { person, href, preferredPeriod, recentPeriods, matchingShifts } = result;
                    return (
                      <div key={person.id}>
                        <CommandItem
                          value={`person-${person.id}`}
                          onSelect={() => onSelect(href)}
                          className={ITEM_CLASS}
                        >
                          <span className="min-w-0">
                            <span className="block text-sm font-medium">{person.name}</span>
                            <span className="mt-0.5 block text-xs text-muted-foreground">
                              {person.role} · {person.site}
                            </span>
                          </span>
                          <span className="shrink-0 text-xs font-medium text-muted-foreground">
                            {preferredPeriod
                              ? formatDayRange(preferredPeriod.workFrom, preferredPeriod.workThrough)
                              : 'View person'}
                          </span>
                        </CommandItem>

                        {matchingShifts.length > 0 ? (
                          <p className="mt-1.5 px-3 text-[11px] font-medium text-muted-foreground">Matching shifts</p>
                        ) : null}
                        {matchingShifts.map(({ timesheet, href: shiftHref, period, calendarName }) => {
                          const overnight = isOvernight(timesheet.planned.start, timesheet.planned.end);
                          const approvalLabel = timesheet.approval === null
                            ? 'Unapproved'
                            : timesheet.approval.status === 'approved'
                              ? 'Approved'
                              : 'Rejected';
                          return (
                            <CommandItem
                              key={timesheet.id}
                              value={`shift-${timesheet.id}`}
                              onSelect={() => onSelect(shiftHref)}
                              className={cn(ITEM_CLASS, 'ml-5 border-l border-border py-2')}
                            >
                              <span className="min-w-0">
                                <span className="block text-sm font-medium">
                                  {overnight ? 'Overnight shift' : 'Shift'} · {formatDay(timesheet.planned.start)}{' '}
                                  {timePart(timesheet.planned.start)}-{timePart(timesheet.planned.end)}
                                </span>
                                <span className="mt-0.5 block text-xs text-muted-foreground">
                                  {calendarName} {formatDayRange(period.workFrom, period.workThrough)}
                                </span>
                              </span>
                              <span
                                className={cn(
                                  'shrink-0 text-xs font-medium',
                                  timesheet.approval === null ? 'text-amber' : 'text-muted-foreground',
                                )}
                              >
                                {approvalLabel}
                              </span>
                            </CommandItem>
                          );
                        })}

                        {recentPeriods.length > 0 ? (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 px-3 pb-1.5">
                            <span className="text-[11px] font-medium text-muted-foreground">Recent periods</span>
                            {recentPeriods.map(({ period, calendarName, href: periodHref }) => (
                              <CommandItem
                                key={period.id}
                                value={`recent-${person.id}-${period.id}`}
                                onSelect={() => onSelect(periodHref)}
                                className="inline-flex w-auto cursor-pointer rounded-md border border-border px-2 py-1 text-xs text-foreground data-[selected=true]:bg-secondary"
                              >
                                {calendarName} {formatDayRange(period.workFrom, period.workThrough)}
                              </CommandItem>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </CommandGroup>
              ) : null}

              {results.periods.length > 0 ? (
                <CommandGroup
                  heading={`Pay periods (${results.periods.length})`}
                  className={GROUP_CLASS}
                >
                  {results.periods.map(({ summary, calendarName, paymentLabel, href }) => (
                    <CommandItem
                      key={summary.period.id}
                      value={`period-${summary.period.id}`}
                      onSelect={() => onSelect(href)}
                      className={ITEM_CLASS}
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">
                          {calendarName} {formatDayRange(summary.period.workFrom, summary.period.workThrough)}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          Pay {formatDay(summary.period.payDate)} ·{' '}
                          <span className={statusClass(summary.payState)}>{payStateLabel(summary.payState)}</span>
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-xs">
                        <span className="money block text-sm font-semibold">{formatMoney(summary.grossCents)} gross</span>
                        <span className="mt-0.5 block text-muted-foreground">Payment: {paymentLabel}</span>
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}

              {results.payments.length > 0 ? (
                <CommandGroup
                  heading={`Payments (${results.payments.length})`}
                  className={GROUP_CLASS}
                >
                  {results.payments.map(({ payment, person, period, calendarName, href }) => (
                    <CommandItem
                      key={payment.id}
                      value={`payment-${payment.id}`}
                      onSelect={() => onSelect(href)}
                      className={ITEM_CLASS}
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">
                          {payment.id} · {person.name}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {calendarName} {formatDayRange(period.workFrom, period.workThrough)}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-xs">
                        <span className="money block text-sm font-semibold">{formatMoney(payment.amountCents)}</span>
                        <time dateTime={payment.paidOn} className="mt-0.5 block text-muted-foreground">
                          Paid {formatDay(payment.paidOn)}
                        </time>
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}
            </CommandList>
          ) : null}
        </Command>
      </DialogContent>
    </Dialog>
  );
}
