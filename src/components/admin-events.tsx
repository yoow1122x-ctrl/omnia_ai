"use client";

import { useEffect, useState } from "react";

type AdminEvent = { id: string; actor_email: string; target_user_id: string | null; action: string; detail: string; created_at: string };
type SystemError = { id: string; path: string; error_name: string; message: string; created_at: string };

export function AdminEvents() {
  const [events, setEvents] = useState<AdminEvent[]>([]);
  const [errors, setErrors] = useState<SystemError[]>([]);
  const [retentionDays, setRetentionDays] = useState(180);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/admin/events", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json() as { events?: AdminEvent[]; errors?: SystemError[]; retentionDays?: number; error?: string };
        if (!response.ok) throw new Error(data.error ?? "Activity data could not be loaded.");
        if (active) {
          setEvents(data.events ?? []);
          setErrors(data.errors ?? []);
          setRetentionDays(data.retentionDays ?? 180);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Activity data could not be loaded.");
      });
    return () => { active = false; };
  }, []);

  return (
    <div className="space-y-5">
      <header><h2 className="text-xl font-medium">Activity and errors</h2><p className="mt-1 text-xs text-white/40">Admin content access, account changes, and unexpected API errors. Retained for {retentionDays} days.</p></header>
      {error && <p role="alert" className="rounded-xl border border-rose-200/15 bg-rose-100/[.05] px-4 py-3 text-xs text-rose-100/80">{error}</p>}
      <section className="glass rounded-2xl p-5">
        <h3 className="text-sm font-medium">Admin audit events <span className="text-white/35">({events.length})</span></h3>
        <div className="mt-3 divide-y divide-white/[.06]">
          {events.map((event) => <article key={event.id} className="grid gap-1 py-3 sm:grid-cols-[1fr_auto]">
            <div><p className="text-xs text-white/75">{event.action.replaceAll("_", " ")}</p><p className="mt-1 break-all text-[10px] text-white/40">Admin: {event.actor_email}{event.target_user_id ? ` · User ID: ${event.target_user_id}` : ""}</p></div>
            <time className="text-[10px] text-white/35">{new Date(event.created_at).toLocaleString()}</time>
          </article>)}
          {!events.length && <p className="py-5 text-xs text-white/35">No admin audit events recorded yet.</p>}
        </div>
      </section>
      <section className="glass rounded-2xl p-5">
        <h3 className="text-sm font-medium">Unexpected API errors <span className="text-white/35">({errors.length})</span></h3>
        <p className="mt-1 text-[10px] leading-5 text-white/35">Only unhandled route failures are persisted here; normal validation and provider responses remain in the server logs.</p>
        <div className="mt-3 divide-y divide-white/[.06]">
          {errors.map((item) => <article key={item.id} className="grid gap-1 py-3 sm:grid-cols-[1fr_auto]">
            <div><p className="text-xs text-rose-100/75">{item.error_name} <span className="text-white/45">· {item.path}</span></p><p className="mt-1 break-words text-[10px] text-white/45">{item.message}</p></div>
            <time className="text-[10px] text-white/35">{new Date(item.created_at).toLocaleString()}</time>
          </article>)}
          {!errors.length && <p className="py-5 text-xs text-white/35">No unhandled API errors recorded.</p>}
        </div>
      </section>
    </div>
  );
}
