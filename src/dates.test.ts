import { describe, it, expect } from 'vitest';
import { dayFor, daysBetween, isValidTime, parseDayStart, previousDate } from './dates';

describe('isValidTime', () => {
	it('accepts 24-hour HH:MM times', () => {
		for (const v of ['00:00', '01:30', '23:59']) expect(isValidTime(v)).toBe(true);
	});
	it('rejects anything else', () => {
		for (const v of ['', '24:00', '9:05', '12:60', '12:30:00', 'noon']) expect(isValidTime(v)).toBe(false);
	});
});

describe('previousDate', () => {
	it('steps back one day', () => {
		expect(previousDate('2026-11-25')).toBe('2026-11-24');
	});
	it('crosses month, year and leap-day boundaries', () => {
		expect(previousDate('2026-03-01')).toBe('2026-02-28');
		expect(previousDate('2028-03-01')).toBe('2028-02-29');
		expect(previousDate('2027-01-01')).toBe('2026-12-31');
	});
	it('is unaffected by DST changes', () => {
		expect(previousDate('2026-03-30')).toBe('2026-03-29');
		expect(previousDate('2026-10-26')).toBe('2026-10-25');
	});
});

describe('parseDayStart', () => {
	it('parses HH:MM to minutes', () => {
		expect(parseDayStart('00:00')).toBe(0);
		expect(parseDayStart('00:30')).toBe(30);
		expect(parseDayStart('13:30')).toBe(810);
		expect(parseDayStart('23:59')).toBe(1439);
	});
	it('treats invalid values as midnight', () => {
		for (const v of ['', '25:00', '9:5', '12:60', 'abc', '1:30']) expect(parseDayStart(v)).toBe(0);
	});
});

describe('dayFor', () => {
	it('is the plain local date with a midnight start', () => {
		expect(dayFor(new Date(2026, 10, 25, 0, 0), '00:00')).toBe('2026-11-25');
		expect(dayFor(new Date(2026, 10, 24, 23, 59), '00:00')).toBe('2026-11-24');
	});
	it('counts time before the start toward the previous day', () => {
		expect(dayFor(new Date(2026, 10, 25, 0, 29), '00:30')).toBe('2026-11-24');
		expect(dayFor(new Date(2026, 10, 25, 0, 30), '00:30')).toBe('2026-11-25');
	});
	it('crosses month and year boundaries', () => {
		expect(dayFor(new Date(2026, 11, 1, 1, 0), '01:30')).toBe('2026-11-30');
		expect(dayFor(new Date(2027, 0, 1, 1, 0), '01:30')).toBe('2026-12-31');
	});
	// Tests run with TZ=Europe/Berlin (vitest.config.mjs): clocks jump 02:00→03:00
	// on 2026-03-29 and fall back 03:00→02:00 on 2026-10-25.
	it('splits at wall-clock time on the spring-forward night', () => {
		expect(dayFor(new Date(2026, 2, 29, 1, 59), '02:30')).toBe('2026-03-28');
		expect(dayFor(new Date(2026, 2, 29, 3, 0), '02:30')).toBe('2026-03-29');
	});
	it('splits at wall-clock time on the fall-back night', () => {
		const firstPass = new Date(2026, 9, 25, 2, 29);
		const secondPass = new Date(firstPass.getTime() + 60 * 60 * 1000); // 02:29 again
		expect(secondPass.getHours()).toBe(2);
		expect(dayFor(firstPass, '02:30')).toBe('2026-10-24');
		expect(dayFor(secondPass, '02:30')).toBe('2026-10-24');
		expect(dayFor(new Date(2026, 9, 25, 2, 30), '02:30')).toBe('2026-10-25');
	});
	it('falls back to midnight for an invalid start', () => {
		expect(dayFor(new Date(2026, 10, 25, 0, 10), 'junk')).toBe('2026-11-25');
	});
});

describe('daysBetween', () => {
	it('counts whole days, across months and years', () => {
		expect(daysBetween('2026-08-01', '2026-08-01')).toBe(0);
		expect(daysBetween('2026-07-07', '2026-08-01')).toBe(25);
		expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
		expect(daysBetween('2026-08-02', '2026-08-01')).toBe(-1);
	});
	it('is not thrown off by a DST change', () => {
		expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2);
	});
});
