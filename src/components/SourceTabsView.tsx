import React, { useMemo, useState } from 'react';
import { ExternalLink, RefreshCw, CheckSquare, Square } from 'lucide-react';
import { ParsedActivity, SourceTabInfo, SyncConfig } from '../types/calendar';

interface SourceTabsViewProps {
  sourceTitle: string;
  tabs: SourceTabInfo[];
  activities: ParsedActivity[];
  config: SyncConfig;
  isLoading: boolean;
  onRefreshSource: () => void;
  onUpdateConfig: (next: SyncConfig) => void;
}

export const SourceTabsView: React.FC<SourceTabsViewProps> = ({
  sourceTitle,
  tabs,
  activities,
  config,
  isLoading,
  onRefreshSource,
  onUpdateConfig,
}) => {
  const [activeTab, setActiveTab] = useState<string>('all');

  const filteredActivities = useMemo(() => {
    if (activeTab === 'all') return activities;
    return activities.filter((a) => a.sourceTab === activeTab);
  }, [activities, activeTab]);

  const toggleTabInclusion = (tabTitle: string) => {
    const allNames = tabs.map((t) => t.title);
    const currentSelected = config.syncAllTabs
      ? allNames
      : config.selectedTabNames;

    const nextSelected = currentSelected.includes(tabTitle)
      ? currentSelected.filter((name) => name !== tabTitle)
      : [...currentSelected, tabTitle];

    const isAll = nextSelected.length === allNames.length;
    onUpdateConfig({
      ...config,
      syncAllTabs: isAll,
      selectedTabNames: isAll ? [] : nextSelected,
    });
  };

  const selectAllTabs = () => {
    onUpdateConfig({
      ...config,
      syncAllTabs: true,
      selectedTabNames: [],
    });
  };

  const sourceUrl = `https://docs.google.com/spreadsheets/d/${config.sourceSpreadsheetId}/edit#gid=${config.sourceGid || '0'}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            台北活動一覽（來源工作表總覽）
          </h2>
          <p className="mt-1 text-sm text-slate-500 tabular-nums">
            {sourceTitle || '台北活動一覽'} · 共偵測到 {tabs.length} 個工作表 ·
            解析出 {activities.length} 筆活動資料
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onRefreshSource}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw
              className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
            />
            重新讀取來源工作表
          </button>
          <a
            href={sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline whitespace-nowrap"
          >
            開啟來源 Google Sheets
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>
      </div>

      {/* Tabs Summary Grid */}
      {tabs.length > 0 && (
        <div className="rounded-xl border border-slate-200/85 bg-white/88 backdrop-blur-md">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">
              同步範圍設定（每個工作表／分頁）
            </h3>
            {!config.syncAllTabs && (
              <button
                type="button"
                onClick={selectAllTabs}
                className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
              >
                全選所有工作表
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 divide-y divide-slate-100 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
            {tabs.map((tab) => {
              const included =
                config.syncAllTabs ||
                config.selectedTabNames.includes(tab.title);
              const isInspecting = activeTab === tab.title;

              return (
                <div
                  key={tab.sheetId}
                  className={`flex items-start justify-between gap-3 border-b border-r border-slate-100 p-4 transition-colors ${
                    isInspecting ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setActiveTab(isInspecting ? 'all' : tab.title)
                    }
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {tab.title}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 tabular-nums">
                      解析 {tab.eventCount} 筆活動 · 原始 {tab.rowCount} 列
                    </p>
                    {tab.headers.length > 0 && (
                      <p className="mt-1 truncate text-[11px] text-slate-400">
                        欄位：{tab.headers.slice(0, 5).join(' / ')}
                      </p>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleTabInclusion(tab.title)}
                    aria-label={
                      included
                        ? `取消同步 ${tab.title}`
                        : `加入同步 ${tab.title}`
                    }
                    className="mt-0.5 shrink-0 text-slate-500 hover:text-blue-700"
                    title={included ? '已納入同步' : '未納入同步'}
                  >
                    {included ? (
                      <CheckSquare className="h-5 w-5 text-blue-700" />
                    ) : (
                      <Square className="h-5 w-5 text-slate-300" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Parsed Rows Preview */}
      <div className="overflow-hidden rounded-xl border border-slate-200/85 bg-white/90 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-slate-900">
            {activeTab === 'all'
              ? '所有工作表解析結果'
              : `工作表「${activeTab}」活動清單`}
          </h3>
          {activeTab !== 'all' && (
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
            >
              檢視全部工作表
            </button>
          )}
        </div>

        {isLoading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-8 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : filteredActivities.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            尚未讀取到任何來源活動。請點擊上方「重新讀取來源工作表」，或在「連線與設定」確認來源試算表網址是否完整。
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">來源工作表</th>
                  <th className="px-4 py-3 whitespace-nowrap">日期</th>
                  <th className="px-4 py-3 whitespace-nowrap">時間</th>
                  <th className="px-4 py-3">活動名稱</th>
                  <th className="px-4 py-3">地點</th>
                  <th className="px-4 py-3">主辦／負責</th>
                  <th className="px-4 py-3">備註</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredActivities.map((act) => (
                  <tr key={act.syncKey} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                      {act.sourceTab}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                      {act.endDate ? `${act.date} ~ ${act.endDate}` : act.date || '—'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {act.time || '全天'}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {act.title}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">
                      {act.location || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">
                      {act.organizer || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">
                      {act.notes || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
