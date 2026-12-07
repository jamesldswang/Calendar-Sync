import React, { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { EventDraft, GoogleCalendarEvent } from '../types/calendar';

interface EventModalProps {
  mode: 'create' | 'edit' | 'delete' | null;
  initialEvent?: GoogleCalendarEvent | null;
  defaultDate?: string;
  isSubmitting: boolean;
  onConfirmSave: (draft: EventDraft) => void;
  onConfirmDelete: (event: GoogleCalendarEvent) => void;
  onClose: () => void;
}

export const EventModal: React.FC<EventModalProps> = ({
  mode,
  initialEvent,
  defaultDate,
  isSubmitting,
  onConfirmSave,
  onConfirmDelete,
  onClose,
}) => {
  const [summary, setSummary] = useState('');
  const [date, setDate] = useState('');
  const [allDay, setAllDay] = useState(true);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:00');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [step, setStep] = useState<'form' | 'confirm'>('form');

  useEffect(() => {
    setStep('form');
    if (mode === 'edit' && initialEvent) {
      setSummary(initialEvent.summary || '');
      if (initialEvent.start?.date) {
        setDate(initialEvent.start.date);
        setAllDay(true);
      } else if (initialEvent.start?.dateTime) {
        setDate(initialEvent.start.dateTime.slice(0, 10));
        setStartTime(initialEvent.start.dateTime.slice(11, 16));
        setEndTime(
          initialEvent.end?.dateTime
            ? initialEvent.end.dateTime.slice(11, 16)
            : '11:00'
        );
        setAllDay(false);
      }
      setLocation(initialEvent.location || '');
      setDescription(initialEvent.description || '');
    } else if (mode === 'create') {
      setSummary('');
      setDate(defaultDate || new Date().toISOString().slice(0, 10));
      setAllDay(false);
      setStartTime('09:00');
      setEndTime('11:00');
      setLocation('');
      setDescription('');
    }
  }, [mode, initialEvent, defaultDate]);

  if (!mode) return null;

  if (mode === 'delete' && initialEvent) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
        role="dialog"
        aria-modal="true"
      >
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              確認刪除 Google 日曆行程
            </h2>
          </div>
          <div className="px-6 py-5 text-sm text-slate-600 space-y-2">
            <p>
              確定要從「三峽支會行事曆」Google 日曆中永久刪除以下活動嗎？
            </p>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <p className="font-semibold text-slate-900">
                {initialEvent.summary}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                {initialEvent.start?.date ||
                  initialEvent.start?.dateTime?.slice(0, 16).replace('T', ' ')}
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-3 border-t border-slate-200 bg-slate-50/70 px-6 py-3.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => onConfirmDelete(initialEvent)}
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              確認刪除
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary.trim() || !date) return;
    setStep('confirm');
  };

  const handleExecuteSave = () => {
    onConfirmSave({
      id: mode === 'edit' ? initialEvent?.id : undefined,
      summary: summary.trim(),
      date,
      allDay,
      startTime,
      endTime,
      location: location.trim(),
      description: description.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            {step === 'confirm'
              ? mode === 'edit'
                ? '確認更新 Google 日曆行程'
                : '確認新增 Google 日曆行程'
              : mode === 'edit'
                ? '編輯日曆行程'
                : '新增日曆行程'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="關閉"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {step === 'form' ? (
          <form onSubmit={handleFormSubmit} className="space-y-4 px-6 py-5">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                活動名稱
              </label>
              <input
                type="text"
                required
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="例如：支會活動、領袖會議"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  日期
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allDay}
                    onChange={(e) => setAllDay(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700"
                  />
                  全天活動
                </label>
              </div>
            </div>

            {!allDay && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    開始時間
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    結束時間
                  </label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                地點
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="例如：三峽支會教堂"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                說明／備註
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
              >
                下一步：確認寫入
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4 px-6 py-5">
            <p className="text-sm text-slate-600">
              即將在「三峽支會行事曆」Google 日曆中
              {mode === 'edit' ? '更新' : '建立'}以下行程：
            </p>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5 text-sm">
              <p className="font-semibold text-slate-900">{summary}</p>
              <p className="font-mono text-xs text-slate-600 tabular-nums">
                {date} · {allDay ? '全天' : `${startTime}–${endTime}`}
              </p>
              {location && (
                <p className="text-xs text-slate-600">地點：{location}</p>
              )}
              {description && (
                <p className="text-xs text-slate-500 whitespace-pre-wrap">
                  {description}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setStep('form')}
                disabled={isSubmitting}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                返回修改
              </button>
              <button
                type="button"
                onClick={handleExecuteSave}
                disabled={isSubmitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                確認寫入 Google 日曆
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
