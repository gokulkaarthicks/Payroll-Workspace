export type CaseTarget = { kind: 'timesheet' | 'payment'; id: string };

export function personPeriodHref(personId: string, periodId: string, target?: CaseTarget): string {
  const path = `#/people/${encodeURIComponent(personId)}/periods/${encodeURIComponent(periodId)}`;
  if (!target) return path;
  const collection = target.kind === 'timesheet' ? 'timesheets' : 'payments';
  return `${path}/${collection}/${encodeURIComponent(target.id)}`;
}
