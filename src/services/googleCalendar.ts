import {
  CalendarSyncAction,
  EventDraft,
  GoogleCalendarEvent,
  SyncedLedgerRow,
} from '../types/calendar';
import {
  addDaysIso,
  addOneHour,
  isIsoDate,
  parseTimeRange,
} from '../utils/urlParsers';
import { WorkspaceApiError } from './googleSheets';

const CALENDAR_BASE = 'https://www.googleapis.com/calendar/v3/calendars';
const TAIPEI_TZ = 'Asia/Taipei';

const handleCalendarError = async (res: Response): Promise<never> => {
  let detail = '';
  try {
    const body = await res.json();
    detail = body?.error?.message || '';
  } catch {
    detail = res.statusText;
  }

  if (res.status === 401) {
    throw new WorkspaceApiError(
      'Google 登入憑證已過期，請重新點擊「使用 Google 登入」。',
      401
    );
  }
  if (res.status === 404) {
    throw new WorkspaceApiError(
      '找不到指定的 Google 日曆（三峽支會行事曆），請確認日曆 ID 是否正確及帳號是否已訂閱此日曆。',
      404
    );
  }
  if (res.status === 403) {
    throw new WorkspaceApiError(
      `沒有存取或編輯「三峽支會行事曆」Google 日曆的權限。${detail ? ` (${detail})` : ''}`,
      403
    );
  }
  throw new WorkspaceApiError(
    `Google 日曆操作失敗 (${res.status})：${detail}`,
    res.status
  );
};

export interface CalendarFetchResult {
  calendarSummary: string;
  timeZone: string;
  events: GoogleCalendarEvent[];
}

export const fetchCalendarEvents = async (
  token: string,
  calendarId: string
): Promise<CalendarFetchResult> => {
  const cleanId = calendarId.trim();
  if (!cleanId) {
    throw new WorkspaceApiError('尚未設定 Google 日曆 ID。', 400);
  }

  // Fetch events from 6 months ago through 18 months ahead for complete schedule context
  const now = new Date();
  const minDate = new Date(now.getFullYear(), now.getMonth() - 6, 1);
  const maxDate = new Date(now.getFullYear(), now.getMonth() + 18, 0);

  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '500',
    timeMin: minDate.toISOString(),
    timeMax: maxDate.toISOString(),
  });

  const url = `${CALENDAR_BASE}/${encodeURIComponent(cleanId)}/events?${params.toString()}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    await handleCalendarError(res);
  }

  const data = await res.json();
  return {
    calendarSummary: data.summary || '三峽支會行事曆',
    timeZone: data.timeZone || TAIPEI_TZ,
    events: (data.items || []).filter(
      (ev: GoogleCalendarEvent) => ev.status !== 'cancelled'
    ),
  };
};

const getEventStartDateIso = (ev: GoogleCalendarEvent): string => {
  if (ev.start?.date) return ev.start.date;
  if (ev.start?.dateTime) return ev.start.dateTime.slice(0, 10);
  return '';
};

const buildEventDescription = (row: SyncedLedgerRow, syncedAt: string): string => {
  const lines: string[] = [];
  if (row.sourceTab) lines.push(`來源工作表：${row.sourceTab}`);
  if (row.organizer) lines.push(`主辦／負責：${row.organizer}`);
  if (row.notes) lines.push(`備註：${row.notes}`);
  lines.push(`同步時間：${syncedAt}`);
  return lines.join('\n');
};

const buildCalendarPayload = (action: CalendarSyncAction, syncedAt: string) => {
  const { startTime, endTime } = parseTimeRange(action.time);

  let start: { date?: string; dateTime?: string; timeZone?: string };
  let end: { date?: string; dateTime?: string; timeZone?: string };

  if (startTime) {
    const computedEnd = endTime || addOneHour(startTime);
    const endDateIso =
      action.endDate && isIsoDate(action.endDate) ? action.endDate : action.date;
    start = {
      dateTime: `${action.date}T${startTime}:00+08:00`,
      timeZone: TAIPEI_TZ,
    };
    end = {
      dateTime: `${endDateIso}T${computedEnd}:00+08:00`,
      timeZone: TAIPEI_TZ,
    };
  } else {
    // All-day event (Google Calendar end.date is exclusive)
    const inclusiveEnd =
      action.endDate && isIsoDate(action.endDate) ? action.endDate : action.date;
    start = { date: action.date };
    end = { date: addDaysIso(inclusiveEnd, 1) };
  }

  return {
    summary: action.title,
    location: action.location || undefined,
    description: action.description,
    start,
    end,
    extendedProperties: {
      private: {
        sanxiaSyncKey: action.syncKey,
        sanxiaSourceTab: action.sourceTab,
        sanxiaSyncedAt: syncedAt,
      },
    },
  };
};

export const buildCalendarSyncActions = (
  ledgerRows: SyncedLedgerRow[],
  existingEvents: GoogleCalendarEvent[],
  syncedAt: string
): {
  actions: CalendarSyncAction[];
  skippedNoDate: number;
} => {
  const actions: CalendarSyncAction[] = [];
  let skippedNoDate = 0;

  const bySyncKey = new Map<string, GoogleCalendarEvent>();
  const byDateAndTitle = new Map<string, GoogleCalendarEvent>();

  existingEvents.forEach((ev) => {
    const key = ev.extendedProperties?.private?.sanxiaSyncKey;
    if (key) {
      bySyncKey.set(key, ev);
    }
    const d = getEventStartDateIso(ev);
    const t = (ev.summary || '').trim().toLowerCase();
    if (d && t) {
      byDateAndTitle.set(`${d}|${t}`, ev);
    }
  });

  for (const row of ledgerRows) {
    const matchedByKey = bySyncKey.get(row.syncKey);

    if (row.status === 'removed') {
      // Only delete calendar events that were previously managed/synced by this system
      if (matchedByKey) {
        actions.push({
          type: 'delete',
          syncKey: row.syncKey,
          existingEventId: matchedByKey.id,
          title: row.title,
          date: row.date,
          time: row.time,
          location: row.location,
          description: '',
          sourceTab: row.sourceTab,
        });
      }
      continue;
    }

    if (!isIsoDate(row.date)) {
      skippedNoDate += 1;
      continue;
    }

    const fallbackMatch = byDateAndTitle.get(
      `${row.date}|${row.title.trim().toLowerCase()}`
    );
    const existing = matchedByKey || fallbackMatch;
    const description = buildEventDescription(row, syncedAt);

    if (!existing) {
      actions.push({
        type: 'create',
        syncKey: row.syncKey,
        title: row.title,
        date: row.date,
        endDate: row.endDate,
        time: row.time,
        location: row.location,
        description,
        sourceTab: row.sourceTab,
      });
    } else {
      const existingDate = getEventStartDateIso(existing);
      const needsUpdate =
        row.status === 'updated' ||
        (existing.summary || '').trim() !== row.title.trim() ||
        existingDate !== row.date ||
        (existing.location || '').trim() !== row.location.trim() ||
        !existing.extendedProperties?.private?.sanxiaSyncKey;

      if (needsUpdate) {
        actions.push({
          type: 'update',
          syncKey: row.syncKey,
          existingEventId: existing.id,
          title: row.title,
          previousTitle: existing.summary,
          date: row.date,
          endDate: row.endDate,
          time: row.time,
          location: row.location,
          description,
          sourceTab: row.sourceTab,
        });
      }
    }
  }

  return { actions, skippedNoDate };
};

export const executeCalendarSyncActions = async (
  token: string,
  calendarId: string,
  actions: CalendarSyncAction[],
  syncedAt: string,
  onProgress?: (completed: number, total: number) => void
): Promise<{
  created: number;
  updated: number;
  deleted: number;
  errors: string[];
}> => {
  const encodedCalId = encodeURIComponent(calendarId.trim());
  let created = 0;
  let updated = 0;
  let deleted = 0;
  const errors: string[] = [];

  for (let i = 0; i < actions.length; i++) {
    const act = actions[i];
    try {
      if (act.type === 'create') {
        const res = await fetch(`${CALENDAR_BASE}/${encodedCalId}/events`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(buildCalendarPayload(act, syncedAt)),
        });
        if (!res.ok) await handleCalendarError(res);
        created += 1;
      } else if (act.type === 'update' && act.existingEventId) {
        const res = await fetch(
          `${CALENDAR_BASE}/${encodedCalId}/events/${encodeURIComponent(act.existingEventId)}`,
          {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(buildCalendarPayload(act, syncedAt)),
          }
        );
        if (!res.ok) await handleCalendarError(res);
        updated += 1;
      } else if (act.type === 'delete' && act.existingEventId) {
        const res = await fetch(
          `${CALENDAR_BASE}/${encodedCalId}/events/${encodeURIComponent(act.existingEventId)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        if (!res.ok && res.status !== 410 && res.status !== 404) {
          await handleCalendarError(res);
        }
        deleted += 1;
      }
    } catch (err: any) {
      errors.push(`${act.title} (${act.date}): ${err?.message || '同步失敗'}`);
    }
    onProgress?.(i + 1, actions.length);
  }

  return { created, updated, deleted, errors };
};

export const saveManualCalendarEvent = async (
  token: string,
  calendarId: string,
  draft: EventDraft
): Promise<GoogleCalendarEvent> => {
  const encodedCalId = encodeURIComponent(calendarId.trim());
  const start = draft.allDay
    ? { date: draft.date }
    : {
        dateTime: `${draft.date}T${draft.startTime || '09:00'}:00+08:00`,
        timeZone: TAIPEI_TZ,
      };
  const end = draft.allDay
    ? { date: addDaysIso(draft.date, 1) }
    : {
        dateTime: `${draft.date}T${draft.endTime || addOneHour(draft.startTime || '09:00')}:00+08:00`,
        timeZone: TAIPEI_TZ,
      };

  const payload = {
    summary: draft.summary.trim(),
    location: draft.location.trim() || undefined,
    description: draft.description.trim() || undefined,
    start,
    end,
  };

  const url = draft.id
    ? `${CALENDAR_BASE}/${encodedCalId}/events/${encodeURIComponent(draft.id)}`
    : `${CALENDAR_BASE}/${encodedCalId}/events`;

  const res = await fetch(url, {
    method: draft.id ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    await handleCalendarError(res);
  }

  return await res.json();
};

export const deleteManualCalendarEvent = async (
  token: string,
  calendarId: string,
  eventId: string
): Promise<void> => {
  const encodedCalId = encodeURIComponent(calendarId.trim());
  const res = await fetch(
    `${CALENDAR_BASE}/${encodedCalId}/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok && res.status !== 410 && res.status !== 404) {
    await handleCalendarError(res);
  }
};
