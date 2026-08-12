/**
 * SessionVault — Engagement Tracker
 * Lightweight usage-analytics module (100% local, no external calls).
 * Tracks feature adoption, session patterns, and retention signals.
 */

const EngagementTracker = {
  STORAGE_KEY: 'sessionvault_engagement',

  async getData() {
    const result = await chrome.storage.local.get(this.STORAGE_KEY);
    return result[this.STORAGE_KEY] || {
      installDate: null,
      totalOpens: 0,
      totalSessionsSaved: 0,
      totalSessionsRestored: 0,
      totalExports: 0,
      totalImports: 0,
      sessionsPerDay: {},
      featureUsage: {
        save_session: 0,
        restore_session: 0,
        view_detail: 0,
        delete_session: 0,
        duplicate_session: 0,
        overwrite_session: 0,
        merge_sessions: 0,
        export_data: 0,
        import_data: 0,
        add_tag: 0,
        add_note: 0,
        create_workspace: 0,
        view_settings: 0,
        search: 0,
        pin_session: 0,
        keyboard_save: 0
      },
      streaks: {
        current: 0,
        longest: 0,
        lastActiveDate: null
      },
      milestones: {
        first_save: false,
        tenth_save: false,
        fiftieth_save: false,
        hundredth_save: false,
        first_restore: false,
        first_export: false,
        first_import: false,
        first_tag: false,
        first_workspace: false,
        used_all_features: false,
        week_streak: false,
        power_user: false,
        organization_pro: false
      }
    };
  },

  async save(data) {
    await chrome.storage.local.set({ [this.STORAGE_KEY]: data });
  },

  async trackOpen() {
    const data = await this.getData();
    data.totalOpens++;

    const today = new Date().toISOString().split('T')[0];
    data.sessionsPerDay[today] = (data.sessionsPerDay[today] || 0) + 1;

    // Streak tracking
    if (data.streaks.lastActiveDate !== today) {
      const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
      if (data.streaks.lastActiveDate === yesterday) {
        data.streaks.current++;
      } else if (data.streaks.lastActiveDate) {
        data.streaks.current = 1;
      } else {
        data.streaks.current = 1;
      }
      data.streaks.longest = Math.max(data.streaks.longest, data.streaks.current);
      data.streaks.lastActiveDate = today;
      if (data.streaks.current >= 7) data.milestones.week_streak = true;
    }

    await this.save(data);
    return data;
  },

  async trackFeature(feature) {
    const data = await this.getData();
    if (data.featureUsage[feature] !== undefined) {
      data.featureUsage[feature]++;
    }

    // Milestone checks
    if (feature === 'save_session') {
      data.totalSessionsSaved++;
      if (data.totalSessionsSaved >= 1) data.milestones.first_save = true;
      if (data.totalSessionsSaved >= 10) data.milestones.tenth_save = true;
      if (data.totalSessionsSaved >= 50) data.milestones.fiftieth_save = true;
      if (data.totalSessionsSaved >= 100) data.milestones.hundredth_save = true;
    }
    if (feature === 'restore_session') {
      data.totalSessionsRestored++;
      data.milestones.first_restore = true;
    }
    if (feature === 'export_data') {
      data.totalExports++;
      data.milestones.first_export = true;
    }
    if (feature === 'import_data') {
      data.totalImports++;
      data.milestones.first_import = true;
    }
    if (feature === 'add_tag') data.milestones.first_tag = true;
    if (feature === 'create_workspace') data.milestones.first_workspace = true;

    // Power user: used 8+ distinct features
    const featuresUsed = Object.values(data.featureUsage).filter(v => v > 0).length;
    if (featuresUsed >= 8) data.milestones.power_user = true;

    // Organization pro: used tags + workspaces + notes
    if (data.featureUsage.add_tag > 0 && data.featureUsage.create_workspace > 0 && data.featureUsage.add_note > 0) {
      data.milestones.organization_pro = true;
    }

    await this.save(data);
  },

  async setInstallDate() {
    const data = await this.getData();
    if (!data.installDate) {
      data.installDate = new Date().toISOString();
      await this.save(data);
    }
  },

  async getRetentionSummary() {
    const data = await this.getData();
    const installDate = data.installDate ? new Date(data.installDate) : new Date();
    const daysSinceInstall = Math.floor((Date.now() - installDate.getTime()) / 86400000);
    const activeDays = Object.keys(data.sessionsPerDay).length;

    return {
      daysSinceInstall,
      activeDays,
      retentionRate: daysSinceInstall > 0 ? Math.round((activeDays / daysSinceInstall) * 100) : 100,
      currentStreak: data.streaks.current,
      longestStreak: data.streaks.longest,
      avgSessionsPerDay: activeDays > 0 ? Math.round(data.totalOpens / activeDays * 10) / 10 : 0,
      milestones: data.milestones
    };
  }
};

if (typeof window !== 'undefined') {
  window.EngagementTracker = EngagementTracker;
}
