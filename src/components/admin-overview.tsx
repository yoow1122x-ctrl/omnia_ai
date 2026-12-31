"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Activity, FileText, FolderCode, Images, MessageSquare, Users } from "lucide-react";

type Stats = {
  users: number;
  activeUsers: number;
  chats: number;
  messages: number;
  uploadedFiles: number;
  projects: number;
  activeWindowDays: number;
};

const cards = [
  { key: "users", label: "Total users", icon: Users },
  { key: "activeUsers", label: "Active users", icon: Activity },
  { key: "chats", label: "Conversations", icon: MessageSquare },
  { key: "messages", label: "Messages", icon: FileText },
  { key: "uploadedFiles", label: "Uploaded files", icon: Images },
  { key: "projects", label: "Web Builder projects", icon: FolderCode },
] as const;

export function AdminOverview() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/admin/stats", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json() as Stats & { error?: string };
        if (!response.ok) throw new Error(data.error ?? "Admin statistics could not be loaded.");
        if (active) setStats(data);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Admin statistics could not be loaded.");
      });
    return () => { active = false; };
  }, []);

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="rounded-xl border border-rose-200/15 bg-rose-100/[.05] px-4 py-3 text-xs text-rose-100/80">{error}</p>}
      <section aria-label="Dashboard statistics" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map(({ key, label, icon: Icon }) => (
          <article key={key} className="glass rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs text-white/50">{label}</p>
              <Icon size={16} className="text-violet-200/70" />
            </div>
            <p className="mt-4 text-3xl font-medium tracking-tight">{stats ? stats[key].toLocaleString() : "—"}</p>
            {key === "activeUsers" && <p className="mt-1 text-[10px] text-white/35">Active in the last {stats?.activeWindowDays ?? 30} days</p>}
          </article>
        ))}
      </section>
      <section className="glass flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div><h2 className="text-sm font-medium">Account operations</h2><p className="mt-1 text-xs text-white/40">Search accounts, inspect audited support records, and manage account status.</p></div>
        <div className="flex gap-2">
          <Link href="/admin/users" className="rounded-xl bg-violet-200 px-4 py-2.5 text-xs font-medium text-[#130c1b] hover:bg-violet-100">Manage users</Link>
          <Link href="/admin/events" className="rounded-xl border border-white/10 px-4 py-2.5 text-xs text-white/70 hover:bg-white/[.05]">View activity</Link>
        </div>
      </section>
      <p className="text-[10px] leading-5 text-white/30">Statistics are computed from the configured SQLite database; no sample or synthetic production records are used.</p>
    </div>
  );
}
