// Pure day/word-count state — no Obsidian imports. Testable in isolation.

import { previousDate } from './dates';

export interface DayData {
	date: string;       // YYYY-MM-DD
	words: number;
	files: string[];    // paths that gained words today, in first-edit order
	// Words already in the log row from before device lines existed (only on the
	// day this device upgraded); they are left out of this device's line.
	alreadyLogged: number;
}

export function emptyDay(date: string): DayData {
	return { date, words: 0, files: [], alreadyLogged: 0 };
}

export function countWords(text: string): number {
	const trimmed = text.trim();
	if (!trimmed) return 0;
	return trimmed.split(/\s+/).length;
}

/**
 * The most words one edit can credit. Typing adds a few words per edit, so a
 * bigger jump is a paste, an undo, a sync or a script rewriting the note — not
 * new writing — and crediting it could count a whole note again.
 */
export const MAX_EDIT_WORDS = 100;

export class DayTracker {
	day: DayData;

	// Last known word count per file. A file with no baseline credits nothing on
	// its next edit — that edit becomes the baseline. This is what stops a file
	// whose contents changed elsewhere (or loaded late) from being credited whole.
	private baselines = new Map<string, number>();

	constructor(day: DayData) {
		this.day = { ...day, files: [...day.files] };
	}

	/**
	 * If `today` is a different date, start an empty day and return the finished one.
	 * Going back exactly one day is ignored: that is what moving the day start
	 * later after midnight does, and following it would reopen yesterday empty and
	 * overwrite its log row. Anything further back means the saved date was wrong
	 * (e.g. the clock had jumped ahead), so tracking moves on rather than freezing.
	 */
	rollover(today: string): DayData | null {
		if (today === this.day.date || today === previousDate(this.day.date)) return null;
		const finished = this.day;
		this.day = emptyDay(today);
		return finished;
	}

	/**
	 * Record an edit and return the words credited (never negative). An edit
	 * adding more than MAX_EDIT_WORDS credits nothing; it just moves the baseline.
	 */
	onEdit(path: string, words: number): number {
		const previous = this.baselines.get(path);
		this.baselines.set(path, words);
		if (previous === undefined || words <= previous) return 0;

		const added = words - previous;
		if (added > MAX_EDIT_WORDS) return 0;
		this.day.words += added;
		if (!this.day.files.includes(path)) this.day.files.push(path);
		return added;
	}

	forget(path: string) {
		this.baselines.delete(path);
	}

	rename(oldPath: string, newPath: string) {
		const baseline = this.baselines.get(oldPath);
		this.baselines.delete(oldPath);
		if (baseline !== undefined) this.baselines.set(newPath, baseline);
		this.day.files = this.day.files.map((p) => (p === oldPath ? newPath : p));
	}
}
