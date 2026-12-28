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
 * Returns the next `count` Saturdays as YYYY-MM-DD keys (local time).
 */
export function getUpcomingSaturdays(count = 12): string[] {
  const result: string[] = [];
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  const daysUntilSaturday = (6 - cursor.getDay() + 7) % 7;
  cursor.setDate(cursor.getDate() + daysUntilSaturday);

  for (let i = 0; i < count; i++) {
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, "0");
    const d = String(cursor.getDate()).padStart(2, "0");
    result.push(`${y}-${m}-${d}`);
    cursor.setDate(cursor.getDate() + 7);
  }

  return result;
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
