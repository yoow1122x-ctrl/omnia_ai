"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type StoredAttachment = { name?: unknown; mimeType?: unknown; base64?: unknown; size?: unknown };
type AdminMessage = { id: string; role: "user" | "assistant"; content: string; createdAt: string; attachments: StoredAttachment[] };
type AdminUserData = {
  user: { id: string; name: string; email: string; status: "active" | "suspended"; createdAt: string; updatedAt: string };
  conversations: Array<{ id: string; title: string; mode: string; createdAt: string; updatedAt: string; messages: AdminMessage[] }>;
  projects: Array<{ id: string; name: string; prompt: string; summary: string; createdAt: string; updatedAt: string; files: Array<{ path: string; content: string }> }>;
  libraryFiles: Array<{ id: string; name: string; mimeType: string; size: number; createdAt: string }>;
};

function formatDate(value: string) {
  return new Date(value).toLocaleString();
}

export function AdminUserDetail({ userId }: { userId: string }) {
  const router = useRouter();
  const [data, setData] = useState<AdminUserData | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/admin/users/${encodeURIComponent(userId)}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as AdminUserData & { error?: string };
        if (!response.ok) throw new Error(result.error ?? "User details could not be loaded.");
        if (active) setData(result);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "User details could not be loaded.");
      });
    return () => { active = false; };
  }, [userId]);

  async function changeStatus(status: "active" | "suspended") {
    if (!data) return;
    const prompt = status === "suspended"
      ? "Suspend this account? The user will lose access to their account workspace."
      : "Restore this account's access?";
    if (!window.confirm(prompt)) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Account status could not be changed.");
      setData((current) => current ? { ...current, user: { ...current.user, status } } : current);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Account status could not be changed.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteUser() {
    if (!window.confirm("Permanently delete this user's account and all stored data? This cannot be undone.")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, { method: "DELETE" });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Account data could not be deleted.");
      router.push("/admin/users");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Account data could not be deleted.");
      setBusy(false);
    }
  }

  if (error && !data) return <p role="alert" className="rounded-xl border border-rose-200/15 bg-rose-100/[.05] px-4 py-3 text-xs text-rose-100/80">{error}</p>;
  if (!data) return <p role="status" className="text-xs text-white/45">Loading user record…</p>;

  const storedFiles = data.conversations.flatMap((chat) => chat.messages.flatMap((message) => message.attachments));

  return (
    <div className="space-y-5">
      <Link href="/admin/users" className="text-xs text-violet-200/75 hover:text-violet-100">← All users</Link>
      {error && <p role="alert" className="rounded-xl border border-rose-200/15 bg-rose-100/[.05] px-4 py-3 text-xs text-rose-100/80">{error}</p>}
      <section className="glass flex flex-wrap items-start justify-between gap-5 rounded-2xl p-5 sm:p-6">
        <div><p className="text-[10px] uppercase tracking-[.15em] text-white/35">User account</p><h2 className="mt-2 text-xl font-medium">{data.user.name || "Unnamed account"}</h2><p className="mt-1 text-xs text-white/50">{data.user.email}</p><p className="mt-3 text-[10px] text-white/35">Registered {formatDate(data.user.createdAt)} · Last active {formatDate(data.user.updatedAt)}</p><span className={`mt-3 inline-block rounded-full px-2.5 py-1 text-[9px] ${data.user.status === "active" ? "bg-emerald-200/[.08] text-emerald-100/80" : "bg-rose-200/[.08] text-rose-100/80"}`}>{data.user.status}</span></div>
        <div className="flex flex-wrap gap-2">
          <a href={`/api/admin/users/${encodeURIComponent(userId)}/export`} className="rounded-xl border border-violet-200/20 bg-violet-200/[.06] px-3 py-2.5 text-[10px] text-violet-100/80 hover:bg-violet-200/[.1]">Download export</a>
          <button type="button" disabled={busy} onClick={() => void changeStatus(data.user.status === "active" ? "suspended" : "active")} className="rounded-xl border border-white/10 px-3 py-2.5 text-[10px] text-white/70 hover:bg-white/[.05] disabled:opacity-40">{data.user.status === "active" ? "Suspend account" : "Reactivate account"}</button>
          <button type="button" disabled={busy} onClick={() => void deleteUser()} className="rounded-xl border border-rose-200/15 px-3 py-2.5 text-[10px] text-rose-100/80 hover:bg-rose-100/[.06] disabled:opacity-40">Delete account data</button>
        </div>
      </section>
      <section className="glass rounded-2xl p-5">
        <h3 className="text-sm font-medium">Conversations <span className="ml-1 text-white/35">({data.conversations.length})</span></h3>
        <p className="mt-1 text-[10px] leading-5 text-white/35">Viewing conversation and attachment content is recorded in the admin audit log.</p>
        {data.conversations.length === 0 ? <p className="mt-4 text-xs text-white/35">No stored conversations.</p> : <div className="mt-4 space-y-3">
          {data.conversations.map((chat) => <details key={chat.id} className="rounded-xl border border-white/[.07] bg-black/10">
            <summary className="cursor-pointer px-4 py-3 text-xs text-white/75"><span className="font-medium">{chat.title}</span><span className="ml-2 text-[10px] text-white/35">{chat.mode} · {formatDate(chat.updatedAt)} · {chat.messages.length} messages</span></summary>
            <div className="space-y-3 border-t border-white/[.06] p-4">
              {chat.messages.map((message) => <article key={message.id} className="rounded-lg border border-white/[.05] bg-white/[.02] p-3">
                <div className="flex justify-between gap-3"><p className="text-[9px] uppercase tracking-wide text-violet-200/65">{message.role}</p><time className="text-[9px] text-white/30">{formatDate(message.createdAt)}</time></div>
                <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-5 text-white/75">{message.content}</p>
                {message.attachments.length > 0 && <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {message.attachments.map((file, index) => {
                    const mimeType = typeof file.mimeType === "string" ? file.mimeType : "";
                    const name = typeof file.name === "string" ? file.name : `Attachment ${index + 1}`;
                    const base64 = typeof file.base64 === "string" ? file.base64 : "";
                    const isImage = base64 && /^image\/(png|jpeg|webp)$/.test(mimeType);
                    return <div key={`${name}-${index}`} className="rounded-lg border border-white/[.06] p-2">
                      <p className="truncate text-[10px] text-white/60">{name} <span className="text-white/30">{mimeType}</span></p>
                      {isImage ? <a href={`data:${mimeType};base64,${base64}`} target="_blank" rel="noreferrer" className="mt-2 block"><Image src={`data:${mimeType};base64,${base64}`} alt={name} width={800} height={600} unoptimized className="max-h-64 max-w-full rounded-lg object-contain" /></a> : <p className="mt-2 text-[9px] text-white/30">Metadata is stored; original file content is not retained for this attachment.</p>}
                    </div>;
                  })}
                </div>}
              </article>)}
            </div>
          </details>)}
        </div>}
      </section>
      <section className="glass rounded-2xl p-5">
        <h3 className="text-sm font-medium">Uploaded files <span className="ml-1 text-white/35">({storedFiles.length + data.libraryFiles.length})</span></h3>
        <p className="mt-2 text-[10px] leading-5 text-white/40">Library file content access is individually recorded in the admin audit log. Legacy conversation attachments are shown in their conversation above.</p>
        {data.libraryFiles.length > 0 && <div className="mt-3 space-y-2">{data.libraryFiles.map((file) => <div key={file.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-white/[.06] px-3 py-2"><span className="min-w-0 flex-1 truncate text-[10px] text-white/65">{file.name}</span><span className="text-[9px] text-white/35">{file.mimeType} · {(file.size / 1024).toFixed(1)} KB · {formatDate(file.createdAt)}</span><a href={`/api/admin/users/${encodeURIComponent(userId)}/files/${encodeURIComponent(file.id)}`} className="rounded border border-white/10 px-2 py-1 text-[9px] text-violet-100/70 hover:bg-white/[.05]">View</a></div>)}</div>}
      </section>
      <section className="glass rounded-2xl p-5">
        <h3 className="text-sm font-medium">Web Builder projects <span className="ml-1 text-white/35">({data.projects.length})</span></h3>
        {data.projects.length === 0 ? <p className="mt-3 text-xs text-white/35">No stored projects.</p> : <div className="mt-3 space-y-3">
          {data.projects.map((project) => <details key={project.id} className="rounded-xl border border-white/[.07] p-4">
            <summary className="cursor-pointer text-xs font-medium text-white/75">{project.name}<span className="ml-2 text-[10px] font-normal text-white/35">{formatDate(project.updatedAt)} · {project.files.length} files</span></summary>
            <p className="mt-3 whitespace-pre-wrap text-xs leading-5 text-white/60">{project.summary}</p>
            <p className="mt-2 whitespace-pre-wrap text-[10px] leading-5 text-white/40">Original request: {project.prompt}</p>
            <div className="mt-3 space-y-2">{project.files.map((file) => <details key={file.path} className="rounded-lg border border-white/[.06] p-3"><summary className="cursor-pointer text-[10px] text-violet-100/70">{file.path}</summary><pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-all text-[10px] leading-4 text-white/55">{file.content}</pre></details>)}</div>
          </details>)}
        </div>}
      </section>
    </div>
  );
}
