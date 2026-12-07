import React from 'react';
import { Loader2, X } from 'lucide-react';
import { SyncPreviewPlan } from '../types/calendar';

interface SyncConfirmModalProps {
  plan: SyncPreviewPlan | null;
  syncToCalendar: boolean;
  isExecuting: boolean;
  executionStage: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const SyncConfirmModal: React.FC<SyncConfirmModalProps> = ({
  plan,
  syncToCalendar,
  isExecuting,
  executionStage,
  onConfirm,
  onCancel,
}) => {
  if (!plan) return null;

  const changedRows = plan.ledgerRows.filter((r) => r.status !== 'unchanged');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-confirm-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2
              id="sync-confirm-title"
              className="text-lg font-semibold text-slate-900"
            >
              確認執行行事曆同步
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              以下變更將寫入您的 Google Sheets 與 Google 日曆，請確認後再繼續 ·
              檢查時間：{plan.generatedAt}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isExecuting}
            aria-label="關閉視窗"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Summary Metrics */}
        <div className="overflow-y-auto px-6 py-5 space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <p className="text-xs font-semibold text-slate-700">
                1. 寫入目標 Google Sheets（{plan.targetTitle} /{' '}
                {plan.targetTabTitle}）
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                已掃描「{plan.sourceTitle}」共 {plan.sourceTabs.length} 個工作表
              </p>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-xs tabular-nums">
                <div>
                  <dt className="text-slate-500">新增（粉紅底線）</dt>
                  <dd className="mt-0.5 font-mono text-base font-semibold text-pink-700">
                    {plan.counts.added}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">更新（刪除線／紅字）</dt>
                  <dd className="mt-0.5 font-mono text-base font-semibold text-red-600">
                    {plan.counts.updated}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">移除（刪除線）</dt>
                  <dd className="mt-0.5 font-mono text-base font-semibold text-slate-600">
                    {plan.counts.removed}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <p className="text-xs font-semibold text-slate-700">
                2. 同步至 Google 日曆（三峽支會行事曆）
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {syncToCalendar
                  ? '同步完成後將即時重新載入網頁排程'
                  : '目前設定僅更新試算表（未勾選日曆同步）'}
              </p>
              {syncToCalendar ? (
                <dl className="mt-3 grid grid-cols-3 gap-2 text-xs tabular-nums">
                  <div>
                    <dt className="text-slate-500">新增事件</dt>
                    <dd className="mt-0.5 font-mono text-base font-semibold text-blue-700">
                      {plan.calendarCounts.create}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">更新事件</dt>
                    <dd className="mt-0.5 font-mono text-base font-semibold text-red-600">
                      {plan.calendarCounts.update}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">刪除已移除事件</dt>
                    <dd className="mt-0.5 font-mono text-base font-semibold text-slate-600">
                      {plan.calendarCounts.delete}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="mt-3 text-xs text-slate-400">略過日曆寫入</p>
              )}
              {syncToCalendar && plan.calendarCounts.skippedNoDate > 0 && (
                <p className="mt-2 text-[11px] text-slate-500 tabular-nums">
                  註：有 {plan.calendarCounts.skippedNoDate}{' '}
                  筆資料缺乏標準日期，將僅寫入試算表而不建立日曆事件。
                </p>
              )}
            </div>
          </div>

          {/* Affected Items Preview */}
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                異動項目明細預覽
              </h3>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                共 {changedRows.length} 筆異動 · {plan.counts.unchanged} 筆無變更
              </span>
            </div>

            {changedRows.length === 0 ? (
              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
                試算表內容目前皆為最新，無新增或異動項目。您仍可確認執行以更新同步時間標註與日曆排程。
              </div>
            ) : (
              <div className="mt-3 max-h-[260px] overflow-y-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2 whitespace-nowrap">狀態</th>
                      <th className="px-3 py-2 whitespace-nowrap">來源工作表</th>
                      <th className="px-3 py-2 whitespace-nowrap">日期／時間</th>
                      <th className="px-3 py-2">活動內容（套用格式預覽）</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {changedRows.slice(0, 80).map((row) => (
                      <tr
                        key={row.syncKey}
                        className={
                          row.status === 'updated'
                            ? 'bg-pink-100/70'
                            : row.status === 'added'
                              ? 'bg-pink-50/70'
                              : 'bg-slate-50'
                        }
                      >
                        <td className="px-3 py-2 whitespace-nowrap font-medium">
                          {row.status === 'added' && (
                            <span className="text-pink-700 underline decoration-pink-500">
                              新增
                            </span>
                          )}
                          {row.status === 'updated' && (
                            <span className="text-red-600">已更新</span>
                          )}
                          {row.status === 'removed' && (
                            <span className="line-through text-slate-400">
                              已移除
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                          {row.sourceTab}
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums whitespace-nowrap">
                          {row.status === 'updated' && row.previousDate ? (
                            <div>
                              <div className="line-through text-slate-400">
                                {row.previousDate}
                              </div>
                              <div className="text-red-600 font-semibold">
                                {row.date}
                              </div>
                            </div>
                          ) : (
                            <span
                              className={
                                row.status === 'removed'
                                  ? 'line-through text-slate-400'
                                  : row.status === 'added'
                                    ? 'text-pink-700 underline decoration-pink-500'
                                    : 'text-slate-700'
                              }
                            >
                              {row.date} {row.time}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {row.status === 'updated' ? (
                            <div>
                              {row.previousTitle && (
                                <div className="line-through text-slate-500">
                                  {row.previousTitle}
                                </div>
                              )}
                              <div className="font-semibold text-red-600">
                                {row.title}
                              </div>
                              {row.previousLocation && (
                                <div className="text-[11px]">
                                  <span className="line-through text-slate-400 mr-1">
                                    {row.previousLocation}
                                  </span>
                                  <span className="text-red-600">
                                    {row.location}
                                  </span>
                                </div>
                              )}
                            </div>
                          ) : row.status === 'added' ? (
                            <span className="text-pink-700 underline decoration-pink-500 font-medium">
                              {row.title}
                            </span>
                          ) : (
                            <span className="line-through text-slate-400">
                              {row.title}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {changedRows.length > 80 && (
                  <p className="border-t border-slate-100 bg-slate-50 px-3 py-2 text-center text-xs text-slate-500 tabular-nums">
                    尚有 {changedRows.length - 80} 筆異動將一併同步
                  </p>
                )}
              </div>
            )}
          </div>

          {isExecuting && (
            <div className="flex items-center gap-2.5 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>{executionStage || '正在執行同步作業...'}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-slate-200 bg-slate-50/70 px-6 py-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={isExecuting}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            取消
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isExecuting}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
          >
            {isExecuting && <Loader2 className="h-4 w-4 animate-spin" />}
            {isExecuting ? '同步進行中...' : '確認執行同步'}
          </button>
        </div>
      </div>
    </div>
  );
};
