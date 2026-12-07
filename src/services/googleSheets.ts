import {
  ParsedActivity,
  SourceTabInfo,
  SyncedLedgerRow,
} from '../types/calendar';
import {
  inferYearFromTabName,
  isLikelyTruncatedSpreadsheetId,
  parseDateField,
  parseSingleDateString,
} from '../utils/urlParsers';

export interface SheetMetadata {
  spreadsheetId: string;
  title: string;
  sheets: Array<{
    sheetId: number;
    title: string;
    rowCount: number;
    columnCount: number;
  }>;
}

export class WorkspaceApiError extends Error {
  status: number;
  isAuthError: boolean;
  isNotFound: boolean;
  isForbidden: boolean;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'WorkspaceApiError';
    this.status = status;
    this.isAuthError = status === 401;
    this.isForbidden = status === 403;
    this.isNotFound = status === 404;
  }
}

const SHEETS_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

const quoteSheetName = (title: string): string => {
  return `'${title.replace(/'/g, "''")}'`;
};

const handleSheetsError = async (
  res: Response,
  label: string,
  spreadsheetId: string
): Promise<never> => {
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
    const hint = isLikelyTruncatedSpreadsheetId(spreadsheetId)
      ? `（偵測到試算表 ID「${spreadsheetId}」長度僅 ${spreadsheetId.length} 字元，可能複製不完整，請至「連線與設定」貼上完整 Google Sheets 網址）`
      : `（請確認「連線與設定」中的試算表網址是否正確）`;
    throw new WorkspaceApiError(`找不到「${label}」試算表${hint}`, 404);
  }
  if (res.status === 403) {
    throw new WorkspaceApiError(
      `沒有存取「${label}」試算表的權限，請確認您的 Google 帳號已被共用編輯或檢視權限。${detail ? ` (${detail})` : ''}`,
      403
    );
  }

  throw new WorkspaceApiError(
    `讀取「${label}」時發生錯誤 (${res.status})：${detail}`,
    res.status
  );
};

export const fetchSpreadsheetMetadata = async (
  token: string,
  spreadsheetId: string,
  label: string
): Promise<SheetMetadata> => {
  const cleanId = spreadsheetId.trim();
  if (!cleanId) {
    throw new WorkspaceApiError(`尚未設定「${label}」試算表 ID。`, 400);
  }

  const url = `${SHEETS_BASE}/${encodeURIComponent(cleanId)}?fields=spreadsheetId,properties.title,sheets.properties(sheetId,title,gridProperties)`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    await handleSheetsError(res, label, cleanId);
  }

  const data = await res.json();
  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || label,
    sheets: (data.sheets || []).map((s: any) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title ?? '未命名工作表',
      rowCount: s.properties?.gridProperties?.rowCount ?? 1000,
      columnCount: s.properties?.gridProperties?.columnCount ?? 26,
    })),
  };
};

interface DetectedColumns {
  headerRowIdx: number;
  dateCol: number;
  endDateCol: number;
  timeCol: number;
  titleCol: number;
  locationCol: number;
  organizerCol: number;
  notesCol: number;
  headers: string[];
}

const HEADER_PATTERNS = {
  date: /^(日期|活動日期|開始日期|開始|date|start\s*date|時間日期|年月日)$/i,
  dateLoose: /(日期|date|時間\/日期)/i,
  endDate: /(結束日期|迄日|end\s*date)/i,
  time: /^(時間|時段|起迄時間|活動時間|time)$/i,
  timeLoose: /(時間|時段|time)/i,
  title: /(活動名稱|活動|項目|主題|名稱|標題|事項|行程|內容|event|title|activity|subject|summary)/i,
  location: /(地點|場所|位置|會場|地址|location|venue|place)/i,
  organizer: /(主辦|負責|單位|承辦|對象|支會|組別|聯絡人|organizer|host|owner|department)/i,
  notes: /(備註|說明|詳情|注意事項|連結|note|remark|description|detail)/i,
};

const detectColumns = (rows: string[][]): DetectedColumns | null => {
  const scanLimit = Math.min(rows.length, 8);
  for (let r = 0; r < scanLimit; r++) {
    const row = rows[r].map((cell) => (cell || '').trim());
    if (row.filter(Boolean).length < 2) continue;

    let dateCol = -1;
    let endDateCol = -1;
    let timeCol = -1;
    let titleCol = -1;
    let locationCol = -1;
    let organizerCol = -1;
    let notesCol = -1;

    row.forEach((cell, idx) => {
      if (!cell) return;
      if (dateCol === -1 && HEADER_PATTERNS.date.test(cell)) dateCol = idx;
      else if (endDateCol === -1 && HEADER_PATTERNS.endDate.test(cell))
        endDateCol = idx;
      else if (timeCol === -1 && HEADER_PATTERNS.time.test(cell))
        timeCol = idx;
      else if (titleCol === -1 && HEADER_PATTERNS.title.test(cell))
        titleCol = idx;
      else if (locationCol === -1 && HEADER_PATTERNS.location.test(cell))
        locationCol = idx;
      else if (organizerCol === -1 && HEADER_PATTERNS.organizer.test(cell))
        organizerCol = idx;
      else if (notesCol === -1 && HEADER_PATTERNS.notes.test(cell))
        notesCol = idx;
    });

    // Second pass with looser date/time match
    if (dateCol === -1) {
      row.forEach((cell, idx) => {
        if (
          dateCol === -1 &&
          idx !== endDateCol &&
          HEADER_PATTERNS.dateLoose.test(cell)
        ) {
          dateCol = idx;
        }
      });
    }
    if (timeCol === -1) {
      row.forEach((cell, idx) => {
        if (
          timeCol === -1 &&
          idx !== dateCol &&
          HEADER_PATTERNS.timeLoose.test(cell)
        ) {
          timeCol = idx;
        }
      });
    }

    if (dateCol !== -1 || titleCol !== -1) {
      return {
        headerRowIdx: r,
        dateCol,
        endDateCol,
        timeCol,
        titleCol,
        locationCol,
        organizerCol,
        notesCol,
        headers: row,
      };
    }
  }
  return null;
};

const normalizeKeyPart = (s: string): string =>
  s
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

export const parseTabRowsToActivities = (
  tabName: string,
  rows: string[][]
): { activities: ParsedActivity[]; headers: string[] } => {
  if (!rows || rows.length === 0) {
    return { activities: [], headers: [] };
  }

  const detected = detectColumns(rows);
  const activities: ParsedActivity[] = [];
  const seenKeys = new Map<string, number>();

  const makeUniqueKey = (base: string): string => {
    const count = seenKeys.get(base) ?? 0;
    seenKeys.set(base, count + 1);
    return count === 0 ? base : `${base}#${count + 1}`;
  };

  if (detected) {
    const startIdx = detected.headerRowIdx + 1;
    let lastDate = '';

    for (let r = startIdx; r < rows.length; r++) {
      const row = rows[r] || [];
      const nonEmpty = row.map((c) => (c || '').trim()).filter(Boolean);
      if (nonEmpty.length === 0) continue;

      const rawDate =
        detected.dateCol >= 0 ? (row[detected.dateCol] || '').trim() : '';
      const rawEndDate =
        detected.endDateCol >= 0 ? (row[detected.endDateCol] || '').trim() : '';
      const rawTime =
        detected.timeCol >= 0 ? (row[detected.timeCol] || '').trim() : '';
      let title =
        detected.titleCol >= 0 ? (row[detected.titleCol] || '').trim() : '';
      const location =
        detected.locationCol >= 0
          ? (row[detected.locationCol] || '').trim()
          : '';
      const organizer =
        detected.organizerCol >= 0
          ? (row[detected.organizerCol] || '').trim()
          : '';
      const notes =
        detected.notesCol >= 0 ? (row[detected.notesCol] || '').trim() : '';

      // If no explicit title column matched, take first unused non-empty text column
      if (!title) {
        const usedCols = new Set([
          detected.dateCol,
          detected.endDateCol,
          detected.timeCol,
          detected.locationCol,
          detected.organizerCol,
          detected.notesCol,
        ]);
        const fallbackTexts = row
          .map((cell, idx) => (usedCols.has(idx) ? '' : (cell || '').trim()))
          .filter(Boolean);
        title = fallbackTexts.join(' / ');
      }

      if (!title && !rawDate) continue;
      if (!title) continue;

      // Skip repeated header rows or divider rows
      if (
        HEADER_PATTERNS.title.test(title) &&
        (!rawDate || HEADER_PATTERNS.dateLoose.test(rawDate))
      ) {
        continue;
      }

      const parsedDate = parseDateField(rawDate, tabName);
      let date = parsedDate.date;
      let endDate = parsedDate.endDate;

      if (rawEndDate) {
        const parsedEnd = parseSingleDateString(
          rawEndDate,
          inferYearFromTabName(tabName)
        );
        if (parsedEnd) endDate = parsedEnd;
      }

      // Inherit merged date cell from previous row when date cell is blank
      if (!date && lastDate) {
        date = lastDate;
      } else if (date) {
        lastDate = date;
      }

      // Collect any extra unmapped columns into notes if notes is empty
      const mappedCols = new Set([
        detected.dateCol,
        detected.endDateCol,
        detected.timeCol,
        detected.titleCol,
        detected.locationCol,
        detected.organizerCol,
        detected.notesCol,
      ]);
      const extraDetails = row
        .map((cell, idx) => {
          if (mappedCols.has(idx)) return '';
          const val = (cell || '').trim();
          if (!val) return '';
          const hdr = detected.headers[idx];
          return hdr ? `${hdr}: ${val}` : val;
        })
        .filter(Boolean)
        .join('；');

      const combinedNotes = [notes, extraDetails].filter(Boolean).join('；');

      const baseKey = `${normalizeKeyPart(tabName)}|${normalizeKeyPart(date || `row-${r + 1}`)}|${normalizeKeyPart(title)}`;
      const syncKey = makeUniqueKey(baseKey);

      activities.push({
        syncKey,
        sourceTab: tabName,
        date,
        endDate,
        time: rawTime,
        title,
        location,
        organizer,
        notes: combinedNotes,
        rawRowIndex: r + 1,
      });
    }

    return { activities, headers: detected.headers.filter(Boolean) };
  }

  // Fallback parser for headerless or date-leading sheets
  const fallbackYear = inferYearFromTabName(tabName);
  for (let r = 0; r < rows.length; r++) {
    const row = (rows[r] || []).map((c) => (c || '').trim());
    const nonEmpty = row.filter(Boolean);
    if (nonEmpty.length === 0) continue;

    // Look for a date-like cell in columns 0..2
    let dateIdx = -1;
    let parsedDate = '';
    for (let c = 0; c < Math.min(row.length, 3); c++) {
      const candidate = parseSingleDateString(row[c], fallbackYear);
      if (candidate) {
        dateIdx = c;
        parsedDate = candidate;
        break;
      }
    }

    if (dateIdx !== -1) {
      const rest = row.filter((_, idx) => idx !== dateIdx && Boolean(row[idx]));
      if (rest.length === 0) continue;
      const title = rest[0];
      const notes = rest.slice(1).join('；');
      const baseKey = `${normalizeKeyPart(tabName)}|${normalizeKeyPart(parsedDate)}|${normalizeKeyPart(title)}`;
      activities.push({
        syncKey: makeUniqueKey(baseKey),
        sourceTab: tabName,
        date: parsedDate,
        time: '',
        title,
        location: '',
        organizer: '',
        notes,
        rawRowIndex: r + 1,
      });
    }
  }

  return { activities, headers: [] };
};

export const readAllSourceTabs = async (
  token: string,
  spreadsheetId: string,
  selectedTabNames?: string[]
): Promise<{
  title: string;
  tabs: SourceTabInfo[];
  activities: ParsedActivity[];
}> => {
  const meta = await fetchSpreadsheetMetadata(
    token,
    spreadsheetId,
    '台北活動一覽'
  );

  const sheetsToRead =
    selectedTabNames && selectedTabNames.length > 0
      ? meta.sheets.filter((s) => selectedTabNames.includes(s.title))
      : meta.sheets;

  if (sheetsToRead.length === 0) {
    return { title: meta.title, tabs: [], activities: [] };
  }

  const params = new URLSearchParams();
  sheetsToRead.forEach((s) => {
    params.append('ranges', `${quoteSheetName(s.title)}!A1:Z500`);
  });
  params.set('valueRenderOption', 'FORMATTED_VALUE');

  const url = `${SHEETS_BASE}/${encodeURIComponent(meta.spreadsheetId)}/values:batchGet?${params.toString()}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    await handleSheetsError(res, '台北活動一覽', meta.spreadsheetId);
  }

  const data = await res.json();
  const valueRanges: Array<{ range?: string; values?: string[][] }> =
    data.valueRanges || [];

  const tabs: SourceTabInfo[] = [];
  const allActivities: ParsedActivity[] = [];

  sheetsToRead.forEach((sheet, idx) => {
    const rawRows = valueRanges[idx]?.values || [];
    const { activities, headers } = parseTabRowsToActivities(
      sheet.title,
      rawRows
    );

    tabs.push({
      sheetId: sheet.sheetId,
      title: sheet.title,
      rowCount: rawRows.length,
      eventCount: activities.length,
      headers,
    });
    allActivities.push(...activities);
  });

  return {
    title: meta.title,
    tabs,
    activities: allActivities,
  };
};

export interface TargetLedgerReadResult {
  spreadsheetTitle: string;
  targetSheetId: number;
  targetSheetTitle: string;
  existingRows: SyncedLedgerRow[];
  lastSyncedAt?: string;
}

const MANAGED_HEADERS = [
  '來源工作表',
  '日期',
  '時間',
  '活動名稱',
  '地點',
  '主辦/負責',
  '備註',
  '變更狀態',
  '同步時間',
  '同步識別碼',
];

const extractLatestValue = (cell: string): string => {
  const trimmed = (cell || '').trim();
  if (!trimmed) return '';
  // When a cell contains "oldValue\nnewValue" from a previous update, the latest line is the active value
  if (trimmed.includes('\n')) {
    const lines = trimmed
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    return lines[lines.length - 1] || trimmed;
  }
  return trimmed;
};

export const readTargetLedger = async (
  token: string,
  spreadsheetId: string,
  targetGid?: string
): Promise<TargetLedgerReadResult> => {
  const meta = await fetchSpreadsheetMetadata(
    token,
    spreadsheetId,
    '三峽支會 Calendar'
  );

  const numericGid = targetGid ? parseInt(targetGid, 10) : NaN;
  const targetSheet =
    (!Number.isNaN(numericGid)
      ? meta.sheets.find((s) => s.sheetId === numericGid)
      : undefined) || meta.sheets[0];

  if (!targetSheet) {
    throw new WorkspaceApiError('目標試算表中找不到任何工作表。', 404);
  }

  const range = `${quoteSheetName(targetSheet.title)}!A1:L1000`;
  const url = `${SHEETS_BASE}/${encodeURIComponent(meta.spreadsheetId)}/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    await handleSheetsError(res, '三峽支會 Calendar', meta.spreadsheetId);
  }

  const data = await res.json();
  const rows: string[][] = data.values || [];

  // Check if this sheet already uses our managed format
  let headerIdx = -1;
  let lastSyncedAt: string | undefined;

  for (let i = 0; i < Math.min(rows.length, 5); i++) {
    const rowText = (rows[i] || []).join(' ');
    const syncTimeMatch = rowText.match(
      /最後同步時間[：:]\s*(\d{4}\/\d{2}\/\d{2}\s+\d{2}:\d{2}:\d{2})/
    );
    if (syncTimeMatch) {
      lastSyncedAt = syncTimeMatch[1];
    }
    const cols = (rows[i] || []).map((c) => (c || '').trim());
    if (cols.includes('同步識別碼') || (cols[0] === '來源工作表' && cols[3] === '活動名稱')) {
      headerIdx = i;
      break;
    }
  }

  const existingRows: SyncedLedgerRow[] = [];

  if (headerIdx !== -1) {
    const headerRow = rows[headerIdx].map((c) => (c || '').trim());
    const idxOf = (name: string, fallback: number) => {
      const found = headerRow.indexOf(name);
      return found >= 0 ? found : fallback;
    };

    const cTab = idxOf('來源工作表', 0);
    const cDate = idxOf('日期', 1);
    const cTime = idxOf('時間', 2);
    const cTitle = idxOf('活動名稱', 3);
    const cLoc = idxOf('地點', 4);
    const cOrg = idxOf('主辦/負責', 5);
    const cNotes = idxOf('備註', 6);
    const cStatus = idxOf('變更狀態', 7);
    const cSyncAt = idxOf('同步時間', 8);
    const cKey = idxOf('同步識別碼', 9);

    for (let r = headerIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const title = extractLatestValue(row[cTitle] || '');
      const dateRaw = extractLatestValue(row[cDate] || '');
      const sourceTab = (row[cTab] || '').trim();
      if (!title && !dateRaw) continue;

      const statusText = (row[cStatus] || '').trim();
      const status: SyncedLedgerRow['status'] =
        statusText.includes('移除') || statusText.includes('刪除')
          ? 'removed'
          : statusText.includes('更新')
            ? 'updated'
            : statusText.includes('新增')
              ? 'added'
              : 'unchanged';

      const syncKey =
        (row[cKey] || '').trim() ||
        `${normalizeKeyPart(sourceTab)}|${normalizeKeyPart(dateRaw)}|${normalizeKeyPart(title)}`;

      existingRows.push({
        syncKey,
        status,
        sourceTab,
        date: dateRaw,
        time: extractLatestValue(row[cTime] || ''),
        title,
        location: extractLatestValue(row[cLoc] || ''),
        organizer: extractLatestValue(row[cOrg] || ''),
        notes: extractLatestValue(row[cNotes] || ''),
        syncedAt: (row[cSyncAt] || '').trim() || lastSyncedAt || '',
      });
    }
  } else if (rows.length > 0) {
    // First time reading an unmanaged target sheet: parse its existing activities so we can diff properly!
    const { activities } = parseTabRowsToActivities(targetSheet.title, rows);
    activities.forEach((act) => {
      existingRows.push({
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
        syncedAt: '',
      });
    });
  }

  return {
    spreadsheetTitle: meta.title,
    targetSheetId: targetSheet.sheetId,
    targetSheetTitle: targetSheet.title,
    existingRows,
    lastSyncedAt,
  };
};

// Color palette for Google Sheets API (0..1 float RGB)
const COLOR_WHITE = { red: 1, green: 1, blue: 1 };
const COLOR_SLATE_DARK = { red: 0.059, green: 0.09, blue: 0.165 }; // #0F172A
const COLOR_SLATE_MUTED = { red: 0.392, green: 0.455, blue: 0.545 }; // #64748B
const COLOR_HEADER_BG = { red: 0.118, green: 0.161, blue: 0.231 }; // #1E293B
const COLOR_BANNER_BG = { red: 0.945, green: 0.961, blue: 0.976 }; // #F1F5F9
const COLOR_PINK_BG = { red: 0.988, green: 0.906, blue: 0.953 }; // #FCE7F3 (粉紅色底色)
const COLOR_PINK_TEXT = { red: 0.859, green: 0.153, blue: 0.467 }; // #DB2777 (粉紅色文字/底線)
const COLOR_RED_TEXT = { red: 0.863, green: 0.149, blue: 0.149 }; // #DC2626 (紅色更新文字)
const COLOR_REMOVED_BG = { red: 0.945, green: 0.961, blue: 0.976 }; // #F1F5F9

const buildPlainCell = (
  value: string,
  backgroundColor: { red: number; green: number; blue: number },
  textFormat: Record<string, unknown>,
  wrapStrategy = 'WRAP'
) => ({
  userEnteredValue: { stringValue: value },
  userEnteredFormat: {
    backgroundColor,
    verticalAlignment: 'MIDDLE',
    wrapStrategy,
    textFormat,
  },
});

const buildDiffCell = (
  currentVal: string,
  previousVal: string | undefined,
  status: SyncedLedgerRow['status']
) => {
  if (status === 'added') {
    // 新增：粉紅色底線 + 淡粉底色
    return buildPlainCell(currentVal, COLOR_PINK_BG, {
      foregroundColor: COLOR_PINK_TEXT,
      underline: true,
      bold: false,
      fontSize: 10,
    });
  }

  if (status === 'removed') {
    // 移除：刪除線
    return buildPlainCell(currentVal, COLOR_REMOVED_BG, {
      foregroundColor: COLOR_SLATE_MUTED,
      strikethrough: true,
      fontSize: 10,
    });
  }

  if (status === 'updated') {
    const oldClean = (previousVal || '').trim();
    const newClean = (currentVal || '').trim();

    if (oldClean && oldClean !== newClean) {
      // 更新且此欄位有變動：舊內容以刪除線表示 + 新內容以紅色表示，搭配粉紅色底色
      const combined = `${oldClean}\n${newClean || '（已清空）'}`;
      return {
        userEnteredValue: { stringValue: combined },
        userEnteredFormat: {
          backgroundColor: COLOR_PINK_BG,
          verticalAlignment: 'MIDDLE',
          wrapStrategy: 'WRAP',
          textFormat: {
            foregroundColor: COLOR_RED_TEXT,
            fontSize: 10,
          },
        },
        textFormatRuns: [
          {
            startIndex: 0,
            format: {
              foregroundColor: COLOR_SLATE_MUTED,
              strikethrough: true,
              bold: false,
              fontSize: 10,
            },
          },
          {
            startIndex: oldClean.length + 1,
            format: {
              foregroundColor: COLOR_RED_TEXT,
              strikethrough: false,
              bold: true,
              fontSize: 10,
            },
          },
        ],
      };
    }

    // 更新列中未異動欄位：粉紅底色 + 紅色文字以清楚標示整列更新
    return buildPlainCell(currentVal, COLOR_PINK_BG, {
      foregroundColor: COLOR_RED_TEXT,
      bold: false,
      fontSize: 10,
    });
  }

  // 未變更
  return buildPlainCell(currentVal, COLOR_WHITE, {
    foregroundColor: COLOR_SLATE_DARK,
    fontSize: 10,
  });
};

const statusLabelMap: Record<SyncedLedgerRow['status'], string> = {
  added: '新增（粉紅底線）',
  updated: '已更新（刪除線／紅字）',
  removed: '已移除（刪除線）',
  unchanged: '無變更',
};

export const writeFormattedTargetLedger = async (
  token: string,
  spreadsheetId: string,
  targetSheetId: number,
  rows: SyncedLedgerRow[],
  syncedAt: string
): Promise<void> => {
  const totalRowsNeeded = Math.max(rows.length + 5, 50);

  const bannerCells = [
    buildPlainCell(
      '三峽支會行事曆（同步自：台北活動一覽）',
      COLOR_BANNER_BG,
      { foregroundColor: COLOR_SLATE_DARK, bold: true, fontSize: 11 },
      'OVERFLOW_CELL'
    ),
    buildPlainCell('', COLOR_BANNER_BG, { fontSize: 10 }),
    buildPlainCell('', COLOR_BANNER_BG, { fontSize: 10 }),
    buildPlainCell(
      `最後同步時間：${syncedAt}`,
      COLOR_BANNER_BG,
      { foregroundColor: COLOR_RED_TEXT, bold: true, fontSize: 10 },
      'OVERFLOW_CELL'
    ),
    buildPlainCell('', COLOR_BANNER_BG, { fontSize: 10 }),
    buildPlainCell(
      '圖例：新增＝粉紅底線｜更新＝舊內容刪除線＋粉紅底色紅字｜移除＝刪除線',
      COLOR_BANNER_BG,
      { foregroundColor: COLOR_SLATE_MUTED, fontSize: 9 },
      'OVERFLOW_CELL'
    ),
    buildPlainCell('', COLOR_BANNER_BG, { fontSize: 9 }),
    buildPlainCell('', COLOR_BANNER_BG, { fontSize: 9 }),
    buildPlainCell('', COLOR_BANNER_BG, { fontSize: 9 }),
    buildPlainCell('', COLOR_BANNER_BG, { fontSize: 9 }),
  ];

  const headerCells = MANAGED_HEADERS.map((hdr) =>
    buildPlainCell(
      hdr,
      COLOR_HEADER_BG,
      { foregroundColor: COLOR_WHITE, bold: true, fontSize: 10 },
      'CLIP'
    )
  );

  const dataRowPayloads = rows.map((row) => {
    const dateDisplay = row.endDate ? `${row.date} ~ ${row.endDate}` : row.date;
    const statusText = statusLabelMap[row.status];

    const statusFormat =
      row.status === 'added'
        ? { foregroundColor: COLOR_PINK_TEXT, underline: true, bold: true, fontSize: 10 }
        : row.status === 'updated'
          ? { foregroundColor: COLOR_RED_TEXT, bold: true, fontSize: 10 }
          : row.status === 'removed'
            ? { foregroundColor: COLOR_SLATE_MUTED, strikethrough: true, fontSize: 10 }
            : { foregroundColor: COLOR_SLATE_MUTED, fontSize: 10 };

    const rowBg =
      row.status === 'added' || row.status === 'updated'
        ? COLOR_PINK_BG
        : row.status === 'removed'
          ? COLOR_REMOVED_BG
          : COLOR_WHITE;

    return {
      values: [
        buildPlainCell(row.sourceTab, rowBg, {
          foregroundColor:
            row.status === 'removed' ? COLOR_SLATE_MUTED : COLOR_SLATE_DARK,
          strikethrough: row.status === 'removed',
          fontSize: 10,
        }),
        buildDiffCell(dateDisplay, row.previousDate, row.status),
        buildDiffCell(row.time || '全天', row.previousTime, row.status),
        buildDiffCell(row.title, row.previousTitle, row.status),
        buildDiffCell(row.location, row.previousLocation, row.status),
        buildDiffCell(row.organizer, row.previousOrganizer, row.status),
        buildDiffCell(row.notes, row.previousNotes, row.status),
        buildPlainCell(statusText, rowBg, statusFormat),
        buildPlainCell(row.syncedAt || syncedAt, rowBg, {
          foregroundColor:
            row.status === 'updated'
              ? COLOR_RED_TEXT
              : row.status === 'added'
                ? COLOR_PINK_TEXT
                : COLOR_SLATE_MUTED,
          fontSize: 9,
        }),
        buildPlainCell(row.syncKey, rowBg, {
          foregroundColor: COLOR_SLATE_MUTED,
          fontSize: 8,
        }),
      ],
    };
  });

  const requests: any[] = [
    // Ensure grid is large enough
    {
      updateSheetProperties: {
        properties: {
          sheetId: targetSheetId,
          gridProperties: {
            rowCount: totalRowsNeeded,
            columnCount: MANAGED_HEADERS.length + 2,
            frozenRowCount: 2,
          },
        },
        fields:
          'gridProperties.rowCount,gridProperties.columnCount,gridProperties.frozenRowCount',
      },
    },
    // Clear previous values & formatting cleanly
    {
      updateCells: {
        range: {
          sheetId: targetSheetId,
          startRowIndex: 0,
          startColumnIndex: 0,
        },
        fields: 'userEnteredValue,userEnteredFormat,textFormatRuns',
      },
    },
    // Write banner + headers + all formatted rows
    {
      updateCells: {
        range: {
          sheetId: targetSheetId,
          startRowIndex: 0,
          endRowIndex: 2 + dataRowPayloads.length,
          startColumnIndex: 0,
          endColumnIndex: MANAGED_HEADERS.length,
        },
        rows: [
          { values: bannerCells },
          { values: headerCells },
          ...dataRowPayloads,
        ],
        fields: 'userEnteredValue,userEnteredFormat,textFormatRuns',
      },
    },
    // Set sensible column widths for readability
    ...[130, 120, 105, 240, 140, 120, 220, 145, 145, 160].map((px, idx) => ({
      updateDimensionProperties: {
        range: {
          sheetId: targetSheetId,
          dimension: 'COLUMNS',
          startIndex: idx,
          endIndex: idx + 1,
        },
        properties: { pixelSize: px },
        fields: 'pixelSize',
      },
    })),
  ];

  const url = `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId.trim())}:batchUpdate`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ requests }),
  });

  if (!res.ok) {
    await handleSheetsError(res, '三峽支會 Calendar', spreadsheetId);
  }
};
