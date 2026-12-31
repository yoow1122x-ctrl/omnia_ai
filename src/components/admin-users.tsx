"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Search } from "lucide-react";

type UserRow = {
  id: string;
  name: string;
  email: string;
  status: "active" | "suspended";
  createdAt: string;
  updatedAt: string;
  chats: number;
  messages: number;
  uploadedFiles: number;
  projects: number;
};

type UserResult = { users: UserRow[]; total: number; page: number; pageSize: number };

export function AdminUsers() {
  const [result, setResult] = useState<UserResult | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [activity, setActivity] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const loadUsers = useCallback(async (nextPage: number) => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ q: query, status, activity, from, to, page: String(nextPage) });
    try {
      const response = await fetch(`/api/admin/users?${params}`, { cache: "no-store" });
      const data = await response.json() as UserResult & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Users could not be loaded.");
      setResult(data);
      setPage(data.page);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Users could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [activity, from, query, status, to]);

  useEffect(() => { void loadUsers(1); }, [loadUsers]);

  function submitFilters(event: FormEvent) {
    event.preventDefault();
    void loadUsers(1);
  }

  const pageCount = Math.max(1, Math.ceil((result?.total ?? 0) / (result?.pageSize ?? 50)));

  return (
    <div className="space-y-5">
      <header><h2 className="text-xl font-medium">Users</h2><p className="mt-1 text-xs text-white/40">Account records, registration dates, recent activity, and service usage.</p></header>
      <form onSubmit={submitFilters} className="glass grid gap-3 rounded-2xl p-4 sm:grid-cols-2 lg:grid-cols-6">
        <label className="sm:col-span-2"><span className="sr-only">Search name or email</span><span className="flex h-10 items-center gap-2 rounded-lg border border-white/10 bg-black/15 px-3"><Search size={14} className="text-white/35" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name or email" className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-white/30" /></span></label>
        <label className="text-[10px] text-white/40">Status<select value={status} onChange={(event) => setStatus(event.target.value)} className="mt-1 block h-10 w-full rounded-lg border border-white/10 bg-[#151620] px-2 text-xs text-white"><option value="all">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option></select></label>
        <label className="text-[10px] text-white/40">Activity<select value={activity} onChange={(event) => setActivity(event.target.value)} className="mt-1 block h-10 w-full rounded-lg border border-white/10 bg-[#151620] px-2 text-xs text-white"><option value="all">Any activity</option><option value="7">Active · 7 days</option><option value="30">Active · 30 days</option><option value="90">Active · 90 days</option><option value="inactive">Inactive · 30+ days</option></select></label>
        <label className="text-[10px] text-white/40">Registered from<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="mt-1 block h-10 w-full rounded-lg border border-white/10 bg-[#151620] px-2 text-xs text-white" /></label>
        <label className="text-[10px] text-white/40">Registered to<input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="mt-1 block h-10 w-full rounded-lg border border-white/10 bg-[#151620] px-2 text-xs text-white" /></label>
        <button type="submit" className="h-10 self-end rounded-lg bg-violet-200 px-4 text-xs font-medium text-[#130c1b] hover:bg-violet-100">Apply filters</button>
      </form>
      {error && <p role="alert" className="rounded-xl border border-rose-200/15 bg-rose-100/[.05] px-4 py-3 text-xs text-rose-100/80">{error}</p>}
      <section className="glass overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-white/[.07] px-4 py-3"><p className="text-xs text-white/65">{result ? `${result.total.toLocaleString()} account${result.total === 1 ? "" : "s"}` : "Loading accounts..."}</p>{loading && <span className="text-[10px] text-violet-200/60">Updating…</span>}</div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="bg-white/[.025] text-[10px] uppercase tracking-wide text-white/35"><tr><th className="px-4 py-3 font-medium">User</th><th className="px-4 py-3 font-medium">Registered</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Activity</th><th className="px-4 py-3 font-medium">Chats / messages</th><th className="px-4 py-3 font-medium">Files / projects</th><th className="px-4 py-3" /></tr></thead>
            <tbody className="divide-y divide-white/[.05]">
              {result?.users.map((user) => <tr key={user.id} className="hover:bg-white/[.02]">
                <td className="px-4 py-3"><Link href={`/admin/users/${encodeURIComponent(user.id)}`} className="font-medium text-white/85 hover:text-violet-200">{user.name || "Unnamed account"}</Link><p className="mt-1 text-[10px] text-white/40">{user.email}</p></td>
                <td className="whitespace-nowrap px-4 py-3 text-white/50">{new Date(user.createdAt).toLocaleDateString()}</td>
                <td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-[9px] ${user.status === "active" ? "bg-emerald-200/[.08] text-emerald-100/80" : "bg-rose-200/[.08] text-rose-100/80"}`}>{user.status}</span></td>
                <td className="whitespace-nowrap px-4 py-3 text-white/50">{new Date(user.updatedAt).toLocaleDateString()}</td>
                <td className="px-4 py-3 text-white/55">{user.chats} / {user.messages}</td>
                <td className="px-4 py-3 text-white/55">{user.uploadedFiles} / {user.projects}</td>
                <td className="px-4 py-3"><Link href={`/admin/users/${encodeURIComponent(user.id)}`} className="text-violet-200/75 hover:text-violet-100">Details</Link></td>
              </tr>)}
              {result?.users.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-white/35">No users match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-white/[.07] px-4 py-3"><p className="text-[10px] text-white/35">Page {page} of {pageCount}</p><div className="flex gap-2"><button type="button" disabled={page <= 1 || loading} onClick={() => void loadUsers(page - 1)} className="rounded-lg border border-white/10 px-3 py-2 text-[10px] text-white/60 disabled:opacity-30">Previous</button><button type="button" disabled={page >= pageCount || loading} onClick={() => void loadUsers(page + 1)} className="rounded-lg border border-white/10 px-3 py-2 text-[10px] text-white/60 disabled:opacity-30">Next</button></div></div>
      </section>
    </div>
  );
}
