"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";

export function SuspendedAccount() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function deleteAccountData() {
    if (!window.confirm("Permanently delete your account data? This cannot be undone.")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/account/delete", { method: "DELETE" });
      if (!response.ok) throw new Error("Your account data could not be deleted. Contact the service operator.");
      window.location.assign("/login");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Your account data could not be deleted.");
      setBusy(false);
    }
  }

  return (
    <main className="ambient flex min-h-screen items-center justify-center px-5">
      <section className="glass w-full max-w-lg rounded-3xl p-7 sm:p-9">
        <p className="text-[10px] font-medium uppercase tracking-[.18em] text-violet-200/65">OMNIA AI account</p>
        <h1 className="mt-3 text-2xl font-medium">Account access is suspended</h1>
        <p className="mt-3 text-sm leading-6 text-white/55">This account cannot use the workspace while suspended. You can still download your account data or permanently delete it.</p>
        {error && <p role="alert" className="mt-4 rounded-xl border border-rose-200/15 bg-rose-100/[.05] px-3 py-2 text-xs text-rose-100/80">{error}</p>}
        <div className="mt-6 flex flex-wrap gap-3">
          <a href="/api/account/export" className="inline-flex min-h-10 items-center rounded-xl border border-violet-200/20 bg-violet-200/[.07] px-4 text-xs text-violet-100/85 hover:bg-violet-200/[.12]">Download account export</a>
          <button type="button" disabled={busy} onClick={() => void deleteAccountData()} className="min-h-10 rounded-xl border border-rose-200/15 px-4 text-xs text-rose-100/80 hover:bg-rose-100/[.06] disabled:opacity-50">{busy ? "Deleting..." : "Delete account data"}</button>
          <button type="button" onClick={() => void signOut({ callbackUrl: "/login" })} className="min-h-10 rounded-xl border border-white/10 px-4 text-xs text-white/55 hover:bg-white/[.05]">Sign out</button>
        </div>
      </section>
    </main>
  );
}
