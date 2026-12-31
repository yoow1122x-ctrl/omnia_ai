import { NextResponse } from "next/server";
import { withApiErrors } from "@/lib/api-errors";

async function handlePost() {
  const response = NextResponse.json({ guest: false });
  response.cookies.delete("omnia_guest");
  return response;
}

export const POST = withApiErrors(handlePost);
