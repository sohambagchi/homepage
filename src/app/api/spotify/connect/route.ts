import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { getAppConfig } from "@/lib/config";
import {
  createSpotifyAuthorizationUrl,
  createSpotifyOAuthState,
  getSpotifyStateCookieName,
  resolveAppOrigin,
} from "@/lib/spotify";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  await getAppConfig();

  const appOrigin = resolveAppOrigin(request);
  if (request.nextUrl.origin !== appOrigin) {
    return NextResponse.redirect(new URL(`${request.nextUrl.pathname}${request.nextUrl.search}`, appOrigin));
  }

  const state = createSpotifyOAuthState();
  const authorizationUrl = createSpotifyAuthorizationUrl(appOrigin, state);
  const response = NextResponse.redirect(authorizationUrl);

  response.cookies.set({
    name: getSpotifyStateCookieName(),
    value: state,
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    path: "/",
    maxAge: 10 * 60,
  });

  return response;
}
