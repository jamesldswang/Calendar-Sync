import React, { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  CalendarDays,
  FileSpreadsheet,
  FolderKanban,
  Settings,
  RefreshCw,
  LogOut,
  AlertCircle,
  CheckCircle2,
  Menu,
  X,
} from 'lucide-react';
import {
  EventDraft,
  GoogleCalendarEvent,
  ParsedActivity,
  SourceTabInfo,
  SyncConfig,
  SyncedLedgerRow,
  SyncHistoryEntry,
  SyncPreviewPlan,
} from './types/calendar';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/auth';
import { DEFAULT_SYNC_CONFIG } from './utils/urlParsers';
import {
  deleteManualCalendarEvent,
  fetchCalendarEvents,
  saveManualCalendarEvent,
} from './services/googleCalendar';
import {
  readAllSourceTabs,
  readTargetLedger,
  WorkspaceApiError,
} from './services/googleSheets';
import { executeSyncPlan, prepareSyncPlan } from './services/syncEngine';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { CalendarBoard } from './components/CalendarBoard';
import { LedgerDiffView } from './components/LedgerDiffView';
import { SourceTabsView } from './components/SourceTabsView';
import { SettingsView } from './components/SettingsView';
import { SyncConfirmModal } from './components/SyncConfirmModal';
import { EventModal } from './components/EventModal';

type NavTab = 'calendar' | 'ledger' | 'source' | 'settings';

const CONFIG_STORAGE_KEY = 'sanxia_calendar_sync_config_v1';
const HISTORY_STORAGE_KEY = 'sanxia_calendar_sync_history_v1';

const loadStoredConfig = (): SyncConfig => {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_SYNC_CONFIG;
    return { ...DEFAULT_SYNC_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SYNC_CONFIG;
  }
};

const loadStoredHistory = (): SyncHistoryEntry[] => {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
};

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  breadcrumb: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'calendar',
    label: '月曆總覽',
    breadcrumb: '三峽支會 / 月曆總覽',
    icon: CalendarDays,
  },
  {
    id: 'ledger',
    label: '試算表異動',
    breadcrumb: '三峽支會 / 試算表異動總表',
    icon: FileSpreadsheet,
  },
  {
    id: 'source',
    label: '台北活動來源',
    breadcrumb: '三峽支會 / 台北活動一覽工作表',
    icon: FolderKanban,
  },
  {
    id: 'settings',
    label: '連線與設定',
    breadcrumb: '三峽支會 / 連線與設定',
    icon: Settings,
  },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [activeNav, setActiveNav] = useState<NavTab>('calendar');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [config, setConfig] = useState<SyncConfig>(loadStoredConfig);
  const [history, setHistory] = useState<SyncHistoryEntry[]>(loadStoredHistory);

  // Live workspace data
  const [calendarEvents, setCalendarEvents] = useState<GoogleCalendarEvent[]>(
    []
  );
  const [calendarSummary, setCalendarSummary] = useState('三峽支會行事曆');
  const [ledgerRows, setLedgerRows] = useState<SyncedLedgerRow[]>([]);
  const [targetTitle, setTargetTitle] = useState('三峽支會 Calendar');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(
    history[0]?.timestamp || null
  );

  const [sourceTitle, setSourceTitle] = useState('台北活動一覽');
  const [sourceTabs, setSourceTabs] = useState<SourceTabInfo[]>([]);
  const [sourceActivities, setSourceActivities] = useState<ParsedActivity[]>(
    []
  );

  // Loading & feedback states
  const [isLoadingCalendar, setIsLoadingCalendar] = useState(false);
  const [isLoadingLedger, setIsLoadingLedger] = useState(false);
  const [isLoadingSource, setIsLoadingSource] = useState(false);
  const [isPreparingSync, setIsPreparingSync] = useState(false);
  const [isExecutingSync, setIsExecutingSync] = useState(false);
  const [executionStage, setExecutionStage] = useState('');

  const [pendingPlan, setPendingPlan] = useState<SyncPreviewPlan | null>(null);
  const [errorBanner, setErrorBanner] = useState<{
    message: string;
    isNotFound?: boolean;
  } | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // Single event modal state
  const [eventModalMode, setEventModalMode] = useState<
    'create' | 'edit' | 'delete' | null
  >(null);
  const [editingEvent, setEditingEvent] = useState<GoogleCalendarEvent | null>(
    null
  );
  const [draftDefaultDate, setDraftDefaultDate] = useState<string | undefined>(
    undefined
  );
  const [isSavingEvent, setIsSavingEvent] = useState(false);

  const handleApiError = useCallback((err: unknown) => {
    if (err instanceof WorkspaceApiError) {
      if (err.isAuthError) {
        clearAccessToken();
        setNeedsAuth(true);
      }
      setErrorBanner({ message: err.message, isNotFound: err.isNotFound });
    } else if (err instanceof Error) {
      setErrorBanner({ message: err.message });
    } else {
      setErrorBanner({ message: '發生未知錯誤，請稍後再試。' });
    }
  }, []);

  const loadLiveCalendar = useCallback(
    async (token: string, calId: string) => {
      setIsLoadingCalendar(true);
      try {
        const res = await fetchCalendarEvents(token, calId);
        setCalendarEvents(res.events);
        setCalendarSummary(res.calendarSummary);
      } catch (err) {
        handleApiError(err);
      } finally {
        setIsLoadingCalendar(false);
      }
    },
    [handleApiError]
  );

  const loadTargetSheetSnapshot = useCallback(
    async (token: string, cfg: SyncConfig) => {
      setIsLoadingLedger(true);
      try {
        const res = await readTargetLedger(
          token,
          cfg.targetSpreadsheetId,
          cfg.targetGid
        );
        setTargetTitle(res.spreadsheetTitle);
        setLedgerRows(res.existingRows);
        if (res.lastSyncedAt) {
          setLastSyncedAt(res.lastSyncedAt);
        }
      } catch (err) {
        // Non-blocking on initial load if target ID needs adjustment
        if (err instanceof WorkspaceApiError && err.isAuthError) {
          handleApiError(err);
        }
      } finally {
        setIsLoadingLedger(false);
      }
    },
    [handleApiError]
  );

  const loadSourceSnapshot = useCallback(
    async (token: string, cfg: SyncConfig) => {
      setIsLoadingSource(true);
      setErrorBanner(null);
      try {
        const res = await readAllSourceTabs(
          token,
          cfg.sourceSpreadsheetId,
          cfg.syncAllTabs ? undefined : cfg.selectedTabNames
        );
        setSourceTitle(res.title);
        setSourceTabs(res.tabs);
        setSourceActivities(res.activities);
      } catch (err) {
        handleApiError(err);
      } finally {
        setIsLoadingSource(false);
      }
    },
    [handleApiError]
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setNeedsAuth(false);
        setAuthReady(true);
        loadLiveCalendar(token, config.calendarId);
        loadTargetSheetSnapshot(token, config);
      },
      (maybeUser) => {
        setUser(maybeUser);
        setNeedsAuth(true);
        setAuthReady(true);
      }
    );
    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setErrorBanner(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setNeedsAuth(false);
      await Promise.all([
        loadLiveCalendar(result.accessToken, config.calendarId),
        loadTargetSheetSnapshot(result.accessToken, config),
      ]);
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        setErrorBanner({
          message: err?.message || 'Google 登入失敗，請稍後再試。',
        });
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setNeedsAuth(true);
    setCalendarEvents([]);
    setLedgerRows([]);
    setSourceTabs([]);
    setSourceActivities([]);
  };

  const handleSaveConfig = (next: SyncConfig) => {
    setConfig(next);
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(next));
    setErrorBanner(null);

    const token = getAccessToken();
    if (token) {
      loadLiveCalendar(token, next.calendarId);
      loadTargetSheetSnapshot(token, next);
    }
  };

  // Step 1 of Sync: Read-only diff calculation -> opens mandatory Confirmation Modal
  const handleStartSync = async () => {
    const token = getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }

    setIsPreparingSync(true);
    setErrorBanner(null);
    setSuccessNotice(null);

    try {
      const plan = await prepareSyncPlan(token, config);
      setSourceTitle(plan.sourceTitle);
      setSourceTabs(plan.sourceTabs);
      setSourceActivities(plan.sourceActivities);
      setTargetTitle(plan.targetTitle);
      setPendingPlan(plan);
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsPreparingSync(false);
    }
  };

  // Step 2 of Sync: Executed ONLY after explicit user confirmation
  const handleConfirmSync = async () => {
    if (!pendingPlan) return;
    const token = getAccessToken();
    if (!token) {
      setPendingPlan(null);
      setNeedsAuth(true);
      return;
    }

    setIsExecutingSync(true);
    setExecutionStage('準備寫入「三峽支會 Calendar」試算表...');
    setErrorBanner(null);

    try {
      const result = await executeSyncPlan(
        token,
        config,
        pendingPlan,
        (stage) => setExecutionStage(stage)
      );

      // Update live web UI immediately with latest Google Calendar schedule & formatted ledger
      const updatedLedger = pendingPlan.ledgerRows.map((row) =>
        row.status === 'unchanged' ? row : { ...row, syncedAt: result.syncedAt }
      );
      setLedgerRows(updatedLedger);
      setCalendarEvents(result.latestCalendarEvents);
      setCalendarSummary(result.calendarSummary);
      setLastSyncedAt(result.syncedAt);

      const newEntry: SyncHistoryEntry = {
        id: `${Date.now()}`,
        timestamp: result.syncedAt,
        added: pendingPlan.counts.added,
        updated: pendingPlan.counts.updated,
        removed: pendingPlan.counts.removed,
        unchanged: pendingPlan.counts.unchanged,
        calendarCreated: result.calendarCreated,
        calendarUpdated: result.calendarUpdated,
        calendarDeleted: result.calendarDeleted,
        tabsProcessed: pendingPlan.sourceTabs.length,
      };
      const nextHistory = [newEntry, ...history].slice(0, 20);
      setHistory(nextHistory);
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(nextHistory));

      setPendingPlan(null);

      if (result.calendarErrors.length > 0) {
        setErrorBanner({
          message: `試算表已同步完成，但有 ${result.calendarErrors.length} 筆日曆行程寫入失敗：${result.calendarErrors[0]}`,
        });
      } else {
        setSuccessNotice(
          `同步完成（${result.syncedAt}）：試算表新增 ${pendingPlan.counts.added} 筆、更新 ${pendingPlan.counts.updated} 筆、移除 ${pendingPlan.counts.removed} 筆；Google 日曆已即時更新至最新排程。`
        );
      }
    } catch (err) {
      setPendingPlan(null);
      handleApiError(err);
    } finally {
      setIsExecutingSync(false);
      setExecutionStage('');
    }
  };

  const handleRefreshCalendarOnly = async () => {
    const token = getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setErrorBanner(null);
    await loadLiveCalendar(token, config.calendarId);
    setSuccessNotice('已即時重新載入「三峽支會行事曆」Google 日曆最新排程。');
  };

  const handleConfirmSaveEvent = async (draft: EventDraft) => {
    const token = getAccessToken();
    if (!token) {
      setEventModalMode(null);
      setNeedsAuth(true);
      return;
    }
    setIsSavingEvent(true);
    setErrorBanner(null);
    try {
      await saveManualCalendarEvent(token, config.calendarId, draft);
      await loadLiveCalendar(token, config.calendarId);
      setEventModalMode(null);
      setEditingEvent(null);
      setSuccessNotice(
        draft.id
          ? `已更新日曆行程「${draft.summary}」。`
          : `已新增日曆行程「${draft.summary}」。`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsSavingEvent(false);
    }
  };

  const handleConfirmDeleteEvent = async (ev: GoogleCalendarEvent) => {
    const token = getAccessToken();
    if (!token) {
      setEventModalMode(null);
      setNeedsAuth(true);
      return;
    }
    setIsSavingEvent(true);
    setErrorBanner(null);
    try {
      await deleteManualCalendarEvent(token, config.calendarId, ev.id);
      await loadLiveCalendar(token, config.calendarId);
      setEventModalMode(null);
      setEditingEvent(null);
      setSuccessNotice(`已從 Google 日曆刪除「${ev.summary}」。`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsSavingEvent(false);
    }
  };

  const handleSwitchNav = (tab: NavTab) => {
    setActiveNav(tab);
    setMobileMenuOpen(false);
    const token = getAccessToken();
    if (!token) return;
    if (tab === 'source' && sourceTabs.length === 0 && !isLoadingSource) {
      loadSourceSnapshot(token, config);
    }
    if (tab === 'ledger' && ledgerRows.length === 0 && !isLoadingLedger) {
      loadTargetSheetSnapshot(token, config);
    }
  };

  const currentNavMeta =
    NAV_ITEMS.find((item) => item.id === activeNav) || NAV_ITEMS[0];

  return (
    <div className="relative isolate min-h-screen text-slate-900 flex">
      {/* Postmodern Deconstructivist Christ Background Artwork */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-gradient-to-br from-slate-100 via-stone-50 to-blue-50/40"
      >
        <img
          src="/src/assets/images/postmodern_christ_bg_1796608844726.jpg"
          alt="後現代主義解構畫風基督主題背景"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-center opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-white/45 via-white/30 to-slate-100/55" />
      </div>

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200/80 bg-white/82 backdrop-blur-md">
        <div className="flex h-16 items-center border-b border-slate-200 px-6">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            三峽支會行事曆
          </span>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSwitchNav(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-blue-700' : 'text-slate-400'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Account Footer */}
        <div className="border-t border-slate-200 p-4">
          {!needsAuth && user ? (
            <div className="space-y-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">
                  {user.displayName || 'Google 使用者'}
                </p>
                <p className="truncate text-xs text-slate-500">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                登出帳號
              </button>
            </div>
          ) : (
            <p className="text-xs text-slate-500 leading-relaxed">
              請登入 Google 帳號以連結「台北活動一覽」與「三峽支會行事曆」。
            </p>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-50 flex w-64 flex-col bg-white border-r border-slate-200">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-5">
              <span className="text-base font-bold text-slate-900">
                三峽支會行事曆
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="關閉選單"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSwitchNav(item.id)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      active
                        ? 'bg-blue-50 text-blue-800'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            {!needsAuth && user && (
              <div className="border-t border-slate-200 p-4">
                <p className="truncate text-xs text-slate-500 mb-2">
                  {user.email}
                </p>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  登出帳號
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/82 backdrop-blur-md px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="開啟導覽選單"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">
                {currentNavMeta.breadcrumb}
              </p>
              {lastSyncedAt && (
                <p className="hidden sm:block font-mono text-[11px] text-slate-500 tabular-nums">
                  最後同步時間：{lastSyncedAt}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {!needsAuth && (
              <>
                <button
                  type="button"
                  onClick={handleRefreshCalendarOnly}
                  disabled={isLoadingCalendar || isPreparingSync}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isLoadingCalendar ? 'animate-spin' : ''}`}
                  />
                  重整日曆排程
                </button>
                <button
                  type="button"
                  onClick={handleStartSync}
                  disabled={isPreparingSync || isExecutingSync}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isPreparingSync ? 'animate-spin' : ''}`}
                  />
                  {isPreparingSync ? '比對資料中...' : '同步行事曆'}
                </button>
              </>
            )}
          </div>
        </header>

        {/* Viewport Body */}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-[1440px] w-full mx-auto">
          {/* Feedback Banners */}
          {errorBanner && (
            <div className="mb-6 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{errorBanner.message}</span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {errorBanner.isNotFound && (
                  <button
                    type="button"
                    onClick={() => setActiveNav('settings')}
                    className="text-xs font-semibold text-red-700 underline hover:text-red-900 whitespace-nowrap"
                  >
                    前往連線設定修正網址
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setErrorBanner(null)}
                  className="text-xs text-red-600 hover:text-red-900 whitespace-nowrap"
                >
                  關閉
                </button>
              </div>
            </div>
          )}

          {successNotice && (
            <div className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-sm text-emerald-900">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{successNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setSuccessNotice(null)}
                className="text-xs text-emerald-700 hover:text-emerald-900 whitespace-nowrap"
              >
                關閉
              </button>
            </div>
          )}

          {/* Auth Gate vs Workspace Views */}
          {!authReady ? (
            <div className="rounded-xl border border-slate-200/80 bg-white/88 backdrop-blur-md p-12 text-center text-sm text-slate-500">
              正在檢查登入狀態...
            </div>
          ) : needsAuth && activeNav !== 'settings' ? (
            <div className="mx-auto max-w-2xl overflow-hidden rounded-xl border border-slate-200/90 bg-white/88 backdrop-blur-md shadow-sm">
              <div className="relative h-48 w-full overflow-hidden border-b border-slate-200/80 bg-gradient-to-br from-slate-100 via-stone-50 to-blue-50/40 sm:h-56">
                <img
                  src="/src/assets/images/postmodern_christ_bg_1796608844726.jpg"
                  alt="後現代主義解構畫風基督主題藝術畫作"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-900/45 via-transparent to-transparent" />
                <div className="absolute bottom-4 left-6 right-6 text-white">
                  <p className="text-xs font-medium text-white/90">
                    三峽支會 · Google Sheets 與 Google 日曆整合
                  </p>
                </div>
              </div>
              <div className="p-8 sm:p-10">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                  三峽支會行事曆同步與排程管理
                </h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                登入 Google 帳號後，即可一鍵讀取「台北活動一覽」試算表中的所有工作表，自動比對異動並將刪除線、粉紅色底線、粉紅底色紅字更新標記與同步時間寫入「三峽支會
                Calendar」試算表，同時同步「三峽支會行事曆」Google 日曆並即時呈現最新排程。
              </p>

              <div className="mt-6 grid grid-cols-1 gap-4 border-y border-slate-100 py-5 text-xs text-slate-600 sm:grid-cols-3">
                <div>
                  <p className="font-semibold text-slate-900">來源試算表</p>
                  <p className="mt-1 font-mono text-slate-500 truncate">
                    {config.sourceSpreadsheetId}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-slate-900">目標試算表</p>
                  <p className="mt-1 font-mono text-slate-500 truncate">
                    {config.targetSpreadsheetId}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-slate-900">目標日曆</p>
                  <p className="mt-1 font-mono text-slate-500 truncate">
                    {config.calendarId}
                  </p>
                </div>
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-4">
                <GoogleSignInButton
                  onClick={handleLogin}
                  disabled={isLoggingIn}
                  label={
                    isLoggingIn ? '正在開啟 Google 登入...' : '使用 Google 帳號登入'
                  }
                />
                <button
                  type="button"
                  onClick={() => setActiveNav('settings')}
                  className="text-sm font-medium text-slate-600 hover:text-slate-900 hover:underline whitespace-nowrap"
                >
                  先檢查或修改試算表連結
                </button>
              </div>
              </div>
            </div>
          ) : (
            <>
              {activeNav === 'calendar' && (
                <CalendarBoard
                  events={calendarEvents}
                  ledgerRows={ledgerRows}
                  calendarSummary={calendarSummary}
                  isLoading={isLoadingCalendar}
                  onAddEvent={(defaultDate) => {
                    setDraftDefaultDate(defaultDate);
                    setEditingEvent(null);
                    setEventModalMode('create');
                  }}
                  onEditEvent={(ev) => {
                    setEditingEvent(ev);
                    setEventModalMode('edit');
                  }}
                  onDeleteEvent={(ev) => {
                    setEditingEvent(ev);
                    setEventModalMode('delete');
                  }}
                />
              )}

              {activeNav === 'ledger' && (
                <LedgerDiffView
                  rows={ledgerRows}
                  targetSpreadsheetId={config.targetSpreadsheetId}
                  targetGid={config.targetGid}
                  targetTitle={targetTitle}
                  lastSyncedAt={lastSyncedAt}
                  isLoading={isLoadingLedger}
                  onTriggerSync={handleStartSync}
                />
              )}

              {activeNav === 'source' && (
                <SourceTabsView
                  sourceTitle={sourceTitle}
                  tabs={sourceTabs}
                  activities={sourceActivities}
                  config={config}
                  isLoading={isLoadingSource}
                  onRefreshSource={() => {
                    const token = getAccessToken();
                    if (token) loadSourceSnapshot(token, config);
                    else setNeedsAuth(true);
                  }}
                  onUpdateConfig={handleSaveConfig}
                />
              )}

              {activeNav === 'settings' && (
                <SettingsView
                  config={config}
                  history={history}
                  onSaveConfig={handleSaveConfig}
                  onClearHistory={() => {
                    setHistory([]);
                    localStorage.removeItem(HISTORY_STORAGE_KEY);
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mandatory Sync Confirmation Modal */}
      <SyncConfirmModal
        plan={pendingPlan}
        syncToCalendar={config.syncToCalendar}
        isExecuting={isExecutingSync}
        executionStage={executionStage}
        onConfirm={handleConfirmSync}
        onCancel={() => setPendingPlan(null)}
      />

      {/* Individual Calendar Event Modal (with Confirmation) */}
      <EventModal
        mode={eventModalMode}
        initialEvent={editingEvent}
        defaultDate={draftDefaultDate}
        isSubmitting={isSavingEvent}
        onConfirmSave={handleConfirmSaveEvent}
        onConfirmDelete={handleConfirmDeleteEvent}
        onClose={() => {
          setEventModalMode(null);
          setEditingEvent(null);
        }}
      />
    </div>
  );
}
