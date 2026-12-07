export type DiffStatus = 'added' | 'updated' | 'removed' | 'unchanged';

export interface SyncConfig {
  sourceSpreadsheetId: string;
  sourceGid: string;
  targetSpreadsheetId: string;
  targetGid: string;
  calendarId: string;
  syncToCalendar: boolean;
  syncAllTabs: boolean;
  selectedTabNames: string[];
}

export interface SourceTabInfo {
  sheetId: number;
  title: string;
  rowCount: number;
  eventCount: number;
  headers: string[];
}

export interface ParsedActivity {
  syncKey: string;
  sourceTab: string;
  date: string; // Normalized YYYY-MM-DD when parseable, otherwise raw string
  endDate?: string;
  time: string;
  title: string;
  location: string;
  organizer: string;
  notes: string;
  rawRowIndex: number;
}

export interface SyncedLedgerRow {
  syncKey: string;
  status: DiffStatus;
  sourceTab: string;
  date: string;
  endDate?: string;
  time: string;
  title: string;
  location: string;
  organizer: string;
  notes: string;
  previousDate?: string;
  previousTime?: string;
  previousTitle?: string;
  previousLocation?: string;
  previousOrganizer?: string;
  previousNotes?: string;
  syncedAt: string;
}

export interface GoogleCalendarEvent {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  start: {
    date?: string;
    dateTime?: string;
    timeZone?: string;
  };
  end: {
    date?: string;
    dateTime?: string;
    timeZone?: string;
  };
  htmlLink?: string;
  updated?: string;
  status?: string;
  colorId?: string;
  extendedProperties?: {
    private?: Record<string, string>;
  };
}

export interface CalendarSyncAction {
  type: 'create' | 'update' | 'delete';
  syncKey: string;
  existingEventId?: string;
  title: string;
  date: string;
  endDate?: string;
  time: string;
  location: string;
  description: string;
  previousTitle?: string;
  sourceTab: string;
}

export interface SyncPreviewPlan {
  generatedAt: string;
  sourceTitle: string;
  targetTitle: string;
  targetTabTitle: string;
  targetTabSheetId: number;
  sourceTabs: SourceTabInfo[];
  sourceActivities: ParsedActivity[];
  ledgerRows: SyncedLedgerRow[];
  counts: {
    added: number;
    updated: number;
    removed: number;
    unchanged: number;
  };
  calendarActions: CalendarSyncAction[];
  calendarCounts: {
    create: number;
    update: number;
    delete: number;
    skippedNoDate: number;
  };
}

export interface SyncHistoryEntry {
  id: string;
  timestamp: string;
  added: number;
  updated: number;
  removed: number;
  unchanged: number;
  calendarCreated: number;
  calendarUpdated: number;
  calendarDeleted: number;
  tabsProcessed: number;
}

export interface EventDraft {
  id?: string;
  summary: string;
  date: string;
  startTime: string;
  endTime: string;
  allDay: boolean;
  location: string;
  description: string;
}
