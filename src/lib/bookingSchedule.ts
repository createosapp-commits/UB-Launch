import { Booking } from "../types";

export interface ScheduledStartCheck {
  allowed: boolean;
  scheduledAtMs: number | null;
  unlockLabel: string;
  message: string;
}

const MONTHS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  sept: 8,
  oct: 9,
  nov: 10,
  dec: 11
};

export function extractBookingCreationMs(booking: Pick<Booking, "id" | "createdAt">): number {
  if (booking.createdAt) {
    const parsed = Date.parse(booking.createdAt);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  const idMatch = /^b-(\d{10,15})/.exec(String(booking.id || ""));
  if (idMatch) {
    const n = Number(idMatch[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
}

export function compareBookingsNewestFirst(a: Booking, b: Booking): number {
  const aMs = extractBookingCreationMs(a) || parseBookingScheduledMs(a) || 0;
  const bMs = extractBookingCreationMs(b) || parseBookingScheduledMs(b) || 0;
  if (bMs !== aMs) return bMs - aMs;
  return String(b.id || "").localeCompare(String(a.id || ""));
}

function parseTime12Or24(timePart: string): { hours: number; minutes: number } | null {
  const m = /(\d{1,2}):(\d{2})\s*(am|pm)?/i.exec(timePart.trim());
  if (!m) return null;
  let hours = Number(m[1]);
  const minutes = Number(m[2]);
  const meridian = (m[3] || "").toLowerCase();
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || minutes < 0 || minutes > 59) {
    return null;
  }
  if (meridian === "pm" && hours < 12) hours += 12;
  if (meridian === "am" && hours === 12) hours = 0;
  if (hours < 0 || hours > 23) return null;
  return { hours, minutes };
}

export function buildScheduledAt(
  dateLabel: string,
  timeSlot: string,
  referenceMs: number = Date.now()
): { scheduledTime: string; scheduledAt: string; scheduledAtMs: number } {
  const ref = new Date(referenceMs);
  const parsedTime = parseTime12Or24(timeSlot) || { hours: 9, minutes: 0 };
  const target = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), parsedTime.hours, parsedTime.minutes, 0, 0);

  const lower = dateLabel.trim().toLowerCase();
  if (lower.startsWith("today")) {
    // keep ref calendar day
  } else if (lower.startsWith("tomorrow")) {
    target.setDate(target.getDate() + 1);
  } else {
    const md = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+(\d{1,2})\b/i.exec(dateLabel);
    if (md) {
      const mIdx = MONTHS[md[1].toLowerCase()];
      const day = Number(md[2]);
      if (mIdx !== undefined && day >= 1 && day <= 31) {
        target.setMonth(mIdx, day);
        // Handle year boundary cleanly (e.g. Dec booking for Jan)
        if (target.getTime() < referenceMs - 180 * 24 * 60 * 60 * 1000) {
          target.setFullYear(target.getFullYear() + 1);
        }
      }
    }
  }

  return {
    scheduledTime: `${dateLabel} at ${timeSlot}`,
    scheduledAt: target.toISOString(),
    scheduledAtMs: target.getTime()
  };
}

export function parseBookingScheduledMs(booking: Partial<Booking>): number | null {
  if (typeof booking.scheduledAtMs === "number" && Number.isFinite(booking.scheduledAtMs) && booking.scheduledAtMs > 0) {
    return booking.scheduledAtMs;
  }
  if (typeof booking.scheduledAt === "string" && booking.scheduledAt.trim()) {
    const isoMs = Date.parse(booking.scheduledAt);
    if (Number.isFinite(isoMs) && isoMs > 0) return isoMs;
  }

  const label = String(booking.scheduledTime || "").trim();
  if (!label) return null;

  const directIso = Date.parse(label);
  if (Number.isFinite(directIso) && /\d{4}-\d{2}-\d{2}/.test(label)) {
    return directIso;
  }

  const anchorMs = extractBookingCreationMs({
    id: String(booking.id || ""),
    createdAt: booking.createdAt
  }) || Date.now();
  const anchorDate = new Date(anchorMs);

  const parts = label.split(/\s+at\s+/i);
  const datePart = (parts[0] || "").trim();
  const timePart = (parts[1] || label).trim();
  const parsedTime = parseTime12Or24(timePart);
  if (!parsedTime) return null;

  const lowerDate = datePart.toLowerCase();
  const d = new Date(
    anchorDate.getFullYear(),
    anchorDate.getMonth(),
    anchorDate.getDate(),
    parsedTime.hours,
    parsedTime.minutes,
    0,
    0
  );

  if (lowerDate.startsWith("today")) {
    return d.getTime();
  }
  if (lowerDate.startsWith("tomorrow")) {
    d.setDate(d.getDate() + 1);
    return d.getTime();
  }

  const md = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+(\d{1,2})\b/i.exec(datePart);
  if (md) {
    const mIdx = MONTHS[md[1].toLowerCase()];
    const day = Number(md[2]);
    if (mIdx !== undefined && day >= 1 && day <= 31) {
      d.setMonth(mIdx, day);
      if (d.getTime() < anchorMs - 180 * 24 * 60 * 60 * 1000) {
        d.setFullYear(d.getFullYear() + 1);
      }
      return d.getTime();
    }
  }

  return null;
}

export function formatScheduledDateTimeLabel(ms: number, fallback?: string): string {
  if (!Number.isFinite(ms) || ms <= 0) return fallback || "the scheduled time";
  const d = new Date(ms);
  return d.toLocaleString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function canStartBookingAt(
  booking: Partial<Booking>,
  nowMs: number = Date.now()
): ScheduledStartCheck {
  const scheduledAtMs = parseBookingScheduledMs(booking);
  if (scheduledAtMs === null) {
    return {
      allowed: true,
      scheduledAtMs: null,
      unlockLabel: booking.scheduledTime || "",
      message: ""
    };
  }
  const unlockLabel = formatScheduledDateTimeLabel(scheduledAtMs, booking.scheduledTime);
  if (nowMs >= scheduledAtMs) {
    return {
      allowed: true,
      scheduledAtMs,
      unlockLabel,
      message: ""
    };
  }
  return {
    allowed: false,
    scheduledAtMs,
    unlockLabel,
    message: `Job cannot be started before its scheduled date and time (${unlockLabel}). Start Job will automatically enable when that time arrives.`
  };
}

export function isFutureScheduledBooking(
  booking: Partial<Booking>,
  nowMs: number = Date.now()
): boolean {
  const scheduledAtMs = parseBookingScheduledMs(booking);
  if (scheduledAtMs === null) return false;
  return scheduledAtMs > nowMs;
}
