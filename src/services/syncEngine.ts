import {
  GoogleCalendarEvent,
  ParsedActivity,
  SyncConfig,
  SyncedLedgerRow,
  SyncPreviewPlan,
} from '../types/calendar';
import { formatTaipeiTimestamp } from '../utils/urlParsers';
import {
  buildCalendarSyncActions,
  executeCalendarSyncActions,
  fetchCalendarEvents,
} from './googleCalendar';
import {
  readAllSourceTabs,
  readTargetLedger,
  writeFormattedTargetLedger,
} from './googleSheets';

const normalizeText = (s: string) => s.trim().replace(/\s+/g, ' ');

const buildFuzzyKey = (tab: string, date: string) =>
  `${normalizeText(tab).toLowerCase()}||${normalizeText(date).toLowerCase()}`;

export const computeLedgerDiff = (
  sourceActivities: ParsedActivity[],
  existingRows: SyncedLedgerRow[],
  syncedAt: string
): {
  ledgerRows: SyncedLedgerRow[];
  counts: { added: number; updated: number; removed: number; unchanged: number };
} => {
  // Active (non-removed) existing rows keyed by syncKey
  const existingByKey = new Map<string, SyncedLedgerRow>();
  const existingByTabAndDate = new Map<string, SyncedLedgerRow[]>();
  const alreadyRemovedRows: SyncedLedgerRow[] = [];

  existingRows.forEach((row) => {
    if (row.status === 'removed') {
      alreadyRemovedRows.push(row);
      return;
    }
    existingByKey.set(row.syncKey, row);
    const fk = buildFuzzyKey(row.sourceTab, row.date);
    const arr = existingByTabAndDate.get(fk) || [];
    arr.push(row);
    existingByTabAndDate.set(fk, arr);
  });

  const matchedExistingKeys = new Set<string>();
  const ledgerRows: SyncedLedgerRow[] = [];

  let added = 0;
  let updated = 0;
  let unchanged = 0;

  for (const act of sourceActivities) {
    let prev = existingByKey.get(act.syncKey);

    // If exact key didn't match (e.g., user edited the activity title on the same tab+date),
    // try matching an unmatched row on the same tab+date when there's an unambiguous candidate.
    if (!prev && act.date) {
      const fk = buildFuzzyKey(act.sourceTab, act.date);
      const candidates = (existingByTabAndDate.get(fk) || []).filter(
        (c) => !matchedExistingKeys.has(c.syncKey)
      );
      if (candidates.length === 1) {
        prev = candidates[0];
      }
    }

    if (!prev) {
      added += 1;
      ledgerRows.push({
        syncKey: act.syncKey,
        status: 'added',
        sourceTab: act.sourceTab,
        date: act.date,
        endDate: act.endDate,
        time: act.time,
        title: act.title,
        location: act.location,
        organizer: act.organizer,
        notes: act.notes,
        syncedAt,
      });
      continue;
    }

    matchedExistingKeys.add(prev.syncKey);

    const changedDate = normalizeText(prev.date) !== normalizeText(act.date);
    const changedTime =
      normalizeText(prev.time || '全天') !== normalizeText(act.time || '全天');
    const changedTitle = normalizeText(prev.title) !== normalizeText(act.title);
    const changedLoc =
      normalizeText(prev.location) !== normalizeText(act.location);
    const changedOrg =
      normalizeText(prev.organizer) !== normalizeText(act.organizer);
    const changedNotes = normalizeText(prev.notes) !== normalizeText(act.notes);

    const hasChanged =
      changedDate ||
      changedTime ||
      changedTitle ||
      changedLoc ||
      changedOrg ||
      changedNotes;

    if (hasChanged) {
      updated += 1;
      ledgerRows.push({
        syncKey: act.syncKey,
        status: 'updated',
        sourceTab: act.sourceTab,
        date: act.date,
        endDate: act.endDate,
        time: act.time,
        title: act.title,
        location: act.location,
        organizer: act.organizer,
        notes: act.notes,
        previousDate: changedDate ? prev.date : undefined,
        previousTime: changedTime ? prev.time || '全天' : undefined,
        previousTitle: changedTitle ? prev.title : undefined,
        previousLocation: changedLoc ? prev.location : undefined,
        previousOrganizer: changedOrg ? prev.organizer : undefined,
        previousNotes: changedNotes ? prev.notes : undefined,
        syncedAt,
      });
    } else {
      unchanged += 1;
      ledgerRows.push({
        syncKey: act.syncKey,
        status: 'unchanged',
        sourceTab: act.sourceTab,
        date: act.date,
        endDate: act.endDate,
        time: act.time,
        title: act.title,
        location: act.location,
        organizer: act.organizer,
        notes: act.notes,
        syncedAt: prev.syncedAt || syncedAt,
      });
    }
  }

  // Any previously active row no longer in source becomes 'removed' (rendered with strikethrough)
  let removed = 0;
  existingByKey.forEach((prev, key) => {
    if (!matchedExistingKeys.has(key)) {
      removed += 1;
      ledgerRows.push({
        ...prev,
        status: 'removed',
        syncedAt,
      });
    }
  });

  // Preserve historical removed rows at the bottom (strikethrough record) unless re-added
  const activeKeySet = new Set(ledgerRows.map((r) => r.syncKey));
  alreadyRemovedRows.forEach((oldRemoved) => {
    if (!activeKeySet.has(oldRemoved.syncKey)) {
      ledgerRows.push(oldRemoved);
    }
  });

  // Sort chronologically by date (with removed rows grouped gracefully or kept sorted)
  ledgerRows.sort((a, b) => {
    const aRem = a.status === 'removed' ? 1 : 0;
    const bRem = b.status === 'removed' ? 1 : 0;
    if (aRem !== bRem) return aRem - bRem;
    if (a.date && b.date) return a.date.localeCompare(b.date);
    if (a.date) return -1;
    if (b.date) return 1;
    return a.sourceTab.localeCompare(b.sourceTab);
  });

  return {
    ledgerRows,
    counts: { added, updated, removed, unchanged },
  };
};

export const prepareSyncPlan = async (
  token: string,
  config: SyncConfig
): Promise<SyncPreviewPlan> => {
  const generatedAt = formatTaipeiTimestamp();

  const [sourceData, targetData, calendarData] = await Promise.all([
    readAllSourceTabs(
      token,
      config.sourceSpreadsheetId,
      config.syncAllTabs ? undefined : config.selectedTabNames
    ),
    readTargetLedger(token, config.targetSpreadsheetId, config.targetGid),
    config.syncToCalendar
      ? fetchCalendarEvents(token, config.calendarId)
      : Promise.resolve({
          calendarSummary: '三峽支會行事曆',
          timeZone: 'Asia/Taipei',
          events: [] as GoogleCalendarEvent[],
        }),
  ]);

  const { ledgerRows, counts } = computeLedgerDiff(
    sourceData.activities,
    targetData.existingRows,
    generatedAt
  );

  const calResult = config.syncToCalendar
    ? buildCalendarSyncActions(ledgerRows, calendarData.events, generatedAt)
    : { actions: [], skippedNoDate: 0 };

  return {
    generatedAt,
    sourceTitle: sourceData.title,
    targetTitle: targetData.spreadsheetTitle,
    targetTabTitle: targetData.targetSheetTitle,
    targetTabSheetId: targetData.targetSheetId,
    sourceTabs: sourceData.tabs,
    sourceActivities: sourceData.activities,
    ledgerRows,
    counts,
    calendarActions: calResult.actions,
    calendarCounts: {
      create: calResult.actions.filter((a) => a.type === 'create').length,
      update: calResult.actions.filter((a) => a.type === 'update').length,
      delete: calResult.actions.filter((a) => a.type === 'delete').length,
      skippedNoDate: calResult.skippedNoDate,
    },
  };
};

export interface SyncExecutionResult {
  syncedAt: string;
  calendarCreated: number;
  calendarUpdated: number;
  calendarDeleted: number;
  calendarErrors: string[];
  latestCalendarEvents: GoogleCalendarEvent[];
  calendarSummary: string;
}

export const executeSyncPlan = async (
  token: string,
  config: SyncConfig,
  plan: SyncPreviewPlan,
  onProgress?: (stage: string) => void
): Promise<SyncExecutionResult> => {
  const syncedAt = formatTaipeiTimestamp();

  // Stamp exact execution time onto changed rows
  const finalizedRows = plan.ledgerRows.map((row) =>
    row.status === 'unchanged' ? row : { ...row, syncedAt }
  );

  onProgress?.('正在寫入並套用格式至「三峽支會 Calendar」Google Sheets...');
  await writeFormattedTargetLedger(
    token,
    config.targetSpreadsheetId,
    plan.targetTabSheetId,
    finalizedRows,
    syncedAt
  );

  let calendarCreated = 0;
  let calendarUpdated = 0;
  let calendarDeleted = 0;
  let calendarErrors: string[] = [];

  if (config.syncToCalendar && plan.calendarActions.length > 0) {
    onProgress?.(
      `正在同步 ${plan.calendarActions.length} 筆行程至「三峽支會行事曆」Google 日曆...`
    );
    const calRes = await executeCalendarSyncActions(
      token,
      config.calendarId,
      plan.calendarActions,
      syncedAt,
      (done, total) => {
        onProgress?.(`正在更新 Google 日曆排程 (${done}/${total})...`);
      }
    );
    calendarCreated = calRes.created;
    calendarUpdated = calRes.updated;
    calendarDeleted = calRes.deleted;
    calendarErrors = calRes.errors;
  }

  onProgress?.('正在從 Google 日曆抓取最新排程並即時更新網頁...');
  const latestCal = await fetchCalendarEvents(token, config.calendarId);

  return {
    syncedAt,
    calendarCreated,
    calendarUpdated,
    calendarDeleted,
    calendarErrors,
    latestCalendarEvents: latestCal.events,
    calendarSummary: latestCal.calendarSummary,
  };
};
