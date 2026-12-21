/** Cairo wall-clock helpers. Egypt observes DST again since 2023, so never hard-code +02:00. */
const TZ = 'Africa/Cairo';

const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  weekday: 'short',
  hour12: false,
});

export interface CairoNow {
  /** ISO 8601 in Cairo local time, e.g. 2026-12-21T21:30:00+02:00 */
  iso: string;
  /** 0 = Sunday ... 6 = Saturday */
  dayOfWeek: number;
  /** minutes since local midnight */
  minutes: number;
  /** 'HH:MM' */
  hhmm: string;
}

const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function cairoNow(date: Date = new Date()): CairoNow {
  const parts = partsFmt.formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = get('hour') === '24' ? '00' : get('hour');
  const minute = get('minute');
  const second = get('second');
  const weekday = WEEKDAY_INDEX[get('weekday')] ?? 0;

  const utc = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}Z`);
  const offsetMin = Math.round((utc.getTime() - date.getTime()) / 60000);
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const offset = `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;

  return {
    iso: `${year}-${month}-${day}T${hour}:${minute}:${second}${offset}`,
    dayOfWeek: weekday,
    minutes: Number(hour) * 60 + Number(minute),
    hhmm: `${hour}:${minute}`,
  };
}

export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}
