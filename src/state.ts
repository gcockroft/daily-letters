// Plugin settings and the shape of data.json — no Obsidian imports.

import { DayData, emptyDay } from './tracker';
import type { LogFormat } from './log';

export interface DailyLettersSettings extends LogFormat {
	dailyGoal: number;
	dayStartTime: string;   // HH:MM, 24-hour
	trackingFile: string;
	excludePatterns: string;
}

export const DEFAULT_SETTINGS: DailyLettersSettings = {
	dailyGoal: 500,
	dayStartTime: '00:00',
	trackingFile: '',
	excludePatterns: '',
	headerFormat: '| Date | Words | Goal | Met |',
	rowFormat: '| {date} | {words} | {goal} | {status} |',
	successToken: '🟢',
	failedToken: '🔴',
};

/** What the plugin writes to data.json. */
export interface PersistedData {
	settings: DailyLettersSettings;
	day: DayData;
}

/** Anything data.json may hold, including shapes written by older versions. */
export interface SavedData {
	settings?: Partial<DailyLettersSettings>;
	day?: { date: string; words: number; files?: string[]; logged?: number };
	today?: { date: string; wordsToday?: number; editedFiles?: string[] };   // pre-1.1
}

/**
 * Settings and day state from whatever data.json held. With nothing saved,
 * the day is an empty `today`; the caller rolls an old saved day over.
 */
export function loadState(saved: SavedData | null | undefined, today: string): PersistedData {
	const settings = { ...DEFAULT_SETTINGS, ...saved?.settings };
	const legacy = saved?.today;
	const day = saved?.day
		?? (legacy && { date: legacy.date, words: legacy.wordsToday ?? 0, files: legacy.editedFiles })
		?? emptyDay(today);
	return {
		settings,
		// Older saves may lack files. Before `logged` existed the row held the day's
		// whole count, so treat it as logged rather than adding it again.
		day: { date: day.date, words: day.words, files: [...(day.files ?? [])], logged: day.logged ?? day.words },
	};
}
