import { AbstractInputSuggest, App, Component, MarkdownRenderer, normalizePath, Notice, PluginSettingTab, Setting, SettingDefinitionItem, TFile } from 'obsidian';
import type DailyLettersPlugin from './main';
import { isValidTime } from './dates';
import { buildRow, formatError, invalidPatterns, makeSeparator } from './log';
import { DEFAULT_SETTINGS } from './state';

class FileSuggest extends AbstractInputSuggest<TFile> {
	private onChosen: (path: string) => void;

	constructor(app: App, inputEl: HTMLInputElement, onChosen: (path: string) => void) {
		super(app, inputEl);
		this.onChosen = onChosen;
	}

	getSuggestions(query: string): TFile[] {
		return this.app.vault.getMarkdownFiles().filter((f) =>
			f.path.toLowerCase().includes(query.toLowerCase())
		);
	}

	renderSuggestion(file: TFile, el: HTMLElement) {
		el.setText(file.path);
	}

	selectSuggestion(file: TFile) {
		this.setValue(file.path);
		this.onChosen(file.path);
		this.close();
	}
}

/** One settings row: its name and description, plus a function that adds its controls. */
interface Row {
	name: string;
	desc: string;
	render: (setting: Setting) => void;
}

interface Section {
	heading?: string;
	rows: Row[];
}

/** A hidden error line under a row's description, shown by setting its text. */
function errorLine(setting: Setting): (message: string) => void {
	const el = setting.infoEl.createEl('p', { cls: 'daily-letters-error' });
	return (message) => {
		el.setText(message);
		el.toggleClass('mod-visible', message !== '');
	};
}

export class DailyLettersSettingTab extends PluginSettingTab {
	plugin: DailyLettersPlugin;

	// Owns whatever the rendered preview table needs (e.g. link handlers)
	private previewComponent: Component | null = null;

	constructor(app: App, plugin: DailyLettersPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/** Obsidian 1.13+: renders the rows declaratively and indexes them for settings search. */
	getSettingDefinitions(): SettingDefinitionItem[] {
		return this.sections().map(({ heading, rows }) => ({
			type: 'group',
			...(heading ? { heading } : {}),
			items: rows.map(({ name, desc, render }) => ({ name, desc, render: (setting: Setting) => render(setting) })),
		}));
	}

	/** Obsidian before 1.13 renders the tab here instead. */
	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		for (const { heading, rows } of this.sections()) {
			if (heading) new Setting(containerEl).setName(heading).setHeading();
			for (const row of rows) row.render(new Setting(containerEl).setName(row.name).setDesc(row.desc));
		}
	}

	hide(): void {
		super.hide();
		this.resetPreviewComponent(null);
	}

	private resetPreviewComponent(next: Component | null) {
		this.previewComponent?.unload();
		this.previewComponent = next;
		next?.load();
	}

	/**
	 * The rows, built fresh on each render. Rows that affect each other (the
	 * preview and the two format fields) share state through this closure.
	 */
	private sections(): Section[] {
		const settings = this.plugin.settings;
		const save = () => { void this.plugin.saveSettings(); };

		// Formats are edited as drafts and only copied into settings when valid,
		// so a half-typed format can never be saved by some other change
		let headerDraft = settings.headerFormat;
		let rowDraft = settings.rowFormat;
		let previewEl: HTMLElement | undefined;
		let previewRun = 0;
		let showFormatError: ((message: string) => void) | undefined;

		// Renders the example table as Obsidian would show it in a note
		const updatePreview = () => {
			const target = previewEl;
			if (!target) return;
			const example = (date: string, words: number, notes: string) =>
				buildRow({ ...settings, rowFormat: rowDraft }, { date, words, goal: settings.dailyGoal, notes });
			const markdown = [
				headerDraft,
				makeSeparator(headerDraft),
				example('2026-08-01', settings.dailyGoal + 23, '[[note1]], [[note2]]'),
				example('2026-08-02', Math.floor(settings.dailyGoal / 2), '[[note3]]'),
			].join('\n');

			// Rendering is async: render off-screen and only show the latest result,
			// so fast typing can't leave two tables or an older one on screen
			const run = ++previewRun;
			const component = new Component();
			const rendered = createDiv();
			void MarkdownRenderer.render(this.app, markdown, rendered, '', component).then(() => {
				// Also drop it if the tab was closed while rendering
				if (run !== previewRun || !target.isConnected) {
					component.unload();
					return;
				}
				this.resetPreviewComponent(component);
				target.replaceChildren(...Array.from(rendered.childNodes));
			});
		};

		const commitFormats = () => {
			const error = formatError(headerDraft, rowDraft);
			showFormatError?.(error);
			if (error) return;
			if (settings.headerFormat === headerDraft && settings.rowFormat === rowDraft) return;
			settings.headerFormat = headerDraft;
			settings.rowFormat = rowDraft;
			save();
		};

		const goal: Row = {
			name: 'Daily word goal',
			desc: 'Words to write each day before the counter turns green.',
			render: (setting) => {
				setting.addText((text) =>
					text
						.setPlaceholder(String(DEFAULT_SETTINGS.dailyGoal))
						.setValue(String(settings.dailyGoal))
						.onChange((value) => {
							const num = Number(value);
							const valid = Number.isInteger(num) && num > 0;
							text.inputEl.toggleClass('daily-letters-invalid', !valid);
							if (!valid) return;
							settings.dailyGoal = num;
							this.plugin.updateStatusBar();
							save();
							updatePreview();
						})
				);
			},
		};

		const dayStart: Row = {
			name: 'Day starts at',
			desc: 'Writing before this time counts toward the previous day. Midnight by default.',
			render: (setting) => {
				setting.addText((text) => {
					text.inputEl.type = 'time';
					text
						.setValue(settings.dayStartTime)
						.onChange((value) => {
							const valid = isValidTime(value);
							text.inputEl.toggleClass('daily-letters-invalid', !valid);
							if (!valid) return;
							settings.dayStartTime = value;
							save();
							this.plugin.checkDay();
						});
				});
			},
		};

		const trackingFile: Row = {
			name: 'Tracking file',
			desc: 'Vault-relative path for the daily log. Start typing to search existing files, or enter a new path — it will be created automatically.',
			render: (setting) => {
				setting.addText((text) => {
					const saveTrackingFile = (value: string) => {
						settings.trackingFile = value.trim() ? normalizePath(value.trim()) : '';
						save();
					};
					new FileSuggest(this.app, text.inputEl, saveTrackingFile);
					text
						.setPlaceholder('daily-letters-log.md')
						.setValue(settings.trackingFile)
						.onChange(saveTrackingFile);
				});
			},
		};

		const excludePatterns: Row = {
			name: 'Exclude patterns',
			desc: 'Comma-separated regex patterns. Files whose path matches any pattern are ignored, for example templates/ or \\.excalidraw$',
			render: (setting) => {
				const showError = errorLine(setting);
				const check = () => {
					const bad = invalidPatterns(settings.excludePatterns);
					showError(bad.length ? `Invalid pattern, ignored: ${bad.join(', ')}` : '');
				};
				setting.addText((text) =>
					text
						.setPlaceholder('Templates/')
						.setValue(settings.excludePatterns)
						.onChange((value) => {
							settings.excludePatterns = value;
							save();
							check();
						})
				);
				check();
			},
		};

		const preview: Row = {
			name: 'Preview',
			desc: '',
			render: (setting) => {
				previewEl = setting.descEl.createDiv({ cls: 'daily-letters-preview markdown-rendered' });
				updatePreview();
			},
		};

		const headerFormat: Row = {
			name: 'Header format',
			desc: 'Column headers for the log table. Must have the same number of | columns as row format.',
			render: (setting) => {
				setting.addText((text) =>
					text
						.setPlaceholder(DEFAULT_SETTINGS.headerFormat)
						.setValue(headerDraft)
						.onChange((value) => {
							headerDraft = value;
							updatePreview();
							commitFormats();
						})
				);
			},
		};

		const rowFormat: Row = {
			name: 'Row format',
			desc: 'Row template. Available tokens: {date} {words} {goal} {status} {files}',
			render: (setting) => {
				showFormatError = errorLine(setting);
				setting.addText((text) =>
					text
						.setPlaceholder(DEFAULT_SETTINGS.rowFormat)
						.setValue(rowDraft)
						.onChange((value) => {
							rowDraft = value;
							updatePreview();
							commitFormats();
						})
				);
				commitFormats();
			},
		};

		const token = (name: string, desc: string, key: 'successToken' | 'failedToken'): Row => ({
			name,
			desc,
			render: (setting) => {
				setting.addText((text) =>
					text
						.setPlaceholder(DEFAULT_SETTINGS[key])
						.setValue(settings[key])
						.onChange((value) => {
							settings[key] = value;
							updatePreview();
							save();
						})
				);
			},
		});

		const writeEntry: Row = {
			name: 'Write today\'s entry now',
			desc: 'Immediately writes (or updates) today\'s row in the log file. Useful for testing.',
			render: (setting) => {
				setting.addButton((btn) =>
					btn
						.setButtonText('Write entry')
						.onClick(async () => {
							if (!settings.trackingFile) {
								new Notice('Daily Letters: set a tracking file first');
								return;
							}
							this.plugin.checkDay();
							if (await this.plugin.flush()) new Notice('Daily Letters: entry written');
						})
				);
			},
		};

		return [
			{ rows: [goal, dayStart, trackingFile, excludePatterns] },
			{
				heading: 'Log format',
				rows: [
					preview,
					headerFormat,
					rowFormat,
					token('Success token', 'Replaces {status} when the daily goal is met.', 'successToken'),
					token('Failed token', 'Replaces {status} when the daily goal is not met.', 'failedToken'),
					writeEntry,
				],
			},
		];
	}
}
