export function parseLocalYmd(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function formatLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export interface EnumerateLeaveDatesOptions {
  excludeSundays?: boolean;
  holidayDates?: Set<string>;
  minDate?: string;
  maxDate?: string;
}

/**
 * Enumerates YYYY-MM-DD dates in [startDate, endDate], excluding Sundays and holidays by default.
 * Clamps to [minDate, maxDate] when provided.
 */
export function enumerateLeaveDates(
  startDate: string,
  endDate: string,
  options: EnumerateLeaveDatesOptions = {}
): string[] {
  if (!startDate || !endDate) return [];
  const { excludeSundays = true, holidayDates, minDate, maxDate } = options;

  const start = parseLocalYmd(minDate && minDate > startDate ? minDate : startDate);
  const end = parseLocalYmd(maxDate && maxDate < endDate ? maxDate : endDate);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) return [];

  const dates: string[] = [];
  const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  while (cur <= end) {
    const ymd = formatLocalYmd(cur);
    const isSunday = cur.getDay() === 0;
    const isHoliday = holidayDates ? holidayDates.has(ymd) : false;
    if ((!excludeSundays || !isSunday) && !isHoliday) {
      dates.push(ymd);
    }
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

/**
 * Calculates working leave days in [startDate, endDate] (Mon-Sat working week; excludes Sundays & company holidays).
 */
export function calculateLeaveWorkingDays(
  startDate: string,
  endDate: string,
  holidayDates?: Set<string>
): { workingDays: number; calendarDays: number; excludedSundays: number; excludedHolidays: number } {
  if (!startDate || !endDate) {
    return { workingDays: 0, calendarDays: 0, excludedSundays: 0, excludedHolidays: 0 };
  }
  const start = parseLocalYmd(startDate);
  const end = parseLocalYmd(endDate);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) {
    return { workingDays: 0, calendarDays: 0, excludedSundays: 0, excludedHolidays: 0 };
  }

  let workingDays = 0;
  let calendarDays = 0;
  let excludedSundays = 0;
  let excludedHolidays = 0;

  const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  while (cur <= end) {
    calendarDays++;
    const ymd = formatLocalYmd(cur);
    if (cur.getDay() === 0) {
      excludedSundays++;
    } else if (holidayDates?.has(ymd)) {
      excludedHolidays++;
    } else {
      workingDays++;
    }
    cur.setDate(cur.getDate() + 1);
  }

  return { workingDays, calendarDays, excludedSundays, excludedHolidays };
}
