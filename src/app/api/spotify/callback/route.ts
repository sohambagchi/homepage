import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { getAppConfig } from "@/lib/config";
import {
  completeSpotifyAuthorization,
  getSpotifyStateCookieName,
  resolveAppOrigin,
} from "@/lib/spotify";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const config = await getAppConfig();
  const appOrigin = resolveAppOrigin(request);
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const error = request.nextUrl.searchParams.get("error");
  const expectedState = request.cookies.get(getSpotifyStateCookieName())?.value;

  if (error) {
    return NextResponse.json({ error: `Spotify authorization failed: ${error}.` }, { status: 400 });
  }

  if (!code) {
    return NextResponse.json({ error: "Spotify callback is missing the authorization code." }, { status: 400 });
  }

  if (!state || !expectedState || state !== expectedState) {
    return NextResponse.json(
      {
        error:
          "Spotify callback state mismatch. Start again from the exact HOMEPAGE_PUBLIC_ORIGIN. For local development, use http://127.0.0.1:3000/api/spotify/connect.",
      },
      { status: 400 },
    );
  }

  try {
    await completeSpotifyAuthorization(config, appOrigin, code);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Spotify authorization could not be completed." },
      { status: 400 },
    );
  }

  const response = NextResponse.redirect(new URL("/", appOrigin));
  response.cookies.set({
    name: getSpotifyStateCookieName(),
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    path: "/",
    maxAge: 0,
  });

  return response;
}
