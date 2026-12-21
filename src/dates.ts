// Pure date helpers — no Obsidian imports. Dates are local `YYYY-MM-DD` strings.

/** Whether `value` is a 24-hour `HH:MM` time. */
export function isValidTime(value: string): boolean {
	return /^([01]\d|2[0-3]):([0-5]\d)$/.test(value);
}

/** Minutes after midnight for an `HH:MM` time; anything else counts as midnight. */
export function parseDayStart(value: string): number {
	if (!isValidTime(value)) return 0;
	const [h, m] = value.split(':').map(Number);
	return h! * 60 + m!;
}

/**
 * The `YYYY-MM-DD` day that `now` belongs to when days start at `dayStartTime`.
 * Compares local clock time rather than subtracting milliseconds, so the
 * split stays at the chosen wall-clock time across DST changes.
 */
export function dayFor(now: Date, dayStartTime: string): string {
	const minutes = now.getHours() * 60 + now.getMinutes();
	const d = minutes < parseDayStart(dayStartTime)
		? new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
		: now;
	return formatDate(d);
}

export function previousDate(date: string): string {
	const [y, m, d] = date.split('-').map(Number);
	return formatDate(new Date(y!, m! - 1, d! - 1));
}

function formatDate(d: Date): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Whole days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from: string, to: string): number {
	const utc = (date: string) => {
		const [y, m, d] = date.split('-').map(Number);
		return Date.UTC(y!, m! - 1, d);
	};
	return Math.round((utc(to) - utc(from)) / 86_400_000);
}
