import React, { useState } from 'react';
import { AlertTriangle, Check, RotateCcw } from 'lucide-react';
import { SyncConfig, SyncHistoryEntry } from '../types/calendar';
import {
  DEFAULT_SYNC_CONFIG,
  isLikelyTruncatedSpreadsheetId,
  parseCalendarInput,
  parseSpreadsheetInput,
} from '../utils/urlParsers';

interface SettingsViewProps {
  config: SyncConfig;
  history: SyncHistoryEntry[];
  onSaveConfig: (next: SyncConfig) => void;
  onClearHistory: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  config,
  history,
  onSaveConfig,
  onClearHistory,
}) => {
  const [sourceInput, setSourceInput] = useState(
    config.sourceGid
      ? `${config.sourceSpreadsheetId}/edit?gid=${config.sourceGid}`
      : config.sourceSpreadsheetId
  );
  const [targetInput, setTargetInput] = useState(
    config.targetGid
      ? `${config.targetSpreadsheetId}/edit?gid=${config.targetGid}`
      : config.targetSpreadsheetId
  );
  const [calendarInput, setCalendarInput] = useState(config.calendarId);
  const [syncToCalendar, setSyncToCalendar] = useState(config.syncToCalendar);
  const [savedNotice, setSavedNotice] = useState(false);

  const parsedSource = parseSpreadsheetInput(sourceInput);
  const parsedTarget = parseSpreadsheetInput(targetInput);
  const parsedCalendar = parseCalendarInput(calendarInput);

  const sourceTruncated = isLikelyTruncatedSpreadsheetId(
    parsedSource.spreadsheetId
  );
  const targetTruncated = isLikelyTruncatedSpreadsheetId(
    parsedTarget.spreadsheetId
  );

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveConfig({
      ...config,
      sourceSpreadsheetId: parsedSource.spreadsheetId,
      sourceGid: parsedSource.gid ?? config.sourceGid,
      targetSpreadsheetId: parsedTarget.spreadsheetId,
      targetGid: parsedTarget.gid ?? config.targetGid,
      calendarId: parsedCalendar,
      syncToCalendar,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleReset = () => {
    setSourceInput(
      `${DEFAULT_SYNC_CONFIG.sourceSpreadsheetId}/edit?gid=${DEFAULT_SYNC_CONFIG.sourceGid}`
    );
    setTargetInput(
      `${DEFAULT_SYNC_CONFIG.targetSpreadsheetId}/edit?gid=${DEFAULT_SYNC_CONFIG.targetGid}`
    );
    setCalendarInput(DEFAULT_SYNC_CONFIG.calendarId);
    setSyncToCalendar(DEFAULT_SYNC_CONFIG.syncToCalendar);
    onSaveConfig(DEFAULT_SYNC_CONFIG);
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">
          Google Sheets 與 Google 日曆連線設定
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          可直接貼上完整的 Google Sheets 或 Google 日曆設定網址，系統會自動解析試算表 ID、分頁 GID 與日曆識別碼。
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200/85 bg-white/90 backdrop-blur-md divide-y divide-slate-100"
      >
        {/* Source Sheet */}
        <div className="p-6 space-y-2.5">
          <label
            htmlFor="source-sheet-input"
            className="block text-sm font-semibold text-slate-900"
          >
            來源試算表：台北活動一覽（同步所有工作表）
          </label>
          <input
            id="source-sheet-input"
            type="text"
            value={sourceInput}
            onChange={(e) => setSourceInput(e.target.value)}
            placeholder="貼上完整的 https://docs.google.com/spreadsheets/d/... 網址"
            className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            解析結果 ID：{parsedSource.spreadsheetId || '（空白）'}
            {parsedSource.gid ? ` · GID：${parsedSource.gid}` : ''}
          </p>
          {sourceTruncated && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                偵測到目前的來源試算表 ID 長度為{' '}
                {parsedSource.spreadsheetId.length} 字元（一般 Google Sheets ID
                約 44 字元）。若同步時顯示找不到試算表，請直接從瀏覽器網址列複製「台北活動一覽」的完整網址並貼上於此。
              </span>
            </div>
          )}
        </div>

        {/* Target Sheet */}
        <div className="p-6 space-y-2.5">
          <label
            htmlFor="target-sheet-input"
            className="block text-sm font-semibold text-slate-900"
          >
            目標試算表：三峽支會 Calendar（寫入異動標記與同步時間）
          </label>
          <input
            id="target-sheet-input"
            type="text"
            value={targetInput}
            onChange={(e) => setTargetInput(e.target.value)}
            placeholder="貼上完整的 https://docs.google.com/spreadsheets/d/... 網址"
            className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            解析結果 ID：{parsedTarget.spreadsheetId || '（空白）'}
            {parsedTarget.gid ? ` · GID：${parsedTarget.gid}` : ''}
          </p>
          {targetTruncated && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                目標試算表 ID 長度較短，若出現 404 錯誤，請貼上完整 Google
                Sheets 網址。
              </span>
            </div>
          )}
        </div>

        {/* Target Google Calendar */}
        <div className="p-6 space-y-2.5">
          <label
            htmlFor="calendar-id-input"
            className="block text-sm font-semibold text-slate-900"
          >
            目標 Google 日曆：三峽支會行事曆
          </label>
          <input
            id="calendar-id-input"
            type="text"
            value={calendarInput}
            onChange={(e) => setCalendarInput(e.target.value)}
            placeholder="貼上 Google 日曆設定網址或日曆 ID（...@group.calendar.google.com）"
            className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
          <p className="text-xs text-slate-500 font-mono break-all">
            解析日曆 ID：{parsedCalendar || '（空白）'}
          </p>

          <label className="mt-3 flex items-center gap-2.5 pt-1 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={syncToCalendar}
              onChange={(e) => setSyncToCalendar(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span>
              同步試算表時，一併將最新排程寫入「三峽支會行事曆」Google 日曆
            </span>
          </label>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 px-6 py-4">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            恢復預設連結
          </button>

          <div className="flex items-center gap-3">
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <Check className="h-3.5 w-3.5" />
                設定已儲存
              </span>
            )}
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
            >
              儲存連線設定
            </button>
          </div>
        </div>
      </form>

      {/* Sync History */}
      <div className="rounded-xl border border-slate-200/85 bg-white/90 backdrop-blur-md overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              近期同步紀錄
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              紀錄本瀏覽器執行過的試算表與 Google 日曆同步時間與筆數
            </p>
          </div>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 whitespace-nowrap"
            >
              清除紀錄
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="px-6 py-8 text-center text-sm text-slate-500">
            尚無同步紀錄。按下右上角「同步行事曆」並確認執行後，紀錄將顯示於此。
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-6 py-3 whitespace-nowrap">同步時間</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    工作表數
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    試算表新增
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    試算表更新
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    試算表移除
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    日曆新增／更新／刪除
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {history.map((entry) => (
                  <tr key={entry.id}>
                    <td className="px-6 py-3 text-slate-800 whitespace-nowrap">
                      {entry.timestamp}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-600">
                      {entry.tabsProcessed}
                    </td>
                    <td className="px-4 py-3 text-right text-pink-700">
                      +{entry.added}
                    </td>
                    <td className="px-4 py-3 text-right text-red-600">
                      {entry.updated}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-500">
                      -{entry.removed}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 whitespace-nowrap">
                      +{entry.calendarCreated} / ~{entry.calendarUpdated} / -
                      {entry.calendarDeleted}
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
