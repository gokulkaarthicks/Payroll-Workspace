import { useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { Toaster } from 'sonner';
import { useHashRoute } from './hooks/useHashRoute.ts';
import { usePayroll } from './hooks/usePayroll.ts';
import { formatNow } from './domain/dates.ts';
import type { SummaryStatusFilter } from './ui/payrollSummary.ts';
import { SearchDialog } from './ui/SearchDialog.tsx';
import { Overview } from './ui/Overview.tsx';
import { PeriodView } from './ui/PeriodView.tsx';
import { PersonPeriodView } from './ui/PersonPeriodView.tsx';
import { PersonView } from './ui/PersonView.tsx';
import { ReviewQueue } from './ui/ReviewQueue.tsx';
import { Button } from './ui/shadcn/button.tsx';
import { TooltipProvider } from './ui/shadcn/tooltip.tsx';

export function App() {
  const payroll = usePayroll();
  const { route, navigate } = useHashRoute();
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const [statusFilter, setStatusFilter] = useState<SummaryStatusFilter>('all');
  const [calendarId, setCalendarId] = useState<string | 'all'>('all');

  if (payroll.loading && !payroll.board) {
    return (
      <main className="mx-auto max-w-6xl px-6 py-16">
        <p role="status" className="text-sm text-muted-foreground">Loading payroll records...</p>
      </main>
    );
  }

  if (payroll.error && !payroll.board) {
    return (
      <main className="mx-auto max-w-6xl px-6 py-16">
        <div role="alert">
          <h1 className="text-xl font-semibold tracking-tight">Payroll records did not load</h1>
          <p className="mt-2 text-sm text-muted-foreground">{payroll.error}</p>
        </div>
        <Button type="button" variant="outline" className="mt-5" onClick={() => void payroll.reload()}>
          Try again
        </Button>
      </main>
    );
  }

  if (!payroll.board || !payroll.index || !payroll.client) return null;

  const { board, index } = payroll;
  const period =
    route.name === 'period' || route.name === 'personPeriod'
      ? index.periodsById.get(route.periodId)
      : undefined;
  const person =
    route.name === 'person' || route.name === 'personPeriod'
      ? index.peopleById.get(route.personId)
      : undefined;
  const summary = period
    ? payroll.summaries.find((item) => item.period.id === period.id)
    : undefined;
  const calendarName = period
    ? board.calendars.find((calendar) => calendar.id === period.calendarId)?.name
    : undefined;
  const onOverview = route.name === 'overview';

  function navClass(active: boolean) {
    return active
      ? 'border-b-2 border-primary px-1 pb-1 text-sm font-semibold text-primary no-underline'
      : 'border-b-2 border-transparent px-1 pb-1 text-sm text-muted-foreground no-underline hover:border-primary/40 hover:text-foreground';
  }

  return (
    <TooltipProvider delayDuration={250}>
      <div className="min-h-screen bg-paper">
        <header className="sticky top-0 z-30 border-b border-border bg-sheet shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="mx-auto flex h-14 max-w-7xl items-center gap-x-5 px-6">
            <a href="#/" className="flex items-center gap-2 text-[17px] font-semibold leading-none tracking-tight text-primary no-underline">
              <span aria-hidden="true" className="inline-block size-2 rounded-full bg-primary" />
              {board.company.name}
            </a>
            {!onOverview ? (
              <p className="hidden text-sm text-muted-foreground md:block">
                Payroll desk · {formatNow(board.company.now)}
              </p>
            ) : null}
            <nav aria-label="Payroll navigation" className="ml-auto flex items-center gap-5 text-sm">
              <a
                href="#/"
                aria-current={route.name === 'overview' ? 'page' : undefined}
                className={navClass(route.name === 'overview')}
              >
                This morning
              </a>
              <a
                href="#/review"
                aria-current={route.name === 'review' ? 'page' : undefined}
                className={navClass(route.name === 'review')}
              >
                Timesheets
              </a>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="ml-1 gap-2"
                aria-haspopup="dialog"
                aria-expanded={searchOpen}
                onClick={() => setSearchOpen(true)}
              >
                <Search aria-hidden="true" />
                Search payroll
              </Button>
            </nav>
            <div className="hidden border-l border-border pl-4 text-sm leading-tight sm:block">
              <p className="font-medium text-foreground">{payroll.client.actor}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Payroll lead</p>
            </div>
          </div>
        </header>

        {searchOpen ? (
          <SearchDialog
            snapshot={board}
            query={query}
            onQueryChange={setQuery}
            inputRef={searchInput}
            onClose={() => setSearchOpen(false)}
            onSelect={(href) => {
              navigate(href);
              setSearchOpen(false);
            }}
          />
        ) : null}

        <main className={`mx-auto px-6 py-6 ${onOverview ? 'max-w-7xl' : 'max-w-6xl'}`}>
          {payroll.loading ? (
            <p role="status" className="mb-3 text-sm text-muted-foreground">Refreshing payroll records...</p>
          ) : payroll.error ? (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-overdue/25 bg-overdue/10 px-4 py-3">
              <p role="alert" className="text-sm text-overdue">
                Payroll records could not be refreshed. {payroll.error}
              </p>
              <Button type="button" variant="outline" size="sm" onClick={() => void payroll.reload()}>
                Try again
              </Button>
            </div>
          ) : null}

          {onOverview ? (
            <Overview
              now={board.company.now}
              statusFilter={statusFilter}
              onStatusFilterChange={setStatusFilter}
              calendarId={calendarId}
              onCalendarIdChange={setCalendarId}
              attention={payroll.attention}
              calendars={payroll.calendars}
              summaries={payroll.summaries}
              peopleCount={board.people.length}
            />
          ) : null}

          {route.name === 'review' ? (
            <ReviewQueue timesheets={board.timesheets} index={index} />
          ) : null}

          {route.name === 'period' && summary && calendarName ? (
            <PeriodView
              summary={summary}
              calendarName={calendarName}
              people={board.people}
              index={index}
              now={board.company.now}
            />
          ) : null}

          {route.name === 'person' && person ? (
            <PersonView person={person} board={board} index={index} />
          ) : null}

          {route.name === 'personPeriod' && person && period && calendarName ? (
            <PersonPeriodView
              person={person}
              period={period}
              calendarName={calendarName}
              index={index}
              client={payroll.client}
              onChanged={payroll.reload}
              target={route.target}
            />
          ) : null}

          {(route.name === 'period' || route.name === 'personPeriod') && !period ? (
            <p className="text-sm text-muted-foreground">That pay period is not in the current records.</p>
          ) : null}
          {(route.name === 'person' || route.name === 'personPeriod') && !person ? (
            <p className="text-sm text-muted-foreground">That person is not in the current records.</p>
          ) : null}
        </main>

        <Toaster position="bottom-right" closeButton richColors={false} toastOptions={{ classNames: { toast: 'text-sm' } }} />
      </div>
    </TooltipProvider>
  );
}
