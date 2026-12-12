/**
 * Calendários das contas (Outlook/Hotmail via Microsoft Graph e Google Calendar).
 * Leitura dos compromissos e criação/alteração/remoção dos que o e-Connecta lá guarda.
 */

export interface ExternalEvent {
  externalId: string;
  title: string;
  start: Date;
  end: Date | null;
  allDay: boolean;
  location: string | null;
  notes: string | null;
  webLink: string | null;
}

export interface EventInput {
  title: string;
  start: Date;
  end: Date | null;
  allDay: boolean;
  location: string | null;
  notes: string | null;
  reminderMinutes: number | null;
}

/** Sem permissão de calendário (conta ligada antes de o e-Connecta a pedir). */
export class CalendarPermissionError extends Error {}

const TZ = 'Europe/Lisbon';

async function call<T>(
  url: string,
  token: string,
  init?: RequestInit & { prefer?: string },
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...(init?.prefer ? { prefer: init.prefer } : {}),
    },
  });
  if (res.status === 401 || res.status === 403) {
    const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new CalendarPermissionError(data.error?.message ?? 'Sem permissão para o calendário.');
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(data.error?.message ?? `Erro ${res.status} no calendário.`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Data local (Lisboa) "AAAA-MM-DD" de um instante. */
function localDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function nextDay(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  const n = new Date(Date.UTC(y, m - 1, d + 1));
  return n.toISOString().slice(0, 10);
}

// ---------------- Microsoft (Outlook / Hotmail) ----------------

interface GraphEvent {
  id: string;
  subject?: string;
  isAllDay?: boolean;
  start?: { dateTime: string; timeZone: string };
  end?: { dateTime: string; timeZone: string };
  location?: { displayName?: string };
  bodyPreview?: string;
  webLink?: string;
  isCancelled?: boolean;
}

const GRAPH = 'https://graph.microsoft.com/v1.0/me';

export async function graphList(token: string, from: Date, to: Date): Promise<ExternalEvent[]> {
  const out: ExternalEvent[] = [];
  let url: string | undefined =
    `${GRAPH}/calendarView?startDateTime=${from.toISOString()}&endDateTime=${to.toISOString()}` +
    `&$top=200&$select=id,subject,isAllDay,start,end,location,bodyPreview,webLink,isCancelled&$orderby=start/dateTime`;
  while (url && out.length < 1000) {
    const page: { value: GraphEvent[]; '@odata.nextLink'?: string } = await call(url, token, {
      prefer: 'outlook.timezone="UTC"',
    });
    for (const e of page.value) {
      if (e.isCancelled || !e.start) continue;
      out.push({
        externalId: e.id,
        title: e.subject || '(sem título)',
        start: new Date(`${e.start.dateTime}Z`),
        end: e.end ? new Date(`${e.end.dateTime}Z`) : null,
        allDay: Boolean(e.isAllDay),
        location: e.location?.displayName || null,
        notes: e.bodyPreview || null,
        webLink: e.webLink || null,
      });
    }
    url = page['@odata.nextLink'];
  }
  return out;
}

function graphBody(ev: EventInput) {
  const allDay = ev.allDay;
  const startDate = localDate(ev.start);
  return {
    subject: ev.title,
    body: { contentType: 'text', content: ev.notes ?? '' },
    isAllDay: allDay,
    start: allDay
      ? { dateTime: `${startDate}T00:00:00`, timeZone: TZ }
      : { dateTime: ev.start.toISOString().replace('Z', ''), timeZone: 'UTC' },
    end: allDay
      ? { dateTime: `${nextDay(startDate)}T00:00:00`, timeZone: TZ }
      : {
          dateTime: (ev.end ?? new Date(ev.start.getTime() + 3600_000))
            .toISOString()
            .replace('Z', ''),
          timeZone: 'UTC',
        },
    location: { displayName: ev.location ?? '' },
    isReminderOn: ev.reminderMinutes !== null,
    ...(ev.reminderMinutes !== null ? { reminderMinutesBeforeStart: ev.reminderMinutes } : {}),
  };
}

export async function graphCreate(token: string, ev: EventInput): Promise<string> {
  const r = await call<{ id: string }>(`${GRAPH}/events`, token, {
    method: 'POST',
    body: JSON.stringify(graphBody(ev)),
  });
  return r.id;
}

export async function graphUpdate(token: string, id: string, ev: EventInput): Promise<void> {
  await call(`${GRAPH}/events/${encodeURIComponent(id)}`, token, {
    method: 'PATCH',
    body: JSON.stringify(graphBody(ev)),
  });
}

export async function graphDelete(token: string, id: string): Promise<void> {
  await call(`${GRAPH}/events/${encodeURIComponent(id)}`, token, { method: 'DELETE' });
}

// ---------------- Google Calendar ----------------

interface GoogleEvent {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

const GCAL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

function googleDate(x: { dateTime?: string; date?: string } | undefined): {
  d: Date | null;
  allDay: boolean;
} {
  if (!x) return { d: null, allDay: false };
  if (x.dateTime) return { d: new Date(x.dateTime), allDay: false };
  if (x.date) return { d: new Date(`${x.date}T00:00:00`), allDay: true };
  return { d: null, allDay: false };
}

export async function googleList(token: string, from: Date, to: Date): Promise<ExternalEvent[]> {
  const out: ExternalEvent[] = [];
  let pageToken: string | undefined;
  do {
    const q = new URLSearchParams({
      timeMin: from.toISOString(),
      timeMax: to.toISOString(),
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '250',
      ...(pageToken ? { pageToken } : {}),
    });
    const page: { items?: GoogleEvent[]; nextPageToken?: string } = await call(
      `${GCAL}?${q.toString()}`,
      token,
    );
    for (const e of page.items ?? []) {
      if (e.status === 'cancelled') continue;
      const s = googleDate(e.start);
      if (!s.d) continue;
      const en = googleDate(e.end);
      out.push({
        externalId: e.id,
        title: e.summary || '(sem título)',
        start: s.d,
        end: en.d,
        allDay: s.allDay,
        location: e.location || null,
        notes: e.description || null,
        webLink: e.htmlLink || null,
      });
    }
    pageToken = page.nextPageToken;
  } while (pageToken && out.length < 1000);
  return out;
}

function googleBody(ev: EventInput) {
  const startDate = localDate(ev.start);
  return {
    summary: ev.title,
    description: ev.notes ?? '',
    location: ev.location ?? '',
    start: ev.allDay ? { date: startDate } : { dateTime: ev.start.toISOString(), timeZone: TZ },
    end: ev.allDay
      ? { date: nextDay(startDate) }
      : {
          dateTime: (ev.end ?? new Date(ev.start.getTime() + 3600_000)).toISOString(),
          timeZone: TZ,
        },
    reminders:
      ev.reminderMinutes === null
        ? { useDefault: false, overrides: [] }
        : { useDefault: false, overrides: [{ method: 'popup', minutes: ev.reminderMinutes }] },
  };
}

export async function googleCreate(token: string, ev: EventInput): Promise<string> {
  const r = await call<{ id: string }>(GCAL, token, {
    method: 'POST',
    body: JSON.stringify(googleBody(ev)),
  });
  return r.id;
}

export async function googleUpdate(token: string, id: string, ev: EventInput): Promise<void> {
  await call(`${GCAL}/${encodeURIComponent(id)}`, token, {
    method: 'PUT',
    body: JSON.stringify(googleBody(ev)),
  });
}

export async function googleDelete(token: string, id: string): Promise<void> {
  await call(`${GCAL}/${encodeURIComponent(id)}`, token, { method: 'DELETE' });
}
