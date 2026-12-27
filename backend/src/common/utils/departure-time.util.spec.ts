import {
  departurePeriod,
  departureSlots,
  matchesDepartureSlot,
  normalizeDepartureTime,
} from './departure-time.util';

describe('departure-time.util', () => {
  it('normalizes common departure time formats to HH:mm', () => {
    expect(normalizeDepartureTime('7:30')).toBe('07:30');
    expect(normalizeDepartureTime('07:30')).toBe('07:30');
    expect(normalizeDepartureTime('07:30:00')).toBe('07:30');
    expect(normalizeDepartureTime('7:30 AM')).toBe('07:30');
    expect(normalizeDepartureTime('12:00 PM')).toBe('12:00');
    expect(normalizeDepartureTime('12:00 AM')).toBe('00:00');
    expect(normalizeDepartureTime('  ')).toBeNull();
  });

  it('matches a booking only to a bus with the same single slot', () => {
    const bus = [{ departureTime: '07:30' }, { departureTime: '7:30' }];
    expect(matchesDepartureSlot('07:30', bus)).toBe(true);
    expect(matchesDepartureSlot('09:30', bus)).toBe(false);
    expect(matchesDepartureSlot('07:30', [])).toBe(true);
    expect(matchesDepartureSlot('07:30', [{ departureTime: null }])).toBe(
      true,
    );
    expect(
      matchesDepartureSlot('07:30', [
        { departureTime: '07:30' },
        { departureTime: '09:30' },
      ]),
    ).toBe(false);
  });

  it('classifies morning, afternoon and evening/night periods', () => {
    expect(departurePeriod('07:30')).toBe('MORNING');
    expect(departurePeriod('11:59')).toBe('MORNING');
    expect(departurePeriod('12:00')).toBe('AFTERNOON');
    expect(departurePeriod('13:00')).toBe('AFTERNOON');
    expect(departurePeriod('16:59')).toBe('AFTERNOON');
    expect(departurePeriod('17:00')).toBe('EVENING');
    expect(departurePeriod('17:30')).toBe('EVENING');
    expect(departurePeriod('21:00')).toBe('EVENING');
    expect(departurePeriod(null)).toBe('UNSCHEDULED');
  });

  it('returns unique normalized non-empty slots', () => {
    expect(
      departureSlots([
        { departureTime: '7:30' },
        { departureTime: '07:30' },
        { departureTime: '09:30' },
        { departureTime: null },
      ]),
    ).toEqual(['07:30', '09:30']);
  });
});
