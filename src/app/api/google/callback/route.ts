import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { getAppConfig } from "@/lib/config";
import {
  completeGoogleAuthorization,
  getGoogleStateCookieName,
  resolveAppOrigin,
} from "@/lib/google";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const config = await getAppConfig();
  const appOrigin = resolveAppOrigin(request);
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const error = request.nextUrl.searchParams.get("error");
  const expectedState = request.cookies.get(getGoogleStateCookieName())?.value;

  if (error) {
    return NextResponse.json({ error: `Google authorization failed: ${error}.` }, { status: 400 });
  }

  if (!code) {
    return NextResponse.json({ error: "Google callback is missing the authorization code." }, { status: 400 });
  }

  if (!state || !expectedState || state !== expectedState) {
    return NextResponse.json({ error: "Google callback state mismatch." }, { status: 400 });
  }

  try {
    await completeGoogleAuthorization(config, appOrigin, code);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Google authorization could not be completed." },
      { status: 400 },
    );
  }

  const response = NextResponse.redirect(new URL("/", appOrigin));
  response.cookies.set({
    name: getGoogleStateCookieName(),
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    path: "/",
    maxAge: 0,
  });

  return response;
}
