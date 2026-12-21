import { describe, it, expect } from 'vitest';
import { dayTotal, extractLedger, formatLedger, newDeviceId, pruneLedger, setCount } from './ledger';
import type { Ledger } from './ledger';

const block = (...entries: string[]) =>
	["%% daily-letters device counts, used to add up your devices. Don't edit.", ...entries, '%%'];

describe('extractLedger', () => {
	it('reads device lines and removes the block with the blank line before it', () => {
		const { ledger, rest } = extractLedger(['| t |', '', ...block('2026-08-01 A 5', '2026-08-01 B 7'), '']);
		expect(rest).toEqual(['| t |', '']);
		expect(dayTotal(ledger, '2026-08-01')).toBe(12);
	});
	it('reads every block and keeps the larger of duplicate lines', () => {
		const { ledger } = extractLedger([...block('2026-08-01 A 5'), '', ...block('2026-08-01 A 9', '2026-08-01 A 3')]);
		expect(ledger.get('2026-08-01')).toEqual(new Map([['A', 9]]));
	});
	it('ignores lines that are not device counts', () => {
		const { ledger } = extractLedger(block('hello', '2026-08-01 A', '2026-8-1 A 5', '2026-08-01 A 5 extra', ' 2026-08-02 B 4 '));
		expect([...ledger.keys()]).toEqual(['2026-08-02']);
	});
	it('reads to the end of the file when the closing %% is missing', () => {
		const { ledger, rest } = extractLedger(['x', ...block('2026-08-01 A 5').slice(0, -1)]);
		expect(rest).toEqual(['x']);
		expect(dayTotal(ledger, '2026-08-01')).toBe(5);
	});
	it('leaves a file without a block alone', () => {
		const lines = ['a', '%% other comment %%', 'b'];
		expect(extractLedger(lines)).toEqual({ ledger: new Map(), rest: lines });
	});
});

describe('setCount', () => {
	it('never lowers a device\'s count', () => {
		const ledger: Ledger = new Map();
		setCount(ledger, '2026-08-01', 'A', 10);
		setCount(ledger, '2026-08-01', 'A', 4);
		expect(dayTotal(ledger, '2026-08-01')).toBe(10);
	});
});

describe('pruneLedger', () => {
	const ledger = () => {
		const l: Ledger = new Map();
		for (const date of ['2026-07-06', '2026-07-07', '2026-07-08', '2026-08-01']) setCount(l, date, 'A', 1);
		return l;
	};
	it('keeps the last 25 days counting back from today', () => {
		const l = ledger();
		pruneLedger(l, '2026-08-01');
		expect([...l.keys()]).toEqual(['2026-07-08', '2026-08-01']);
	});
	it('counts back from the latest day when today is earlier', () => {
		const l = ledger();
		pruneLedger(l, '2026-07-01');
		expect([...l.keys()]).toEqual(['2026-07-08', '2026-08-01']);
	});
});

describe('formatLedger', () => {
	it('is empty for an empty ledger', () => {
		expect(formatLedger(new Map())).toBe('');
	});
	it('sorts by date, then device', () => {
		const l: Ledger = new Map();
		setCount(l, '2026-08-02', 'B', 2);
		setCount(l, '2026-08-01', 'B', 3);
		setCount(l, '2026-08-01', 'A', 4);
		expect(formatLedger(l)).toBe(block('2026-08-01 A 4', '2026-08-01 B 3', '2026-08-02 B 2').join('\n'));
	});
	it('round-trips through extractLedger', () => {
		const l: Ledger = new Map();
		setCount(l, '2026-08-01', 'k3f9a2zz', 1234);
		expect(extractLedger(formatLedger(l).split('\n')).ledger).toEqual(l);
	});
});

describe('newDeviceId', () => {
	it('makes an 8-character lowercase id with no spaces', () => {
		expect(newDeviceId()).toMatch(/^[0-9a-z]{8}$/);
	});
	it('differs between calls', () => {
		expect(newDeviceId()).not.toBe(newDeviceId());
	});
});
