import React, { useMemo, useState } from 'react';
import { ExternalLink, Search } from 'lucide-react';
import { DiffStatus, SyncedLedgerRow } from '../types/calendar';

interface LedgerDiffViewProps {
  rows: SyncedLedgerRow[];
  targetSpreadsheetId: string;
  targetGid: string;
  targetTitle: string;
  lastSyncedAt: string | null;
  isLoading: boolean;
  onTriggerSync: () => void;
}

const STATUS_LABELS: Record<DiffStatus, string> = {
  added: '新增（粉紅底線）',
  updated: '已更新（刪除線／紅字）',
  removed: '已移除（刪除線）',
  unchanged: '無變更',
};

const renderDiffText = (
  current: string,
  previous: string | undefined,
  status: DiffStatus
) => {
  if (status === 'added') {
    return (
      <span className="text-pink-700 underline decoration-pink-500 decoration-2 underline-offset-2 font-medium">
        {current || '—'}
      </span>
    );
  }
  if (status === 'removed') {
    return (
      <span className="line-through text-slate-400">{current || '—'}</span>
    );
  }
  if (status === 'updated') {
    if (previous && previous.trim() !== current.trim()) {
      return (
        <div className="space-y-0.5">
          <div className="line-through text-xs text-slate-500">{previous}</div>
          <div className="font-semibold text-red-600">
            {current || '（已清空）'}
          </div>
        </div>
      );
    }
    return <span className="text-red-600">{current || '—'}</span>;
  }
  return <span className="text-slate-800">{current || '—'}</span>;
};

export const LedgerDiffView: React.FC<LedgerDiffViewProps> = ({
  rows,
  targetSpreadsheetId,
  targetGid,
  targetTitle,
  lastSyncedAt,
  isLoading,
  onTriggerSync,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | DiffStatus>('all');
  const [tabFilter, setTabFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  const availableTabs = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => {
      if (r.sourceTab) set.add(r.sourceTab);
    });
    return Array.from(set);
  }, [rows]);

  const counts = useMemo(() => {
    return {
      all: rows.length,
      added: rows.filter((r) => r.status === 'added').length,
      updated: rows.filter((r) => r.status === 'updated').length,
      removed: rows.filter((r) => r.status === 'removed').length,
      unchanged: rows.filter((r) => r.status === 'unchanged').length,
    };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (tabFilter !== 'all' && r.sourceTab !== tabFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.date.toLowerCase().includes(q) ||
        r.sourceTab.toLowerCase().includes(q) ||
        r.location.toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q)
      );
    });
  }, [rows, statusFilter, tabFilter, search]);

  const targetSheetUrl = `https://docs.google.com/spreadsheets/d/${targetSpreadsheetId}/edit#gid=${targetGid || '0'}`;

  return (
    <div className="space-y-6">
      {/* Header & Legend */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            三峽支會 Calendar 試算表異動總表
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            目標試算表：{targetTitle || '三峽支會 Calendar'}
            {lastSyncedAt && (
              <>
                {' '}
                ·{' '}
                <span className="font-mono tabular-nums">
                  最後同步：{lastSyncedAt}
                </span>
              </>
            )}
          </p>
        </div>

        <a
          href={targetSheetUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline whitespace-nowrap"
        >
          在 Google Sheets 開啟目標試算表
          <ExternalLink className="h-4 w-4" />
        </a>
      </div>

      {/* Visual Style Legend Strip (flat hairline bar, no pills) */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-slate-200/85 bg-white/88 backdrop-blur-md px-5 py-3 text-xs text-slate-600">
        <span className="font-semibold text-slate-900">試算表標記規則：</span>
        <span>
          <span className="bg-pink-50 px-1.5 py-0.5 text-pink-700 underline decoration-pink-500 font-medium">
            新增項目
          </span>{' '}
          以粉紅色底線表示
        </span>
        <span>
          <span className="bg-pink-100 px-1.5 py-0.5">
            <span className="line-through text-slate-500 mr-1">舊內容</span>
            <span className="font-semibold text-red-600">更新內容</span>
          </span>{' '}
          以刪除線、粉紅底色與紅字表示
        </span>
        <span>
          <span className="bg-slate-100 px-1.5 py-0.5 line-through text-slate-500">
            已移除項目
          </span>{' '}
          保留刪除線紀錄
        </span>
      </div>

      {/* Interactive Filter Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {(
            [
              ['all', `全部 (${counts.all})`],
              ['added', `新增 (${counts.added})`],
              ['updated', `已更新 (${counts.updated})`],
              ['removed', `已移除 (${counts.removed})`],
              ['unchanged', `無變更 (${counts.unchanged})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                statusFilter === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {availableTabs.length > 0 && (
            <select
              value={tabFilter}
              onChange={(e) => setTabFilter(e.target.value)}
              aria-label="篩選來源工作表"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="all">所有來源工作表 ({availableTabs.length})</option>
              {availableTabs.map((tab) => (
                <option key={tab} value={tab}>
                  {tab}
                </option>
              ))}
            </select>
          )}

          <div className="relative min-w-[210px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜尋異動紀錄..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Data Grid */}
      <div className="overflow-hidden rounded-xl border border-slate-200/85 bg-white/90 backdrop-blur-md">
        {isLoading ? (
          <div className="divide-y divide-slate-100 p-4 space-y-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-9 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              {rows.length === 0
                ? '目前尚未載入或同步試算表資料'
                : '沒有符合目前篩選條件的活動列'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {rows.length === 0
                ? '點擊下方按鈕以讀取「台北活動一覽」並比對「三峽支會 Calendar」異動。'
                : '請嘗試切換狀態分類或清除搜尋關鍵字。'}
            </p>
            {rows.length === 0 && (
              <button
                type="button"
                onClick={onTriggerSync}
                className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                立即檢查並同步
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">來源工作表</th>
                  <th className="px-4 py-3 whitespace-nowrap">日期</th>
                  <th className="px-4 py-3 whitespace-nowrap">時間</th>
                  <th className="px-4 py-3 min-w-[200px]">活動名稱</th>
                  <th className="px-4 py-3 whitespace-nowrap">地點／負責</th>
                  <th className="px-4 py-3 min-w-[160px]">備註</th>
                  <th className="px-4 py-3 whitespace-nowrap">變更狀態</th>
                  <th className="px-4 py-3 whitespace-nowrap">同步時間</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => {
                  const rowBg =
                    row.status === 'updated'
                      ? 'bg-pink-100/70'
                      : row.status === 'added'
                        ? 'bg-pink-50/70'
                        : row.status === 'removed'
                          ? 'bg-slate-50'
                          : 'bg-white hover:bg-slate-50/60';

                  const dateText = row.endDate
                    ? `${row.date} ~ ${row.endDate}`
                    : row.date;

                  return (
                    <tr key={row.syncKey} className={rowBg}>
                      <td
                        className={`px-4 py-3 text-xs whitespace-nowrap ${
                          row.status === 'removed'
                            ? 'line-through text-slate-400'
                            : 'text-slate-600'
                        }`}
                      >
                        {row.sourceTab || '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums whitespace-nowrap">
                        {renderDiffText(dateText, row.previousDate, row.status)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums whitespace-nowrap">
                        {renderDiffText(
                          row.time || '全天',
                          row.previousTime,
                          row.status
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {renderDiffText(row.title, row.previousTitle, row.status)}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {renderDiffText(
                          [row.location, row.organizer]
                            .filter(Boolean)
                            .join(' · '),
                          row.previousLocation || row.previousOrganizer
                            ? [
                                row.previousLocation || row.location,
                                row.previousOrganizer || row.organizer,
                              ]
                                .filter(Boolean)
                                .join(' · ')
                            : undefined,
                          row.status
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {renderDiffText(row.notes, row.previousNotes, row.status)}
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <span
                          className={
                            row.status === 'added'
                              ? 'font-semibold text-pink-700 underline decoration-pink-500'
                              : row.status === 'updated'
                                ? 'font-semibold text-red-600'
                                : row.status === 'removed'
                                  ? 'line-through text-slate-400'
                                  : 'text-slate-500'
                          }
                        >
                          {STATUS_LABELS[row.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {row.syncedAt || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
