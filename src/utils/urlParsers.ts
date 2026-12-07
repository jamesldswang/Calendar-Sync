import { SyncConfig } from '../types/calendar';

export const DEFAULT_CALENDAR_ENCODED =
  'YWNjNzRiZDkzOTNkZDkyOGE2ZjhjYjBlNTE3N2Q2ODVhYWNiNTA4ZTdiNWU4MTkwMDQ3MjRjZWRkODc0OTQxMEBncm91cC5jYWxlbmRhci5nb29nbGUuY29t';

export const decodeBase64CalendarId = (encoded: string): string => {
  try {
    const cleaned = encoded.trim().replace(/-/g, '+').replace(/_/g, '/');
    const padded = cleaned + '='.repeat((4 - (cleaned.length % 4)) % 4);
    const decoded = atob(padded);
    if (decoded.includes('@')) {
      return decoded;
    }
    return encoded.trim();
  } catch {
    return encoded.trim();
  }
};

export const DEFAULT_SYNC_CONFIG: SyncConfig = {
  sourceSpreadsheetId: 'LjK3hG2HUFHU_w',
  sourceGid: '1632238887',
  targetSpreadsheetId: '1Xp9GBr1zqJ12jRTfwyHYrbMU6UoTIYr29z_9LrdU',
  targetGid: '1648251831',
  calendarId: decodeBase64CalendarId(DEFAULT_CALENDAR_ENCODED),
  syncToCalendar: true,
  syncAllTabs: true,
  selectedTabNames: [],
};

export const parseSpreadsheetInput = (
  raw: string
): { spreadsheetId: string; gid?: string } => {
  const trimmed = raw.trim();
  if (!trimmed) return { spreadsheetId: '' };

  let gid: string | undefined;
  const gidMatch = trimmed.match(/[?&#]gid=(\d+)/i);
  if (gidMatch) {
    gid = gidMatch[1];
  }

  // Full Google Sheets URL: https://docs.google.com/spreadsheets/d/{ID}/...
  const fullUrlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (fullUrlMatch) {
    return { spreadsheetId: fullUrlMatch[1], gid };
  }

  // Partial pasted snippet: {ID}/edit?gid=...
  const partialMatch = trimmed.match(/^([a-zA-Z0-9_-]+)(?:\/edit|[?#]|$)/);
  if (partialMatch) {
    return { spreadsheetId: partialMatch[1], gid };
  }

  return { spreadsheetId: trimmed, gid };
};

export const parseCalendarInput = (raw: string): string => {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Direct email / primary calendar ID
  if (trimmed === 'primary' || trimmed.includes('@')) {
    return trimmed;
  }

  // Calendar settings URL: .../settings/calendar/{base64}
  const settingsMatch = trimmed.match(/\/settings\/calendar\/([A-Za-z0-9+/_=-]+)/);
  if (settingsMatch) {
    return decodeBase64CalendarId(settingsMatch[1]);
  }

  // Calendar embed / cid URL: ?cid={base64} or ?src={email}
  const cidMatch = trimmed.match(/[?&]cid=([A-Za-z0-9+/_=%-]+)/);
  if (cidMatch) {
    return decodeBase64CalendarId(decodeURIComponent(cidMatch[1]));
  }
  const srcMatch = trimmed.match(/[?&]src=([^&]+)/);
  if (srcMatch) {
    return decodeURIComponent(srcMatch[1]);
  }

  // Raw base64 string
  return decodeBase64CalendarId(trimmed);
};

export const formatTaipeiTimestamp = (date: Date = new Date()): string => {
  const parts = new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}/${get('month')}/${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`;
};

export const isLikelyTruncatedSpreadsheetId = (id: string): boolean => {
  const clean = id.trim();
  return clean.length > 0 && clean.length < 30;
};

export const inferYearFromTabName = (tabName: string): number => {
  // Western year e.g. 2026
  const westMatch = tabName.match(/(20\d{2})/);
  if (westMatch) return parseInt(westMatch[1], 10);

  // ROC year e.g. 115年 -> 2026
  const rocMatch = tabName.match(/(1[012]\d)\s*年/);
  if (rocMatch) return parseInt(rocMatch[1], 10) + 1911;

  return new Date().getFullYear();
};

const pad2 = (n: number) => String(n).padStart(2, '0');

export const parseSingleDateString = (
  raw: string,
  fallbackYear: number
): string | null => {
  const cleaned = raw
    .trim()
    .replace(/（[^）]*）|\([^)]*\)/g, '') // Remove weekday in parentheses e.g. (日)
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return null;

  // YYYY/MM/DD or YYYY-MM-DD or YYYY.MM.DD
  const ymd = cleaned.match(/^(20\d{2})[/\-.](\d{1,2})[/\-.](\d{1,2})/);
  if (ymd) {
    const y = parseInt(ymd[1], 10);
    const m = parseInt(ymd[2], 10);
    const d = parseInt(ymd[3], 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  // YYYY年MM月DD日
  const ymdZh = cleaned.match(/^(20\d{2})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日?/);
  if (ymdZh) {
    const y = parseInt(ymdZh[1], 10);
    const m = parseInt(ymdZh[2], 10);
    const d = parseInt(ymdZh[3], 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  // ROC year 115/12/15 or 115年12月15日
  const roc = cleaned.match(/^(1[012]\d)[/\-.年]\s*(\d{1,2})[/\-.月]\s*(\d{1,2})/);
  if (roc) {
    const y = parseInt(roc[1], 10) + 1911;
    const m = parseInt(roc[2], 10);
    const d = parseInt(roc[3], 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  // MM/DD or MM-DD
  const md = cleaned.match(/^(\d{1,2})[/\-.](\d{1,2})$/);
  if (md) {
    const m = parseInt(md[1], 10);
    const d = parseInt(md[2], 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${fallbackYear}-${pad2(m)}-${pad2(d)}`;
    }
  }

  // MM月DD日
  const mdZh = cleaned.match(/^(\d{1,2})\s*月\s*(\d{1,2})\s*日?/);
  if (mdZh) {
    const m = parseInt(mdZh[1], 10);
    const d = parseInt(mdZh[2], 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${fallbackYear}-${pad2(m)}-${pad2(d)}`;
    }
  }

  return null;
};

export const parseDateField = (
  raw: string,
  tabName: string
): { date: string; endDate?: string } => {
  const trimmed = raw.trim();
  if (!trimmed) return { date: '' };

  const fallbackYear = inferYearFromTabName(tabName);

  // Check for date range e.g. 2026/12/15-2026/12/17 or 12/15~12/17 or 12/15 - 17
  const rangeParts = trimmed.split(/\s*[~～–—]\s*|\s+-\s+/);
  if (rangeParts.length === 2) {
    const start = parseSingleDateString(rangeParts[0], fallbackYear);
    if (start) {
      const startYear = parseInt(start.slice(0, 4), 10);
      const startMonth = start.slice(5, 7);
      let end = parseSingleDateString(rangeParts[1], startYear);
      if (!end && /^\d{1,2}$/.test(rangeParts[1].trim())) {
        end = `${startYear}-${startMonth}-${pad2(parseInt(rangeParts[1].trim(), 10))}`;
      }
      return { date: start, endDate: end && end !== start ? end : undefined };
    }
  }

  const single = parseSingleDateString(trimmed, fallbackYear);
  if (single) {
    return { date: single };
  }

  return { date: trimmed };
};

export const parseTimeRange = (
  rawTime: string
): { startTime?: string; endTime?: string } => {
  const cleaned = rawTime
    .trim()
    .replace(/：/g, ':')
    .replace(/～|–|—|至|到/g, '-');

  if (!cleaned || /全天|整天|all\s*day/i.test(cleaned)) {
    return {};
  }

  const normalizeClock = (segment: string): string | null => {
    const isPm = /下午|晚上|晚間|pm/i.test(segment);
    const isAm = /上午|早上|清晨|am/i.test(segment);
    const m = segment.match(/(\d{1,2})(?::(\d{2}))?/);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const min = m[2] ? parseInt(m[2], 10) : 0;
    if (isPm && h < 12) h += 12;
    if (isAm && h === 12) h = 0;
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return `${pad2(h)}:${pad2(min)}`;
  };

  const parts = cleaned.split('-').map((p) => p.trim());
  if (parts.length >= 2) {
    const s = normalizeClock(parts[0]);
    const e = normalizeClock(parts[1]);
    if (s && e) return { startTime: s, endTime: e };
    if (s) return { startTime: s };
  }

  const single = normalizeClock(cleaned);
  if (single) {
    return { startTime: single };
  }

  return {};
};

export const isIsoDate = (value: string): boolean => {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
};

export const addDaysIso = (isoDate: string, days: number): string => {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
};

export const addOneHour = (hhmm: string): string => {
  const [h, m] = hhmm.split(':').map(Number);
  const nextH = Math.min(23, h + 1);
  return `${pad2(nextH)}:${pad2(m)}`;
};
