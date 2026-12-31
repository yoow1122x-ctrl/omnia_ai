"use client";

import { signOut } from "next-auth/react";

export function DeletedAccount() {
  return (
    <main className="ambient flex min-h-screen items-center justify-center px-5">
      <section className="glass w-full max-w-lg rounded-3xl p-7 sm:p-9">
        <p className="text-[10px] font-medium uppercase tracking-[.18em] text-violet-200/65">OMNIA AI account</p>
        <h1 className="mt-3 text-2xl font-medium">Account data deleted</h1>
        <p className="mt-3 text-sm leading-6 text-white/55">This account&apos;s OMNIA data has been deleted. Sign out to clear this old session. If you choose to sign in again with Google, a new empty account can be created. A hashed session-revocation marker is retained for up to 31 days so existing login sessions cannot recreate deleted data.</p>
        <button type="button" onClick={() => void signOut({ callbackUrl: "/login" })} className="mt-6 inline-flex min-h-10 items-center rounded-xl bg-violet-200 px-4 text-xs font-medium text-[#130c1b] hover:bg-violet-100">Sign out</button>
      </section>
    </main>
  );
}
