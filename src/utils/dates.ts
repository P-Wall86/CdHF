export function currentMonthKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthKeyFromDate(date: string): string {
  return date.slice(0, 7);
}

/**
 * Formats a YYYY-MM-DD value as DD-MM-YYYY for display.
 * Storage and <input type="date"> values remain YYYY-MM-DD.
 */
export function formatDateDMY(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date.trim());
  if (!match) return date;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

/**
 * Parses a YYYY-MM-DD key as a local-midnight Date without UTC conversion,
 * avoiding timezone day shifts. Returns null for invalid calendar dates.
 */
export function parseLocalDate(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const local = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (
    local.getFullYear() !== year ||
    local.getMonth() !== month - 1 ||
    local.getDate() !== day
  ) {
    return null;
  }
  return local;
}

/**
 * Formats a Date using its local calendar fields as YYYY-MM-DD.
 */
export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Returns the next `count` Saturdays as YYYY-MM-DD keys (local time).
 */
export function getUpcomingSaturdays(count = 12): string[] {
  const result: string[] = [];
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  const daysUntilSaturday = (6 - cursor.getDay() + 7) % 7;
  cursor.setDate(cursor.getDate() + daysUntilSaturday);

  for (let i = 0; i < count; i++) {
    result.push(toLocalDateKey(cursor));
    cursor.setDate(cursor.getDate() + 7);
  }

  return result;
}

// ============================================================================
// Calendar quarters (3-month groups, local time only)
// ============================================================================

export type QuarterNumber = 1 | 2 | 3 | 4;

export const QUARTER_LABELS: readonly string[] = [
  "enero-febrero-marzo",
  "abril-mayo-junio",
  "julio-agosto-septiembre",
  "octubre-noviembre-diciembre",
];

export interface CalendarQuarter {
  year: number;
  quarter: QuarterNumber;
  /** 1-based month numbers covered by this quarter, e.g. [10, 11, 12]. */
  months: [number, number, number];
  /** Three-month label, e.g. "octubre-noviembre-diciembre". */
  label: string;
  /** First day of the quarter (YYYY-MM-DD, inclusive). */
  startDate: string;
  /** Last day of the quarter (YYYY-MM-DD, inclusive). */
  endDate: string;
}

function buildQuarter(year: number, quarter: QuarterNumber): CalendarQuarter {
  const startMonth = (quarter - 1) * 3 + 1; // 1, 4, 7 or 10 (1-based)
  const lastDayDate = new Date(year, startMonth + 2, 0, 0, 0, 0, 0);
  return {
    year,
    quarter,
    months: [startMonth, startMonth + 1, startMonth + 2],
    label: QUARTER_LABELS[quarter - 1],
    startDate: toLocalDateKey(new Date(year, startMonth - 1, 1)),
    endDate: toLocalDateKey(lastDayDate),
  };
}

/**
 * Active calendar quarter containing the given local Date (defaults to now).
 * Derived dynamically from local year/month so it advances automatically as
 * soon as a new quarter starts.
 */
export function getActiveQuarter(reference: Date = new Date()): CalendarQuarter {
  const monthIndex = reference.getMonth(); // 0-based local month
  const quarter = (Math.floor(monthIndex / 3) + 1) as QuarterNumber;
  return buildQuarter(reference.getFullYear(), quarter);
}

/**
 * Quarter shifted by `offset` quarters relative to the active quarter of
 * `reference` (offset 0 = current quarter, offset 1 = next quarter lookahead).
 */
export function getQuarterByOffset(
  offset: number,
  reference: Date = new Date()
): CalendarQuarter {
  const baseQuarterIndex = Math.floor(reference.getMonth() / 3); // 0..3
  const absoluteQuarter = reference.getFullYear() * 4 + baseQuarterIndex + offset;
  const year = Math.floor(absoluteQuarter / 4);
  const quarterIndex = ((absoluteQuarter % 4) + 4) % 4;
  return buildQuarter(year, (quarterIndex + 1) as QuarterNumber);
}

/**
 * Returns the calendar quarter that contains a YYYY-MM-DD key (local parse).
 */
export function getQuarterFromDateKey(dateKey: string): CalendarQuarter | null {
  const local = parseLocalDate(dateKey);
  return local ? getActiveQuarter(local) : null;
}

function getDatesInQuarterByWeekday(
  quarter: CalendarQuarter,
  weekday: number,
  fromDateKey?: string
): string[] {
  const result: string[] = [];
  const cursor = parseLocalDate(quarter.startDate);
  const end = parseLocalDate(quarter.endDate);
  if (!cursor || !end) return result;

  while (cursor.getTime() <= end.getTime()) {
    const key = toLocalDateKey(cursor);
    if (cursor.getDay() === weekday && (!fromDateKey || key >= fromDateKey)) {
      result.push(key);
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return result;
}

export interface ItinerantQuarterDays {
  quarter: CalendarQuarter;
  label: string;
  saturdays: string[];
  sundays: string[];
}

/**
 * Groups selectable itinerant days inside a quarter by weekday:
 * Saturdays always, Sundays only when `includeSundays` is true.
 * `fromDateKey` (optional, YYYY-MM-DD) excludes earlier days of the quarter.
 */
export function getItinerantDaysInQuarter(
  quarter: CalendarQuarter,
  options: { includeSundays?: boolean; fromDateKey?: string } = {}
): ItinerantQuarterDays {
  const { includeSundays = false, fromDateKey } = options;
  return {
    quarter,
    label: quarter.label,
    saturdays: getDatesInQuarterByWeekday(quarter, 6, fromDateKey),
    sundays: includeSundays
      ? getDatesInQuarterByWeekday(quarter, 0, fromDateKey)
      : [],
  };
}

/**
 * Groups arbitrary YYYY-MM-DD dates by calendar quarter label, sorted by date.
 * Keys are local-safe (never parsed via UTC Date strings).
 */
export function groupDatesByQuarter(
  dateKeys: string[]
): Array<{ quarter: CalendarQuarter; label: string; dates: string[] }> {
  const sorted = Array.from(new Set(dateKeys)).sort((a, b) =>
    a.localeCompare(b)
  );
  const groups = new Map<
    string,
    { quarter: CalendarQuarter; label: string; dates: string[] }
  >();

  for (const key of sorted) {
    const quarter = getQuarterFromDateKey(key);
    if (!quarter) continue;
    const existing = groups.get(quarter.label);
    if (existing) {
      existing.dates.push(key);
    } else {
      groups.set(quarter.label, {
        quarter,
        label: quarter.label,
        dates: [key],
      });
    }
  }

  return Array.from(groups.values());
}

// ============================================================================
// Itinerant seasonal schedule (independent from CdHF weekday slots)
// ============================================================================

export type ItinerantSeason = "summer" | "autumn" | "winter" | "spring";

export interface MmddRange {
  /** Inclusive start as numeric mmdd = month * 100 + day (e.g. 0321 -> 321). */
  start: number;
  /** Inclusive end as numeric mmdd = month * 100 + day (e.g. 0620 -> 620). */
  end: number;
}

/**
 * Exact MM-DD season cutoffs encoded as numeric mmdd (month * 100 + day),
 * inclusive on both ends:
 * - Summer: 1221..1231 (Dec 21–Dec 31) and 0101..0320 (Jan 1–Mar 20).
 * - Autumn: 0321..0620 (Mar 21–Jun 20).
 * - Winter: 0621..0921 (Jun 21–Sep 21, ends Sep 21).
 * - Spring: 0922..1220 (Sep 22–Dec 20).
 */
export const ITINERANT_SUMMER_MMDD_RANGES: readonly MmddRange[] = [
  { start: 1221, end: 1231 },
  { start: 101, end: 320 }, // 0101..0320
];

export const ITINERANT_AUTUMN_MMDD_RANGE: MmddRange = { start: 321, end: 620 }; // 0321..0620
export const ITINERANT_WINTER_MMDD_RANGE: MmddRange = { start: 621, end: 921 }; // 0621..0921
export const ITINERANT_SPRING_MMDD_RANGE: MmddRange = { start: 922, end: 1220 }; // 0922..1220

/** Season used when no valid date has been selected yet. */
export const DEFAULT_ITINERANT_SEASON: ItinerantSeason = "summer";

/** Computes numeric mmdd = month * 100 + day (month is 1-based). */
export function toMmdd(month: number, day: number): number {
  return month * 100 + day;
}

/** Extracts numeric mmdd (month * 100 + day) from a YYYY-MM-DD key, or null. */
export function getMmddFromDateKey(dateKey: string): number | null {
  const local = parseLocalDate(dateKey);
  if (!local) return null;
  return toMmdd(local.getMonth() + 1, local.getDate());
}

function isMmddInRange(mmdd: number, range: MmddRange): boolean {
  return mmdd >= range.start && mmdd <= range.end;
}

export interface ItinerantSlotOption {
  /** HH:MM persisted in itinerant_appointments.time (window start). */
  value: string;
  startTime: string;
  endTime: string;
  /** Display label for the seasonal window, e.g. "17:00 - 19:00". */
  label: string;
}

/** Summer itinerant slots: 17:00 - 19:00 window. */
export const ITINERANT_SUMMER_SLOTS: readonly ItinerantSlotOption[] = [
  {
    value: "17:00",
    startTime: "17:00",
    endTime: "19:00",
    label: "17:00 - 19:00",
  },
];

/** Autumn itinerant slots: defaults to the standard 17:00 - 19:00 window. */
export const ITINERANT_AUTUMN_SLOTS: readonly ItinerantSlotOption[] = [
  {
    value: "17:00",
    startTime: "17:00",
    endTime: "19:00",
    label: "17:00 - 19:00",
  },
];

/** Winter itinerant slots: 16:00 - 18:00 window. */
export const ITINERANT_WINTER_SLOTS: readonly ItinerantSlotOption[] = [
  {
    value: "16:00",
    startTime: "16:00",
    endTime: "18:00",
    label: "16:00 - 18:00",
  },
];

/** Spring itinerant slots: defaults to the standard 17:00 - 19:00 window. */
export const ITINERANT_SPRING_SLOTS: readonly ItinerantSlotOption[] = [
  {
    value: "17:00",
    startTime: "17:00",
    endTime: "19:00",
    label: "17:00 - 19:00",
  },
];

export function getItinerantSeason(dateKey: string): ItinerantSeason {
  const mmdd = getMmddFromDateKey(dateKey);
  if (mmdd === null) return DEFAULT_ITINERANT_SEASON;

  if (ITINERANT_SUMMER_MMDD_RANGES.some((range) => isMmddInRange(mmdd, range))) {
    return "summer";
  }
  if (isMmddInRange(mmdd, ITINERANT_AUTUMN_MMDD_RANGE)) {
    return "autumn";
  }
  if (isMmddInRange(mmdd, ITINERANT_WINTER_MMDD_RANGE)) {
    return "winter";
  }
  if (isMmddInRange(mmdd, ITINERANT_SPRING_MMDD_RANGE)) {
    return "spring";
  }
  return DEFAULT_ITINERANT_SEASON;
}

export function getItinerantSlotsForDate(
  dateKey: string
): readonly ItinerantSlotOption[] {
  switch (getItinerantSeason(dateKey)) {
    case "winter":
      return ITINERANT_WINTER_SLOTS;
    case "autumn":
      return ITINERANT_AUTUMN_SLOTS;
    case "spring":
      return ITINERANT_SPRING_SLOTS;
    case "summer":
    default:
      return ITINERANT_SUMMER_SLOTS;
  }
}

export function isItinerantTimeValidForDate(
  dateKey: string,
  time: string
): boolean {
  if (!time) return false;
  const normalized = time.slice(0, 5);
  return getItinerantSlotsForDate(dateKey).some(
    (slot) => slot.value === normalized
  );
}

export function getItinerantSeasonLabel(season: ItinerantSeason): string {
  switch (season) {
    case "winter":
      return "Invierno";
    case "autumn":
      return "Otoño";
    case "spring":
      return "Primavera";
    case "summer":
    default:
      return "Verano";
  }
}

export function monthLabel(key: string): string {
  const [y, m] = key.split("-");
  const names = [
    "Enero",
    "Febrero",
    "Marzo",
    "Abril",
    "Mayo",
    "Junio",
    "Julio",
    "Agosto",
    "Septiembre",
    "Octubre",
    "Noviembre",
    "Diciembre",
  ];
  const idx = Number(m) - 1;
  return `${names[idx] ?? m} ${y}`;
}
