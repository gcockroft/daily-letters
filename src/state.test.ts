import { describe, it, expect } from 'vitest';
import { DEFAULT_SETTINGS, loadState } from './state';

describe('loadState', () => {
	const today = '2026-11-28';

	it('starts with defaults and an empty day when nothing is saved', () => {
		for (const saved of [null, undefined, {}]) {
			expect(loadState(saved, null, today)).toEqual({
				settings: DEFAULT_SETTINGS,
				day: { date: today, words: 0, files: [], alreadyLogged: 0 },
			});
		}
	});
	it('fills settings added since the data was saved with defaults', () => {
		const { settings } = loadState({ settings: { dailyGoal: 750, trackingFile: 'log.md' } }, null, today);
		expect(settings).toEqual({ ...DEFAULT_SETTINGS, dailyGoal: 750, trackingFile: 'log.md' });
	});
	it('does not share the defaults object', () => {
		const { settings } = loadState(null, null, today);
		settings.dailyGoal = 1;
		expect(DEFAULT_SETTINGS.dailyGoal).toBe(500);
	});

	describe('with a day in local storage', () => {
		it('restores it as-is, even from an earlier date', () => {
			const day = { date: '2026-11-27', words: 320, files: ['a.md'], alreadyLogged: 300 };
			expect(loadState(null, day, today).day).toEqual(day);
		});
		it('ignores any day in data.json, which sync may have brought from another device', () => {
			const local = { date: today, words: 20, files: [], alreadyLogged: 0 };
			const { day } = loadState({ day: { date: today, words: 900, logged: 900 } }, local, today);
			expect(day).toEqual(local);
		});
		it('copies the files rather than sharing them', () => {
			const local = { date: today, words: 1, files: ['a.md'] };
			loadState(null, local, today).day.files.push('b.md');
			expect(local.files).toEqual(['a.md']);
		});
		it('fills in missing fields', () => {
			expect(loadState(null, { date: today, words: 3 }, today).day).toEqual({ date: today, words: 3, files: [], alreadyLogged: 0 });
		});
	});

	describe('migrating a day from data.json', () => {
		it('marks the logged words as already logged', () => {
			const { day } = loadState({ day: { date: today, words: 320, files: ['a.md'], logged: 300 } }, null, today);
			expect(day).toEqual({ date: today, words: 320, files: ['a.md'], alreadyLogged: 300 });
		});
		it('treats a 1.1 day without logged as fully logged', () => {
			const { day } = loadState({ day: { date: today, words: 320, files: ['a.md'] } }, null, today);
			expect(day.alreadyLogged).toBe(320);
		});
		it('gives a day without files an empty list', () => {
			const { day } = loadState({ day: { date: today, words: 5, logged: 5 } }, null, today);
			expect(day.files).toEqual([]);
		});
		it('migrates the pre-1.1 today shape', () => {
			const { day } = loadState({ today: { date: '2026-11-27', wordsToday: 42, editedFiles: ['x.md'] } }, null, today);
			expect(day).toEqual({ date: '2026-11-27', words: 42, files: ['x.md'], alreadyLogged: 42 });
		});
		it('migrates a pre-1.1 today with missing fields', () => {
			const { day } = loadState({ today: { date: '2026-11-27' } }, null, today);
			expect(day).toEqual({ date: '2026-11-27', words: 0, files: [], alreadyLogged: 0 });
		});
		it('prefers the 1.1+ day shape over the pre-1.1 one', () => {
			const { day } = loadState({
				day: { date: today, words: 9, files: [], logged: 9 },
				today: { date: '2026-11-01', wordsToday: 1 },
			}, null, today);
			expect(day.date).toBe(today);
		});
	});
});
