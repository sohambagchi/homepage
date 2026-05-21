import crypto from "node:crypto";
import path from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import type { NextRequest } from "next/server";

import { loadCachedResource } from "@/lib/cache";
import { getDayBoundsInZone, getLocalDayKey } from "@/lib/time";
import type { AgendaEvent, AppConfig, DashboardData, TaskItem } from "@/lib/types";

const GOOGLE_AUTH_PATH = "/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_AUTH_BASE_URL = "https://accounts.google.com";
const GOOGLE_STATE_COOKIE = "homepage_google_oauth_state";
const GOOGLE_TOKEN_FILE = path.join("google", "oauth-token.json");
const GOOGLE_EVENT_LIMIT = 6;
const GOOGLE_TASK_LIMIT = 6;

const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/tasks.readonly",
];

type GoogleStoredToken = {
  accessToken: string;
  accessTokenExpiresAt?: string;
  refreshToken: string;
  scope?: string;
  tokenType?: string;
  updatedAt: string;
};

type GoogleTokenResponse = {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
};

type GoogleCalendarEventResponse = {
  items?: Array<{
    id?: string;
    status?: string;
    summary?: string;
    location?: string;
    start?: {
      date?: string;
      dateTime?: string;
    };
    end?: {
      date?: string;
      dateTime?: string;
    };
  }>;
  nextPageToken?: string;
};

type GoogleTaskListsResponse = {
  items?: Array<{
    id?: string;
    title?: string;
  }>;
  nextPageToken?: string;
};

type GoogleTasksResponse = {
  items?: Array<{
    id?: string;
    title?: string;
    due?: string;
    deleted?: boolean;
    hidden?: boolean;
    parent?: string;
    status?: string;
  }>;
  nextPageToken?: string;
};

type AgendaData = DashboardData["agenda"];
type TasksData = DashboardData["tasks"];
type GoogleSourceError = {
  message: string;
  needsReconnect?: boolean;
};

class GoogleIntegrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoogleIntegrationError";
  }
}

function getGoogleClientCredentials() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    throw new GoogleIntegrationError("Google client credentials are missing from .env.");
  }

  return { clientId, clientSecret };
}

function getGoogleTokenFilePath(config: AppConfig) {
  return path.join(config.runtime.dataDir, GOOGLE_TOKEN_FILE);
}

function normalizeOrigin(origin: string) {
  const url = new URL(origin);

  if (url.hostname === "0.0.0.0" || url.hostname === "::" || url.hostname === "[::]") {
    url.hostname = "localhost";
  }

  return url.origin;
}

export function resolveAppOrigin(request: NextRequest) {
  const configuredOrigin = process.env.HOMEPAGE_PUBLIC_ORIGIN?.trim();
  if (configuredOrigin) {
    return normalizeOrigin(configuredOrigin);
  }

  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedHost && forwardedProto) {
    return normalizeOrigin(`${forwardedProto}://${forwardedHost}`);
  }

  const host = request.headers.get("host");
  if (host) {
    return normalizeOrigin(`${request.nextUrl.protocol}//${host}`);
  }

  return normalizeOrigin(request.nextUrl.origin);
}

async function readGoogleStoredToken(config: AppConfig) {
  try {
    const raw = await readFile(getGoogleTokenFilePath(config), "utf8");
    return JSON.parse(raw) as GoogleStoredToken;
  } catch {
    return null;
  }
}

async function writeGoogleStoredToken(config: AppConfig, token: GoogleStoredToken) {
  const filePath = getGoogleTokenFilePath(config);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(token, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
}

function buildCallbackUrl(origin: string) {
  return new URL("/api/google/callback", origin).toString();
}

async function requestGoogleToken(body: URLSearchParams) {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
    cache: "no-store",
  });

  const payload = (await response.json()) as GoogleTokenResponse;
  if (!response.ok || !payload.access_token) {
    const detail = payload.error_description || payload.error || `Google token endpoint returned ${response.status}.`;
    throw new GoogleIntegrationError(detail);
  }

  return payload;
}

function buildStoredToken(payload: GoogleTokenResponse, refreshToken: string): GoogleStoredToken {
  const expiresAt = payload.expires_in
    ? new Date(Date.now() + payload.expires_in * 1000).toISOString()
    : undefined;

  return {
    accessToken: payload.access_token || "",
    accessTokenExpiresAt: expiresAt,
    refreshToken,
    scope: payload.scope,
    tokenType: payload.token_type,
    updatedAt: new Date().toISOString(),
  };
}

function hasUsableAccessToken(token: GoogleStoredToken) {
  if (!token.accessToken || !token.accessTokenExpiresAt) {
    return false;
  }

  return new Date(token.accessTokenExpiresAt).getTime() - Date.now() > 60_000;
}

async function refreshGoogleAccessToken(config: AppConfig, token: GoogleStoredToken) {
  if (!token.refreshToken) {
    throw new GoogleIntegrationError("Google token is missing a refresh token. Reconnect via /api/google/connect.");
  }

  const { clientId, clientSecret } = getGoogleClientCredentials();
  const payload = await requestGoogleToken(
    new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: token.refreshToken,
    }),
  );

  const nextToken = buildStoredToken(payload, payload.refresh_token || token.refreshToken);
  await writeGoogleStoredToken(config, nextToken);
  return nextToken;
}

async function getGoogleAccessToken(config: AppConfig) {
  getGoogleClientCredentials();

  const stored = await readGoogleStoredToken(config);
  if (!stored) {
    throw new GoogleIntegrationError("Google authorization is required. Visit /api/google/connect once from this dashboard.");
  }

  if (hasUsableAccessToken(stored)) {
    return stored.accessToken;
  }

  const refreshed = await refreshGoogleAccessToken(config, stored);
  return refreshed.accessToken;
}

async function fetchGoogleJson<T>(url: string, accessToken: string) {
  const response = await fetch(url, {
    headers: {
      authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    const message = response.status === 401 || response.status === 403
      ? "Google authorization is no longer valid. Reconnect via /api/google/connect."
      : `Google API returned ${response.status}.`;
    throw new GoogleIntegrationError(message);
  }

  return (await response.json()) as T;
}

async function fetchAllCalendarEvents(config: AppConfig, accessToken: string) {
  const { start, end } = getDayBoundsInZone(new Date(), config.timezone);
  const items: NonNullable<GoogleCalendarEventResponse["items"]> = [];
  let nextPageToken: string | undefined;

  do {
    const params = new URLSearchParams({
      singleEvents: "true",
      orderBy: "startTime",
      timeMin: start.toISOString(),
      timeMax: end.toISOString(),
      timeZone: config.timezone,
      maxResults: "250",
    });

    if (nextPageToken) {
      params.set("pageToken", nextPageToken);
    }

    const payload = await fetchGoogleJson<GoogleCalendarEventResponse>(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
      accessToken,
    );

    items.push(...(payload.items ?? []));
    nextPageToken = payload.nextPageToken;
  } while (nextPageToken);

  return items;
}

function normalizeCalendarEvents(events: NonNullable<GoogleCalendarEventResponse["items"]>, timeZone: string) {
  const normalized: AgendaEvent[] = [];

  for (const event of events) {
    if (event.status === "cancelled" || !event.id || !event.start) {
      continue;
    }

    const title = event.summary?.trim() || "Untitled event";
    const location = event.location?.trim() || undefined;

    if (event.start.date) {
      normalized.push({
        id: event.id,
        title,
        start: event.start.date,
        allDay: true,
        location,
      });
      continue;
    }

    if (!event.start.dateTime) {
      continue;
    }

    const start = new Date(event.start.dateTime);
    const end = event.end?.dateTime ? new Date(event.end.dateTime) : undefined;

    normalized.push({
      id: event.id,
      title,
      start: new Intl.DateTimeFormat("en-US", {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(start),
      end: end
        ? new Intl.DateTimeFormat("en-US", {
          timeZone,
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        }).format(end)
        : undefined,
      location,
    });
  }

  return {
    events: normalized.slice(0, GOOGLE_EVENT_LIMIT),
    hiddenCount: Math.max(normalized.length - GOOGLE_EVENT_LIMIT, 0),
  };
}

async function fetchTaskLists(accessToken: string) {
  const items: NonNullable<GoogleTaskListsResponse["items"]> = [];
  let nextPageToken: string | undefined;

  do {
    const params = new URLSearchParams({ maxResults: "1000" });
    if (nextPageToken) {
      params.set("pageToken", nextPageToken);
    }

    const payload = await fetchGoogleJson<GoogleTaskListsResponse>(
      `https://tasks.googleapis.com/tasks/v1/users/@me/lists?${params.toString()}`,
      accessToken,
    );

    items.push(...(payload.items ?? []));
    nextPageToken = payload.nextPageToken;
  } while (nextPageToken);

  return items;
}

async function selectTaskList(config: AppConfig, accessToken: string) {
  const taskLists = await fetchTaskLists(accessToken);
  if (taskLists.length === 0) {
    throw new GoogleIntegrationError("No Google task lists are available for this account.");
  }

  const configuredTitle = config.googleTasksListTitle?.trim();
  if (!configuredTitle) {
    return taskLists[0];
  }

  const matches = taskLists.filter((taskList) => taskList.title?.trim() === configuredTitle);
  if (matches.length === 0) {
    throw new GoogleIntegrationError(`Google task list \"${configuredTitle}\" was not found.`);
  }

  if (matches.length > 1) {
    throw new GoogleIntegrationError(`Google task list title \"${configuredTitle}\" matches multiple lists.`);
  }

  return matches[0];
}

async function fetchAllTasks(config: AppConfig, accessToken: string) {
  const taskList = await selectTaskList(config, accessToken);
  if (!taskList.id) {
    throw new GoogleIntegrationError("The selected Google task list is missing an id.");
  }

  const items: NonNullable<GoogleTasksResponse["items"]> = [];
  let nextPageToken: string | undefined;

  do {
    const params = new URLSearchParams({
      maxResults: "100",
      showCompleted: "false",
      showDeleted: "false",
      showHidden: "false",
      showAssigned: "false",
    });

    if (nextPageToken) {
      params.set("pageToken", nextPageToken);
    }

    const payload = await fetchGoogleJson<GoogleTasksResponse>(
      `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskList.id)}/tasks?${params.toString()}`,
      accessToken,
    );

    items.push(...(payload.items ?? []));
    nextPageToken = payload.nextPageToken;
  } while (nextPageToken);

  return items;
}

function shiftDayKey(dayKey: string, amount: number) {
  const [year, month, day] = dayKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + amount);

  return [
    date.getUTCFullYear().toString().padStart(4, "0"),
    (date.getUTCMonth() + 1).toString().padStart(2, "0"),
    date.getUTCDate().toString().padStart(2, "0"),
  ].join("-");
}

function formatDueDate(dayKey: string, locale: string) {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  }).format(new Date(`${dayKey}T00:00:00Z`));
}

function buildDueLabel(due: string | undefined, locale: string, timeZone: string) {
  if (!due) {
    return undefined;
  }

  const dueDayKey = due.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDayKey)) {
    return undefined;
  }

  const todayKey = getLocalDayKey(new Date(), timeZone);
  if (dueDayKey < todayKey) {
    return "Overdue";
  }

  if (dueDayKey === todayKey) {
    return "Due today";
  }

  if (dueDayKey === shiftDayKey(todayKey, 1)) {
    return "Due tomorrow";
  }

  return `Due ${formatDueDate(dueDayKey, locale)}`;
}

function normalizeTasks(tasks: NonNullable<GoogleTasksResponse["items"]>, config: AppConfig) {
  const normalized: TaskItem[] = [];

  for (const task of tasks) {
    if (task.deleted || task.hidden || task.status === "completed" || task.parent || !task.id) {
      continue;
    }

    normalized.push({
      id: task.id,
      title: task.title?.trim() || "Untitled task",
      dueLabel: buildDueLabel(task.due, config.locale, config.timezone),
    });
  }

  return {
    items: normalized.slice(0, GOOGLE_TASK_LIMIT),
    hiddenCount: Math.max(normalized.length - GOOGLE_TASK_LIMIT, 0),
  };
}

function buildGoogleSourceError(error: unknown): GoogleSourceError {
  const message = error instanceof Error ? error.message : "Google data is unavailable.";
  return {
    message,
    needsReconnect: message.includes("/api/google/connect") || message.includes("Reconnect via /api/google/connect"),
  };
}

function buildMissingAgenda(error: GoogleSourceError): AgendaData {
  return {
    events: [],
    hiddenCount: 0,
    status: {
      state: "missing",
      message: error.message,
    },
    needsReconnect: Boolean(error.needsReconnect),
  };
}

function buildMissingTasks(error: GoogleSourceError): TasksData {
  return {
    items: [],
    hiddenCount: 0,
    status: {
      state: "missing",
      message: error.message,
    },
    needsReconnect: Boolean(error.needsReconnect),
  };
}

export function getGoogleStateCookieName() {
  return GOOGLE_STATE_COOKIE;
}

export function createGoogleOAuthState() {
  return crypto.randomBytes(32).toString("hex");
}

export function getGoogleConnectPath() {
  return "/api/google/connect";
}

export function getGoogleCallbackPath() {
  return "/api/google/callback";
}

export function createGoogleAuthorizationUrl(origin: string, state: string) {
  getGoogleClientCredentials();
  const { clientId } = getGoogleClientCredentials();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: buildCallbackUrl(origin),
    response_type: "code",
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent",
    state,
    scope: GOOGLE_SCOPES.join(" "),
  });

  return `${GOOGLE_AUTH_BASE_URL}${GOOGLE_AUTH_PATH}?${params.toString()}`;
}

export async function completeGoogleAuthorization(config: AppConfig, origin: string, code: string) {
  const { clientId, clientSecret } = getGoogleClientCredentials();
  const payload = await requestGoogleToken(
    new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: buildCallbackUrl(origin),
    }),
  );

  const existing = await readGoogleStoredToken(config);
  const refreshToken = payload.refresh_token || existing?.refreshToken;
  if (!refreshToken) {
    throw new GoogleIntegrationError(
      "Google did not return a refresh token. Remove prior access in your Google account and reconnect via /api/google/connect.",
    );
  }

  await writeGoogleStoredToken(config, buildStoredToken(payload, refreshToken));
}

export async function getGoogleAgenda(config: AppConfig, options?: { forceFresh?: boolean }): Promise<AgendaData> {
  const result = await loadCachedResource({
    config,
    cachePath: "google/calendar.json",
    maxAgeMs: config.refreshIntervals.calendarMinutes * 60 * 1000,
    forceFresh: options?.forceFresh,
    fetchFresh: async () => {
      const accessToken = await getGoogleAccessToken(config);
      return normalizeCalendarEvents(await fetchAllCalendarEvents(config, accessToken), config.timezone);
    },
  });

  if (!result.value) {
    return buildMissingAgenda(buildGoogleSourceError(result.message || "Agenda unavailable."));
  }

  return {
    ...result.value,
    needsReconnect: false,
    status: {
      state: result.state,
      updatedAt: result.cachedAt,
      message: result.message,
    },
  };
}

export async function getGoogleTasks(config: AppConfig, options?: { forceFresh?: boolean }): Promise<TasksData> {
  const result = await loadCachedResource({
    config,
    cachePath: "google/tasks.json",
    maxAgeMs: config.refreshIntervals.calendarMinutes * 60 * 1000,
    forceFresh: options?.forceFresh,
    fetchFresh: async () => {
      const accessToken = await getGoogleAccessToken(config);
      return normalizeTasks(await fetchAllTasks(config, accessToken), config);
    },
  });

  if (!result.value) {
    return buildMissingTasks(buildGoogleSourceError(result.message || "Tasks unavailable."));
  }

  return {
    ...result.value,
    needsReconnect: false,
    status: {
      state: result.state,
      updatedAt: result.cachedAt,
      message: result.message,
    },
  };
}
