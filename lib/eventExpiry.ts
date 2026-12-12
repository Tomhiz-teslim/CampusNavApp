// Hides events once their day is over (Lagos time, UTC+1).
// An event dated 14 Dec stays visible until 23:59 on 14 Dec, then disappears.
// Events with no readable date are kept (so nothing vanishes by mistake).

const LAGOS_OFFSET_MS = 60 * 60 * 1000; // UTC+1, no daylight saving
const DAY_MS = 24 * 60 * 60 * 1000;

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
  january: 0, february: 1, march: 2, april: 3, june: 5, july: 6, august: 7,
  september: 8, october: 9, november: 10, december: 11,
};

function noonUtc(y: number, m: number, d: number): number | null {
  const ts = Date.UTC(y, m, d, 12, 0, 0);
  return isNaN(ts) ? null : ts;
}

/** Works out the event's date as a timestamp (or null if unknown). */
export function eventDateTs(e: any): number | null {
  if (!e) return null;
  if (typeof e.dateTimestamp === "number" && !isNaN(e.dateTimestamp)) return e.dateTimestamp;
  const s = typeof e.date === "string" ? e.date.trim() : "";
  if (!s) return null;

  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return noonUtc(+m[1], +m[2] - 1, +m[3]);

  m = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/); // 15/06/2026 or 15-06-2026
  if (m) return noonUtc(+m[3], +m[2] - 1, +m[1]);

  m = s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/); // June 15, 2026
  if (m && MONTHS[m[1].toLowerCase()] !== undefined) {
    return noonUtc(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
  }
  m = s.match(/^(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})$/); // 15 June 2026
  if (m && MONTHS[m[2].toLowerCase()] !== undefined) {
    return noonUtc(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  }

  const native = Date.parse(s);
  return isNaN(native) ? null : native;
}

/** True once the whole day of the event has passed (Lagos time). */
export function isEventOver(e: any, now: number = Date.now()): boolean {
  const ts = eventDateTs(e);
  if (ts == null) return false;
  const lagos = new Date(ts + LAGOS_OFFSET_MS);
  const endOfDay =
    Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth(), lagos.getUTCDate()) + DAY_MS - LAGOS_OFFSET_MS;
  return now >= endOfDay;
}