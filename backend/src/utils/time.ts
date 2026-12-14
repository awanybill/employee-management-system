import { badRequest } from './httpError.js';

export type ZonedClock = {
  date: string;
  minutes: number;
};

export function zonedClock(now: Date, timeZone: string): ZonedClock {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  let hour = Number(read('hour'));
  if (hour === 24) hour = 0;
  return {
    date: `${read('year')}-${read('month')}-${read('day')}`,
    minutes: hour * 60 + Number(read('minute')),
  };
}

export function parseMinutes(hhmm: string): number {
  const [hour, minute] = hhmm.split(':').map(Number);
  return hour * 60 + minute;
}

/**
 * Leave length is the inclusive calendar-day count, and weekends count.
 * 2026-05-01 through 2026-05-03 is 3 days, even though 2026-05-03 is a Sunday.
 * A request that crosses a new year is charged entirely to the year of the start date.
 */
export function inclusiveCalendarDays(startDate: string, endDate: string): number {
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) {
    throw badRequest('endDate must be on or after startDate.');
  }
  const days = Math.round((end - start) / 86_400_000) + 1;
  if (days > 366) {
    throw badRequest('A single leave request cannot be longer than 366 days.');
  }
  return days;
}
