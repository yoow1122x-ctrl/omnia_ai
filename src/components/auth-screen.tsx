"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Sparkles } from "lucide-react";
import { signIn } from "next-auth/react";
import { AiOrb } from "@/components/ai-orb";

type AuthVariant = "login" | "register";

function AuthScreenContent({ variant }: { variant: AuthVariant }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const searchParams = useSearchParams();
  const isRegister = variant === "register";

  useEffect(() => {
    const authError = searchParams.get("error");
    if (authError) {
      const messages: Record<string, string> = {
        AccessDenied: "Google canceled or denied authorization. Please try again.",
        OAuthCallback: "Google sign-in could not complete. Please try again.",
        OAuthSignin: "Google sign-in could not start. Please try again.",
        Configuration: "Google sign-in is unavailable. Check the server OAuth configuration.",
      };
      setError(messages[authError] ?? "Google sign-in failed. Please try again.");
    }
    let active = true;
    void fetch("/api/account/session", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Account status returned HTTP ${response.status}.`);
        return response.json() as Promise<{ authenticated?: boolean }>;
      })
      .then((data) => { if (active && data.authenticated) router.replace("/app"); })
      .catch((reason: unknown) => {
        console.error("Authentication status could not be loaded.", reason);
        if (active) setError("Account status could not be checked. Please reload and try again.");
      });
    return () => { active = false; };
  }, [router, searchParams]);

  async function continueWithGoogle() {
    setBusy(true);
    setError("");
    try {
      await signIn("google", { callbackUrl: "/app" });
    } catch (reason) {
      console.error("Google sign-in could not start.", reason);
      setError("Google sign-in could not start. Please try again.");
      setBusy(false);
    }
  }

  async function continueAsGuest() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/guest/enter", { method: "POST" });
      if (!response.ok) throw new Error(`Guest session setup returned HTTP ${response.status}.`);
      router.replace("/app");
    } catch (reason) {
      console.error("Guest session could not be started.", reason);
      setError("Guest mode could not be started. Please try again.");
      setBusy(false);
    }
  }

  return (
    <main className="ambient auth-screen">
      <header className="welcome-header">
        <Link href="/landing" aria-label="OMNIA AI welcome" className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-xl border border-orange-100/15 bg-orange-100/[.07] text-orange-100"><Sparkles size={16} /></span>
          <span className="text-[12px] font-semibold tracking-[.18em]">OMNIA<span className="ml-1 text-[9px] font-medium tracking-[.2em] text-white/40">AI</span></span>
        </Link>
        <Link href={isRegister ? "/login" : "/register"} className="welcome-signin-link">{isRegister ? "Sign in" : "Create account"} <ArrowRight size={13} /></Link>
      </header>

      <section className="auth-layout">
        <div className="auth-intro">
          <p className="welcome-eyebrow"><span className="size-1.5 rounded-full bg-orange-100 shadow-[0_0_12px_rgba(255,181,122,.8)]" />{isRegister ? "Your workspace begins here" : "Welcome back"}</p>
          <h1>{isRegister ? "Create your account." : "Good to see you again."}</h1>
          <p className="auth-description">{isRegister ? "Create a private OMNIA workspace securely with your Google account." : "Sign in to continue to your conversations and saved work."}</p>
          <div className="auth-orb-wrap"><AiOrb className="size-36 sm:size-44" /></div>
        </div>

        <section className="auth-card" aria-labelledby="auth-card-title">
          <div className="mb-6">
            <p className="text-[9px] font-semibold uppercase tracking-[.18em] text-orange-100/65">Secure account access</p>
            <h2 id="auth-card-title" className="mt-2 text-[20px] font-semibold tracking-[-.03em]">{isRegister ? "Continue with Google" : "Sign in to OMNIA"}</h2>
            <p className="mt-2 text-[11px] leading-5 text-white/50">{isRegister ? "Email and password registration is not enabled for this workspace." : "Google sign-in is the configured account provider."}</p>
          </div>

          {error && <p role="alert" className="mb-4 rounded-xl border border-rose-200/15 bg-rose-100/[.05] px-3 py-2.5 text-[10px] leading-4 text-rose-100/80">{error}</p>}

          <button type="button" onClick={() => void continueWithGoogle()} disabled={busy} className="auth-google-button">
            <span className="grid size-7 place-items-center rounded-full bg-white text-[12px] font-bold text-[#4285f4]">G</span>
            <span>{busy ? "Opening Google..." : "Continue with Google"}</span>
            <ArrowRight size={15} className="ml-auto" />
          </button>
          <div className="auth-divider"><span>or</span></div>
          <button type="button" onClick={() => void continueAsGuest()} disabled={busy} className="auth-guest-button">{busy ? "Opening workspace..." : "Continue as guest"}</button>
          <p className="mt-4 text-center text-[9px] leading-4 text-white/35">Guest conversations are temporary and disappear when the session ends.</p>
          <p className="mt-5 text-center text-[10px] text-white/45">{isRegister ? "Already have an account?" : "New to OMNIA?"} <Link href={isRegister ? "/login" : "/register"} className="ml-1 text-orange-100/85 underline underline-offset-4">{isRegister ? "Sign in" : "Create an account"}</Link></p>
        </section>
      </section>
    </main>
  );
}

export function AuthScreen({ variant }: { variant: AuthVariant }) {
  return <Suspense fallback={<main className="ambient min-h-screen" />}><AuthScreenContent variant={variant} /></Suspense>;
}
