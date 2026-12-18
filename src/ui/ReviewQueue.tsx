import { cn } from 'cn';
import type { PayrollIndex } from '../domain/indexes.ts';
import { formatDay, isOvernight, timePart } from '../domain/dates.ts';
import type { Timesheet } from '../types.ts';
import { BackToOverview } from './BackLink.tsx';
import { badgeToneClass } from './status.ts';
import { Badge } from './shadcn/badge.tsx';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './shadcn/table.tsx';

type ReviewQueueProps = {
  timesheets: Timesheet[];
  index: PayrollIndex;
};

const HEAD = 'h-9 px-3 text-xs font-medium text-muted-foreground';

export function ReviewQueue({ timesheets, index }: ReviewQueueProps) {
  const open = timesheets
    .filter((timesheet) => timesheet.approval === null || !timesheet.clock.out)
    .sort((a, b) => a.planned.start.localeCompare(b.planned.start));

  return (
    <div>
      <BackToOverview />
      <h1 className="mt-4 text-2xl font-semibold leading-tight tracking-tight text-foreground">
        Timesheets needing a decision
      </h1>

      <div className="mt-4 overflow-hidden rounded-lg border border-border bg-card shadow-sm">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted hover:bg-muted">
              <TableHead className={cn(HEAD, 'pl-4 pr-3')}>Person</TableHead>
              <TableHead className={HEAD}>Shift</TableHead>
              <TableHead className={HEAD}>Site</TableHead>
              <TableHead className={cn(HEAD, 'pl-3 pr-4')}>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {open.map((timesheet) => {
              const person = index.peopleById.get(timesheet.personId);
              const overnight = isOvernight(timesheet.planned.start, timesheet.planned.end);
              const missingClock = !timesheet.clock.out;
              return (
                <TableRow key={timesheet.id}>
                  <TableCell className="py-2.5 pl-4 pr-3 text-sm font-medium">
                    <a
                      href={`#/people/${timesheet.personId}/periods/${encodeURIComponent(timesheet.periodId)}`}
                      className="text-foreground no-underline underline-offset-4 hover:underline"
                    >
                      {person?.name ?? timesheet.personId}
                    </a>
                  </TableCell>
                  <TableCell className="px-3 py-2.5 text-sm">
                    {overnight ? <span className="text-foreground">Overnight · </span> : null}
                    {formatDay(timesheet.planned.start)} {timePart(timesheet.planned.start)}-{timePart(timesheet.planned.end)}
                  </TableCell>
                  <TableCell className="px-3 py-2.5 text-sm text-muted-foreground">{timesheet.site}</TableCell>
                  <TableCell className="py-2.5 pl-4 pr-3">
                    <Badge
                      variant="outline"
                      className={cn('rounded-sm', badgeToneClass(missingClock ? 'amber' : 'neutralMuted'))}
                    >
                      {missingClock ? 'Clock-out missing' : 'Waiting for review'}
                    </Badge>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        {open.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            No timesheets need a decision.
          </p>
        ) : null}
      </div>
    </div>
  );
}
