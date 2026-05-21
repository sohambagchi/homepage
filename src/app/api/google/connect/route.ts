import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { getAppConfig } from "@/lib/config";
import {
  createGoogleAuthorizationUrl,
  createGoogleOAuthState,
  getGoogleStateCookieName,
  resolveAppOrigin,
} from "@/lib/google";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  await getAppConfig();

  const state = createGoogleOAuthState();
  const appOrigin = resolveAppOrigin(request);
  const authorizationUrl = createGoogleAuthorizationUrl(appOrigin, state);
  const response = NextResponse.redirect(authorizationUrl);

  response.cookies.set({
    name: getGoogleStateCookieName(),
    value: state,
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    path: "/",
    maxAge: 10 * 60,
  });

  return response;
}
