const windows = new Map<string, { startedAt: number; count: number }>();

export function allowGuestRequest(request: Request, scope: string, limit: number, windowMs = 60_000) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const address = request.headers.get("x-real-ip") ?? forwarded ?? "local";
  const key = `${scope}:${address}`;
  const now = Date.now();
  const current = windows.get(key);
  if (!current || now - current.startedAt >= windowMs) {
    windows.set(key, { startedAt: now, count: 1 });
    return true;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  if (windows.size > 5000) {
    for (const [entryKey, value] of windows) if (now - value.startedAt >= windowMs) windows.delete(entryKey);
  }
  return true;
}