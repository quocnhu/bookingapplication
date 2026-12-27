/**
 * Helpers for grouping bookings/buses by departure time slot.
 *
 * Bookings store the chosen tour slot (e.g. "07:30", "12:00"), but legacy /
 * parsed data may come as "7:30", "07:30:00" or "7:30 AM". Comparing raw
 * strings made the same slot look different, so every assignment path uses
 * these normalized values instead.
 */

/** Normalize a departure time to "HH:mm" (24h). Unknown formats are trimmed. */
export function normalizeDepartureTime(raw?: string | null): string | null {
  const value = String(raw ?? '').trim();
  if (!value) return null;

  const m24 = /^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/.exec(value);
  if (m24) {
    const hour = Number(m24[1]);
    if (hour > 23) return value;
    return `${String(hour).padStart(2, '0')}:${m24[2]}`;
  }

  const m12 = /^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?\s*([AaPp][Mm])$/.exec(value);
  if (m12) {
    let hour = Number(m12[1]);
    if (hour < 1 || hour > 12) return value;
    const isPm = m12[3].toUpperCase() === 'PM';
    if (isPm && hour < 12) hour += 12;
    if (!isPm && hour === 12) hour = 0;
    return `${String(hour).padStart(2, '0')}:${m12[2]}`;
  }

  return value;
}

export type DeparturePeriod =
  | 'MORNING'
  | 'AFTERNOON'
  | 'EVENING'
  | 'UNSCHEDULED';

/**
 * Bus numbering period:
 *  - before 12:00 → MORNING
 *  - 12:00–16:59 → AFTERNOON
 *  - 17:00 and later (e.g. 17:30 Water Puppet show) → EVENING/NIGHT
 * Numbers reset to 1..x for each period.
 */
export function departurePeriod(
  raw?: string | null,
): DeparturePeriod {
  const normalized = normalizeDepartureTime(raw);
  if (!normalized) return 'UNSCHEDULED';
  const match = /^(\d{1,2}):/.exec(normalized);
  if (!match) return 'UNSCHEDULED';
  const hour = Number(match[1]);
  if (!Number.isFinite(hour)) return 'UNSCHEDULED';
  if (hour < 12) return 'MORNING';
  if (hour < 17) return 'AFTERNOON';
  return 'EVENING';
}

/** The departure period of a bus, taken from its bookings' slot. */
export function assignmentDeparturePeriod(
  bookings: Array<{ departureTime?: string | null }> | null | undefined,
): DeparturePeriod {
  const slot = departureSlots(bookings)[0];
  return departurePeriod(slot);
}

/** Unique normalized non-empty departure slots from a list of bookings. */
export function departureSlots(
  bookings: Array<{ departureTime?: string | null }> | null | undefined,
): string[] {
  const slots = new Set<string>();
  for (const booking of bookings ?? []) {
    const slot = normalizeDepartureTime(booking?.departureTime);
    if (slot) slots.add(slot);
  }
  return [...slots];
}

/**
 * A booking may join a bus when the bus has no slot yet (empty/legacy bus), or
 * when its normalized departure time matches the bus's single slot.
 */
export function matchesDepartureSlot(
  bookingSlot: string | null | undefined,
  busBookings: Array<{ departureTime?: string | null }> | null | undefined,
): boolean {
  const requested = normalizeDepartureTime(bookingSlot);
  const busSlots = departureSlots(busBookings);
  if (busSlots.length === 0) return true;
  if (!requested) return false;
  if (busSlots.length > 1) return false;
  return busSlots[0] === requested;
}
