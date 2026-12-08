import {
  Attendee,
  AttendeeResponseStatus,
  EventType,
  RGB,
  ReminderItem,
  WorkBlock,
  WorkType,
} from '../types';
import { getNextDistinctColor, hexToRgb, rgbToHex } from './colors';
import { addDays, diffDays, pad2, toDateKey } from './dates';
import { parseRRuleString, ruleToRRuleString } from './recurrence';

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function unescapeIcsText(text: string): string {
  return text
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

function toIcsDate(dateKey: string): string {
  return dateKey.replace(/-/g, '');
}

function toIcsDateTime(dateKey: string, minutes: number): string {
  const clamped = Math.max(0, Math.min(1440, minutes));
  if (clamped === 1440) {
    return `${toIcsDate(addDays(dateKey, 1))}T000000`;
  }
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${toIcsDate(dateKey)}T${pad2(h)}${pad2(m)}00`;
}

function mapPartStatToIcs(status: AttendeeResponseStatus): string {
  switch (status) {
    case 'accepted':
      return 'ACCEPTED';
    case 'declined':
      return 'DECLINED';
    case 'tentative':
      return 'TENTATIVE';
    default:
      return 'NEEDS-ACTION';
  }
}

function mapIcsToPartStat(raw?: string): AttendeeResponseStatus {
  const v = (raw ?? '').toUpperCase();
  if (v === 'ACCEPTED') return 'accepted';
  if (v === 'DECLINED') return 'declined';
  if (v === 'TENTATIVE') return 'tentative';
  return 'needsAction';
}

/**
 * Exports all Work Blocks to RFC 5545 iCalendar (.ics) format compatible
 * with Google Calendar, Apple Calendar, and Outlook.
 */
export function exportBlocksToIcs(
  blocks: WorkBlock[],
  typesMap: Map<string, WorkType>,
  timeZone?: string
): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SpanSlate//Google-Calendar-Compatible Multi-Granularity Calendar//ZH',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  if (timeZone) {
    lines.push(`X-WR-TIMEZONE:${timeZone}`);
  }

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

  for (const b of blocks) {
    if (b.isHoliday) continue;
    const type = typesMap.get(b.typeId);
    const daySpan = Math.max(1, diffDays(b.startDate, b.endDate) + 1);
    const tzParam = b.timeZone || timeZone ? `;TZID=${b.timeZone || timeZone}` : '';

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${b.id}@spanslate.local`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`SUMMARY:${escapeIcsText(b.title)}`);

    if (type) {
      lines.push(`CATEGORIES:${escapeIcsText(type.name)}`);
    }
    if (b.notes) {
      lines.push(`DESCRIPTION:${escapeIcsText(b.notes)}`);
    }
    if (b.location) {
      lines.push(`LOCATION:${escapeIcsText(b.location)}`);
    }
    if (b.meetingUrl) {
      lines.push(`URL:${b.meetingUrl}`);
    }

    // Busy / Free
    lines.push(`TRANSP:${b.busyStatus === 'free' ? 'TRANSPARENT' : 'OPAQUE'}`);
    if (b.visibility === 'public') lines.push('CLASS:PUBLIC');
    else if (b.visibility === 'private') lines.push('CLASS:PRIVATE');

    // Extended SpanSlate / Google Calendar metadata
    if (b.eventType && b.eventType !== 'default') {
      lines.push(`X-SPANSLATE-EVENT-TYPE:${b.eventType}`);
    }
    if (b.completed) {
      lines.push('X-SPANSLATE-COMPLETED:TRUE');
    }
    if (b.workingLocation) {
      lines.push(`X-SPANSLATE-WORKLOC:${b.workingLocation}`);
    }
    if (b.colorOverride) {
      lines.push(`X-SPANSLATE-COLOR:${rgbToHex(b.colorOverride)}`);
    }

    if (b.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${toIcsDate(b.startDate)}`);
      lines.push(`DTEND;VALUE=DATE:${toIcsDate(addDays(b.endDate, 1))}`);
    } else {
      lines.push(`DTSTART${tzParam}:${toIcsDateTime(b.startDate, b.startMin)}`);
      lines.push(`DTEND${tzParam}:${toIcsDateTime(b.startDate, b.endMin)}`);
    }

    // Recurrence
    if (b.recurrence) {
      lines.push(`RRULE:${ruleToRRuleString(b.recurrence, b.startDate)}`);
      if (b.exDates && b.exDates.length > 0) {
        if (b.allDay) {
          lines.push(`EXDATE;VALUE=DATE:${b.exDates.map(toIcsDate).join(',')}`);
        } else {
          lines.push(
            `EXDATE${tzParam}:${b.exDates.map((d) => toIcsDateTime(d, b.startMin)).join(',')}`
          );
        }
      }
    } else if (!b.allDay && daySpan > 1) {
      // Multi-day timed SpanSlate block exported as daily repeating event so Google Calendar renders each day
      lines.push(`RRULE:FREQ=DAILY;COUNT=${daySpan}`);
    }

    // Attendees
    if (b.attendees && b.attendees.length > 0) {
      for (const att of b.attendees) {
        const cn = att.displayName ? `;CN=${escapeIcsText(att.displayName)}` : '';
        const partstat = `;PARTSTAT=${mapPartStatToIcs(att.responseStatus)}`;
        lines.push(`ATTENDEE${cn}${partstat}:mailto:${att.email}`);
      }
    }

    // Reminders -> VALARM
    if (b.reminders && b.reminders.length > 0) {
      for (const rem of b.reminders) {
        lines.push('BEGIN:VALARM');
        lines.push(`ACTION:${rem.method === 'email' ? 'EMAIL' : 'DISPLAY'}`);
        lines.push(`TRIGGER:-PT${Math.max(0, Math.round(rem.minutes))}M`);
        lines.push(`DESCRIPTION:${escapeIcsText(b.title)}`);
        lines.push('END:VALARM');
      }
    }

    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

// =========================================================================
// Full RFC 5545 iCalendar (.ics) Importer (Google Calendar / Apple / Outlook)
// =========================================================================

interface ParsedIcsLine {
  name: string;
  params: Record<string, string>;
  value: string;
}

function unfoldIcsLines(icsText: string): string[] {
  const normalized = icsText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized.split('\n');
  const unfolded: string[] = [];
  for (const line of rawLines) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else if (line.trim() !== '') {
      unfolded.push(line);
    }
  }
  return unfolded;
}

function parseIcsLine(line: string): ParsedIcsLine | null {
  let colonIdx = -1;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ':' && !inQuotes) {
      colonIdx = i;
      break;
    }
  }
  if (colonIdx <= 0) return null;

  const head = line.slice(0, colonIdx);
  const value = line.slice(colonIdx + 1);
  const parts: string[] = [];
  let buf = '';
  inQuotes = false;
  for (let i = 0; i < head.length; i++) {
    const ch = head[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ';' && !inQuotes) {
      parts.push(buf);
      buf = '';
    } else {
      buf += ch;
    }
  }
  parts.push(buf);

  const name = parts[0].trim().toUpperCase();
  const params: Record<string, string> = {};
  for (let i = 1; i < parts.length; i++) {
    const eq = parts[i].indexOf('=');
    if (eq > 0) {
      const k = parts[i].slice(0, eq).trim().toUpperCase();
      const v = parts[i].slice(eq + 1).trim().replace(/^"(.*)"$/, '$1');
      params[k] = v;
    }
  }

  return { name, params, value };
}

function parseIcsDateValue(
  value: string,
  params: Record<string, string>
): { dateKey: string; minutes: number; isDateOnly: boolean } | null {
  const v = value.trim();
  // Pure date: YYYYMMDD
  const dateOnlyMatch = v.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnlyMatch || params.VALUE?.toUpperCase() === 'DATE') {
    const m = v.match(/^(\d{4})(\d{2})(\d{2})/);
    if (!m) return null;
    return {
      dateKey: `${m[1]}-${m[2]}-${m[3]}`,
      minutes: 0,
      isDateOnly: true,
    };
  }

  // DateTime: YYYYMMDDTHHMMSS(Z)?
  const dtMatch = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/i);
  if (!dtMatch) return null;
  const year = Number(dtMatch[1]);
  const month = Number(dtMatch[2]) - 1;
  const day = Number(dtMatch[3]);
  const hour = Number(dtMatch[4]);
  const min = Number(dtMatch[5]);
  const sec = Number(dtMatch[6]);
  const isUtc = Boolean(dtMatch[7]);

  if (isUtc) {
    const d = new Date(Date.UTC(year, month, day, hour, min, sec));
    return {
      dateKey: toDateKey(d),
      minutes: d.getHours() * 60 + d.getMinutes(),
      isDateOnly: false,
    };
  }

  return {
    dateKey: `${dtMatch[1]}-${dtMatch[2]}-${dtMatch[3]}`,
    minutes: hour * 60 + min,
    isDateOnly: false,
  };
}

function parseIcsTriggerMinutes(trigger: string): number | null {
  // e.g. -PT10M, -PT1H, -P1D, PT0S, -P1DT2H30M
  const m = trigger.trim().match(/^(-)?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i);
  if (!m) return null;
  const weeks = Number(m[2] || 0);
  const days = Number(m[3] || 0);
  const hours = Number(m[4] || 0);
  const mins = Number(m[5] || 0);
  const secs = Number(m[6] || 0);
  return weeks * 7 * 1440 + days * 1440 + hours * 60 + mins + Math.round(secs / 60);
}

export interface IcsImportResult {
  blocks: Omit<WorkBlock, 'id'>[];
  newTypes: WorkType[];
  importedCount: number;
  skippedCount: number;
}

export function importBlocksFromIcs(
  icsText: string,
  existingTypes: WorkType[]
): IcsImportResult {
  const lines = unfoldIcsLines(icsText);
  const allTypes = [...existingTypes];
  const newTypes: WorkType[] = [];

  const getOrCreateTypeId = (categoryName?: string): string => {
    const clean = categoryName?.trim();
    if (!clean) return allTypes[0]?.id ?? 'type-work';
    const existing = allTypes.find((t) => t.name.toLowerCase() === clean.toLowerCase());
    if (existing) return existing.id;

    const color = getNextDistinctColor(allTypes.map((t) => t.color));
    const created: WorkType = {
      id: `type-ics-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      color,
      visible: true,
      order: allTypes.length,
    };
    allTypes.push(created);
    newTypes.push(created);
    return created.id;
  };

  const blocks: Omit<WorkBlock, 'id'>[] = [];
  let skippedCount = 0;

  let inEvent = false;
  let isTodo = false;
  let inAlarm = false;
  let eventProps: ParsedIcsLine[] = [];
  let alarmProps: ParsedIcsLine[] = [];
  let collectedAlarms: ReminderItem[] = [];

  const flushAlarm = () => {
    let action: 'popup' | 'email' = 'popup';
    let minutes: number | null = null;
    for (const p of alarmProps) {
      if (p.name === 'ACTION' && p.value.toUpperCase() === 'EMAIL') {
        action = 'email';
      } else if (p.name === 'TRIGGER') {
        minutes = parseIcsTriggerMinutes(p.value);
      }
    }
    if (minutes !== null) {
      collectedAlarms.push({ method: action, minutes });
    }
    alarmProps = [];
  };

  const flushEvent = () => {
    const getFirst = (name: string) => eventProps.find((p) => p.name === name);
    const getAll = (name: string) => eventProps.filter((p) => p.name === name);

    const dtStartProp = getFirst('DTSTART') ?? (isTodo ? getFirst('DUE') : undefined);
    if (!dtStartProp) {
      skippedCount++;
      return;
    }

    const startParsed = parseIcsDateValue(dtStartProp.value, dtStartProp.params);
    if (!startParsed) {
      skippedCount++;
      return;
    }

    const dtEndProp = getFirst('DTEND') ?? (isTodo ? getFirst('DUE') : undefined);
    const endParsed = dtEndProp ? parseIcsDateValue(dtEndProp.value, dtEndProp.params) : null;

    const allDay = startParsed.isDateOnly;
    let startDate = startParsed.dateKey;
    let endDate = startDate;
    let startMin = allDay ? 0 : startParsed.minutes;
    let endMin = allDay ? 1440 : Math.min(1440, startMin + 60);

    if (allDay) {
      if (endParsed) {
        // RFC 5545 DATE DTEND is exclusive
        const inclusiveEnd = addDays(endParsed.dateKey, -1);
        endDate = inclusiveEnd >= startDate ? inclusiveEnd : startDate;
      }
    } else if (endParsed) {
      if (endParsed.dateKey === startDate) {
        endMin = Math.max(startMin + 5, endParsed.minutes === 0 ? 1440 : endParsed.minutes);
      } else if (endParsed.dateKey > startDate && endParsed.minutes === 0) {
        const inclusiveEnd = addDays(endParsed.dateKey, -1);
        endDate = inclusiveEnd >= startDate ? inclusiveEnd : startDate;
        endMin = 1440;
      } else if (endParsed.dateKey > startDate) {
        endDate = endParsed.dateKey;
        endMin = endParsed.minutes > startMin ? endParsed.minutes : Math.min(1440, startMin + 60);
      }
    }

    const summary = getFirst('SUMMARY')?.value;
    const description = getFirst('DESCRIPTION')?.value;
    const location = getFirst('LOCATION')?.value;
    const url = getFirst('URL')?.value;
    const categories = getFirst('CATEGORIES')?.value;
    const firstCategory = categories ? unescapeIcsText(categories.split(',')[0]) : undefined;
    const rruleProp = getFirst('RRULE');
    const transp = getFirst('TRANSP')?.value.toUpperCase();
    const cls = getFirst('CLASS')?.value.toUpperCase();
    const status = getFirst('STATUS')?.value.toUpperCase();

    const customType = (getFirst('X-SPANSLATE-EVENT-TYPE')?.value ??
      getFirst('X-CHRONOBLOCK-EVENT-TYPE')?.value) as EventType | undefined;
    const customCompleted =
      (getFirst('X-SPANSLATE-COMPLETED')?.value ?? getFirst('X-CHRONOBLOCK-COMPLETED')?.value)
        ?.toUpperCase() === 'TRUE';
    const customColorHex =
      getFirst('X-SPANSLATE-COLOR')?.value ?? getFirst('X-CHRONOBLOCK-COLOR')?.value;
    const customWorkLoc = (getFirst('X-SPANSLATE-WORKLOC')?.value ??
      getFirst('X-CHRONOBLOCK-WORKLOC')?.value) as
      | 'office'
      | 'home'
      | 'custom'
      | undefined;

    let colorOverride: RGB | undefined;
    if (customColorHex) {
      colorOverride = hexToRgb(customColorHex) ?? undefined;
    }

    // Parse EXDATEs
    const exDates: string[] = [];
    for (const exProp of getAll('EXDATE')) {
      for (const token of exProp.value.split(',')) {
        const parsed = parseIcsDateValue(token, exProp.params);
        if (parsed) exDates.push(parsed.dateKey);
      }
    }

    // Parse ATTENDEEs
    const attendees: Attendee[] = [];
    for (const attProp of getAll('ATTENDEE')) {
      const email = attProp.value.replace(/^mailto:/i, '').trim();
      if (!email) continue;
      attendees.push({
        email,
        displayName: attProp.params.CN ? unescapeIcsText(attProp.params.CN) : undefined,
        responseStatus: mapIcsToPartStat(attProp.params.PARTSTAT),
      });
    }

    const recurrence = rruleProp ? parseRRuleString(rruleProp.value) : undefined;
    const eventType: EventType = isTodo
      ? 'task'
      : customType && ['default', 'task', 'focusTime', 'outOfOffice', 'workingLocation'].includes(customType)
      ? customType
      : 'default';

    // Deduplicate reminders
    const uniqueReminders: ReminderItem[] = [];
    const seenRem = new Set<string>();
    for (const r of collectedAlarms) {
      const k = `${r.method}:${r.minutes}`;
      if (!seenRem.has(k)) {
        seenRem.add(k);
        uniqueReminders.push(r);
      }
    }

    blocks.push({
      title: summary ? unescapeIcsText(summary) : '匯入的活動',
      typeId: getOrCreateTypeId(firstCategory),
      startDate,
      endDate,
      startMin,
      endMin,
      allDay,
      notes: description ? unescapeIcsText(description) : undefined,
      eventType,
      completed: isTodo ? status === 'COMPLETED' : customCompleted || undefined,
      workingLocation: customWorkLoc,
      location: location ? unescapeIcsText(location) : undefined,
      meetingUrl: url?.trim() || undefined,
      attendees: attendees.length > 0 ? attendees : undefined,
      reminders: uniqueReminders.length > 0 ? uniqueReminders : undefined,
      recurrence,
      exDates: exDates.length > 0 ? Array.from(new Set(exDates)) : undefined,
      busyStatus: transp === 'TRANSPARENT' ? 'free' : 'busy',
      visibility: cls === 'PUBLIC' ? 'public' : cls === 'PRIVATE' ? 'private' : 'default',
      colorOverride,
      timeZone: dtStartProp.params.TZID || undefined,
    });
  };

  for (const rawLine of lines) {
    const upper = rawLine.trim().toUpperCase();
    if (upper === 'BEGIN:VEVENT' || upper === 'BEGIN:VTODO') {
      inEvent = true;
      isTodo = upper === 'BEGIN:VTODO';
      inAlarm = false;
      eventProps = [];
      alarmProps = [];
      collectedAlarms = [];
      continue;
    }
    if (upper === 'END:VEVENT' || upper === 'END:VTODO') {
      if (inEvent) flushEvent();
      inEvent = false;
      isTodo = false;
      inAlarm = false;
      continue;
    }
    if (!inEvent) continue;

    if (upper === 'BEGIN:VALARM') {
      inAlarm = true;
      alarmProps = [];
      continue;
    }
    if (upper === 'END:VALARM') {
      if (inAlarm) flushAlarm();
      inAlarm = false;
      continue;
    }

    const parsed = parseIcsLine(rawLine);
    if (!parsed) continue;
    if (inAlarm) alarmProps.push(parsed);
    else eventProps.push(parsed);
  }

  return {
    blocks,
    newTypes,
    importedCount: blocks.length,
    skippedCount,
  };
}
