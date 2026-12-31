import { NextResponse } from "next/server";
import { database } from "@/lib/database";
import { recordSystemError, redactSensitiveText } from "@/lib/admin-data";

export function withApiErrors<Arguments extends unknown[]>(
  handler: (...args: Arguments) => Response | Promise<Response>,
) {
  return async (...args: Arguments): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (error) {
      const request = args[0] instanceof Request ? args[0] : undefined;
      const path = request ? new URL(request.url).pathname : "unknown";
      const errorName = error instanceof Error ? error.name : "UnknownError";
      const errorMessage = redactSensitiveText(error instanceof Error ? error.message : "Non-Error exception").slice(0, 300);
      console.error("API route failed", { path, errorName, errorMessage });
      try {
        recordSystemError(database, { path, errorName, message: errorMessage });
      } catch (loggingError) {
        console.error("API error could not be stored", loggingError instanceof Error ? loggingError.name : "UnknownError");
      }
      return NextResponse.json(
        { error: "The request could not be completed. Please retry." },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      );
    }
  };
}
