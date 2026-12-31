import { getCdhfSlotsForDate } from "@/utils/dates";

export interface CdhfTimeCard {
  value: string;
  startTime: string;
  endTime: string;
  label: string;
  /** Optional slot name for split windows, e.g. "Turno 1". */
  title?: string;
}

function timeToMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function minutesToTime(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/**
 * Expands the seasonal CdHF schedule windows from `getCdhfSlotsForDate` into
 * selectable cards:
 * - 90-minute windows (Wednesday 10:00-11:30) split into two 45-minute
 *   slots: "Turno 1" (10:00 a 10:45) and "Turno 2" (10:45 a 11:30).
 * - Three-hour windows (17:00-20:00 / 16:00-19:00) become three one-hour cards.
 * - Any other shorter window keeps its existing single card.
 */
export function getCdhfTimeCardsForDate(dateKey: string): CdhfTimeCard[] {
  const cards: CdhfTimeCard[] = [];
  for (const slot of getCdhfSlotsForDate(dateKey)) {
    const start = timeToMinutes(slot.startTime);
    const end = timeToMinutes(slot.endTime);
    if (start === null || end === null) {
      cards.push({
        value: slot.value,
        startTime: slot.startTime,
        endTime: slot.endTime,
        label: slot.label,
      });
      continue;
    }
    const duration = end - start;
    if (duration === 90) {
      const midpoint = start + 45;
      const ranges = [
        { label: "Turno 1", from: start, to: midpoint },
        { label: "Turno 2", from: midpoint, to: end },
      ];
      for (const range of ranges) {
        const segmentStart = minutesToTime(range.from);
        const segmentEnd = minutesToTime(range.to);
        cards.push({
          value: segmentStart,
          startTime: segmentStart,
          endTime: segmentEnd,
          label: `${segmentStart} a ${segmentEnd}`,
          title: range.label,
        });
      }
      continue;
    }
    if (duration < 180) {
      cards.push({
        value: slot.value,
        startTime: slot.startTime,
        endTime: slot.endTime,
        label: slot.label,
      });
      continue;
    }
    for (let cursor = start; cursor + 60 <= end; cursor += 60) {
      const segmentStart = minutesToTime(cursor);
      const segmentEnd = minutesToTime(cursor + 60);
      cards.push({
        value: segmentStart,
        startTime: segmentStart,
        endTime: segmentEnd,
        label: `${segmentStart} - ${segmentEnd}`,
      });
    }
  }
  return cards;
}
