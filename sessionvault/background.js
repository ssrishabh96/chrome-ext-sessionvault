/**
 * SessionVault — Background Service Worker
 * Handles session capture, restoration, auto-save, context menus,
 * keyboard shortcuts, and alarm-based periodic operations.
 *
 * Architecture:
 *   - Sessions stored in chrome.storage.local under 'sv_sessions'
 *   - Workspaces stored under 'sv_workspaces'
 *   - Settings stored under 'sv_settings'
 *   - Auto-save uses chrome.alarms for periodic snapshots
 *   - Tab groups captured with colors and names
 */

'use strict';

// ─── Constants ──────────────────────────────────────────────────────
const STORAGE_KEYS = {
  SESSIONS: 'sv_sessions',
  WORKSPACES: 'sv_workspaces',
  SETTINGS: 'sv_settings',
  AUTOSAVE: 'sv_autosave',
  STATS: 'sv_stats'
};

const AUTOSAVE_ALARM = 'sv-autosave';
const CLEANUP_ALARM = 'sv-cleanup';

const DEFAULT_SETTINGS = {
  autoSaveEnabled: true,
  autoSaveIntervalMinutes: 15,
  autoSaveMaxSnapshots: 20,
  restoreMode: 'new-window',       // 'new-window' | 'current-window' | 'append'
  saveTabGroups: true,
  savePinnedTabs: true,
  excludeInternalTabs: true,
  showBadgeCount: true,
  confirmRestore: false,
  confirmDelete: true,
  theme: 'system',                  // 'light' | 'dark' | 'system'
  defaultWorkspace: 'default'
};

const DEFAULT_WORKSPACES = [
  { id: 'default', name: 'Default', icon: '📁', color: '#6366f1', createdAt: Date.now() },
  { id: 'work', name: 'Work', icon: '💼', color: '#0ea5e9', createdAt: Date.now() },
  { id: 'research', name: 'Research', icon: '🔬', color: '#10b981', createdAt: Date.now() },
  { id: 'personal', name: 'Personal', icon: '🏠', color: '#f59e0b', createdAt: Date.now() }
];

const INTERNAL_URL_PATTERNS = [
  'chrome://', 'chrome-extension://', 'about:', 'edge://',
  'brave://', 'vivaldi://', 'opera://'
];

const TAB_GROUP_COLORS = [
  'grey', 'blue', 'red', 'yellow', 'green',
  'pink', 'purple', 'cyan', 'orange'
];

// ─── Helpers ────────────────────────────────────────────────────────
function generateId() {
  return `sv_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function isInternalUrl(url) {
  if (!url) return true;
  return INTERNAL_URL_PATTERNS.some(p => url.startsWith(p));
}

async function getStorage(key, defaultVal) {
  const result = await chrome.storage.local.get(key);
  return result[key] ?? defaultVal;
}

async function setStorage(key, value) {
  await chrome.storage.local.set({ [key]: value });
}

// ─── Session Capture ────────────────────────────────────────────────
async function captureCurrentSession(windowId = null) {
  const settings = await getStorage(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
  let windows;

  if (windowId) {
    const win = await chrome.windows.get(windowId, { populate: true });
    windows = [win];
  } else {
    windows = await chrome.windows.getAll({ populate: true, windowTypes: ['normal'] });
  }

  const sessionWindows = [];

  for (const win of windows) {
    const tabs = [];
    const groupMap = new Map();

    // Collect tab group info
    if (settings.saveTabGroups) {
      try {
        const groups = await chrome.tabGroups.query({ windowId: win.id });
        for (const g of groups) {
          groupMap.set(g.id, {
            title: g.title || '',
            color: g.color || 'grey',
            collapsed: g.collapsed || false
          });
        }
      } catch (e) {
        // tabGroups API may not be available
      }
    }

    for (const tab of win.tabs) {
      if (settings.excludeInternalTabs && isInternalUrl(tab.url)) continue;
      if (!settings.savePinnedTabs && tab.pinned) continue;

      const tabData = {
        url: tab.url,
        title: tab.title || tab.url,
        favIconUrl: tab.favIconUrl || '',
        pinned: tab.pinned || false,
        index: tab.index,
        active: tab.active || false,
        muted: tab.mutedInfo?.muted || false
      };

      // Attach group info if available
      if (settings.saveTabGroups && tab.groupId && tab.groupId !== -1 && groupMap.has(tab.groupId)) {
        tabData.group = {
          ...groupMap.get(tab.groupId),
          originalGroupId: tab.groupId
        };
      }

      tabs.push(tabData);
    }

    if (tabs.length > 0) {
      sessionWindows.push({
        tabs,
        state: win.state || 'normal',
        width: win.width,
        height: win.height,
        left: win.left,
        top: win.top,
        focused: win.focused || false,
        incognito: win.incognito || false
      });
    }
  }

  return sessionWindows;
}

async function saveSession(name, workspaceId = 'default', windowId = null) {
  const sessionData = await captureCurrentSession(windowId);

  if (sessionData.length === 0 || sessionData.every(w => w.tabs.length === 0)) {
    return { success: false, error: 'No tabs to save' };
  }

  const totalTabs = sessionData.reduce((sum, w) => sum + w.tabs.length, 0);
  const domains = [...new Set(
    sessionData.flatMap(w => w.tabs.map(t => {
      try { return new URL(t.url).hostname; } catch { return 'unknown'; }
    }))
  ];

  const session = {
    id: generateId(),
    name: name || `Session ${new Date().toLocaleString()}`,
    workspaceId,
    windows: sessionData,
    tabCount: totalTabs,
    windowCount: sessionData.length,
    domains,
    topDomains: getTopDomains(sessionData, 5),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    accessedAt: null,
    accessCount: 0,
    pinned: false,
    tags: [],
    notes: '',
    isAutoSave: false
  };

  const sessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
  sessions.unshift(session);
  await setStorage(STORAGE_KEYS.SESSIONS, sessions);

  // Update badge
  await updateBadge();

  // Track stats
  await trackStat('sessionsSaved');

  return { success: true, session };
}

function getTopDomains(windows, count) {
  const domainCounts = {};
  for (const win of windows) {
    for (const tab of win.tabs) {
      try {
        const hostname = new URL(tab.url).hostname.replace('www.', '');
        domainCounts[hostname] = (domainCounts[hostname] || 0) + 1;
      } catch { /* skip invalid URLs */ }
    }
  }
  return Object.entries(domainCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([domain, count]) => ({ domain, count }));
}

// ─── Session Restoration ────────────────────────────────────────────
async function restoreSession(sessionId, mode = null) {
  const sessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
  const session = sessions.find(s => s.id === sessionId);
  if (!session) return { success: false, error: 'Session not found' };

  const settings = await getStorage(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
  const restoreMode = mode || settings.restoreMode;

  try {
    for (let wIdx = 0; wIdx < session.windows.length; wIdx++) {
      const winData = session.windows[wIdx];
      let targetWindow;

      if (restoreMode === 'current-window' && wIdx === 0) {
        const currentWin = await chrome.windows.getCurrent();
        targetWindow = currentWin;
      } else if (restoreMode === 'append' && wIdx === 0) {
        const currentWin = await chrome.windows.getCurrent();
        targetWindow = currentWin;
      } else {
        targetWindow = await chrome.windows.create({
          focused: wIdx === 0,
          state: winData.state !== 'minimized' ? winData.state : 'normal'
        });
        // Remove the blank new tab that Chrome creates
        const blankTabs = await chrome.tabs.query({ windowId: targetWindow.id });
        if (blankTabs.length === 1 && blankTabs[0].url === 'chrome://newtab/') {
          // We'll close it after creating the session tabs
          setTimeout(() => {
            chrome.tabs.remove(blankTabs[0].id).catch(() => {});
          }, 500);
        }
      }

      // Track groups to recreate
      const groupMapping = new Map();

      for (let tIdx = 0; tIdx < winData.tabs.length; tIdx++) {
        const tabData = winData.tabs[tIdx];
        try {
          const newTab = await chrome.tabs.create({
            windowId: targetWindow.id,
            url: tabData.url,
            pinned: tabData.pinned || false,
            active: tabData.active || false
          });

          // Handle muting
          if (tabData.muted) {
            chrome.tabs.update(newTab.id, { muted: true }).catch(() => {});
          }

          // Handle tab groups
          if (tabData.group) {
            const groupKey = `${tabData.group.title}_${tabData.group.color}`;
            if (!groupMapping.has(groupKey)) {
              try {
                const groupId = await chrome.tabs.group({
                  tabIds: [newTab.id],
                  createProperties: { windowId: targetWindow.id }
                });
                await chrome.tabGroups.update(groupId, {
                  title: tabData.group.title,
                  color: tabData.group.color,
                  collapsed: tabData.group.collapsed
                });
                groupMapping.set(groupKey, groupId);
              } catch (e) {
                // Group creation may fail
              }
            } else {
              try {
                await chrome.tabs.group({
                  tabIds: [newTab.id],
                  groupId: groupMapping.get(groupKey)
                });
              } catch (e) {
                // Adding to group may fail
              }
            }
          }
        } catch (e) {
          // Skip tabs that can't be created
          console.warn(`Failed to create tab: ${tabData.url}`, e);
        }
      }
    }

    // Update session access tracking
    const idx = sessions.findIndex(s => s.id === sessionId);
    if (idx !== -1) {
      sessions[idx].accessedAt = Date.now();
      sessions[idx].accessCount = (sessions[idx].accessCount || 0) + 1;
      await setStorage(STORAGE_KEYS.SESSIONS, sessions);
    }

    await trackStat('sessionsRestored');
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// ─── Auto-Save ──────────────────────────────────────────────────────
async function performAutoSave() {
  const settings = await getStorage(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
  if (!settings.autoSaveEnabled) return;

  const sessionData = await captureCurrentSession();
  if (sessionData.length === 0 || sessionData.every(w => w.tabs.length === 0)) return;

  const totalTabs = sessionData.reduce((sum, w) => sum + w.tabs.length, 0);
  const domains = [...new Set(
    sessionData.flatMap(w => w.tabs.map(t => {
      try { return new URL(t.url).hostname; } catch { return 'unknown'; }
    }))
  ];

  const autoSession = {
    id: generateId(),
    name: `Auto-save ${new Date().toLocaleString()}`,
    workspaceId: 'default',
    windows: sessionData,
    tabCount: totalTabs,
    windowCount: sessionData.length,
    domains,
    topDomains: getTopDomains(sessionData, 5),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    accessedAt: null,
    accessCount: 0,
    pinned: false,
    tags: [],
    notes: '',
    isAutoSave: true
  };

  const sessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
  sessions.unshift(autoSession);

  // Prune old auto-saves
  const autoSaves = sessions.filter(s => s.isAutoSave);
  if (autoSaves.length > settings.autoSaveMaxSnapshots) {
    const toRemove = autoSaves.slice(settings.autoSaveMaxSnapshots);
    const removeIds = new Set(toRemove.map(s => s.id));
    const pruned = sessions.filter(s => !removeIds.has(s.id));
    await setStorage(STORAGE_KEYS.SESSIONS, pruned);
  } else {
    await setStorage(STORAGE_KEYS.SESSIONS, sessions);
  }

  await updateBadge();
}

async function setupAutoSave() {
  const settings = await getStorage(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
  await chrome.alarms.clear(AUTOSAVE_ALARM);
  if (settings.autoSaveEnabled) {
    await chrome.alarms.create(AUTOSAVE_ALARM, {
      delayInMinutes: settings.autoSaveIntervalMinutes,
      periodInMinutes: settings.autoSaveIntervalMinutes
    });
  }
}

// ─── Session CRUD ───────────────────────────────────────────────────
async function deleteSession(sessionId) {
  const sessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
  const filtered = sessions.filter(s => s.id !== sessionId);
  await setStorage(STORAGE_KEYS.SESSIONS, filtered);
  await updateBadge();
  return { success: true };
}

async function deleteSessions(sessionIds) {
  const sessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
  const idsSet = new Set(sessionIds);
  const filtered = sessions.filter(s => !idsSet.has(s.id));
  await setStorage(STORAGE_KEYS.SESSIONS, filtered);
  await updateBadge();
  return { success: true };
}

async function updateSession(sessionId, updates) {
  const sessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
  const idx = sessions.findIndex(s => s.id === sessionId);
  if (idx === -1) return { success: false, error: 'Session not found' };

  const allowed = ['name', 'workspaceId', 'pinned', 'tags', 'notes'];
  for (const key of allowed) {
    if (updates[key] !== undefined) {
      sessions[idx][key] = updates[key];
    }
  }
  sessions[idx].updatedAt = Date.now();

  await setStorage(STORAGE_KEYS.SESSIONS, sessions);
  return { success: true, session: sessions[idx] };
}

async function overwriteSession(sessionId) {
  const sessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
  const idx = sessions.findIndex(s => s.id === sessionId);
  if (idx === -1) return { success: false, error: 'Session not found' };

  const sessionData = await captureCurrentSession();
  if (sessionData.length === 0) return { success: false, error: 'No tabs to save' };

  const totalTabs = sessionData.reduce((sum, w) => sum + w.tabs.length, 0);
  const domains = [...new Set(
    sessionData.flatMap(w => w.tabs.map(t => {
      try { return new URL(t.url).hostname; } catch { return 'unknown'; }
    }))
  ];

  sessions[idx].windows = sessionData;
  sessions[idx].tabCount = totalTabs;
  sessions[idx].windowCount = sessionData.length;
  sessions[idx].domains = domains;
  sessions[idx].topDomains = getTopDomains(sessionData, 5);
  sessions[idx].updatedAt = Date.now();

  await setStorage(STORAGE_KEYS.SESSIONS, sessions);
  return { success: true, session: sessions[idx] };
}

async function duplicateSession(sessionId) {
  const sessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
  const original = sessions.find(s => s.id === sessionId);
  if (!original) return { success: false, error: 'Session not found' };

  const duplicate = {
    ...JSON.parse(JSON.stringify(original)),
    id: generateId(),
    name: `${original.name} (Copy)`,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    accessedAt: null,
    accessCount: 0,
    isAutoSave: false
  };

  sessions.unshift(duplicate);
  await setStorage(STORAGE_KEYS.SESSIONS, sessions);
  await updateBadge();
  return { success: true, session: duplicate };
}

async function mergeSessions(sessionIds) {
  const sessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
  const toMerge = sessions.filter(s => sessionIds.includes(s.id));
  if (toMerge.length < 2) return { success: false, error: 'Need at least 2 sessions to merge' };

  const allWindows = toMerge.flatMap(s => s.windows);
  const allTabs = allWindows.flatMap(w => w.tabs);

  // Deduplicate by URL
  const seen = new Set();
  const uniqueTabs = allTabs.filter(t => {
    if (seen.has(t.url)) return false;
    seen.add(t.url);
    return true;
  });

  const mergedWindow = {
    tabs: uniqueTabs,
    state: 'normal',
    focused: true,
    incognito: false
  };

  const domains = [...new Set(uniqueTabs.map(t => {
    try { return new URL(t.url).hostname; } catch { return 'unknown'; }
  }))];

  const merged = {
    id: generateId(),
    name: `Merged: ${toMerge.map(s => s.name).join(' + ')}`,
    workspaceId: toMerge[0].workspaceId,
    windows: [mergedWindow],
    tabCount: uniqueTabs.length,
    windowCount: 1,
    domains,
    topDomains: getTopDomains([mergedWindow], 5),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    accessedAt: null,
    accessCount: 0,
    pinned: false,
    tags: [...new Set(toMerge.flatMap(s => s.tags || []))],
    notes: toMerge.map(s => s.notes).filter(Boolean).join('\n'),
    isAutoSave: false
  };

  sessions.unshift(merged);
  await setStorage(STORAGE_KEYS.SESSIONS, sessions);
  await updateBadge();
  return { success: true, session: merged };
}

// ─── Workspace CRUD ─────────────────────────────────────────────────
async function getWorkspaces() {
  return await getStorage(STORAGE_KEYS.WORKSPACES, DEFAULT_WORKSPACES);
}

async function createWorkspace(name, icon = '📁', color = '#6366f1') {
  const workspaces = await getWorkspaces();
  const id = name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
  if (workspaces.find(w => w.id === id)) {
    return { success: false, error: 'Workspace already exists' };
  }
  const workspace = { id, name, icon, color, createdAt: Date.now() };
  workspaces.push(workspace);
  await setStorage(STORAGE_KEYS.WORKSPACES, workspaces);
  return { success: true, workspace };
}

async function updateWorkspace(id, updates) {
  const workspaces = await getWorkspaces();
  const idx = workspaces.findIndex(w => w.id === id);
  if (idx === -1) return { success: false, error: 'Workspace not found' };
  const allowed = ['name', 'icon', 'color'];
  for (const key of allowed) {
    if (updates[key] !== undefined) workspaces[idx][key] = updates[key];
  }
  await setStorage(STORAGE_KEYS.WORKSPACES, workspaces);
  return { success: true, workspace: workspaces[idx] };
}

async function deleteWorkspace(id) {
  if (id === 'default') return { success: false, error: 'Cannot delete default workspace' };
  const workspaces = await getWorkspaces();
  const filtered = workspaces.filter(w => w.id !== id);
  await setStorage(STORAGE_KEYS.WORKSPACES, filtered);

  // Move sessions from deleted workspace to default
  const sessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
  for (const s of sessions) {
    if (s.workspaceId === id) s.workspaceId = 'default';
  }
  await setStorage(STORAGE_KEYS.SESSIONS, sessions);
  return { success: true };
}

// ─── Search ─────────────────────────────────────────────────────────
async function searchSessions(query) {
  const sessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
  const q = query.toLowerCase().trim();
  if (!q) return sessions;

  return sessions.filter(s => {
    if (s.name.toLowerCase().includes(q)) return true;
    if (s.tags?.some(t => t.toLowerCase().includes(q))) return true;
    if (s.notes?.toLowerCase().includes(q)) return true;
    if (s.domains?.some(d => d.toLowerCase().includes(q))) return true;
    return s.windows.some(w =>
      w.tabs.some(t =>
        t.title?.toLowerCase().includes(q) ||
        t.url?.toLowerCase().includes(q)
      )
    );
  });
}

// ─── Duplicate Detection ────────────────────────────────────────────
async function findDuplicateTabs(sessionId) {
  const sessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
  const session = sessions.find(s => s.id === sessionId);
  if (!session) return { success: false, error: 'Session not found' };

  const urlCounts = {};
  const duplicates = [];

  for (const win of session.windows) {
    for (const tab of win.tabs) {
      const url = tab.url;
      if (urlCounts[url]) {
        urlCounts[url]++;
        if (urlCounts[url] === 2) {
          duplicates.push(url);
        }
      } else {
        urlCounts[url] = 1;
      }
    }
  }

  return { success: true, duplicates, duplicateCount: duplicates.length };
}

// ─── Export / Import ────────────────────────────────────────────────
async function exportData() {
  const sessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
  const workspaces = await getWorkspaces();
  const settings = await getStorage(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);

  return {
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    sessions,
    workspaces,
    settings
  };
}

async function importData(data) {
  if (!data.version || !data.sessions) {
    return { success: false, error: 'Invalid import data' };
  }

  const existingSessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
  const existingIds = new Set(existingSessions.map(s => s.id));

  // Merge — skip duplicates by ID
  let imported = 0;
  for (const session of data.sessions) {
    if (!existingIds.has(session.id)) {
      existingSessions.push(session);
      imported++;
    }
  }

  await setStorage(STORAGE_KEYS.SESSIONS, existingSessions);

  // Merge workspaces
  if (data.workspaces) {
    const existingWorkspaces = await getWorkspaces();
    const wsIds = new Set(existingWorkspaces.map(w => w.id));
    for (const ws of data.workspaces) {
      if (!wsIds.has(ws.id)) {
        existingWorkspaces.push(ws);
      }
    }
    await setStorage(STORAGE_KEYS.WORKSPACES, existingWorkspaces);
  }

  await updateBadge();
  return { success: true, importedCount: imported };
}

// ─── Stats ──────────────────────────────────────────────────────────
async function trackStat(key) {
  const stats = await getStorage(STORAGE_KEYS.STATS, {
    sessionsSaved: 0,
    sessionsRestored: 0,
    tabsSaved: 0,
    tabsRestored: 0,
    autoSavesPerformed: 0
  });
  stats[key] = (stats[key] || 0) + 1;
  await setStorage(STORAGE_KEYS.STATS, stats);
}

async function getStats() {
  const sessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
  const stats = await getStorage(STORAGE_KEYS.STATS, {
    sessionsSaved: 0, sessionsRestored: 0, tabsSaved: 0,
    tabsRestored: 0, autoSavesPerformed: 0
  });

  const manualSessions = sessions.filter(s => !s.isAutoSave);
  const autoSessions = sessions.filter(s => s.isAutoSave);
  const totalTabs = sessions.reduce((sum, s) => sum + s.tabCount, 0);
  const uniqueDomains = [...new Set(sessions.flatMap(s => s.domains || []))];

  return {
    ...stats,
    totalSessions: sessions.length,
    manualSessions: manualSessions.length,
    autoSessions: autoSessions.length,
    totalTabs,
    uniqueDomains: uniqueDomains.length,
    storageUsedBytes: JSON.stringify(sessions).length
  };
}

// ─── Badge ──────────────────────────────────────────────────────────
async function updateBadge() {
  const settings = await getStorage(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
  if (!settings.showBadgeCount) {
    await chrome.action.setBadgeText({ text: '' });
    return;
  }
  const sessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
  const count = sessions.filter(s => !s.isAutoSave).length;
  await chrome.action.setBadgeText({ text: count > 0 ? String(count) : '' });
  await chrome.action.setBadgeBackgroundColor({ color: '#6366f1' });
  await chrome.action.setBadgeTextColor({ color: '#ffffff' });
}

// ─── Context Menus ──────────────────────────────────────────────────
function setupContextMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'sv-save-session',
      title: 'Save current session to SessionVault',
      contexts: ['action']
    });
    chrome.contextMenus.create({
      id: 'sv-save-window',
      title: 'Save this window only',
      contexts: ['action']
    });
    chrome.contextMenus.create({
      id: 'sv-separator',
      type: 'separator',
      contexts: ['action']
    });
    chrome.contextMenus.create({
      id: 'sv-quick-restore',
      title: 'Restore last saved session',
      contexts: ['action']
    });
  });
}

// ─── Event Listeners ────────────────────────────────────────────────

// Install
chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    // Initialize defaults
    await setStorage(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
    await setStorage(STORAGE_KEYS.WORKSPACES, DEFAULT_WORKSPACES);
    await setStorage(STORAGE_KEYS.SESSIONS, []);

    // Open onboarding
    chrome.tabs.create({ url: 'onboarding.html' });
  }

  setupContextMenus();
  await setupAutoSave();
  await updateBadge();
});

// Startup
chrome.runtime.onStartup.addListener(async () => {
  await setupAutoSave();
  await updateBadge();
});

// Action click → open side panel
chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.sidePanel.open({ windowId: tab.windowId });
  } catch (e) {
    console.warn('Could not open side panel:', e);
  }
});

// Alarms
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === AUTOSAVE_ALARM) {
    await performAutoSave();
    await trackStat('autoSavesPerformed');
  }
});

// Context menu clicks
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  switch (info.menuItemId) {
    case 'sv-save-session': {
      const result = await saveSession(`Quick Save ${new Date().toLocaleString()}`);
      if (result.success) {
        chrome.notifications?.create({
          type: 'basic',
          iconUrl: 'icons/icon128.png',
          title: 'SessionVault',
          message: `Session saved! ${result.session.tabCount} tabs captured.`
        });
      }
      break;
    }
    case 'sv-save-window': {
      const result = await saveSession(
        `Window Save ${new Date().toLocaleString()}`,
        'default',
        tab.windowId
      );
      if (result.success) {
        chrome.notifications?.create({
          type: 'basic',
          iconUrl: 'icons/icon128.png',
          title: 'SessionVault',
          message: `Window saved! ${result.session.tabCount} tabs captured.`
        });
      }
      break;
    }
    case 'sv-quick-restore': {
      const sessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
      const lastManual = sessions.find(s => !s.isAutoSave);
      if (lastManual) {
        await restoreSession(lastManual.id);
      }
      break;
    }
  }
});

// Keyboard shortcuts
chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'save-session') {
    const result = await saveSession(`Quick Save ${new Date().toLocaleString()}`);
    if (result.success) {
      chrome.notifications?.create({
        type: 'basic',
        iconUrl: 'icons/icon128.png',
        title: 'SessionVault',
        message: `Session saved! ${result.session.tabCount} tabs captured.`
      });
    }
  } else if (command === 'open-sessionvault') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      try {
        await chrome.sidePanel.open({ windowId: tab.windowId });
      } catch (e) { /* ignore */ }
    }
  }
});

// Message handler for side panel communication
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message).then(sendResponse).catch(err => {
    sendResponse({ success: false, error: err.message });
  });
  return true; // async response
});

async function handleMessage(msg) {
  switch (msg.action) {
    case 'getSessions':
      return await getStorage(STORAGE_KEYS.SESSIONS, []);

    case 'getWorkspaces':
      return await getWorkspaces();

    case 'getSettings':
      return await getStorage(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);

    case 'getStats':
      return await getStats();

    case 'saveSession':
      return await saveSession(msg.name, msg.workspaceId, msg.windowId);

    case 'restoreSession':
      return await restoreSession(msg.sessionId, msg.mode);

    case 'deleteSession':
      return await deleteSession(msg.sessionId);

    case 'deleteSessions':
      return await deleteSessions(msg.sessionIds);

    case 'updateSession':
      return await updateSession(msg.sessionId, msg.updates);

    case 'overwriteSession':
      return await overwriteSession(msg.sessionId);

    case 'duplicateSession':
      return await duplicateSession(msg.sessionId);

    case 'mergeSessions':
      return await mergeSessions(msg.sessionIds);

    case 'searchSessions':
      return await searchSessions(msg.query);

    case 'findDuplicates':
      return await findDuplicateTabs(msg.sessionId);

    case 'createWorkspace':
      return await createWorkspace(msg.name, msg.icon, msg.color);

    case 'updateWorkspace':
      return await updateWorkspace(msg.id, msg.updates);

    case 'deleteWorkspace':
      return await deleteWorkspace(msg.id);

    case 'updateSettings':
      const settings = await getStorage(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
      const updated = { ...settings, ...msg.settings };
      await setStorage(STORAGE_KEYS.SETTINGS, updated);
      await setupAutoSave();
      await updateBadge();
      return { success: true, settings: updated };

    case 'exportData':
      return await exportData();

    case 'importData':
      return await importData(msg.data);

    case 'clearAutoSaves': {
      const sessions = await getStorage(STORAGE_KEYS.SESSIONS, []);
      const manual = sessions.filter(s => !s.isAutoSave);
      await setStorage(STORAGE_KEYS.SESSIONS, manual);
      await updateBadge();
      return { success: true };
    }

    case 'clearAllSessions':
      await setStorage(STORAGE_KEYS.SESSIONS, []);
      await updateBadge();
      return { success: true };

    case 'capturePreview':
      return await captureCurrentSession();

    default:
      return { success: false, error: `Unknown action: ${msg.action}` };
  }
}
