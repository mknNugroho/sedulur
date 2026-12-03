import { describe, expect, it } from 'vitest';
import { formatHijri, nextWeton, toHijri, utcDate, weton, selamatanDates } from './calendar';

describe('javanese calendar', () => {
	it('17 Aug 1945 was Jumat Legi', () => {
		const w = weton(utcDate(1945, 8, 17));
		expect(w.label).toBe('Jumat Legi');
		expect(w.neptu).toBe(11);
	});
	it('weton repeats every 35 days', () => {
		const b = utcDate(2000, 1, 1);
		const n = nextWeton(b, utcDate(2000, 1, 2));
		expect(weton(n).label).toBe(weton(b).label);
		expect((n.getTime() - b.getTime()) / 86400000).toBe(35);
	});
});

describe('hijri', () => {
	it('converts known date', () => {
		// 17 Aug 1945 = 9 Ramadan 1364 H
		const h = toHijri(utcDate(1945, 8, 17));
		expect(h.y).toBe(1364);
		expect(h.m).toBe(9);
		expect(formatHijri(utcDate(2025, 3, 1))).toMatch(/Ramadan 1446 H/);
	});
	it('selamatan counts death day as day one', () => {
		const list = selamatanDates(utcDate(2024, 1, 1));
		expect(list.find((s) => s.key === 'mitung')!.date.toISOString().slice(0, 10)).toBe('2024-01-07');
		expect(list.find((s) => s.key === 'matang')!.date.toISOString().slice(0, 10)).toBe('2024-02-09');
	});
});
