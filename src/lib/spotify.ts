import crypto from "node:crypto";
import path from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import type { NextRequest } from "next/server";

import { loadCachedResource } from "@/lib/cache";
import type { AppConfig, SpotifyNowPlaying } from "@/lib/types";

const SPOTIFY_AUTH_BASE_URL = "https://accounts.spotify.com";
const SPOTIFY_AUTH_PATH = "/authorize";
const SPOTIFY_TOKEN_URL = "https://accounts.spotify.com/api/token";
const SPOTIFY_PLAYER_URL = "https://api.spotify.com/v1/me/player/currently-playing";
const SPOTIFY_STATE_COOKIE = "homepage_spotify_oauth_state";
const SPOTIFY_TOKEN_FILE = path.join("spotify", "oauth-token.json");

const SPOTIFY_SCOPES = ["user-read-currently-playing"];

type SpotifyStoredToken = {
  accessToken: string;
  accessTokenExpiresAt?: string;
  refreshToken: string;
  scope?: string;
  tokenType?: string;
  updatedAt: string;
};

type SpotifyTokenResponse = {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
};

type SpotifyCurrentlyPlayingResponse = {
  is_playing?: boolean;
  item?: {
    name?: string;
    album?: {
      name?: string;
    };
    artists?: Array<{
      name?: string;
    }>;
  };
};

type SpotifySourceError = {
  message: string;
  needsReconnect?: boolean;
};

class SpotifyIntegrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SpotifyIntegrationError";
  }
}

function getSpotifyClientCredentials() {
  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    throw new SpotifyIntegrationError("Spotify client credentials are missing from .env.");
  }

  return { clientId, clientSecret };
}

function getSpotifyTokenFilePath(config: AppConfig) {
  return path.join(config.runtime.dataDir, SPOTIFY_TOKEN_FILE);
}

function normalizeOrigin(origin: string) {
  const url = new URL(origin);

  if (url.hostname === "0.0.0.0" || url.hostname === "localhost") {
    url.hostname = "127.0.0.1";
  }

  if (url.hostname === "::" || url.hostname === "[::]") {
    url.hostname = "[::1]";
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

async function readSpotifyStoredToken(config: AppConfig) {
  try {
    const raw = await readFile(getSpotifyTokenFilePath(config), "utf8");
    return JSON.parse(raw) as SpotifyStoredToken;
  } catch {
    return null;
  }
}

async function writeSpotifyStoredToken(config: AppConfig, token: SpotifyStoredToken) {
  const filePath = getSpotifyTokenFilePath(config);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(token, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
}

function buildCallbackUrl(origin: string) {
  return new URL("/api/spotify/callback", origin).toString();
}

function buildTokenRequestHeaders(clientId: string, clientSecret: string) {
  return {
    authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
    "content-type": "application/x-www-form-urlencoded",
  };
}

async function requestSpotifyToken(body: URLSearchParams) {
  const { clientId, clientSecret } = getSpotifyClientCredentials();
  const response = await fetch(SPOTIFY_TOKEN_URL, {
    method: "POST",
    headers: buildTokenRequestHeaders(clientId, clientSecret),
    body: body.toString(),
    cache: "no-store",
  });

  const payload = (await response.json()) as SpotifyTokenResponse;
  if (!response.ok || !payload.access_token) {
    const detail = payload.error_description || payload.error || `Spotify token endpoint returned ${response.status}.`;
    throw new SpotifyIntegrationError(detail);
  }

  return payload;
}

function buildStoredToken(payload: SpotifyTokenResponse, refreshToken: string): SpotifyStoredToken {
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

function hasUsableAccessToken(token: SpotifyStoredToken) {
  if (!token.accessToken || !token.accessTokenExpiresAt) {
    return false;
  }

  return new Date(token.accessTokenExpiresAt).getTime() - Date.now() > 60_000;
}

async function refreshSpotifyAccessToken(config: AppConfig, token: SpotifyStoredToken) {
  if (!token.refreshToken) {
    throw new SpotifyIntegrationError("Spotify token is missing a refresh token. Reconnect via /api/spotify/connect.");
  }

  const payload = await requestSpotifyToken(
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: token.refreshToken,
    }),
  );

  const nextToken = buildStoredToken(payload, payload.refresh_token || token.refreshToken);
  await writeSpotifyStoredToken(config, nextToken);
  return nextToken;
}

async function getSpotifyAccessToken(config: AppConfig) {
  getSpotifyClientCredentials();

  const stored = await readSpotifyStoredToken(config);
  if (!stored) {
    throw new SpotifyIntegrationError("Spotify authorization is required. Visit /api/spotify/connect once from this dashboard.");
  }

  if (hasUsableAccessToken(stored)) {
    return stored.accessToken;
  }

  const refreshed = await refreshSpotifyAccessToken(config, stored);
  return refreshed.accessToken;
}

async function fetchCurrentPlayback(accessToken: string) {
  const response = await fetch(SPOTIFY_PLAYER_URL, {
    headers: {
      authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (response.status === 204) {
    return null;
  }

  if (!response.ok) {
    const message = response.status === 401 || response.status === 403
      ? "Spotify authorization is no longer valid. Reconnect via /api/spotify/connect."
      : `Spotify API returned ${response.status}.`;
    throw new SpotifyIntegrationError(message);
  }

  return (await response.json()) as SpotifyCurrentlyPlayingResponse;
}

function normalizeCurrentPlayback(payload: SpotifyCurrentlyPlayingResponse | null): Omit<SpotifyNowPlaying, "status" | "needsReconnect"> {
  if (!payload?.item) {
    return {
      title: "Nothing playing",
      artist: "Spotify account connected",
      album: "Start playback to show a track",
      isPlaying: false,
    };
  }

  const artist = payload.item.artists
    ?.map((entry) => entry.name?.trim())
    .filter((value): value is string => Boolean(value))
    .join(", ") || "Unknown artist";

  return {
    title: payload.item.name?.trim() || "Unknown track",
    artist,
    album: payload.item.album?.name?.trim() || "Unknown album",
    isPlaying: Boolean(payload.is_playing),
  };
}

function buildSpotifySourceError(error: unknown): SpotifySourceError {
  const message = error instanceof Error ? error.message : "Spotify data is unavailable.";
  return {
    message,
    needsReconnect: message.includes("/api/spotify/connect") || message.includes("Reconnect via /api/spotify/connect"),
  };
}

function buildMissingSpotify(error: SpotifySourceError): SpotifyNowPlaying {
  return {
    title: "Spotify unavailable",
    artist: error.message,
    album: "",
    isPlaying: false,
    needsReconnect: Boolean(error.needsReconnect),
    status: {
      state: "missing",
      message: error.message,
    },
  };
}

export function getSpotifyStateCookieName() {
  return SPOTIFY_STATE_COOKIE;
}

export function createSpotifyOAuthState() {
  return crypto.randomBytes(32).toString("hex");
}

export function getSpotifyConnectPath() {
  return "/api/spotify/connect";
}

export function getSpotifyCallbackPath() {
  return "/api/spotify/callback";
}

export function createSpotifyAuthorizationUrl(origin: string, state: string) {
  const { clientId } = getSpotifyClientCredentials();
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: buildCallbackUrl(origin),
    state,
    scope: SPOTIFY_SCOPES.join(" "),
  });

  return `${SPOTIFY_AUTH_BASE_URL}${SPOTIFY_AUTH_PATH}?${params.toString()}`;
}

export async function completeSpotifyAuthorization(config: AppConfig, origin: string, code: string) {
  const payload = await requestSpotifyToken(
    new URLSearchParams({
      code,
      grant_type: "authorization_code",
      redirect_uri: buildCallbackUrl(origin),
    }),
  );

  const existing = await readSpotifyStoredToken(config);
  const refreshToken = payload.refresh_token || existing?.refreshToken;
  if (!refreshToken) {
    throw new SpotifyIntegrationError("Spotify did not return a refresh token. Remove prior access in Spotify account settings and reconnect via /api/spotify/connect.");
  }

  await writeSpotifyStoredToken(config, buildStoredToken(payload, refreshToken));
}

export async function getSpotifyNowPlaying(config: AppConfig, options?: { forceFresh?: boolean }): Promise<SpotifyNowPlaying> {
  const result = await loadCachedResource({
    config,
    cachePath: "spotify/now-playing.json",
    maxAgeMs: config.refreshIntervals.spotifySeconds * 1000,
    forceFresh: options?.forceFresh,
    fetchFresh: async () => {
      const accessToken = await getSpotifyAccessToken(config);
      return normalizeCurrentPlayback(await fetchCurrentPlayback(accessToken));
    },
  });

  if (!result.value) {
    return buildMissingSpotify(buildSpotifySourceError(result.message || "Spotify unavailable."));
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
