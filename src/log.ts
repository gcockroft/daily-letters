// Pure functions — no Obsidian imports. Testable in isolation.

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
	added: number;      // words to add to the day's row
	goal: number;
	files?: string[];   // paths to add to the row's {files}
}

/**
 * Returns `content` with `added` words added to the row for `date`, creating
 * the row (and the log table) if needed. Each device adds only the words it
 * hasn't logged yet, so the row holds the sum across devices.
 *
 * The log table is the one whose header matches `headerFormat`, else the first
 * with the same column count; if there is none, a new table is appended. Other
 * tables with the same header are copies of the log (e.g. two devices created
 * it before syncing) and are merged into it, adding up rows with the same date.
 * Two rows for one date in the log itself (sync kept both devices' lines) are
 * added up the same way.
 *
 * An existing row keeps its goal, so with several devices the first goal
 * logged for a day wins. Its files gain any new paths.
 */
export function upsertRow(content: string, format: LogFormat, entry: LogEntry): string {
	const { headerFormat, rowFormat } = format;
	const { date, added, goal, files = [] } = entry;
	const lines = content.split('\n');
	const headerCells = splitCells(headerFormat);
	const headerOf = (t: Table) => splitCells(lines[t.header] ?? '');
	const tables = findTables(lines);
	const log = tables.find((t) => headerOf(t).join('|') === headerCells.join('|'))
		?? tables.find((t) => headerOf(t).length === headerCells.length);

	const dateCol = splitCells(rowFormat).findIndex((c) => c.includes('{date}'));
	const dateOf = (line: string) => (dateCol === -1 ? undefined : splitCells(line)[dateCol]);
	const render = (d: string, words: number, g: number, links: string[]) =>
		buildRow(format, { date: d, words, goal: g, notes: links.join(', ') });
	// `later`'s words are added to `earlier`; `earlier`'s goal wins
	const combine = (earlier: string, later: string) => render(
		dateOf(earlier) ?? date,
		(numberIn(earlier, rowFormat, 'words') ?? 0) + (numberIn(later, rowFormat, 'words') ?? 0),
		numberIn(earlier, rowFormat, 'goal') ?? numberIn(later, rowFormat, 'goal') ?? goal,
		union(linksIn(earlier, rowFormat), linksIn(later, rowFormat)),
	);

	const fresh = buildRow(format, { date, words: added, goal, notes: formatNotes(files) });

	if (!log) {
		const block = `${headerFormat}\n${makeSeparator(headerFormat)}\n${fresh}\n`;
		if (!content.trim()) return block;
		return (content.endsWith('\n') ? content : content + '\n') + '\n' + block;
	}

	const body = (t: Table) => lines.slice(t.header + 2, t.end);
	const copies = tables.filter((t) => t !== log && headerOf(t).join('|') === headerOf(log).join('|'));

	// The log's own rows go through upsert too: sync can leave two rows for one
	// day in the same table, and those are added up like rows from a copy.
	const rows: string[] = [];
	const upsert = (row: string) => {
		const d = dateOf(row);
		const i = !d ? -1 : rows.findIndex((r) => dateOf(r) === d);
		if (i === -1) rows.push(row);
		else rows[i] = combine(rows[i]!, row);
	};
	[log, ...copies].flatMap(body).forEach((row) => upsert(row));
	upsert(fresh);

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
	return lines.join('\n');
}
