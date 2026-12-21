// Pure functions — no Obsidian imports. Testable in isolation.

import { dayTotal, extractLedger, formatLedger, LEGACY_DEVICE, pruneLedger, setCount } from './ledger';

/** The settings that decide what the log table looks like. */
export interface LogFormat {
	headerFormat: string;
	rowFormat: string;
	successToken: string;
	failedToken: string;
}

export function countCols(format: string): number {
	return format.split('|').filter(s => s.trim().length > 0).length;
}

export function makeSeparator(headerFormat: string): string {
	return '|' + '---|'.repeat(countCols(headerFormat));
}

export function columnsMatch(headerFormat: string, rowFormat: string): boolean {
	return countCols(headerFormat) === countCols(rowFormat);
}

/** Why this header/row format pair can't be used, or '' if it can. */
export function formatError(headerFormat: string, rowFormat: string): string {
	if (!columnsMatch(headerFormat, rowFormat)) return 'Header and row format must have the same number of | columns.';
	if (!rowFormat.includes('{date}')) return 'Row format must include {date} so today\'s row can be found.';
	return '';
}

function splitPatterns(patterns: string): string[] {
	return patterns.split(',').map((p) => p.trim()).filter((p) => p.length > 0);
}

function tryRegExp(pattern: string): RegExp | null {
	try {
		return new RegExp(pattern);
	} catch {
		return null;
	}
}

// Invalid patterns are ignored here; the settings tab reports them via invalidPatterns
export function isExcluded(path: string, patterns: string): boolean {
	return splitPatterns(patterns).some((p) => tryRegExp(p)?.test(path) ?? false);
}

export function invalidPatterns(patterns: string): string[] {
	return splitPatterns(patterns).filter((p) => tryRegExp(p) === null);
}

export function formatNotes(paths: string[]): string {
	if (paths.length === 0) return '';
	return paths
		.map((p) => p.replace(/\.md$/, '').replace(/[[\]]/g, '').replace(/\|/g, '\\|'))
		.map((p) => `[[${p}]]`)
		.join(', ');
}

export interface RowValues {
	date: string;
	words: number;
	goal: number;
	notes?: string;     // rendered {files} cell, e.g. from formatNotes
}

export function buildRow(format: Omit<LogFormat, 'headerFormat'>, { date, words, goal, notes = '' }: RowValues): string {
	const status = words >= goal ? format.successToken : format.failedToken;
	// Function replacers insert values literally — no `$&`-style patterns
	return format.rowFormat
		.replaceAll('{date}', () => date)
		.replaceAll('{words}', () => String(words))
		.replaceAll('{goal}', () => String(goal))
		.replaceAll('{status}', () => status)
		.replaceAll('{files}', () => notes);
}

// Cells of a table line, split on unescaped pipes and trimmed
function splitCells(line: string): string[] {
	return line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
}

function isSeparator(line: string | undefined): boolean {
	return line !== undefined && /^\s*\|[\s:|-]+\|\s*$/.test(line) && line.includes('-');
}

function isTableLine(line: string | undefined): boolean {
	return line !== undefined && line.trimStart().startsWith('|');
}

interface Table { header: number; end: number }   // line indexes; end is exclusive

// A header line followed by a separator starts a table. A second header +
// separator inside a table (two copies of the log merged by sync) starts a new one.
function findTables(lines: string[]): Table[] {
	const tables: Table[] = [];
	for (let i = 0; i < lines.length - 1; i++) {
		if (!isTableLine(lines[i]) || !isSeparator(lines[i + 1])) continue;
		let end = i + 2;
		while (isTableLine(lines[end]) && !isSeparator(lines[end + 1])) end++;
		tables.push({ header: i, end });
		i = end - 1;
	}
	return tables;
}

type Token = 'date' | 'words' | 'goal' | 'status' | 'files';
const TOKEN = /\{(date|words|goal|status|files)\}/;
const NUMERIC: Token[] = ['words', 'goal'];

// Reads what `token` rendered to in a log row, using the row format to locate it.
function tokenIn(line: string, rowFormat: string, token: Token): string | undefined {
	const templates = splitCells(rowFormat);
	const col = templates.findIndex((c) => c.includes(`{${token}}`));
	if (col === -1) return undefined;
	let captured = false;
	const pattern = templates[col]!.split(new RegExp(`(${TOKEN.source})`)).map((part, i) => {
		if (i % 3 === 2) return '';   // inner group of TOKEN; its whole match is handled at i % 3 === 1
		if (i % 3 === 0) return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
		const value = NUMERIC.includes(part.slice(1, -1) as Token) ? '\\d+' : '.*?';
		if (part !== `{${token}}` || captured) return value;
		captured = true;
		return `(${value})`;
	}).join('');
	return new RegExp(`^${pattern}$`).exec(splitCells(line)[col] ?? '')?.[1];
}

function numberIn(line: string, rowFormat: string, token: 'words' | 'goal'): number | undefined {
	const value = tokenIn(line, rowFormat, token);
	return value === undefined ? undefined : Number(value);
}

function linksIn(line: string, rowFormat: string): string[] {
	return tokenIn(line, rowFormat, 'files')?.match(/\[\[[^\]]*\]\]/g) ?? [];
}

const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];

export interface LogEntry {
	date: string;
	device: string;     // this device's id in the ledger
	words: number;      // this device's own total for the day
	goal: number;
	files?: string[];   // paths to add to the row's {files}
}

/**
 * Returns `content` with this device's count for `date` recorded and the day's
 * row rewritten, creating the row (and the log table) if needed.
 *
 * Each device's count goes on its own line in a comment at the end of the file
 * (see ledger.ts), and the row for every day in that comment is rendered as
 * the sum of its lines. Rows are never added together, so copies of the log
 * or of a row that sync leaves behind can't inflate the count: duplicate rows
 * for a day collapse into one. A day logged before device lines existed keeps
 * its total as a `legacy` line, so devices add on top of it.
 *
 * The log table is the one whose header matches `headerFormat`, else the first
 * with the same column count; if there is none, a new table is appended. Other
 * tables with the same header are copies of the log and are merged into it.
 *
 * An existing row keeps its goal, so with several devices the first goal
 * logged for a day wins. Its files gain any new paths.
 */
export function upsertRow(content: string, format: LogFormat, entry: LogEntry): string {
	const { headerFormat, rowFormat } = format;
	const { date, device, words, goal, files = [] } = entry;
	const { ledger, rest: lines } = extractLedger(content.split('\n'));
	const headerCells = splitCells(headerFormat);
	const headerOf = (t: Table) => splitCells(lines[t.header] ?? '');
	const tables = findTables(lines);
	const log = tables.find((t) => headerOf(t).join('|') === headerCells.join('|'))
		?? tables.find((t) => headerOf(t).length === headerCells.length);

	const dateCol = splitCells(rowFormat).findIndex((c) => c.includes('{date}'));
	const dateOf = (line: string) => (dateCol === -1 ? undefined : splitCells(line)[dateCol]);
	const render = (d: string, w: number, g: number, links: string[]) =>
		buildRow(format, { date: d, words: w, goal: g, notes: links.join(', ') });
	const wordsOf = (row: string) => numberIn(row, rowFormat, 'words') ?? 0;
	const goalOf = (row: string) => numberIn(row, rowFormat, 'goal');

	// Rows from the log and its copies, one per date. Duplicates are copies of
	// the same row, so they collapse to the larger count instead of adding up.
	const body = (t: Table) => lines.slice(t.header + 2, t.end);
	const copies = log ? tables.filter((t) => t !== log && headerOf(t).join('|') === headerOf(log).join('|')) : [];
	const rows: string[] = [];
	const indexOf = (d: string) => rows.findIndex((r) => dateOf(r) === d);
	for (const row of (log ? [log, ...copies] : []).flatMap(body)) {
		const d = dateOf(row);
		const i = d ? indexOf(d) : -1;
		if (i === -1) {
			rows.push(row);
			continue;
		}
		const earlier = rows[i]!;
		rows[i] = render(d!, Math.max(wordsOf(earlier), wordsOf(row)),
			goalOf(earlier) ?? goalOf(row) ?? goal, union(linksIn(earlier, rowFormat), linksIn(row, rowFormat)));
	}

	// Record this device's count, keeping a day's pre-ledger total as its own line
	const existing = rows[indexOf(date)];
	if (!ledger.has(date) && existing && wordsOf(existing) > 0) setCount(ledger, date, LEGACY_DEVICE, wordsOf(existing));
	if (words > 0) setCount(ledger, date, device, words);
	pruneLedger(ledger, date);

	// Render every day the ledger holds from its lines
	const newLinks = formatNotes(files).match(/\[\[[^\]]*\]\]/g) ?? [];
	const days = [...ledger.keys()].sort();
	if (!days.includes(date) && indexOf(date) === -1) days.push(date);
	for (const d of days) {
		const i = indexOf(d);
		const links = d === date ? newLinks : [];
		// A day pruned on arrival (a very late save) still gets a row with this device's count
		const total = ledger.has(d) ? dayTotal(ledger, d) : words;
		if (i === -1) rows.push(render(d, total, goal, links));
		else rows[i] = render(d, total, goalOf(rows[i]!) ?? goal, union(linksIn(rows[i]!, rowFormat), links));
	}

	let out: string[];
	if (!log) {
		const block = [headerFormat, makeSeparator(headerFormat), ...rows];
		const text = lines.join('\n');
		out = text.trim() ? [...(text.endsWith('\n') ? lines.slice(0, -1) : lines), '', ...block, ''] : [...block, ''];
	} else {
		// Rewrite bottom-up so earlier indexes stay valid
		for (const t of [log, ...copies].sort((a, b) => b.header - a.header)) {
			if (t === log) {
				lines.splice(t.header + 2, t.end - t.header - 2, ...rows);
				continue;
			}
			let start = t.header;
			let end = t.end;
			if (start > 0 && lines[start - 1]?.trim() === '') start--;
			else if (lines[end]?.trim() === '' && end < lines.length - 1) end++;
			lines.splice(start, end - start);
		}
		out = lines;
	}

	const block = formatLedger(ledger);
	if (!block) return out.join('\n');
	return out.join('\n').replace(/\s+$/, '') + '\n\n' + block + '\n';
}
