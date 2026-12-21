import { normalizePath, Notice, Plugin, TFile } from 'obsidian';
import { DailyLettersSettingTab } from './settings';
import { isExcluded, upsertRow } from './log';
import { dayFor } from './dates';
import { newDeviceId } from './ledger';
import { DailyLettersSettings, LocalDay, loadState, PersistedData, SavedData } from './state';
import { countWords, DayData, DayTracker } from './tracker';

// Local storage is per device and never synced, unlike data.json
const DEVICE_KEY = 'daily-letters-device';
const DAY_KEY = 'daily-letters-day';

export default class DailyLettersPlugin extends Plugin {
	settings!: DailyLettersSettings;
	tracker!: DayTracker;
	deviceId!: string;
	statusBarItem!: HTMLElement;

	private flushTimer: number | null = null;
	private writeQueue: Promise<unknown> = Promise.resolve();

	async onload() {
		const saved = await this.loadData() as SavedData | null;
		const local = this.app.loadLocalStorage(DAY_KEY) as LocalDay | null;
		// Today depends on the saved day start, so it is worked out before settings are set
		const state = loadState(saved, local, dayFor(new Date(), saved?.settings?.dayStartTime ?? ''));
		this.settings = state.settings;
		if (this.settings.trackingFile) this.settings.trackingFile = normalizePath(this.settings.trackingFile);
		// A day saved before today is rolled over (and its row rewritten) on layout-ready
		this.tracker = new DayTracker(state.day);
		this.saveDay();   // a day migrated from data.json must not depend on it any more
		this.deviceId = (this.app.loadLocalStorage(DEVICE_KEY) as string | null) ?? newDeviceId();
		this.app.saveLocalStorage(DEVICE_KEY, this.deviceId);

		this.statusBarItem = this.addStatusBarItem();
		this.updateStatusBar();
		this.addSettingTab(new DailyLettersSettingTab(this.app, this));

		// The vault index isn't ready until layout-ready, so the log can't be written before then
		this.app.workspace.onLayoutReady(() => {
			this.checkDay();
			this.registerInterval(window.setInterval(() => this.checkDay(), 60_000));

			this.registerEvent(this.app.workspace.on('editor-change', (editor, info) => {
				const path = info.file?.path;
				if (!path || path === this.settings.trackingFile) return;
				if (isExcluded(path, this.settings.excludePatterns)) return;

				this.checkDay();
				if (this.tracker.onEdit(path, countWords(editor.getValue())) > 0) {
					this.updateStatusBar();
					this.scheduleFlush();
				}
			}));

			// Contents may have changed since we last saw this file; re-baseline on its next edit
			this.registerEvent(this.app.workspace.on('file-open', (file) => {
				if (file) this.tracker.forget(file.path);
			}));
			this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
				this.tracker.rename(oldPath, file.path);
			}));
			this.registerEvent(this.app.vault.on('delete', (file) => {
				this.tracker.forget(file.path);
			}));
		});
	}

	onunload() {
		if (this.flushTimer !== null) {
			window.clearTimeout(this.flushTimer);
			void this.flush();
		}
	}

	/** Today's date, where the day starts at the configured time. */
	todayStr(): string {
		return dayFor(new Date(), this.settings.dayStartTime);
	}

	/** Start a new day if the date has changed, writing out the finished one. */
	checkDay() {
		const finished = this.tracker.rollover(this.todayStr());
		if (!finished) return;
		this.updateStatusBar();
		void this.flush(finished);
	}

	updateStatusBar() {
		const remaining = this.settings.dailyGoal - this.tracker.day.words;
		if (remaining <= 0) {
			this.statusBarItem.setText('✓ done');
			this.statusBarItem.addClass('daily-letters-done');
		} else {
			this.statusBarItem.setText(`${remaining} words left`);
			this.statusBarItem.removeClass('daily-letters-done');
		}
	}

	async saveSettings() {
		const data: PersistedData = { settings: this.settings };
		await this.saveData(data);
	}

	private saveDay() {
		this.app.saveLocalStorage(DAY_KEY, this.tracker.day);
	}

	private scheduleFlush() {
		if (this.flushTimer !== null) window.clearTimeout(this.flushTimer);
		this.flushTimer = window.setTimeout(() => {
			this.flushTimer = null;
			void this.flush();
		}, 2000);
	}

	/**
	 * Write this device's count for `day` to the log, then save the day. Writes
	 * are queued so two flushes never read-modify-write the log at the same time.
	 * Resolves false (after showing a notice) if the write failed.
	 */
	flush(day: DayData = this.tracker.day): Promise<boolean> {
		const run = this.writeQueue.then(async () => {
			try {
				await this.writeRow(day);
			} finally {
				this.saveDay();
			}
		});
		this.writeQueue = run.catch(() => undefined);
		return run.then(() => true, (err: unknown) => {
			console.error('Daily Letters: failed to update log', err);
			new Notice(`Daily Letters: couldn't update the log (${err instanceof Error ? err.message : String(err)})`);
			return false;
		});
	}

	private async writeRow(day: DayData) {
		const path = this.settings.trackingFile;
		if (!path) return;
		// This device's own total goes on its line; the row adds up every device's line
		const update = (content: string) => upsertRow(content, this.settings, {
			date: day.date, device: this.deviceId, words: day.words - day.alreadyLogged,
			goal: this.settings.dailyGoal, files: day.files,
		});

		const existing = this.app.vault.getAbstractFileByPath(path);
		if (existing instanceof TFile) {
			await this.app.vault.process(existing, update);
		} else {
			const folder = path.split('/').slice(0, -1).join('/');
			if (folder && !this.app.vault.getAbstractFileByPath(folder)) {
				await this.app.vault.createFolder(folder);
			}
			await this.app.vault.create(path, update(''));
		}
	}
}
