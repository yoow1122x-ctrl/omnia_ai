"use client";

import Link from "next/link";
import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Sparkles } from "lucide-react";
import { signIn } from "next-auth/react";
import { AiOrb } from "@/components/ai-orb";

export function LandingPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const reducedMotion = useReducedMotion();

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
      window.location.assign("/app");
    } catch (reason) {
      console.error("Guest session could not be started.", reason);
      setError("Guest mode could not be started. Please try again.");
      setBusy(false);
    }
  }

  const reveal = reducedMotion ? {} : {
    initial: { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: .65, ease: "easeOut" as const },
  };

  return (
    <main className="ambient welcome-screen min-h-screen overflow-hidden">
      <header className="welcome-header">
        <Link href="/" aria-label="OMNIA AI welcome" className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-xl border border-orange-100/15 bg-orange-100/[.07] text-orange-100"><Sparkles size={16} /></span>
          <span className="text-[12px] font-semibold tracking-[.18em]">OMNIA<span className="ml-1 text-[9px] font-medium tracking-[.2em] text-white/40">AI</span></span>
        </Link>
        <Link href="/login" className="welcome-signin-link">Sign in <ArrowRight size={13} /></Link>
      </header>

      <section className="welcome-content">
        <motion.div {...reveal} className="welcome-copy">
          <p className="welcome-eyebrow"><span className="size-1.5 rounded-full bg-orange-100 shadow-[0_0_12px_rgba(255,181,122,.8)]" />A personal intelligence</p>
          <h1>One Intelligence.<br /><span>Infinite Possibilities.</span></h1>
          <p className="welcome-description">A thoughtful space for ideas, questions, and the work you want to move forward.</p>
          <div className="welcome-orb-wrap"><AiOrb className="size-44 sm:size-52" /></div>

          <div className="welcome-actions">
            <button type="button" onClick={() => void continueWithGoogle()} disabled={busy} className="welcome-primary-action">
              <Sparkles size={15} />{busy ? "Opening Google..." : "Get started"}<ArrowRight size={15} />
            </button>
            <button type="button" onClick={() => void continueAsGuest()} disabled={busy} className="welcome-guest-action">
              Continue as guest
            </button>
          </div>
          <p className="welcome-terms">Secure Google sign-in · Guest conversations are temporary.</p>
          {error && <p role="alert" className="welcome-error">{error}</p>}
        </motion.div>
      </section>
    </main>
  );
}
