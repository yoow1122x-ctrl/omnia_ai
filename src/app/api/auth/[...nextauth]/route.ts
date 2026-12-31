import { handlers } from "@/auth";
import type { NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const response = await handlers.GET(request);
  if (new URL(request.url).pathname.includes("/callback/google")) {
    console.error("OMNIA Google callback diagnostic", {
      requestOrigin: new URL(request.url).origin,
      responseStatus: response.status,
      responseLocation: response.headers.get("location"),
      oauthError: new URL(request.url).searchParams.get("error"),
      hasCode: Boolean(new URL(request.url).searchParams.get("code")),
      cookieNames: Array.from((request.headers.get("cookie") ?? "").matchAll(/([^=;\s]+)=/g), (match) => match[1]),
    });
  }
  return response;
}

export async function POST(request: NextRequest) {
  return handlers.POST(request);
}
