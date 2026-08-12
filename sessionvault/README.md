# SessionVault: Tab Session & Workspace Manager

Never lose your tabs again. Save, organize, and instantly restore your browsing sessions with full tab group support, auto-save protection, and workspace organization — all 100% private and local.

## Features

### 📸 Session Capture
- **One-click save** — Capture all open tabs across all windows with a single click or keyboard shortcut
- **Tab group preservation** — Saves tab group names, colors, and collapsed state for perfect restoration
- **Pinned tab support** — Captures and restores pinned tabs in their original positions
- **Window layout** — Remembers window positions and states for multi-window workflows
- **Smart metadata** — Auto-extracts domains, tab counts, and top sites for quick identification

### 📁 Workspace Organization
- **Named workspaces** — Organize sessions into Work, Research, Personal, or custom categories
- **Quick switching** — Filter sessions by workspace with tab-style navigation
- **Color-coded** — Each workspace gets its own icon and color for visual identification
- **Custom workspaces** — Create unlimited workspaces for any context

### ⏰ Auto-Save Protection
- **Background auto-save** — Automatically saves your tab state at configurable intervals (default: 15 minutes)
- **Crash recovery** — If Chrome crashes or you accidentally close everything, your tabs are waiting
- **Smart pruning** — Keeps the most recent N auto-saves (configurable), auto-deletes older ones
- **Zero overhead** — Uses Chrome's alarm API for efficient background operation

### 🔄 Flexible Restoration
- **Three restore modes** — New window, replace current window, or append to existing tabs
- **Tab group restoration** — Groups are recreated with original names and colors
- **Selective restore** — Click any individual tab to open just that one
- **Access tracking** — See when and how often each session was restored

### 🔍 Search & Discovery
- **Full-text search** — Search across session names, tab titles, URLs, domains, tags, and notes
- **Smart sorting** — Sort by newest, oldest, name, tab count, or last restored
- **Domain breakdown** — See top domains with bar chart visualization per session
- **Tag system** — Add custom tags to sessions for cross-workspace categorization

### 📝 Session Management
- **Inline editing** — Rename sessions with click-to-edit
- **Notes** — Add contextual notes to any session (auto-saved)
- **Pin favorites** — Pin important sessions to keep them at the top
- **Overwrite** — Update a saved session with your current tabs
- **Duplicate** — Clone sessions for experimentation
- **Merge** — Combine multiple sessions with automatic deduplication
- **Bulk operations** — Clear auto-saves or all sessions

### 📤 Export & Import
- **JSON export** — Download all sessions, workspaces, and settings as a JSON file
- **Smart import** — Import sessions with duplicate detection (won't re-import the same session)
- **Full backup** — Includes workspaces and settings for complete portability

### 📊 Statistics
- **Usage dashboard** — Total sessions, tabs saved, sessions restored, unique domains
- **Storage monitoring** — See how much local storage your sessions use
- **Engagement tracking** — Local-only usage patterns and milestones (never sent anywhere)

### 🎨 Design
- **Side panel UI** — Persistent, always-visible panel alongside your browsing
- **Dark mode** — Full dark mode support with system preference detection
- **Keyboard shortcuts** — `Ctrl+Shift+S` to save, `Ctrl+Shift+V` to open panel
- **Accessible** — ARIA labels, focus management, keyboard navigation
- **Responsive** — Clean typography with Inter font and 4px spacing system

## Installation

1. Download or clone this extension
2. Open `chrome://extensions` in Chrome
3. Enable "Developer mode" (top right toggle)
4. Click "Load unpacked" and select the `sessionvault` directory
5. Click the 🔒 icon in your toolbar to open the side panel

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl+Shift+S` | Quick-save current session |
| `Ctrl+Shift+V` | Open SessionVault side panel |
| `Ctrl+F` (in panel) | Focus search |
| `Escape` | Close dialogs / go back |

## Privacy

SessionVault stores all data locally on your device using Chrome's `chrome.storage.local` API. No data is ever sent to any server, cloud service, or third party. No analytics, no tracking, no accounts.

See [PRIVACY.md](PRIVACY.md) for the full privacy policy.

## Permissions Explained

| Permission | Why |
|-----------|-----|
| `tabs` | Read tab URLs, titles, and states to save/restore sessions |
| `tabGroups` | Read/create tab groups with names and colors |
| `storage` | Store sessions locally on your device |
| `sidePanel` | Display the main UI in Chrome's side panel |
| `alarms` | Run auto-save at configured intervals |
| `contextMenus` | Add quick-save to the extension icon's right-click menu |
| `favicon` | Show tab favicons in the session detail view |

## Technical Details

- **Manifest Version:** 3 (latest Chrome extension standard)
- **Storage:** `chrome.storage.local` (5MB default, auto-managed)
- **Background:** Service worker (event-driven, no persistent background page)
- **UI Surface:** Side panel (persistent, always-visible)
- **Min Chrome Version:** 114+ (Side Panel API)

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for version history.

## License

MIT License — see source files for details.
