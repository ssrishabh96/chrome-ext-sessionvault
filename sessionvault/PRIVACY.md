# Privacy Policy — SessionVault

**Last updated:** August 8, 2026

## Overview

SessionVault is committed to protecting your privacy. This extension operates entirely on your device with zero data collection.

## Data Collection

**We collect NO data.** SessionVault:

- ❌ Does NOT collect personal information
- ❌ Does NOT track browsing history (beyond what you explicitly save as sessions)
- ❌ Does NOT send any data to external servers
- ❌ Does NOT use analytics or tracking services
- ❌ Does NOT share data with third parties
- ❌ Does NOT require an account or sign-up
- ❌ Does NOT use cookies or fingerprinting

## Data Storage

All data is stored **locally on your device** using Chrome's `chrome.storage.local` API:

- **Saved sessions** — Tab URLs, titles, and metadata you explicitly save
- **Workspaces** — Custom workspace names and settings you create
- **Settings** — Your extension preferences (auto-save interval, theme, etc.)
- **Engagement data** — Local-only usage statistics (open counts, feature usage) that never leave your device

## Data Retention

- Data persists on your device until you delete it
- Auto-saved sessions are automatically pruned to your configured maximum (default: 20)
- You can export all data as JSON for backup
- You can delete all data at any time from Settings

## Permissions

SessionVault requests the minimum permissions necessary:

| Permission | Purpose |
|-----------|---------|
| `tabs` | Read open tabs to save/restore sessions |
| `tabGroups` | Preserve tab group organization |
| `storage` | Store sessions locally |
| `sidePanel` | Display the extension UI |
| `alarms` | Schedule auto-save intervals |
| `contextMenus` | Right-click menu on extension icon |
| `favicon` | Display tab favicons |

## Third-Party Services

SessionVault uses **zero** third-party services, APIs, or cloud infrastructure.

## Children's Privacy

This extension does not knowingly collect data from children under 13.

## Changes

Any changes to this policy will be reflected in extension updates with a revised "Last updated" date.

## Contact

For privacy questions, please visit our [GitHub repository](https://github.com/ssrishabh96/chrome-extensions).
