import { cn } from 'cn';
import { formatHours, type HourlyLineBreakdown, type LineEvidence } from '../domain/payExplanation.ts';
import { formatMoney, formatRate } from '../domain/money.ts';
import { badgeToneClass } from './status.ts';
import { Badge } from './shadcn/badge.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from './shadcn/tooltip.tsx';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './shadcn/table.tsx';

const HEAD = 'h-auto whitespace-normal px-2 py-2 text-xs font-medium leading-tight text-muted-foreground';

function HourlyCells({ breakdown }: { breakdown: HourlyLineBreakdown }) {
  const { line } = breakdown;
  const premiumPercent = Math.round(line.overtimePremiumMultiplier * 100);
  return (
    <>
      <TableCell className="money px-2 py-2.5 align-top text-sm">{formatHours(line.hours)}</TableCell>
      <TableCell className="px-2 py-2.5 align-top">
        <span className="money block text-sm font-medium">{formatMoney(breakdown.baseCents)}</span>
        <span className="mt-0.5 block text-[11px] text-muted-foreground">
          {formatHours(line.hours)} × {formatRate(line.hourlyRateCents)}
        </span>
      </TableCell>
      <TableCell className="px-2 py-2.5 align-top">
        <span className="money block text-sm font-medium">{formatMoney(breakdown.nightDifferentialCents)}</span>
        <span className="mt-0.5 block text-[11px] text-muted-foreground">
          {formatHours(line.nightHours)} × {formatRate(line.nightDifferentialCentsPerHour)}
        </span>
      </TableCell>
      <TableCell className="px-2 py-2.5 align-top">
        <span className="money block text-sm font-medium">{formatMoney(breakdown.overtimePremiumCents)}</span>
        <span className="mt-0.5 block text-[11px] text-muted-foreground">
          {premiumPercent}% × {formatHours(line.overtimeHours)}
        </span>
      </TableCell>
    </>
  );
}

export function PayBreakdownTable({ lines }: { lines: LineEvidence[] }) {
  return (
    <div className="mt-2.5 min-w-0 overflow-hidden rounded-lg border border-border bg-card shadow-sm">
      <Table containerClassName="min-w-0">
        <TableHeader>
          <TableRow className="bg-muted hover:bg-muted">
            <TableHead className={`${HEAD} px-3 text-left`}>Pay line</TableHead>
            <TableHead className={`${HEAD} text-right`}>Hours</TableHead>
            <TableHead className={`${HEAD} text-right`}>Base pay</TableHead>
            <TableHead className={`${HEAD} text-right`}>Night differential</TableHead>
            <TableHead className={`${HEAD} text-right`}>Overtime premium</TableHead>
            <TableHead className={`${HEAD} px-3 text-right`}>Line total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.map((evidence, index) => {
            const { line, hourly } = evidence;
            return (
              <TableRow key={`${line.kind}-${index}`} className="hover:bg-secondary/40">
                <TableCell className="max-w-[13rem] px-3 py-2.5 align-top">
                  <span className="block text-sm font-medium text-foreground">{evidence.title}</span>
                  {evidence.detail && line.kind !== 'hourly' ? (
                    <span className="mt-0.5 block text-[11px] leading-4 text-muted-foreground">{evidence.detail}</span>
                  ) : null}
                  {hourly && !hourly.matchesSupplied ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="mt-1 inline-flex cursor-default">
                          <Badge variant="outline" className={cn('rounded-sm px-1.5 py-0 text-[11px] font-medium', badgeToneClass('amber'))}>
                            Total on file
                          </Badge>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>
                        Hours total {formatMoney(hourly.explainedTotalCents)}; line total is{' '}
                        {formatMoney(hourly.suppliedTotalCents)}.
                      </TooltipContent>
                    </Tooltip>
                  ) : null}
                </TableCell>
                {hourly ? (
                  <HourlyCells breakdown={hourly} />
                ) : (
                  <>
                    <TableCell className="px-2 py-2.5 align-top text-sm text-muted-foreground">-</TableCell>
                    <TableCell className="px-2 py-2.5 align-top text-sm text-muted-foreground">-</TableCell>
                    <TableCell className="px-2 py-2.5 align-top text-sm text-muted-foreground">-</TableCell>
                    <TableCell className="px-2 py-2.5 align-top text-sm text-muted-foreground">-</TableCell>
                  </>
                )}
                <TableCell className="money px-3 py-2.5 text-right align-top text-sm font-semibold text-foreground">
                  <span className="whitespace-nowrap">{formatMoney(evidence.suppliedTotalCents)}</span>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
