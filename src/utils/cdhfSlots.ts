import { getCdhfSlotsForDate } from "@/utils/dates";

export interface CdhfTimeCard {
  value: string;
  startTime: string;
  endTime: string;
  label: string;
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
 * selectable one-hour cards. Three-hour windows (17:00-20:00 / 16:00-19:00)
 * become three cards; shorter windows (e.g. Wednesday 10:00-11:30) keep their
 * existing single card.
 */
export function getCdhfTimeCardsForDate(dateKey: string): CdhfTimeCard[] {
  const cards: CdhfTimeCard[] = [];
  for (const slot of getCdhfSlotsForDate(dateKey)) {
    const start = timeToMinutes(slot.startTime);
    const end = timeToMinutes(slot.endTime);
    if (start === null || end === null || end - start < 180) {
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
