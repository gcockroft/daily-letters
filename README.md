_I've had trouble getting a daily writing going—until I made this plugin. Hopefully it can help you too! Get typing. I wish you blue skies and great ideas._

# Daily Letters

An Obsidian plugin for building a daily writing habit. Set a word goal, watch the countdown in the status bar, and let every day log itself automatically.

## Features

- **Status bar countdown** — shows words remaining for the day; turns green when your goal is met
- **Automatic daily logging** — writes (and live-updates) a row in your chosen log file as you type, so the log is always current
- **Linked notes** — add the `{files}` token and each day's row links every note you wrote in, so your log doubles as an index of where your words went
- **Configurable table format** — customise the header, row template, and success/fail tokens to fit your vault's style
- **Works across all files** — counts words from any markdown file you edit in the vault

## How it works

The plugin counts words you add in any markdown editor. Deleting words never subtracts, so the count is the total you typed that day: retyping a deleted sentence counts again. A single edit that adds more than 100 words — a big paste, an undo, a sync or a script rewriting the note — isn't counted, since that isn't new writing and could otherwise credit a whole note again. When you open a file, its first edit sets a baseline and earns nothing, so text already in the file (or synced in from another device while it was closed) is never credited.

The counter resets at midnight, and the finished day's row is written to the log. Progress is written to your log file a couple of seconds after you stop typing — no manual action needed. Edits to the log file itself and to excluded files are not counted.

If you write on more than one device, they share one row per day. Each device keeps its own count for the day on a line in a comment at the bottom of the log (`%% daily-letters device counts … %%`, hidden in reading view), and the row shows the sum of those lines, so it holds your total across devices and `{files}` lists the files edited on any of them. Because each device only rewrites its own line, sync can't inflate the count: if sync keeps two copies of a row or a line, they collapse instead of adding up, and a device's line that a sync merge drops is rewritten on that device's next save. Lines older than 25 days are dropped, and their rows stay as written. The row keeps the goal it was first logged with, so if your devices have different goals, the first one to log that day wins. The status bar still shows only the current device's words. Devices should share the same table format: a table with a different number of columns is treated as a separate log.

## Settings

| Setting | Description | Default |
|---|---|---|
| Daily word goal | Words to write before the status bar turns green | `500` |
| Day starts at | Writing before this time counts toward the previous day (e.g. `01:30` for night owls) | `00:00` |
| Tracking file | Vault-relative path to the log file (created automatically) | — |
| Header format | Column headers for the markdown table | `\| Date \| Words \| Goal \| Met \|` |
| Exclude patterns | Comma-separated regexes; matching file paths are not counted | — |
| Row format | Row template — tokens: `{date}` `{words}` `{goal}` `{status}` `{files}`. Must include `{date}` | `\| {date} \| {words} \| {goal} \| {status} \|` |
| Success token | Replaces `{status}` when goal is met | `🟢` |
| Failed token | Replaces `{status}` when goal is not met | `🔴` |

The header and row format must have the same number of `|`-delimited columns — the settings page shows an error if they don't match.

### Log file format

The plugin writes a plain markdown table to whatever file you specify. Example with defaults:

```
| Date       | Words | Goal | Met |
| ---------- | ----- | ---- | --- |
| 2026-08-01 | 523   | 500  | 🟢  |
| 2026-08-02 | 210   | 500  | 🔴  |
```

#### Linking the notes you wrote in

Add a Notes column with the `{files}` token and each row lists, as wiki-links, every note that gained words that day — so you can jump straight from your log to what you wrote:

- **Header format:** `| Date | Words | Goal | Met | Notes |`
- **Row format:** `| {date} | {words} | {goal} | {status} | {files} |`

```
| Date       | Words | Goal | Met | Notes                                       |
| ---------- | ----- | ---- | --- | ------------------------------------------- |
| 2026-08-01 | 523   | 500  | 🟢  | [[Novel/Chapter 3]], [[Journal/2026-08-01]] |
| 2026-08-02 | 210   | 500  | 🔴  | [[Blog/Draft - Writing habits]]             |
```

Notes are listed in the order you first wrote in them. Only notes you added words to are listed, so opening or skimming a note doesn't add it. If you write on more than one device, the row lists the notes from all of them.

The file is created automatically if it doesn't exist. You can open it, rename it, move it — just update the path in settings.

## Installation

### Community plugins (recommended)

Search for **Daily Letters** in Settings → Community plugins.

### Manual

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](../../releases/latest)
2. Copy them to `<vault>/.obsidian/plugins/daily-letters/`
3. Enable the plugin in Settings → Community plugins

### BRAT (beta)

Install [BRAT](https://github.com/TfTHacker/obsidian42-brat) and add this repo URL.

## Development

```bash
git clone https://github.com/gcockroft/daily-letters
cd daily-letters
npm install
npm run dev     # watch mode
npm test        # run unit tests
npm run build   # production build
```

Symlink or copy the build output into your vault's `.obsidian/plugins/daily-letters/` folder, then enable the plugin.
