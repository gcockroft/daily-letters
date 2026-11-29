import { describe, it, expect } from 'vitest';
import { DEFAULT_SETTINGS, loadState } from './state';

describe('loadState', () => {
	const today = '2026-11-28';

	it('starts with defaults and an empty day when nothing is saved', () => {
		for (const saved of [null, undefined, {}]) {
			expect(loadState(saved, today)).toEqual({
				settings: DEFAULT_SETTINGS,
				day: { date: today, words: 0, files: [], logged: 0 },
			});
		}
	});
	it('fills settings added since the data was saved with defaults', () => {
		const { settings } = loadState({ settings: { dailyGoal: 750, trackingFile: 'log.md' } }, today);
		expect(settings).toEqual({ ...DEFAULT_SETTINGS, dailyGoal: 750, trackingFile: 'log.md' });
	});
	it('does not share the defaults object', () => {
		const { settings } = loadState(null, today);
		settings.dailyGoal = 1;
		expect(DEFAULT_SETTINGS.dailyGoal).toBe(500);
	});
	it('restores the saved day as-is, even from an earlier date', () => {
		const day = { date: '2026-11-27', words: 320, files: ['a.md'], logged: 300 };
		expect(loadState({ day }, today).day).toEqual(day);
	});
	it('copies the saved files rather than sharing them', () => {
		const saved = { day: { date: today, words: 1, files: ['a.md'], logged: 0 } };
		loadState(saved, today).day.files.push('b.md');
		expect(saved.day.files).toEqual(['a.md']);
	});
	it('treats a 1.1 day without logged as fully logged, so its words are not added twice', () => {
		const { day } = loadState({ day: { date: today, words: 320, files: ['a.md'] } }, today);
		expect(day.logged).toBe(320);
	});
	it('gives a day without files an empty list', () => {
		const { day } = loadState({ day: { date: today, words: 5, logged: 5 } }, today);
		expect(day.files).toEqual([]);
	});
	it('migrates the pre-1.1 today shape', () => {
		const { day } = loadState({ today: { date: '2026-11-27', wordsToday: 42, editedFiles: ['x.md'] } }, today);
		expect(day).toEqual({ date: '2026-11-27', words: 42, files: ['x.md'], logged: 42 });
	});
	it('migrates a pre-1.1 today with missing fields', () => {
		const { day } = loadState({ today: { date: '2026-11-27' } }, today);
		expect(day).toEqual({ date: '2026-11-27', words: 0, files: [], logged: 0 });
	});
	it('prefers the current day shape over the legacy one', () => {
		const { day } = loadState({
			day: { date: today, words: 9, files: [], logged: 9 },
			today: { date: '2026-11-01', wordsToday: 1 },
		}, today);
		expect(day.date).toBe(today);
	});
});
