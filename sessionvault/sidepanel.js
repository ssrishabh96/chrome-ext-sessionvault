/**
 * SessionVault — Side Panel Controller
 * Handles UI rendering, user interactions, state management,
 * and communication with the background service worker.
 */

'use strict';

// ─── State ──────────────────────────────────────────────────────────
const State = {
  sessions: [],
  workspaces: [],
  settings: {},
  activeWorkspace: 'all',
  activeView: 'sessions',
  activeSessionId: null,
  showAutoSaves: false,
  searchQuery: '',
  sortBy: 'newest',
  restoreSessionId: null
};

// ─── DOM References ─────────────────────────────────────────────────
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const DOM = {
  // Views
  viewSessions: $('#view-sessions'),
  viewDetail: $('#view-detail'),
  viewSettings: $('#view-settings'),
  mainContent: $('#main-content'),

  // Header
  btnSave: $('#btn-save'),
  btnSettings: $('#btn-settings'),
  searchInput: $('#search-input'),
  btnClearSearch: $('#btn-clear-search'),
  workspaceTabs: $('#workspace-tabs'),

  // Sessions list
  sessionsList: $('#sessions-list'),
  sessionCount: $('#session-count'),
  emptyState: $('#empty-state'),
  toggleAutoSaves: $('#toggle-autosaves'),
  sortSelect: $('#sort-select'),

  // Detail view
  btnBack: $('#btn-back'),
  detailName: $('#detail-name'),
  detailDate: $('#detail-date'),
  detailCount: $('#detail-count'),
  btnRestoreDetail: $('#btn-restore-detail'),
  btnOverwriteDetail: $('#btn-overwrite-detail'),
  btnDuplicateDetail: $('#btn-duplicate-detail'),
  btnDeleteDetail: $('#btn-delete-detail'),
  detailTags: $('#detail-tags'),
  tagInput: $('#tag-input'),
  detailNotes: $('#detail-notes'),
  detailTabsList: $('#detail-tabs-list'),
  detailTabCount: $('#detail-tab-count'),
  detailDomains: $('#detail-domains'),

  // Settings
  btnSettingsBack: $('#btn-settings-back'),
  settingAutoSave: $('#setting-autosave'),
  settingAutoSaveInterval: $('#setting-autosave-interval'),
  settingAutoSaveMax: $('#setting-autosave-max'),
  btnClearAutoSaves: $('#btn-clear-autosaves'),
  settingRestoreMode: $('#setting-restore-mode'),
  settingTabGroups: $('#setting-tab-groups'),
  settingPinned: $('#setting-pinned'),
  settingExcludeInternal: $('#setting-exclude-internal'),
  settingBadge: $('#setting-badge'),
  settingTheme: $('#setting-theme'),
  btnExport: $('#btn-export'),
  btnImport: $('#btn-import'),
  importFile: $('#import-file'),
  statsGrid: $('#stats-grid'),
  workspaceManager: $('#workspace-manager'),
  newWorkspaceName: $('#new-workspace-name'),
  btnAddWorkspace: $('#btn-add-workspace'),
  btnClearAll: $('#btn-clear-all'),

  // Dialogs
  saveDialog: $('#save-dialog'),
  saveName: $('#save-name'),
  saveWorkspace: $('#save-workspace'),
  savePreview: $('#save-preview'),
  btnSaveCancel: $('#btn-save-cancel'),
  btnSaveConfirm: $('#btn-save-confirm'),
  restoreDialog: $('#restore-dialog'),
  btnRestoreCancel: $('#btn-restore-cancel'),

  // Toast
  toastContainer: $('#toast-container')
};

// ─── Message Helper ─────────────────────────────────────────────────
function sendMessage(msg) {
  return chrome.runtime.sendMessage(msg);
}

// ─── Toast Notifications ────────────────────────────────────────────
function showToast(message, type = 'success', duration = 3000) {
  const toast = document.createElement('div');
  toast.className = `sv-toast sv-toast--${type}`;
  toast.textContent = message;
  toast.setAttribute('role', 'status');
  DOM.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    toast.style.transition = 'all 200ms ease';
    setTimeout(() => toast.remove(), 200);
  }, duration);
}

// ─── Formatting Helpers ─────────────────────────────────────────────
function formatDate(timestamp) {
  const date = new Date(timestamp);
  const now = new Date();
  const diff = now - date;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;

  return date.toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
  });
}

function formatFullDate(timestamp) {
  return new Date(timestamp).toLocaleString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric',
    year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

function truncateUrl(url, maxLen = 40) {
  try {
    const u = new URL(url);
    const path = u.pathname + u.search;
    const full = u.hostname + (path.length > 1 ? path : '');
    return full.length > maxLen ? full.slice(0, maxLen) + '…' : full;
  } catch {
    return url?.slice(0, maxLen) || '';
  }
}

function getFaviconUrl(url) {
  try {
    const hostname = new URL(url).hostname;
    return `chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(url)}&size=16`;
  } catch {
    return '';
  }
}

// ─── Workspace Rendering ────────────────────────────────────────────
function renderWorkspaceTabs() {
  const sessionCounts = {};
  let totalCount = 0;
  for (const s of State.sessions) {
    if (s.isAutoSave && !State.showAutoSaves) continue;
    sessionCounts[s.workspaceId] = (sessionCounts[s.workspaceId] || 0) + 1;
    totalCount++;
  }

  let html = `
    <button class="sv-workspace-tab ${State.activeWorkspace === 'all' ? 'sv-workspace-tab--active' : ''}"
            data-workspace="all" role="tab" aria-selected="${State.activeWorkspace === 'all'}">
      All
      <span class="sv-workspace-tab__count">${totalCount}</span>
    </button>
  `;

  for (const ws of State.workspaces) {
    const count = sessionCounts[ws.id] || 0;
    html += `
      <button class="sv-workspace-tab ${State.activeWorkspace === ws.id ? 'sv-workspace-tab--active' : ''}"
              data-workspace="${ws.id}" role="tab" aria-selected="${State.activeWorkspace === ws.id}">
        ${ws.icon} ${ws.name}
        <span class="sv-workspace-tab__count">${count}</span>
      </button>
    `;
  }

  DOM.workspaceTabs.innerHTML = html;

  // Bind workspace tab clicks
  DOM.workspaceTabs.querySelectorAll('.sv-workspace-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      State.activeWorkspace = tab.dataset.workspace;
      renderWorkspaceTabs();
      renderSessions();
    });
  });
}

// ─── Session List Rendering ─────────────────────────────────────────
function getFilteredSessions() {
  let sessions = [...State.sessions];

  // Filter auto-saves
  if (!State.showAutoSaves) {
    sessions = sessions.filter(s => !s.isAutoSave);
  }

  // Filter by workspace
  if (State.activeWorkspace !== 'all') {
    sessions = sessions.filter(s => s.workspaceId === State.activeWorkspace);
  }

  // Filter by search
  if (State.searchQuery) {
    const q = State.searchQuery.toLowerCase();
    sessions = sessions.filter(s => {
      if (s.name.toLowerCase().includes(q)) return true;
      if (s.tags?.some(t => t.toLowerCase().includes(q))) return true;
      if (s.domains?.some(d => d.toLowerCase().includes(q))) return true;
      return s.windows?.some(w =>
        w.tabs?.some(t =>
          t.title?.toLowerCase().includes(q) ||
          t.url?.toLowerCase().includes(q)
        )
      );
    });
  }

  // Sort
  switch (State.sortBy) {
    case 'oldest':
      sessions.sort((a, b) => a.createdAt - b.createdAt);
      break;
    case 'name':
      sessions.sort((a, b) => a.name.localeCompare(b.name));
      break;
    case 'tabs':
      sessions.sort((a, b) => b.tabCount - a.tabCount);
      break;
    case 'accessed':
      sessions.sort((a, b) => (b.accessedAt || 0) - (a.accessedAt || 0));
      break;
    default: // newest
      sessions.sort((a, b) => b.createdAt - a.createdAt);
  }

  return sessions;
}

function renderSessions() {
  const sessions = getFilteredSessions();
  DOM.sessionCount.textContent = `${sessions.length} session${sessions.length !== 1 ? 's' : ''}`;

  if (sessions.length === 0) {
    DOM.sessionsList.innerHTML = '';
    DOM.emptyState.hidden = false;
    return;
  }

  DOM.emptyState.hidden = true;

  DOM.sessionsList.innerHTML = sessions.map(session => {
    const workspace = State.workspaces.find(w => w.id === session.workspaceId);
    const topDomains = (session.topDomains || []).slice(0, 4);

    return `
      <div class="sv-session ${session.pinned ? 'sv-session--pinned' : ''} ${session.isAutoSave ? 'sv-session--autosave' : ''}"
           data-id="${session.id}" role="listitem" tabindex="0">
        <div class="sv-session__header">
          <span class="sv-session__name">${escapeHtml(session.name)}</span>
          ${session.pinned ? '<span class="sv-session__pin" title="Pinned">📌</span>' : ''}
          ${session.isAutoSave ? '<span class="sv-session__pin" title="Auto-save">⏰</span>' : ''}
        </div>
        <div class="sv-session__meta">
          <span class="sv-session__meta-item">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/></svg>
            ${session.tabCount} tab${session.tabCount !== 1 ? 's' : ''}
          </span>
          <span class="sv-session__meta-item">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
            ${session.windowCount} window${session.windowCount !== 1 ? 's' : ''}
          </span>
          <span class="sv-session__meta-item">${formatDate(session.createdAt)}</span>
        </div>
        <div class="sv-session__domains">
          ${topDomains.map(d => `
            <span class="sv-session__domain">
              <img src="${getFaviconUrl('https://' + d.domain)}" width="12" height="12" alt="" loading="lazy" onerror="this.style.display='none'">
              ${d.domain.replace('www.', '')}
              ${d.count > 1 ? `<span>(${d.count})</span>` : ''}
            </span>
          `).join('')}
          ${session.domains && session.domains.length > 4 ? `<span class="sv-session__domain">+${session.domains.length - 4} more</span>` : ''}
        </div>
        ${session.tags && session.tags.length > 0 ? `
          <div class="sv-session__tags">
            ${session.tags.map(t => `<span class="sv-session__tag">${escapeHtml(t)}</span>`).join('')}
          </div>
        ` : ''}
        <div class="sv-session__actions">
          <button class="sv-btn sv-btn--primary sv-btn--sm" data-action="restore" data-id="${session.id}" title="Restore session">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
            Restore
          </button>
          <button class="sv-btn sv-btn--ghost sv-btn--sm" data-action="pin" data-id="${session.id}" title="${session.pinned ? 'Unpin' : 'Pin'}">
            ${session.pinned ? '📌' : '📍'}
          </button>
          <button class="sv-btn sv-btn--ghost sv-btn--sm" data-action="delete" data-id="${session.id}" title="Delete">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
      </div>
    `;
  }).join('');

  // Bind session clicks
  DOM.sessionsList.querySelectorAll('.sv-session').forEach(el => {
    el.addEventListener('click', (e) => {
      const actionBtn = e.target.closest('[data-action]');
      if (actionBtn) {
        e.stopPropagation();
        handleSessionAction(actionBtn.dataset.action, actionBtn.dataset.id);
        return;
      }
      showSessionDetail(el.dataset.id);
    });

    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        showSessionDetail(el.dataset.id);
      }
    });
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ─── Session Actions ────────────────────────────────────────────────
async function handleSessionAction(action, sessionId) {
  switch (action) {
    case 'restore':
      showRestoreDialog(sessionId);
      break;

    case 'pin': {
      const session = State.sessions.find(s => s.id === sessionId);
      if (session) {
        await sendMessage({
          action: 'updateSession', sessionId,
          updates: { pinned: !session.pinned }
        });
        await refreshData();
        showToast(session.pinned ? 'Session unpinned' : 'Session pinned');
      }
      break;
    }

    case 'delete': {
      if (State.settings.confirmDelete) {
        if (!confirm('Delete this session?')) return;
      }
      await sendMessage({ action: 'deleteSession', sessionId });
      if (State.activeSessionId === sessionId) {
        switchView('sessions');
      }
      await refreshData();
      showToast('Session deleted');
      await EngagementTracker.trackFeature('delete_session');
      break;
    }
  }
}

// ─── Session Detail ─────────────────────────────────────────────────
function showSessionDetail(sessionId) {
  const session = State.sessions.find(s => s.id === sessionId);
  if (!session) return;

  State.activeSessionId = sessionId;
  switchView('detail');

  DOM.detailName.textContent = session.name;
  DOM.detailDate.textContent = formatFullDate(session.createdAt);
  DOM.detailCount.textContent = `${session.tabCount} tabs · ${session.windowCount} window${session.windowCount !== 1 ? 's' : ''}`;

  // Render tags
  renderDetailTags(session);

  // Notes
  DOM.detailNotes.value = session.notes || '';

  // Tab count badge
  DOM.detailTabCount.textContent = session.tabCount;

  // Render tabs
  renderDetailTabs(session);

  // Render domains
  renderDetailDomains(session);

  EngagementTracker.trackFeature('view_detail');
}

function renderDetailTags(session) {
  DOM.detailTags.innerHTML = (session.tags || []).map(tag => `
    <span class="sv-tag">
      ${escapeHtml(tag)}
      <button class="sv-tag__remove" data-tag="${escapeHtml(tag)}" aria-label="Remove tag ${escapeHtml(tag)}">✕</button>
    </span>
  `).join('');

  // Bind tag remove
  DOM.detailTags.querySelectorAll('.sv-tag__remove').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const tagToRemove = btn.dataset.tag;
      const tags = (session.tags || []).filter(t => t !== tagToRemove);
      await sendMessage({ action: 'updateSession', sessionId: session.id, updates: { tags } });
      await refreshData();
      const updated = State.sessions.find(s => s.id === session.id);
      if (updated) renderDetailTags(updated);
    });
  });
}

function renderDetailTabs(session) {
  const allTabs = session.windows.flatMap((w, wIdx) =>
    w.tabs.map(t => ({ ...t, windowIndex: wIdx }))
  );

  DOM.detailTabsList.innerHTML = allTabs.map(tab => {
    const faviconUrl = getFaviconUrl(tab.url);
    const groupBadge = tab.group
      ? `<span class="sv-tab-item__badge sv-tab-item__badge--group sv-group--${tab.group.color}">${escapeHtml(tab.group.title || tab.group.color)}</span>`
      : '';

    return `
      <a class="sv-tab-item" href="${escapeHtml(tab.url)}" target="_blank" rel="noopener" title="${escapeHtml(tab.title)}">
        ${faviconUrl
          ? `<img class="sv-tab-item__favicon" src="${faviconUrl}" alt="" loading="lazy" onerror="this.outerHTML='<span class=\\'sv-tab-item__favicon--placeholder\\'>🌐</span>'">`
          : '<span class="sv-tab-item__favicon--placeholder">🌐</span>'
        }
        <div class="sv-tab-item__info">
          <div class="sv-tab-item__title">${escapeHtml(tab.title)}</div>
          <div class="sv-tab-item__url">${truncateUrl(tab.url, 50)}</div>
        </div>
        <div class="sv-tab-item__badges">
          ${tab.pinned ? '<span class="sv-tab-item__badge sv-tab-item__badge--pinned">PIN</span>' : ''}
          ${tab.active ? '<span class="sv-tab-item__badge sv-tab-item__badge--active">●</span>' : ''}
          ${groupBadge}
        </div>
      </a>
    `;
  }).join('');
}

function renderDetailDomains(session) {
  const topDomains = session.topDomains || [];
  const maxCount = topDomains.length > 0 ? topDomains[0].count : 1;

  DOM.detailDomains.innerHTML = topDomains.map(d => `
    <div class="sv-domain-item">
      <div>
        <span class="sv-domain-item__name">${d.domain}</span>
        <div class="sv-domain-item__bar" style="width: ${(d.count / maxCount) * 100}%"></div>
      </div>
      <span class="sv-domain-item__count">${d.count} tab${d.count !== 1 ? 's' : ''}</span>
    </div>
  `).join('');
}

// ─── Save Dialog ────────────────────────────────────────────────────
async function showSaveDialog() {
  // Populate workspace dropdown
  DOM.saveWorkspace.innerHTML = State.workspaces.map(ws =>
    `<option value="${ws.id}" ${ws.id === State.settings.defaultWorkspace ? 'selected' : ''}>${ws.icon} ${ws.name}</option>`
  ).join('');

  // Generate default name
  const now = new Date();
  DOM.saveName.value = `Session ${now.toLocaleDateString()} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;

  // Show tab preview
  try {
    const preview = await sendMessage({ action: 'capturePreview' });
    const totalTabs = preview.reduce((sum, w) => sum + w.tabs.length, 0);
    DOM.savePreview.innerHTML = `
      <div style="margin-bottom: 4px; font-weight: 600; color: var(--sv-text);">
        Preview: ${totalTabs} tabs in ${preview.length} window${preview.length !== 1 ? 's' : ''}
      </div>
      ${preview.flatMap(w => w.tabs.slice(0, 8)).map(t =>
        `<div style="padding: 2px 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
          ${escapeHtml(t.title || t.url)}
        </div>`
      ).join('')}
      ${totalTabs > 8 ? `<div style="color: var(--sv-text-tertiary); margin-top: 4px;">…and ${totalTabs - 8} more</div>` : ''}
    `;
  } catch (e) {
    DOM.savePreview.textContent = 'Could not preview tabs';
  }

  DOM.saveDialog.hidden = false;
  DOM.saveName.focus();
  DOM.saveName.select();
}

async function confirmSave() {
  const name = DOM.saveName.value.trim();
  if (!name) {
    showToast('Please enter a session name', 'error');
    return;
  }

  const workspaceId = DOM.saveWorkspace.value;
  const result = await sendMessage({ action: 'saveSession', name, workspaceId });

  if (result.success) {
    DOM.saveDialog.hidden = true;
    showToast(`Session saved! ${result.session.tabCount} tabs captured.`);
    await refreshData();
    await EngagementTracker.trackFeature('save_session');
  } else {
    showToast(result.error || 'Failed to save', 'error');
  }
}

// ─── Restore Dialog ─────────────────────────────────────────────────
function showRestoreDialog(sessionId) {
  State.restoreSessionId = sessionId;
  DOM.restoreDialog.hidden = false;
}

async function performRestore(mode) {
  const sessionId = State.restoreSessionId;
  if (!sessionId) return;

  DOM.restoreDialog.hidden = true;
  showToast('Restoring session…', 'info', 2000);

  const result = await sendMessage({ action: 'restoreSession', sessionId, mode });

  if (result.success) {
    showToast('Session restored!');
    await EngagementTracker.trackFeature('restore_session');
  } else {
    showToast(result.error || 'Failed to restore', 'error');
  }

  State.restoreSessionId = null;
}

// ─── View Switching ─────────────────────────────────────────────────
function switchView(view) {
  State.activeView = view;
  DOM.viewSessions.classList.toggle('sv-view--active', view === 'sessions');
  DOM.viewSessions.hidden = view !== 'sessions';
  DOM.viewDetail.classList.toggle('sv-view--active', view === 'detail');
  DOM.viewDetail.hidden = view !== 'detail';
  DOM.viewSettings.classList.toggle('sv-view--active', view === 'settings');
  DOM.viewSettings.hidden = view !== 'settings';

  if (view === 'sessions') {
    State.activeSessionId = null;
  }
}

// ─── Settings ───────────────────────────────────────────────────────
function renderSettings() {
  const s = State.settings;
  DOM.settingAutoSave.checked = s.autoSaveEnabled;
  DOM.settingAutoSaveInterval.value = s.autoSaveIntervalMinutes;
  DOM.settingAutoSaveMax.value = s.autoSaveMaxSnapshots;
  DOM.settingRestoreMode.value = s.restoreMode;
  DOM.settingTabGroups.checked = s.saveTabGroups;
  DOM.settingPinned.checked = s.savePinnedTabs;
  DOM.settingExcludeInternal.checked = s.excludeInternalTabs;
  DOM.settingBadge.checked = s.showBadgeCount;
  DOM.settingTheme.value = s.theme;

  // Apply theme
  applyTheme(s.theme);
}

function applyTheme(theme) {
  if (theme === 'system') {
    document.documentElement.removeAttribute('data-theme');
  } else {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

async function saveSettings() {
  const settings = {
    autoSaveEnabled: DOM.settingAutoSave.checked,
    autoSaveIntervalMinutes: parseInt(DOM.settingAutoSaveInterval.value) || 15,
    autoSaveMaxSnapshots: parseInt(DOM.settingAutoSaveMax.value) || 20,
    restoreMode: DOM.settingRestoreMode.value,
    saveTabGroups: DOM.settingTabGroups.checked,
    savePinnedTabs: DOM.settingPinned.checked,
    excludeInternalTabs: DOM.settingExcludeInternal.checked,
    showBadgeCount: DOM.settingBadge.checked,
    theme: DOM.settingTheme.value,
    confirmDelete: State.settings.confirmDelete,
    defaultWorkspace: State.settings.defaultWorkspace
  };

  await sendMessage({ action: 'updateSettings', settings });
  State.settings = settings;
  applyTheme(settings.theme);
}

async function renderStats() {
  const stats = await sendMessage({ action: 'getStats' });
  const storageKB = Math.round((stats.storageUsedBytes || 0) / 1024);

  DOM.statsGrid.innerHTML = `
    <div class="sv-stat">
      <div class="sv-stat__value">${stats.totalSessions}</div>
      <div class="sv-stat__label">Total Sessions</div>
    </div>
    <div class="sv-stat">
      <div class="sv-stat__value">${stats.totalTabs}</div>
      <div class="sv-stat__label">Total Tabs Saved</div>
    </div>
    <div class="sv-stat">
      <div class="sv-stat__value">${stats.sessionsRestored}</div>
      <div class="sv-stat__label">Sessions Restored</div>
    </div>
    <div class="sv-stat">
      <div class="sv-stat__value">${stats.uniqueDomains}</div>
      <div class="sv-stat__label">Unique Domains</div>
    </div>
    <div class="sv-stat">
      <div class="sv-stat__value">${stats.autoSessions}</div>
      <div class="sv-stat__label">Auto-Saves</div>
    </div>
    <div class="sv-stat">
      <div class="sv-stat__value">${storageKB}KB</div>
      <div class="sv-stat__label">Storage Used</div>
    </div>
  `;
}

function renderWorkspaceManager() {
  DOM.workspaceManager.innerHTML = State.workspaces.map(ws => `
    <div class="sv-workspace-item">
      <div class="sv-workspace-item__info">
        <span class="sv-workspace-item__icon">${ws.icon}</span>
        <span class="sv-workspace-item__name">${escapeHtml(ws.name)}</span>
        <span class="sv-workspace-item__dot" style="background-color: ${ws.color}"></span>
      </div>
      ${ws.id !== 'default' ? `
        <button class="sv-btn sv-btn--ghost sv-btn--sm" data-delete-workspace="${ws.id}" title="Delete workspace">✕</button>
      ` : ''}
    </div>
  `).join('');

  DOM.workspaceManager.querySelectorAll('[data-delete-workspace]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.deleteWorkspace;
      if (!confirm(`Delete workspace "${State.workspaces.find(w => w.id === id)?.name}"? Sessions will be moved to Default.`)) return;
      await sendMessage({ action: 'deleteWorkspace', id });
      await refreshData();
      renderWorkspaceManager();
      showToast('Workspace deleted');
    });
  });
}

// ─── Export / Import ────────────────────────────────────────────────
async function exportAllData() {
  const data = await sendMessage({ action: 'exportData' });
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `sessionvault-export-${new Date().toISOString().split('T')[0]}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Data exported!');
  await EngagementTracker.trackFeature('export_data');
}

async function importData(file) {
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    const result = await sendMessage({ action: 'importData', data });
    if (result.success) {
      showToast(`Imported ${result.importedCount} sessions!`);
      await refreshData();
    } else {
      showToast(result.error || 'Import failed', 'error');
    }
  } catch (e) {
    showToast('Invalid file format', 'error');
  }
  await EngagementTracker.trackFeature('import_data');
}

// ─── Data Refresh ───────────────────────────────────────────────────
async function refreshData() {
  const [sessions, workspaces, settings] = await Promise.all([
    sendMessage({ action: 'getSessions' }),
    sendMessage({ action: 'getWorkspaces' }),
    sendMessage({ action: 'getSettings' })
  ]);

  State.sessions = sessions || [];
  State.workspaces = workspaces || [];
  State.settings = settings || {};

  renderWorkspaceTabs();
  renderSessions();

  if (State.activeView === 'settings') {
    renderSettings();
    renderStats();
    renderWorkspaceManager();
  }

  if (State.activeView === 'detail' && State.activeSessionId) {
    const session = State.sessions.find(s => s.id === State.activeSessionId);
    if (session) {
      showSessionDetail(State.activeSessionId);
    } else {
      switchView('sessions');
    }
  }
}

// ─── Event Bindings ─────────────────────────────────────────────────
function bindEvents() {
  // Save button
  DOM.btnSave.addEventListener('click', () => showSaveDialog());

  // Settings button
  DOM.btnSettings.addEventListener('click', () => {
    switchView('settings');
    renderSettings();
    renderStats();
    renderWorkspaceManager();
    EngagementTracker.trackFeature('view_settings');
  });

  // Search
  let searchTimeout;
  DOM.searchInput.addEventListener('input', () => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      State.searchQuery = DOM.searchInput.value.trim();
      DOM.btnClearSearch.hidden = !State.searchQuery;
      renderSessions();
    }, 200);
  });

  DOM.btnClearSearch.addEventListener('click', () => {
    DOM.searchInput.value = '';
    State.searchQuery = '';
    DOM.btnClearSearch.hidden = true;
    renderSessions();
  });

  // Toggle auto-saves
  DOM.toggleAutoSaves.addEventListener('change', () => {
    State.showAutoSaves = DOM.toggleAutoSaves.checked;
    renderWorkspaceTabs();
    renderSessions();
  });

  // Sort
  DOM.sortSelect.addEventListener('change', () => {
    State.sortBy = DOM.sortSelect.value;
    renderSessions();
  });

  // Detail back
  DOM.btnBack.addEventListener('click', () => switchView('sessions'));

  // Detail name edit
  let nameDebounce;
  DOM.detailName.addEventListener('input', () => {
    clearTimeout(nameDebounce);
    nameDebounce = setTimeout(async () => {
      const name = DOM.detailName.textContent.trim();
      if (name && State.activeSessionId) {
        await sendMessage({ action: 'updateSession', sessionId: State.activeSessionId, updates: { name } });
        await refreshData();
      }
    }, 500);
  });

  // Detail actions
  DOM.btnRestoreDetail.addEventListener('click', () => {
    if (State.activeSessionId) showRestoreDialog(State.activeSessionId);
  });

  DOM.btnOverwriteDetail.addEventListener('click', async () => {
    if (!State.activeSessionId) return;
    if (!confirm('Overwrite this session with current tabs?')) return;
    const result = await sendMessage({ action: 'overwriteSession', sessionId: State.activeSessionId });
    if (result.success) {
      showToast('Session overwritten!');
      await refreshData();
    } else {
      showToast(result.error || 'Failed', 'error');
    }
  });

  DOM.btnDuplicateDetail.addEventListener('click', async () => {
    if (!State.activeSessionId) return;
    const result = await sendMessage({ action: 'duplicateSession', sessionId: State.activeSessionId });
    if (result.success) {
      showToast('Session duplicated!');
      await refreshData();
      showSessionDetail(result.session.id);
    }
  });

  DOM.btnDeleteDetail.addEventListener('click', async () => {
    if (!State.activeSessionId) return;
    if (State.settings.confirmDelete && !confirm('Delete this session?')) return;
    await sendMessage({ action: 'deleteSession', sessionId: State.activeSessionId });
    switchView('sessions');
    await refreshData();
    showToast('Session deleted');
  });

  // Tag input
  DOM.tagInput.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
      const tag = DOM.tagInput.value.trim();
      if (!tag || !State.activeSessionId) return;
      const session = State.sessions.find(s => s.id === State.activeSessionId);
      if (!session) return;
      const tags = [...(session.tags || []), tag];
      await sendMessage({ action: 'updateSession', sessionId: State.activeSessionId, updates: { tags } });
      DOM.tagInput.value = '';
      await refreshData();
      const updated = State.sessions.find(s => s.id === State.activeSessionId);
      if (updated) renderDetailTags(updated);
    }
  });

  // Notes save
  let notesDebounce;
  DOM.detailNotes.addEventListener('input', () => {
    clearTimeout(notesDebounce);
    notesDebounce = setTimeout(async () => {
      if (State.activeSessionId) {
        await sendMessage({
          action: 'updateSession',
          sessionId: State.activeSessionId,
          updates: { notes: DOM.detailNotes.value }
        });
      }
    }, 500);
  });

  // Settings back
  DOM.btnSettingsBack.addEventListener('click', () => switchView('sessions'));

  // Settings changes
  const settingInputs = [
    DOM.settingAutoSave, DOM.settingAutoSaveInterval, DOM.settingAutoSaveMax,
    DOM.settingRestoreMode, DOM.settingTabGroups, DOM.settingPinned,
    DOM.settingExcludeInternal, DOM.settingBadge, DOM.settingTheme
  ];
  settingInputs.forEach(input => {
    input.addEventListener('change', () => saveSettings());
  });

  // Clear auto-saves
  DOM.btnClearAutoSaves.addEventListener('click', async () => {
    if (!confirm('Delete all auto-saved sessions?')) return;
    await sendMessage({ action: 'clearAutoSaves' });
    await refreshData();
    renderStats();
    showToast('Auto-saves cleared');
  });

  // Export / Import
  DOM.btnExport.addEventListener('click', exportAllData);
  DOM.btnImport.addEventListener('click', () => DOM.importFile.click());
  DOM.importFile.addEventListener('change', (e) => {
    if (e.target.files[0]) importData(e.target.files[0]);
    e.target.value = '';
  });

  // Add workspace
  DOM.btnAddWorkspace.addEventListener('click', async () => {
    const name = DOM.newWorkspaceName.value.trim();
    if (!name) return;
    const icons = ['📁', '💼', '🔬', '🏠', '🎮', '📚', '🎨', '💡', '🛠️', '🌐'];
    const colors = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];
    const icon = icons[Math.floor(Math.random() * icons.length)];
    const color = colors[Math.floor(Math.random() * colors.length)];
    const result = await sendMessage({ action: 'createWorkspace', name, icon, color });
    if (result.success) {
      DOM.newWorkspaceName.value = '';
      await refreshData();
      renderWorkspaceManager();
      showToast(`Workspace "${name}" created!`);
    } else {
      showToast(result.error || 'Failed', 'error');
    }
  });

  DOM.newWorkspaceName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') DOM.btnAddWorkspace.click();
  });

  // Clear all
  DOM.btnClearAll.addEventListener('click', async () => {
    if (!confirm('DELETE ALL SESSIONS? This cannot be undone.')) return;
    if (!confirm('Are you absolutely sure?')) return;
    await sendMessage({ action: 'clearAllSessions' });
    await refreshData();
    renderStats();
    showToast('All sessions deleted');
  });

  // Save dialog
  DOM.btnSaveCancel.addEventListener('click', () => {
    DOM.saveDialog.hidden = true;
  });
  DOM.btnSaveConfirm.addEventListener('click', confirmSave);
  DOM.saveName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') confirmSave();
  });
  DOM.saveDialog.querySelector('.sv-dialog__overlay').addEventListener('click', () => {
    DOM.saveDialog.hidden = true;
  });

  // Restore dialog
  DOM.restoreDialog.querySelectorAll('.sv-restore-option').forEach(btn => {
    btn.addEventListener('click', () => performRestore(btn.dataset.mode));
  });
  DOM.btnRestoreCancel.addEventListener('click', () => {
    DOM.restoreDialog.hidden = true;
    State.restoreSessionId = null;
  });
  DOM.restoreDialog.querySelector('.sv-dialog__overlay').addEventListener('click', () => {
    DOM.restoreDialog.hidden = true;
    State.restoreSessionId = null;
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!DOM.saveDialog.hidden) {
        DOM.saveDialog.hidden = true;
      } else if (!DOM.restoreDialog.hidden) {
        DOM.restoreDialog.hidden = true;
        State.restoreSessionId = null;
      } else if (State.activeView === 'detail') {
        switchView('sessions');
      } else if (State.activeView === 'settings') {
        switchView('sessions');
      }
    }

    // Ctrl/Cmd + F to focus search
    if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
      e.preventDefault();
      if (State.activeView === 'sessions') {
        DOM.searchInput.focus();
      }
    }
  });
}

// ─── Initialization ─────────────────────────────────────────────────
async function init() {
  await EngagementTracker.setInstallDate();
  await EngagementTracker.trackOpen();
  await refreshData();
  renderSettings();
  bindEvents();
}

document.addEventListener('DOMContentLoaded', init);
