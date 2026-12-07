import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Plus,
  Search,
  Trash2,
  Pencil,
  Calendar as CalendarIcon,
} from 'lucide-react';
import { GoogleCalendarEvent, SyncedLedgerRow } from '../types/calendar';

interface CalendarBoardProps {
  events: GoogleCalendarEvent[];
  ledgerRows: SyncedLedgerRow[];
  calendarSummary: string;
  isLoading: boolean;
  onAddEvent: (defaultDate?: string) => void;
  onEditEvent: (event: GoogleCalendarEvent) => void;
  onDeleteEvent: (event: GoogleCalendarEvent) => void;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

const pad2 = (n: number) => String(n).padStart(2, '0');

const toIsoDate = (y: number, m: number, d: number) =>
  `${y}-${pad2(m + 1)}-${pad2(d)}`;

const getEventIsoDate = (ev: GoogleCalendarEvent): string => {
  if (ev.start?.date) return ev.start.date;
  if (ev.start?.dateTime) return ev.start.dateTime.slice(0, 10);
  return '';
};

const formatEventTimeLabel = (ev: GoogleCalendarEvent): string => {
  if (ev.start?.date) return '全天';
  if (ev.start?.dateTime) {
    const startClock = ev.start.dateTime.slice(11, 16);
    const endClock = ev.end?.dateTime ? ev.end.dateTime.slice(11, 16) : '';
    return endClock ? `${startClock}–${endClock}` : startClock;
  }
  return '';
};

export const CalendarBoard: React.FC<CalendarBoardProps> = ({
  events,
  ledgerRows,
  calendarSummary,
  isLoading,
  onAddEvent,
  onEditEvent,
  onDeleteEvent,
}) => {
  const today = new Date();
  const todayIso = toIsoDate(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  // Map sync status from latest ledger by syncKey or date+title so recently synced items show visual markers
  const statusBySyncKey = useMemo(() => {
    const map = new Map<string, SyncedLedgerRow>();
    ledgerRows.forEach((row) => {
      map.set(row.syncKey, row);
      if (row.date && row.title) {
        map.set(`${row.date}|${row.title.trim().toLowerCase()}`, row);
      }
    });
    return map;
  }, [ledgerRows]);

  const getSyncMatch = (ev: GoogleCalendarEvent): SyncedLedgerRow | undefined => {
    const key = ev.extendedProperties?.private?.sanxiaSyncKey;
    if (key && statusBySyncKey.has(key)) return statusBySyncKey.get(key);
    const iso = getEventIsoDate(ev);
    const titleKey = `${iso}|${(ev.summary || '').trim().toLowerCase()}`;
    return statusBySyncKey.get(titleKey);
  };

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return events;
    return events.filter(
      (ev) =>
        (ev.summary || '').toLowerCase().includes(q) ||
        (ev.location || '').toLowerCase().includes(q) ||
        (ev.description || '').toLowerCase().includes(q)
    );
  }, [events, searchQuery]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, GoogleCalendarEvent[]>();
    filteredEvents.forEach((ev) => {
      const iso = getEventIsoDate(ev);
      if (!iso) return;
      const list = map.get(iso) || [];
      list.push(ev);
      map.set(iso, list);
    });
    return map;
  }, [filteredEvents]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

    const cells: Array<{
      iso: string;
      day: number;
      inCurrentMonth: boolean;
    }> = [];

    for (let i = startWeekday - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const dt = new Date(viewYear, viewMonth - 1, d);
      cells.push({
        iso: toIsoDate(dt.getFullYear(), dt.getMonth(), dt.getDate()),
        day: d,
        inCurrentMonth: false,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        iso: toIsoDate(viewYear, viewMonth, d),
        day: d,
        inCurrentMonth: true,
      });
    }

    const remaining = 42 - cells.length;
    for (let d = 1; d <= remaining; d++) {
      const dt = new Date(viewYear, viewMonth + 1, d);
      cells.push({
        iso: toIsoDate(dt.getFullYear(), dt.getMonth(), dt.getDate()),
        day: d,
        inCurrentMonth: false,
      });
    }

    return cells;
  }, [viewYear, viewMonth]);

  const monthPrefix = `${viewYear}-${pad2(viewMonth + 1)}`;
  const monthEventCount = useMemo(
    () =>
      filteredEvents.filter((ev) => getEventIsoDate(ev).startsWith(monthPrefix))
        .length,
    [filteredEvents, monthPrefix]
  );

  const selectedDayEvents = eventsByDate.get(selectedDate) || [];
  const upcomingEvents = useMemo(
    () =>
      filteredEvents
        .filter((ev) => getEventIsoDate(ev) >= todayIso)
        .slice(0, 12),
    [filteredEvents, todayIso]
  );

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) || null,
    [events, selectedEventId]
  );

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedDate(todayIso);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="上個月"
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="px-3 py-1 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 rounded-md whitespace-nowrap"
            >
              今天
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="下個月"
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div>
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {viewYear} 年 {viewMonth + 1} 月
            </h2>
            <p className="text-xs text-slate-500 tabular-nums">
              {calendarSummary} · 本月 {monthEventCount} 項排程 · 共載入{' '}
              {events.length} 筆最新日曆資料
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜尋活動名稱、地點或說明..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>
          <button
            type="button"
            onClick={() => onAddEvent(selectedDate)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            新增日曆行程
          </button>
        </div>
      </div>

      {/* Main Split: Calendar Grid + Side Agenda */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        {/* Monthly Grid */}
        <div className="xl:col-span-8 overflow-hidden rounded-xl border border-slate-200/85 bg-white/88 backdrop-blur-md">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/80">
            {WEEKDAYS.map((day, i) => (
              <div
                key={day}
                className={`py-2.5 text-center text-xs font-semibold ${
                  i === 0
                    ? 'text-rose-600'
                    : i === 6
                      ? 'text-blue-700'
                      : 'text-slate-600'
                }`}
              >
                週{day}
              </div>
            ))}
          </div>

          {isLoading ? (
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
              {Array.from({ length: 35 }).map((_, i) => (
                <div key={i} className="h-28 p-2">
                  <div className="h-4 w-6 animate-pulse rounded bg-slate-100" />
                  <div className="mt-2 h-3 w-4/5 animate-pulse rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
              {calendarCells.map((cell) => {
                const dayEvents = eventsByDate.get(cell.iso) || [];
                const isToday = cell.iso === todayIso;
                const isSelected = cell.iso === selectedDate;

                return (
                  <div
                    key={cell.iso}
                    onClick={() => {
                      setSelectedDate(cell.iso);
                      setSelectedEventId(null);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedDate(cell.iso);
                        setSelectedEventId(null);
                      }
                    }}
                    className={`min-h-[108px] cursor-pointer p-2 text-left transition-colors ${
                      !cell.inCurrentMonth ? 'bg-slate-50/60' : 'bg-white'
                    } ${
                      isSelected
                        ? 'ring-2 ring-inset ring-blue-600 bg-blue-50/20'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-md text-xs font-medium tabular-nums ${
                          isToday
                            ? 'bg-blue-700 font-semibold text-white'
                            : cell.inCurrentMonth
                              ? 'text-slate-800'
                              : 'text-slate-400'
                        }`}
                      >
                        {cell.day}
                      </span>
                      {dayEvents.length > 0 && (
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {dayEvents.length}
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 space-y-1">
                      {dayEvents.slice(0, 3).map((ev) => {
                        const synced = getSyncMatch(ev);
                        const isAdded = synced?.status === 'added';
                        const isUpdated = synced?.status === 'updated';

                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDate(cell.iso);
                              setSelectedEventId(ev.id);
                            }}
                            className={`block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px] leading-tight transition-colors ${
                              isUpdated
                                ? 'bg-pink-100 text-red-700 font-medium hover:bg-pink-200/80'
                                : isAdded
                                  ? 'bg-pink-50 text-pink-700 underline decoration-pink-500 hover:bg-pink-100'
                                  : 'bg-slate-100 text-slate-800 hover:bg-blue-50 hover:text-blue-900'
                            }`}
                            title={ev.summary}
                          >
                            {ev.summary}
                          </button>
                        );
                      })}
                      {dayEvents.length > 3 && (
                        <div className="px-1 text-[11px] font-medium text-slate-500 tabular-nums">
                          還有 {dayEvents.length - 3} 項
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Side Panel: Selected Event / Day Agenda / Upcoming */}
        <div className="xl:col-span-4 space-y-5">
          {/* Selected Event Inspector */}
          {selectedEvent ? (
            <div className="rounded-xl border border-slate-200/85 bg-white/88 backdrop-blur-md p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500 tabular-nums">
                    行程詳情 · {getEventIsoDate(selectedEvent)} ·{' '}
                    {formatEventTimeLabel(selectedEvent)}
                  </p>
                  <h3 className="mt-1 text-base font-semibold text-slate-900">
                    {selectedEvent.summary}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedEventId(null)}
                  className="text-xs text-slate-500 hover:text-slate-900 whitespace-nowrap"
                >
                  返回當日
                </button>
              </div>

              <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-sm text-slate-600">
                {selectedEvent.location && (
                  <div>
                    <span className="text-xs font-medium text-slate-400">
                      地點
                    </span>
                    <p className="mt-0.5 text-slate-800">
                      {selectedEvent.location}
                    </p>
                  </div>
                )}

                {selectedEvent.description && (
                  <div>
                    <span className="text-xs font-medium text-slate-400">
                      說明與同步資訊
                    </span>
                    <p className="mt-0.5 whitespace-pre-wrap text-slate-700 leading-relaxed">
                      {selectedEvent.description}
                    </p>
                  </div>
                )}

                {selectedEvent.extendedProperties?.private?.sanxiaSyncedAt && (
                  <p className="font-mono text-xs text-slate-500 tabular-nums">
                    同步時間：
                    {selectedEvent.extendedProperties.private.sanxiaSyncedAt}
                  </p>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => onEditEvent(selectedEvent)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  編輯
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteEvent(selectedEvent)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  刪除
                </button>
                {selectedEvent.htmlLink && (
                  <a
                    href={selectedEvent.htmlLink}
                    target="_blank"
                    rel="noreferrer"
                    className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                  >
                    在 Google 日曆開啟
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200/85 bg-white/88 backdrop-blur-md p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 tabular-nums">
                    {selectedDate} 當日行程
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                    共 {selectedDayEvents.length} 項活動
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onAddEvent(selectedDate)}
                  className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                >
                  新增當日行程
                </button>
              </div>

              {selectedDayEvents.length === 0 ? (
                <div className="mt-4 border-t border-slate-100 pt-5 text-center">
                  <CalendarIcon className="mx-auto h-6 w-6 text-slate-300" />
                  <p className="mt-2 text-sm text-slate-500">
                    這天目前沒有排定的行程
                  </p>
                </div>
              ) : (
                <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
                  {selectedDayEvents.map((ev) => {
                    const synced = getSyncMatch(ev);
                    return (
                      <li key={ev.id} className="py-3 first:pt-3 last:pb-0">
                        <button
                          type="button"
                          onClick={() => setSelectedEventId(ev.id)}
                          className="w-full text-left group"
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span
                              className={`text-sm font-medium group-hover:text-blue-700 ${
                                synced?.status === 'updated'
                                  ? 'text-red-600'
                                  : synced?.status === 'added'
                                    ? 'text-pink-700 underline decoration-pink-400'
                                    : 'text-slate-900'
                              }`}
                            >
                              {ev.summary}
                            </span>
                            <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                              {formatEventTimeLabel(ev)}
                            </span>
                          </div>
                          {(ev.location || synced?.sourceTab) && (
                            <p className="mt-1 text-xs text-slate-500">
                              {[ev.location, synced?.sourceTab]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {/* Upcoming Live Schedule List */}
          <div className="rounded-xl border border-slate-200/85 bg-white/88 backdrop-blur-md p-5">
            <h3 className="text-sm font-semibold text-slate-900">
              即將到來的最新排程
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              直接來自 Google 日曆「{calendarSummary}」即時排程
            </p>

            {isLoading ? (
              <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="space-y-1.5">
                    <div className="h-3.5 w-3/4 animate-pulse rounded bg-slate-100" />
                    <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
                  </div>
                ))}
              </div>
            ) : upcomingEvents.length === 0 ? (
              <p className="mt-4 border-t border-slate-100 pt-4 text-sm text-slate-500">
                目前沒有即將到來的日曆排程。按右上角「同步行事曆」即可自台北活動一覽匯入。
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100 max-h-[380px] overflow-y-auto">
                {upcomingEvents.map((ev) => {
                  const dateIso = getEventIsoDate(ev);
                  const synced = getSyncMatch(ev);
                  return (
                    <li key={ev.id} className="py-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDate(dateIso);
                          setSelectedEventId(ev.id);
                          const [y, m] = dateIso.split('-').map(Number);
                          if (y && m) {
                            setViewYear(y);
                            setViewMonth(m - 1);
                          }
                        }}
                        className="w-full text-left group"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
                          <span className="font-mono">{dateIso}</span>
                          <span>
                            {formatEventTimeLabel(ev)}
                            {synced?.status === 'added' && ' · 新增'}
                            {synced?.status === 'updated' && ' · 已更新'}
                          </span>
                        </div>
                        <p
                          className={`mt-0.5 text-sm font-medium group-hover:text-blue-700 truncate ${
                            synced?.status === 'updated'
                              ? 'text-red-600'
                              : synced?.status === 'added'
                                ? 'text-pink-700 underline decoration-pink-400'
                                : 'text-slate-900'
                          }`}
                        >
                          {ev.summary}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
