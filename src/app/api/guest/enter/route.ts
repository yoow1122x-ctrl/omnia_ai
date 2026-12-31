import { NextResponse } from "next/server";
import { withApiErrors } from "@/lib/api-errors";

async function handlePost() {
  const response = NextResponse.json({ guest: true });
  response.cookies.set("omnia_guest", "1", {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  return response;
}

export const POST = withApiErrors(handlePost);
