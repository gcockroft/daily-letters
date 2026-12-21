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

/** What the plugin writes to data.json, which sync may share between devices. */
export interface PersistedData {
	settings: DailyLettersSettings;
}

/** Anything data.json may hold, including shapes written by older versions. */
export interface SavedData {
	settings?: Partial<DailyLettersSettings>;
	day?: { date: string; words: number; files?: string[]; logged?: number };   // 1.1–1.3
	today?: { date: string; wordsToday?: number; editedFiles?: string[] };   // pre-1.1
}

/** This device's day, kept in its own local storage so sync never shares it. */
export interface LocalDay {
	date: string;
	words: number;
	files?: string[];
	alreadyLogged?: number;
}

/**
 * Settings from data.json and this device's day. The day comes from local
 * storage; on the first run after upgrading it is taken from data.json instead,
 * with everything already logged marked as such so it isn't counted again.
 * With neither, the day is an empty `today`; the caller rolls an old day over.
 */
export function loadState(
	saved: SavedData | null | undefined,
	local: LocalDay | null | undefined,
	today: string,
): { settings: DailyLettersSettings; day: DayData } {
	const settings = { ...DEFAULT_SETTINGS, ...saved?.settings };
	if (local) {
		return {
			settings,
			day: { date: local.date, words: local.words, files: [...(local.files ?? [])], alreadyLogged: local.alreadyLogged ?? 0 },
		};
	}
	const legacy = saved?.today;
	const day = saved?.day
		?? (legacy && { date: legacy.date, words: legacy.wordsToday ?? 0, files: legacy.editedFiles })
		?? emptyDay(today);
	// Before 1.2 the row held the day's whole count, so a day without `logged` is fully logged
	const logged = 'logged' in day && day.logged !== undefined ? day.logged : day.words;
	return {
		settings,
		day: { date: day.date, words: day.words, files: [...(day.files ?? [])], alreadyLogged: Math.min(logged, day.words) },
	};
}
