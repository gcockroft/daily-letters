import { describe, it, expect } from 'vitest';
import { countCols, makeSeparator, columnsMatch, formatError, buildRow, isExcluded, formatNotes, upsertRow, invalidPatterns } from './log';
import type { LogEntry, LogFormat } from './log';

type UpsertOptions = LogFormat & LogEntry;
const upsert = (content: string, o: UpsertOptions) => upsertRow(content, o, o);

describe('countCols', () => {
	it('counts columns in a standard header', () => {
		expect(countCols('| Date | Words | Goal | Met |')).toBe(4);
	});
	it('counts columns in a row template', () => {
		expect(countCols('| {date} | {words} | {goal} | {status} |')).toBe(4);
	});
	it('handles a 2-column format', () => {
		expect(countCols('| Date | Words |')).toBe(2);
	});
	it('handles a 5-column format', () => {
		expect(countCols('| A | B | C | D | E |')).toBe(5);
	});
});

describe('makeSeparator', () => {
	it('generates correct separator for 4-column header', () => {
		expect(makeSeparator('| Date | Words | Goal | Met |')).toBe('|---|---|---|---|');
	});
	it('generates correct separator for 2-column header', () => {
		expect(makeSeparator('| Date | Words |')).toBe('|---|---|');
	});
});

describe('columnsMatch', () => {
	it('returns true when header and row have the same column count', () => {
		expect(columnsMatch(
			'| Date | Words | Goal | Met |',
			'| {date} | {words} | {goal} | {status} |',
		)).toBe(true);
	});
	it('returns false when counts differ', () => {
		expect(columnsMatch(
			'| Date | Words | Goal | Notes | Met |',
			'| {date} | {words} | {goal} | {status} |',
		)).toBe(false);
	});
});

describe('formatError', () => {
	const header = '| Date | Words | Goal | Met |';
	it('accepts matching formats that include {date}', () => {
		expect(formatError(header, '| {date} | {words} | {goal} | {status} |')).toBe('');
	});
	it('rejects a column count mismatch', () => {
		expect(formatError(header, '| {date} | {words} |')).toMatch(/same number of \| columns/);
	});
	it('rejects a row format without {date}', () => {
		expect(formatError(header, '| x | {words} | {goal} | {status} |')).toMatch(/\{date\}/);
	});
	it('reports the column mismatch first when both are wrong', () => {
		expect(formatError(header, '| {words} |')).toMatch(/columns/);
	});
});

describe('isExcluded', () => {
	it('returns false for empty patterns', () => {
		expect(isExcluded('notes/hello.md', '')).toBe(false);
	});
	it('returns false for whitespace-only patterns', () => {
		expect(isExcluded('notes/hello.md', '  , , ')).toBe(false);
	});
	it('matches a simple substring pattern', () => {
		expect(isExcluded('templates/meeting.md', 'templates/')).toBe(true);
	});
	it('does not match unrelated paths', () => {
		expect(isExcluded('notes/hello.md', 'templates/')).toBe(false);
	});
	it('supports multiple comma-separated patterns', () => {
		expect(isExcluded('daily/log.md', 'templates/,daily/')).toBe(true);
	});
	it('supports regex anchors', () => {
		expect(isExcluded('foo.excalidraw.md', '\\.excalidraw')).toBe(true);
		expect(isExcluded('notes/excalidraw-ref.md', '^excalidraw')).toBe(false);
	});
	it('silently ignores invalid regex', () => {
		expect(isExcluded('notes/hello.md', '[invalid')).toBe(false);
	});
});

describe('invalidPatterns', () => {
	it('returns nothing for valid or empty patterns', () => {
		expect(invalidPatterns('templates/, \\.excalidraw$,')).toEqual([]);
	});
	it('returns each pattern that is not a valid regex', () => {
		expect(invalidPatterns('ok/,[bad, (also')).toEqual(['[bad', '(also']);
	});
});

describe('formatNotes', () => {
	it('returns empty string for no paths', () => {
		expect(formatNotes([])).toBe('');
	});
	it('formats a single path as wiki-link without .md', () => {
		expect(formatNotes(['notes/hello.md'])).toBe('[[notes/hello]]');
	});
	it('formats multiple paths as comma-separated wiki-links', () => {
		expect(formatNotes(['a.md', 'folder/b.md'])).toBe('[[a]], [[folder/b]]');
	});
	it('leaves paths without .md extension unchanged', () => {
		expect(formatNotes(['canvas.canvas'])).toBe('[[canvas.canvas]]');
	});
	it('escapes pipes so the table cell is not split', () => {
		expect(formatNotes(['a|b.md'])).toBe('[[a\\|b]]');
	});
	it('strips brackets that would close the link early', () => {
		expect(formatNotes(['a]]b[c.md'])).toBe('[[abc]]');
	});
});

describe('buildRow', () => {
	const header = '| Date | Words | Goal | Met |';
	const rowFormat = '| {date} | {words} | {goal} | {status} |';

	it('uses success token when words meet goal', () => {
		const row = buildRow({ rowFormat, successToken: '🟢', failedToken: '🔴' }, { date: '2026-08-01', words: 500, goal: 500 });
		expect(row).toBe('| 2026-08-01 | 500 | 500 | 🟢 |');
	});
	it('uses success token when words exceed goal', () => {
		const row = buildRow({ rowFormat, successToken: '🟢', failedToken: '🔴' }, { date: '2026-08-01', words: 750, goal: 500 });
		expect(row).toBe('| 2026-08-01 | 750 | 500 | 🟢 |');
	});
	it('uses failed token when words are below goal', () => {
		const row = buildRow({ rowFormat, successToken: '🟢', failedToken: '🔴' }, { date: '2026-08-01', words: 210, goal: 500 });
		expect(row).toBe('| 2026-08-01 | 210 | 500 | 🔴 |');
	});
	it('substitutes zero words correctly', () => {
		const row = buildRow({ rowFormat, successToken: '🟢', failedToken: '🔴' }, { date: '2026-08-01', words: 0, goal: 500 });
		expect(row).toBe('| 2026-08-01 | 0 | 500 | 🔴 |');
	});
	it('works with custom tokens', () => {
		const row = buildRow({ rowFormat, successToken: 'DONE', failedToken: 'MISS' }, { date: '2026-08-01', words: 500, goal: 500 });
		expect(row).toBe('| 2026-08-01 | 500 | 500 | DONE |');
	});
	it('works with a custom row format (different column order)', () => {
		const custom = '| {date} | {status} | {words}/{goal} |';
		const row = buildRow({ rowFormat: custom, successToken: '🟢', failedToken: '🔴' }, { date: '2026-08-01', words: 300, goal: 500 });
		expect(row).toBe('| 2026-08-01 | 🔴 | 300/500 |');
	});
	it('substitutes {files} token when provided', () => {
		const withFiles = '| {date} | {words} | {goal} | {status} | {files} |';
		const row = buildRow({ rowFormat: withFiles, successToken: '🟢', failedToken: '🔴' }, { date: '2026-08-01', words: 500, goal: 500, notes: '[[a]], [[b]]' });
		expect(row).toBe('| 2026-08-01 | 500 | 500 | 🟢 | [[a]], [[b]] |');
	});
	it('renders empty {files} when no files edited', () => {
		const withFiles = '| {date} | {words} | {files} |';
		const row = buildRow({ rowFormat: withFiles, successToken: '🟢', failedToken: '🔴' }, { date: '2026-08-01', words: 100, goal: 500, notes: '' });
		expect(row).toBe('| 2026-08-01 | 100 |  |');
	});
	it('leaves row unchanged when {files} token is absent', () => {
		const row = buildRow({ rowFormat, successToken: '🟢', failedToken: '🔴' }, { date: '2026-08-01', words: 500, goal: 500, notes: '[[a]]' });
		expect(row).toBe('| 2026-08-01 | 500 | 500 | 🟢 |');
	});
	it('replaces every occurrence of a token', () => {
		const row = buildRow({ rowFormat: '| {date} | [[{date}]] |', successToken: '🟢', failedToken: '🔴' }, { date: '2026-08-01', words: 0, goal: 500 });
		expect(row).toBe('| 2026-08-01 | [[2026-08-01]] |');
	});
	it('inserts values literally, without $ replacement patterns', () => {
		const row = buildRow({ rowFormat: '| {status} | {files} |', successToken: '$&', failedToken: '$`' }, { date: '2026-08-01', words: 0, goal: 500, notes: "[[cost$&]], [[x$']]" });
		expect(row).toBe("| $` | [[cost$&]], [[x$']] |");
	});
	it('validates row against header column count', () => {
		// Sanity: default header and row should always match
		expect(columnsMatch(header, rowFormat)).toBe(true);
	});
});


const COMMENT = "%% daily-letters device counts, used to add up your devices. Don't edit.";
/** The device-lines block as upsertRow writes it, with the blank line before it. */
const lines = (...entries: string[]) => `\n${COMMENT}\n${entries.join('\n')}\n%%\n`;

const headerFormat = '| Date | Words | Goal | Met |';
const rowFormat = '| {date} | {words} | {goal} | {status} |';
const header = '| Date | Words | Goal | Met |\n|---|---|---|---|\n';
const opts = (date: string, words: number, overrides: Partial<UpsertOptions> = {}): UpsertOptions => ({
	headerFormat, rowFormat, date, device: 'A', words, goal: 500, successToken: '🟢', failedToken: '🔴', ...overrides,
});

describe('upsertRow', () => {
	it('creates a table and this device\'s line in an empty file', () => {
		const out = upsert('', opts('2026-08-01', 5));
		expect(out).toBe(header + '| 2026-08-01 | 5 | 500 | 🔴 |\n' + lines('2026-08-01 A 5'));
	});
	it('rewrites the row from this device\'s updated count', () => {
		const once = upsert('', opts('2026-08-01', 5));
		expect(upsert(once, opts('2026-08-01', 9))).toBe(header + '| 2026-08-01 | 9 | 500 | 🔴 |\n' + lines('2026-08-01 A 9'));
	});
	it('updates the status once the count reaches the goal', () => {
		const once = upsert('', opts('2026-08-01', 400));
		expect(upsert(once, opts('2026-08-01', 500))).toBe(header + '| 2026-08-01 | 500 | 500 | 🟢 |\n' + lines('2026-08-01 A 500'));
	});
	it('appends a new day after the last row', () => {
		const once = upsert('', opts('2026-08-01', 5));
		expect(upsert(once, opts('2026-08-02', 1))).toBe(header
			+ '| 2026-08-01 | 5 | 500 | 🔴 |\n| 2026-08-02 | 1 | 500 | 🔴 |\n' + lines('2026-08-01 A 5', '2026-08-02 A 1'));
	});
	it('is idempotent', () => {
		const once = upsert('', opts('2026-08-01', 5));
		expect(upsert(once, opts('2026-08-01', 5))).toBe(once);
	});
	it('writes a zero row and no line for a day with no words', () => {
		expect(upsert('', opts('2026-08-01', 0))).toBe(header + '| 2026-08-01 | 0 | 500 | 🔴 |\n');
	});
	it('matches rows Obsidian has re-padded', () => {
		const content = '| Date       | Words | Goal | Met |\n| ---------- | ----- | ---- | --- |\n| 2026-08-01 | 5     | 500  | 🔴  |\n'
			+ lines('2026-08-01 A 5');
		const out = upsert(content, opts('2026-08-01', 9));
		expect(out).toBe('| Date       | Words | Goal | Met |\n| ---------- | ----- | ---- | --- |\n| 2026-08-01 | 9 | 500 | 🔴 |\n'
			+ lines('2026-08-01 A 9'));
	});
	it('finds the day\'s row when the date is not the first column', () => {
		const custom = { headerFormat: '| Words | Date |', rowFormat: '| {words} | {date} |' };
		const once = upsert('', opts('2026-08-01', 5, custom));
		expect(upsert(once, opts('2026-08-01', 9, custom))).toBe('| Words | Date |\n|---|---|\n| 9 | 2026-08-01 |\n' + lines('2026-08-01 A 9'));
	});
	it('does not mistake another date-like cell for the day\'s row', () => {
		const content = header + '| 2026-08-02 | 2026 | 500 | 🔴 |\n';
		const out = upsert(content, opts('2026-08-01', 1));
		expect(out).toBe(content + '| 2026-08-01 | 1 | 500 | 🔴 |\n' + lines('2026-08-01 A 1'));
	});
	it('inserts rows at the end of the table and keeps the lines at the end of the file', () => {
		const content = header + '| 2026-07-31 | 5 | 500 | 🔴 |\n\nSome notes after.\n';
		const out = upsert(content, opts('2026-08-01', 1));
		expect(out).toBe(header + '| 2026-07-31 | 5 | 500 | 🔴 |\n| 2026-08-01 | 1 | 500 | 🔴 |\n\nSome notes after.\n' + lines('2026-08-01 A 1'));
	});
	it('moves lines found mid-file to the end', () => {
		const content = header + '| 2026-08-01 | 5 | 500 | 🔴 |\n' + lines('2026-08-01 A 5') + '\nNotes.\n';
		const out = upsert(content, opts('2026-08-01', 6));
		expect(out).toBe(header + '| 2026-08-01 | 6 | 500 | 🔴 |\n\nNotes.\n' + lines('2026-08-01 A 6'));
	});
	it('ignores an unrelated table and appends a new one after existing content', () => {
		const content = '---\ntags: log\n---\n| A | B |\n|---|---|\n| x | y |\n';
		const out = upsert(content, opts('2026-08-01', 1));
		expect(out).toBe(content + '\n' + header + '| 2026-08-01 | 1 | 500 | 🔴 |\n' + lines('2026-08-01 A 1'));
	});
	it('keeps using an existing table after the header text changes', () => {
		const content = '| Day | Count | Target | Ok |\n|---|---|---|---|\n| 2026-07-31 | 5 | 500 | 🔴 |\n';
		const out = upsert(content, opts('2026-08-01', 9));
		expect(out).toBe(content + '| 2026-08-01 | 9 | 500 | 🔴 |\n' + lines('2026-08-01 A 9'));
	});
	it('handles a file without a trailing newline', () => {
		const content = header + '| 2026-07-31 | 5 | 500 | 🔴 |';
		const out = upsert(content, opts('2026-08-01', 1));
		expect(out).toBe(header + '| 2026-07-31 | 5 | 500 | 🔴 |\n| 2026-08-01 | 1 | 500 | 🔴 |\n' + lines('2026-08-01 A 1'));
	});
	it('handles CRLF line endings', () => {
		const content = (header + '| 2026-08-01 | 5 | 500 | 🔴 |\n' + lines('2026-08-01 A 5')).replaceAll('\n', '\r\n');
		const out = upsert(content, opts('2026-08-01', 9));
		expect(out).toContain('| 2026-08-01 | 9 | 500 | 🔴 |');
		expect(out.endsWith('2026-08-01 A 9\n%%\n')).toBe(true);
	});
});

describe('upsertRow on a day logged before device lines', () => {
	it('keeps the row\'s total as a legacy line and adds this device on top', () => {
		const content = header + '| 2026-08-01 | 1500 | 500 | 🟢 |\n';
		const out = upsert(content, opts('2026-08-01', 10));
		expect(out).toBe(header + '| 2026-08-01 | 1510 | 500 | 🟢 |\n' + lines('2026-08-01 A 10', '2026-08-01 legacy 1500'));
	});
	it('does not add a legacy line once the day has device lines', () => {
		const content = header + '| 2026-08-01 | 1510 | 500 | 🟢 |\n' + lines('2026-08-01 A 10', '2026-08-01 legacy 1500');
		const out = upsert(content, opts('2026-08-01', 10, { device: 'B' }));
		expect(out).toBe(header + '| 2026-08-01 | 1520 | 500 | 🟢 |\n' + lines('2026-08-01 A 10', '2026-08-01 B 10', '2026-08-01 legacy 1500'));
	});
	it('leaves earlier rows without lines as they are', () => {
		const content = header + '| 2026-07-30 | 700 | 500 | 🟢 |\n| 2026-07-31 | 12 | 500 | 🔴 |\n';
		const out = upsert(content, opts('2026-08-01', 1));
		expect(out).toBe(content + '| 2026-08-01 | 1 | 500 | 🔴 |\n' + lines('2026-08-01 A 1'));
	});
});

describe('upsertRow files', () => {
	const files = { headerFormat: '| Date | Words | Files |', rowFormat: '| {date} | {words} | {files} |' };
	const fheader = '| Date | Words | Files |\n|---|---|---|\n';
	const fopts = (words: number, paths: string[], device = 'A') => opts('2026-08-01', words, { ...files, files: paths, device });

	it('writes this device\'s files to a new row', () => {
		const out = upsert('', fopts(5, ['a.md', 'b.md']));
		expect(out).toBe(fheader + '| 2026-08-01 | 5 | [[a]], [[b]] |\n' + lines('2026-08-01 A 5'));
	});
	it('adds new files to the ones already listed, without duplicates', () => {
		const content = fheader + '| 2026-08-01 | 5 | [[a]], [[b]] |\n' + lines('2026-08-01 A 5');
		const out = upsert(content, fopts(3, ['b.md', 'c.md'], 'B'));
		expect(out).toBe(fheader + '| 2026-08-01 | 8 | [[a]], [[b]], [[c]] |\n' + lines('2026-08-01 A 5', '2026-08-01 B 3'));
	});
	it('keeps escaped pipes inside listed links', () => {
		const content = fheader + '| 2026-08-01 | 5 | [[a\\|b]] |\n' + lines('2026-08-01 A 5');
		const out = upsert(content, fopts(1, ['c.md'], 'B'));
		expect(out).toBe(fheader + '| 2026-08-01 | 6 | [[a\\|b]], [[c]] |\n' + lines('2026-08-01 A 5', '2026-08-01 B 1'));
	});
	it('keeps listed files when this device has none', () => {
		const content = fheader + '| 2026-08-01 | 5 | [[a]] |\n' + lines('2026-08-01 A 5');
		expect(upsert(content, fopts(0, []))).toBe(content);
	});
});

describe('upsertRow with several devices', () => {
	const day = (rows: string, ...entries: string[]) => header + rows + lines(...entries);

	it('adds another device\'s line to the row', () => {
		const content = day('| 2026-08-01 | 1000 | 500 | 🟢 |\n', '2026-08-01 A 1000');
		const out = upsert(content, opts('2026-08-01', 300, { device: 'B' }));
		expect(out).toBe(day('| 2026-08-01 | 1300 | 500 | 🟢 |\n', '2026-08-01 A 1000', '2026-08-01 B 300'));
	});
	it('never lowers a device\'s line', () => {
		const content = day('| 2026-08-01 | 300 | 500 | 🔴 |\n', '2026-08-01 A 300');
		expect(upsert(content, opts('2026-08-01', 200))).toBe(content);
	});
	it('keeps the existing row\'s goal when this device\'s goal differs', () => {
		const content = day('| 2026-08-01 | 120 | 1000 | 🔴 |\n', '2026-08-01 A 120');
		const out = upsert(content, opts('2026-08-01', 600, { device: 'B', goal: 500 }));
		expect(out).toBe(day('| 2026-08-01 | 720 | 1000 | 🔴 |\n', '2026-08-01 A 120', '2026-08-01 B 600'));
	});
	it('judges the status against the existing goal', () => {
		const content = day('| 2026-08-01 | 120 | 250 | 🔴 |\n', '2026-08-01 A 120');
		const out = upsert(content, opts('2026-08-01', 200, { device: 'B' }));
		expect(out).toBe(day('| 2026-08-01 | 320 | 250 | 🟢 |\n', '2026-08-01 A 120', '2026-08-01 B 200'));
	});
	it('reads the existing goal from a cell shared with other tokens', () => {
		const custom = { headerFormat: '| Date | Progress |', rowFormat: '| {date} | {words}/{goal} {status} |' };
		const content = '| Date | Progress |\n|---|---|\n| 2026-08-01 | 120/1000 🔴 |\n' + lines('2026-08-01 A 120');
		const out = upsert(content, opts('2026-08-01', 600, { ...custom, device: 'B' }));
		expect(out).toBe('| Date | Progress |\n|---|---|\n| 2026-08-01 | 720/1000 🔴 |\n' + lines('2026-08-01 A 120', '2026-08-01 B 600'));
	});
	it('uses this device\'s goal for a new day', () => {
		const content = day('| 2026-08-01 | 120 | 1000 | 🔴 |\n', '2026-08-01 A 120');
		const out = upsert(content, opts('2026-08-02', 600));
		expect(out).toBe(day('| 2026-08-01 | 120 | 1000 | 🔴 |\n| 2026-08-02 | 600 | 500 | 🟢 |\n', '2026-08-01 A 120', '2026-08-02 A 600'));
	});
	it('uses this device\'s goal when the existing goal cell is unreadable', () => {
		const content = day('| 2026-08-01 | 120 | ? | 🔴 |\n', '2026-08-01 A 120');
		const out = upsert(content, opts('2026-08-01', 400, { device: 'B' }));
		expect(out).toBe(day('| 2026-08-01 | 520 | 500 | 🟢 |\n', '2026-08-01 A 120', '2026-08-01 B 400'));
	});
});

describe('upsertRow after sync conflicts', () => {
	const day = (rows: string, ...entries: string[]) => header + rows + lines(...entries);

	it('collapses two rows for one day that sync kept, instead of adding them', () => {
		const content = day('| 2026-08-01 | 1050 | 500 | 🟢 |\n| 2026-08-01 | 1030 | 500 | 🟢 |\n', '2026-08-01 A 1050', '2026-08-01 B 30');
		const out = upsert(content, opts('2026-08-01', 1050));
		expect(out).toBe(day('| 2026-08-01 | 1080 | 500 | 🟢 |\n', '2026-08-01 A 1050', '2026-08-01 B 30'));
	});
	it('keeps the larger copy when sync duplicates a device line', () => {
		const content = day('| 2026-08-01 | 1000 | 500 | 🟢 |\n', '2026-08-01 A 1000', '2026-08-01 A 900');
		const out = upsert(content, opts('2026-08-01', 0, { device: 'B' }));
		expect(out).toBe(day('| 2026-08-01 | 1000 | 500 | 🟢 |\n', '2026-08-01 A 1000'));
	});
	it('merges two blocks of lines into one at the end', () => {
		const content = header + '| 2026-08-01 | 1000 | 500 | 🟢 |\n' + lines('2026-08-01 A 1000') + lines('2026-08-01 B 50');
		const out = upsert(content, opts('2026-08-01', 1000));
		expect(out).toBe(day('| 2026-08-01 | 1050 | 500 | 🟢 |\n', '2026-08-01 A 1000', '2026-08-01 B 50'));
	});
	it('restores a device line that a merge dropped on that device\'s next save', () => {
		const content = day('| 2026-08-01 | 1000 | 500 | 🟢 |\n', '2026-08-01 A 1000');
		const out = upsert(content, opts('2026-08-01', 300, { device: 'B' }));
		expect(out).toContain('| 2026-08-01 | 1300 | 500 | 🟢 |');
	});
	it('stays exact through repeated conflicts (the 200k bug)', () => {
		// Each round both devices write 50 more before syncing, and sync keeps both versions of
		// the changed lines. Adding the duplicate rows together used to double the day every round.
		let file = upsert(upsert('', opts('2026-08-01', 1000)), opts('2026-08-01', 0, { device: 'B' }));
		let a = 1000;
		let b = 0;
		for (let round = 0; round < 8; round++) {
			a += 50;
			b += 50;
			const fromA = upsert(file, opts('2026-08-01', a)).split('\n');
			const fromB = upsert(file, opts('2026-08-01', b, { device: 'B' })).split('\n');
			// A conflicting merge keeps both versions of every changed row and device line
			const both = (keep: (l: string) => boolean) => [...new Set([...fromA, ...fromB].filter(keep))];
			file = header + both((l) => l.startsWith('| 2026')).join('\n') + '\n'
				+ lines(...both((l) => l.startsWith('2026')));
			file = upsert(file, opts('2026-08-01', a));
		}
		expect(file).toContain(`| 2026-08-01 | ${a + b} | 500 | 🟢 |`);
		expect(a + b).toBe(1800);
	});
	it('merges a duplicate log table that sync appended without adding up its rows', () => {
		const content = header + '| 2026-07-31 | 700 | 500 | 🟢 |\n| 2026-08-01 | 120 | 1000 | 🔴 |\n\n'
			+ header + '| 2026-07-31 | 700 | 500 | 🟢 |\n| 2026-08-01 | 40 | 500 | 🔴 |\n' + lines('2026-08-01 A 120', '2026-08-01 B 40');
		const out = upsert(content, opts('2026-08-01', 300));
		expect(out).toBe(day('| 2026-07-31 | 700 | 500 | 🟢 |\n| 2026-08-01 | 340 | 1000 | 🔴 |\n', '2026-08-01 A 300', '2026-08-01 B 40'));
	});
	it('merges a duplicate header that sync spliced into the table', () => {
		const content = header + '| 2026-08-01 | 120 | 1000 | 🔴 |\n' + header + '| 2026-08-01 | 40 | 500 | 🔴 |\n'
			+ lines('2026-08-01 A 120', '2026-08-01 B 40');
		const out = upsert(content, opts('2026-08-01', 120));
		expect(out).toBe(day('| 2026-08-01 | 160 | 1000 | 🔴 |\n', '2026-08-01 A 120', '2026-08-01 B 40'));
	});
	it('keeps days that only the duplicate table has', () => {
		const content = header + '| 2026-07-30 | 10 | 500 | 🔴 |\n\n' + header + '| 2026-07-31 | 20 | 500 | 🔴 |\n';
		const out = upsert(content, opts('2026-08-01', 30));
		expect(out).toBe(day('| 2026-07-30 | 10 | 500 | 🔴 |\n| 2026-07-31 | 20 | 500 | 🔴 |\n| 2026-08-01 | 30 | 500 | 🔴 |\n', '2026-08-01 A 30'));
	});
	it('leaves surrounding content alone when merging', () => {
		const content = 'Intro\n\n' + header + '| 2026-08-01 | 1 | 500 | 🔴 |\n\nMiddle\n\n' + header + '| 2026-07-31 | 2 | 500 | 🔴 |\n\nOutro\n'
			+ lines('2026-08-01 A 1');
		const out = upsert(content, opts('2026-08-01', 5));
		expect(out).toBe('Intro\n\n' + header + '| 2026-08-01 | 5 | 500 | 🔴 |\n| 2026-07-31 | 2 | 500 | 🔴 |\n\nMiddle\n\nOutro\n' + lines('2026-08-01 A 5'));
	});
	it('does not merge an unrelated table with the same width', () => {
		const other = '| A | B | C | D |\n|---|---|---|---|\n| 1 | 2 | 3 | 4 |\n';
		const content = header + '| 2026-08-01 | 1 | 500 | 🔴 |\n\n' + other + lines('2026-08-01 A 1');
		const out = upsert(content, opts('2026-08-01', 5));
		expect(out).toBe(header + '| 2026-08-01 | 5 | 500 | 🔴 |\n\n' + other + lines('2026-08-01 A 5'));
	});
});

describe('upsertRow pruning', () => {
	it('drops lines 25 or more days old and leaves their rows as written', () => {
		const content = header + '| 2026-07-07 | 100 | 500 | 🔴 |\n| 2026-07-08 | 200 | 500 | 🔴 |\n'
			+ lines('2026-07-07 A 100', '2026-07-08 A 200');
		const out = upsert(content, opts('2026-08-01', 5));
		expect(out).toBe(header + '| 2026-07-07 | 100 | 500 | 🔴 |\n| 2026-07-08 | 200 | 500 | 🔴 |\n| 2026-08-01 | 5 | 500 | 🔴 |\n'
			+ lines('2026-07-08 A 200', '2026-08-01 A 5'));
	});
	it('still writes a row for a very late save to a pruned day', () => {
		const content = header + '| 2026-08-01 | 5 | 500 | 🔴 |\n' + lines('2026-08-01 A 5');
		const out = upsert(content, opts('2026-07-01', 40, { device: 'B' }));
		expect(out).toBe(header + '| 2026-08-01 | 5 | 500 | 🔴 |\n| 2026-07-01 | 40 | 500 | 🔴 |\n' + lines('2026-08-01 A 5'));
	});
});
