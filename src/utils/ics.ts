import { WorkBlock, WorkType } from '../types';
import { addDays, diffDays, pad2 } from './dates';

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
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

/**
 * Exports all Work Blocks to RFC 5545 iCalendar (.ics) format compatible
 * with Google Calendar, Apple Calendar, and Outlook.
 */
export function exportBlocksToIcs(blocks: WorkBlock[], typesMap: Map<string, WorkType>): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ChronoBlock//Multi-Granularity Calendar//ZH',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

  for (const b of blocks) {
    const type = typesMap.get(b.typeId);
    const daySpan = Math.max(1, diffDays(b.startDate, b.endDate) + 1);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${b.id}@chronoblock.local`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`SUMMARY:${escapeIcsText(b.title)}`);
    if (type) {
      lines.push(`CATEGORIES:${escapeIcsText(type.name)}`);
    }
    if (b.notes) {
      lines.push(`DESCRIPTION:${escapeIcsText(b.notes)}`);
    }

    if (b.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${toIcsDate(b.startDate)}`);
      // DTEND in iCalendar for VALUE=DATE is exclusive
      lines.push(`DTEND;VALUE=DATE:${toIcsDate(addDays(b.endDate, 1))}`);
    } else {
      lines.push(`DTSTART:${toIcsDateTime(b.startDate, b.startMin)}`);
      lines.push(`DTEND:${toIcsDateTime(b.startDate, b.endMin)}`);
      if (daySpan > 1) {
        lines.push(`RRULE:FREQ=DAILY;COUNT=${daySpan}`);
      }
    }

    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
