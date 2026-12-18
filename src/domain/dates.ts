const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function datePart(value: string): string {
  return value.slice(0, 10);
}

export function timePart(value: string): string {
  return value.slice(11, 16);
}

export function parseLocal(value: string): Date {
  const [date, time] = value.split('T');
  const [year, month, day] = (date ?? '').split('-').map(Number);
  const [hour, minute] = (time ?? '00:00').split(':').map(Number);
  return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1, hour ?? 0, minute ?? 0);
}

export function formatDay(value: string): string {
  const date = parseLocal(value.includes('T') ? value : `${value}T00:00`);
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

export function formatDayRange(from: string, through: string): string {
  const start = parseLocal(`${from}T00:00`);
  const end = parseLocal(`${through}T00:00`);
  if (start.getMonth() === end.getMonth()) {
    return `${MONTHS[start.getMonth()]} ${start.getDate()}-${end.getDate()}`;
  }
  return `${MONTHS[start.getMonth()]} ${start.getDate()} - ${MONTHS[end.getMonth()]} ${end.getDate()}`;
}

export function formatFullDate(value: string): string {
  return parseLocal(value).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });
}

export function formatMonthDay(value: string): string {
  return parseLocal(value).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
}

export function formatClock(value: string | null): string {
  if (!value) return '-';
  return `${formatDay(value)} ${timePart(value)}`;
}

export function formatSnapshotAsOf(now: string): string {
  const date = parseLocal(now);
  const day = date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `As of ${day}, ${time}.`;
}

export function formatNow(now: string): string {
  return `${formatDay(now)} · ${timePart(now)}`;
}

export function isOvernight(start: string, end: string): boolean {
  return datePart(end) !== datePart(start) || timePart(end) <= timePart(start);
}
