// Per-device word counts kept in a comment at the end of the log — no Obsidian imports.
//
// Each device owns one line per day holding its own total for that day, and the
// day's table row is the sum of those lines. A device only ever rewrites its own
// line with an absolute count, so sync can't double-count: if sync keeps two
// copies of a line the larger wins, and a lost update is rewritten on the
// device's next save.

import { daysBetween } from './dates';

/** date → device → words */
export type Ledger = Map<string, Map<string, number>>;

/** Device lines older than this many days are dropped; their rows stay as written. */
export const RETENTION_DAYS = 25;

/** Device id for the day's total from before device lines existed. */
export const LEGACY_DEVICE = 'legacy';

const START = '%% daily-letters device counts';
const END = '%%';
const LINE = /^(\d{4}-\d{2}-\d{2})\s+(\S+)\s+(\d+)$/;

export function setCount(ledger: Ledger, date: string, device: string, words: number) {
	const day = ledger.get(date) ?? new Map<string, number>();
	day.set(device, Math.max(day.get(device) ?? 0, words));
	ledger.set(date, day);
}

export function dayTotal(ledger: Ledger, date: string): number {
	let total = 0;
	for (const words of ledger.get(date)?.values() ?? []) total += words;
	return total;
}

/**
 * Splits the ledger blocks out of a file's lines. Every block is read (sync
 * can leave two), and a blank line before each block goes with it.
 */
export function extractLedger(lines: string[]): { ledger: Ledger; rest: string[] } {
	const ledger: Ledger = new Map();
	const rest: string[] = [];
	for (let i = 0; i < lines.length; i++) {
		if (!lines[i]!.trim().startsWith(START)) {
			rest.push(lines[i]!);
			continue;
		}
		if (rest.length > 0 && rest[rest.length - 1]!.trim() === '') rest.pop();
		for (i++; i < lines.length && lines[i]!.trim() !== END; i++) {
			const m = LINE.exec(lines[i]!.trim());
			if (m) setCount(ledger, m[1]!, m[2]!, Number(m[3]));
		}
	}
	return { ledger, rest };
}

/** Drops days more than RETENTION_DAYS before the latest day in the ledger or `today`. */
export function pruneLedger(ledger: Ledger, today: string) {
	const latest = [...ledger.keys(), today].sort().pop()!;
	for (const date of ledger.keys()) {
		if (daysBetween(date, latest) >= RETENTION_DAYS) ledger.delete(date);
	}
}

/** The ledger as a comment block, or '' if it is empty. */
export function formatLedger(ledger: Ledger): string {
	const lines: string[] = [];
	for (const date of [...ledger.keys()].sort()) {
		const day = ledger.get(date)!;
		for (const device of [...day.keys()].sort()) lines.push(`${date} ${device} ${day.get(device)}`);
	}
	if (lines.length === 0) return '';
	return [`${START}, used to add up your devices. Don't edit.`, ...lines, END].join('\n');
}

/** A short random id for this device's lines. */
export function newDeviceId(random: () => number = Math.random): string {
	return Array.from({ length: 8 }, () => Math.floor(random() * 36).toString(36)).join('');
}
