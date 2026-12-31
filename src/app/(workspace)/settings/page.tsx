"use client";

import { useEffect, useRef, useState } from "react";
import { AudioLines, BrainCircuit, Check, Download, KeyRound, Mic, Mic2, MicOff, Moon, Play, Square, Sun, Trash2, Volume2, VolumeX } from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { GUEST_PREFERENCES_KEY } from "@/lib/guest-storage";
import { assignVoiceProfiles, DEFAULT_VOICE_PREFERENCES, getAzureSpeechVoice, normalizeVoicePreferences, SPEECH_LANGUAGES, VOICE_PROFILES, type SpeechLocale, type VoicePreferences, type VoiceProfileId } from "@/lib/voice-preferences";
import { clearPersistedGuestVoicePreferences, getGuestVoicePreferences, setGuestVoicePreferences } from "@/lib/guest-voice-preferences";
import { browserVoicesForLanguage, createSpeechPlayback, resolveBrowserVoice, type SpeechPlaybackController } from "@/lib/voice-speech";

type GuestPreferences = { theme: "dark" | "light"; language: string; compactResponses: boolean; notifications: boolean; voice: VoicePreferences };
type MicrophonePermission = PermissionState | "checking" | "unsupported" | "unavailable";
const defaults: GuestPreferences = { theme: "dark", language: "en", compactResponses: false, notifications: false, voice: DEFAULT_VOICE_PREFERENCES };

export default function SettingsPage() {
  const { setTheme } = useTheme();
  const [preferences, setPreferences] = useState(defaults);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [speechConfigured, setSpeechConfigured] = useState(false);
  const [checked, setChecked] = useState(false);
  const [notice, setNotice] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [memories, setMemories] = useState<Array<{ id: string; content: string }>>([]);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speechSynthesisSupported, setSpeechSynthesisSupported] = useState(false);
  const [previewProfile, setPreviewProfile] = useState<VoiceProfileId | null>(null);
  const [voiceStatus, setVoiceStatus] = useState("");
  const [microphonePermission, setMicrophonePermission] = useState<MicrophonePermission>("checking");
  const [microphoneError, setMicrophoneError] = useState("");
  const [microphoneGuideOpen, setMicrophoneGuideOpen] = useState(false);
  const [microphoneConnecting, setMicrophoneConnecting] = useState(false);
  const [microphoneEnabled, setMicrophoneEnabled] = useState(false);
  const [microphoneTesting, setMicrophoneTesting] = useState(false);
  const [microphoneLevel, setMicrophoneLevel] = useState(0);
  const [microphones, setMicrophones] = useState<MediaDeviceInfo[]>([]);
  const previewGenerationRef = useRef(0);
  const previewPlaybackRef = useRef<SpeechPlaybackController | null>(null);
  const microphoneStreamRef = useRef<MediaStream | null>(null);
  const microphoneAudioContextRef = useRef<AudioContext | null>(null);
  const microphoneAnalyserRef = useRef<AnalyserNode | null>(null);
  const microphoneAnimationFrameRef = useRef<number | null>(null);
  const microphoneRequestInFlightRef = useRef(false);

  useEffect(() => {
    if ("speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined") {
      setSpeechSynthesisSupported(true);
      const synthesis = window.speechSynthesis;
      const updateVoices = () => setAvailableVoices(synthesis.getVoices());
      updateVoices();
      synthesis.addEventListener("voiceschanged", updateVoices);
      return () => synthesis.removeEventListener("voiceschanged", updateVoices);
    }
    setSpeechSynthesisSupported(false);
  }, []);
  useEffect(() => () => {
    previewGenerationRef.current += 1;
    previewPlaybackRef.current?.stop();
  }, []);
  useEffect(() => {
    let active = true;
    let permission: PermissionStatus | null = null;
    const updatePermission = () => {
      if (active && permission) setMicrophonePermission(permission.state);
    };
    const secureLocalhost = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(window.location.hostname);
    if (!window.isSecureContext && !secureLocalhost) setMicrophonePermission("unavailable");
    else if (!navigator.mediaDevices?.getUserMedia) setMicrophonePermission("unavailable");
    else if (!navigator.permissions?.query) setMicrophonePermission("unsupported");
    else {
      void navigator.permissions.query({ name: "microphone" as PermissionName }).then((status) => {
        if (!active) return;
        permission = status;
        updatePermission();
        permission.addEventListener("change", updatePermission);
      }).catch(() => { if (active) setMicrophonePermission("unsupported"); });
    }
    return () => {
      active = false;
      permission?.removeEventListener("change", updatePermission);
    };
  }, []);
  useEffect(() => () => {
    if (microphoneAnimationFrameRef.current !== null) window.cancelAnimationFrame(microphoneAnimationFrameRef.current);
    microphoneStreamRef.current?.getTracks().forEach((track) => track.stop());
    const context = microphoneAudioContextRef.current;
    microphoneAudioContextRef.current = null;
    if (context && context.state !== "closed") void context.close().catch((reason: unknown) => console.warn("Microphone monitor cleanup failed.", reason));
  }, []);

  const previewLocale: SpeechLocale = preferences.voice.speechLanguage === "auto" ? "en" : preferences.voice.speechLanguage;
  const voiceAssignments = assignVoiceProfiles(browserVoicesForLanguage(availableVoices, previewLocale), preferences.voice);
  const distinctVoiceCount = new Set(Object.values(voiceAssignments).filter((voice): voice is SpeechSynthesisVoice => Boolean(voice)).map((voice) => voice.name.toLocaleLowerCase())).size;
  const selectedProfile = preferences.voice.voiceProfile;

  useEffect(() => {
    fetch("/api/config", { cache: "no-store" }).then((response) => response.json()).then((data) => {
      setGeminiConfigured(Boolean(data.geminiConfigured));
      setSpeechConfigured(Boolean(data.speechConfigured));
    }).catch(() => { setGeminiConfigured(false); setSpeechConfigured(false); }).finally(() => setChecked(true));
    fetch("/api/account/session", { cache: "no-store" }).then((response) => response.json()).then((data) => {
      setAuthenticated(Boolean(data.authenticated));
      if (data.authenticated) {
        fetch("/api/account/settings", { cache: "no-store" }).then((response) => response.json()).then((settings) => {
          if (settings.settings) {
            setMemoryEnabled(Boolean(settings.settings.memoryEnabled));
            setPreferences((current) => ({ ...current, language: settings.settings.language ?? current.language, compactResponses: Boolean(settings.settings.compactResponses), theme: settings.settings.theme === "light" ? "light" : "dark", notifications: Boolean(settings.settings.notifications), voice: normalizeVoicePreferences(settings.settings.voice) }));
          }
        }).catch(() => undefined);
        fetch("/api/account/memories", { cache: "no-store" }).then((response) => response.json()).then((data) => setMemories(data.memories ?? [])).catch(() => setMemories([]));
      } else {
        clearPersistedGuestVoicePreferences();
        setPreferences((current) => ({ ...current, voice: getGuestVoicePreferences() }));
      }
    }).catch(() => setAuthenticated(false));
  }, []);

  function save(next: GuestPreferences) {
    setPreferences(next);
    setTheme(next.theme);
    if (authenticated) {
      void fetch("/api/account/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ language: next.language, compactResponses: next.compactResponses, theme: next.theme, notifications: next.notifications }) }).then((response) => {
        if (!response.ok) throw new Error("The account preferences could not be saved.");
        setNotice("Account preferences saved.");
      }).catch(() => setNotice("The account preferences could not be saved. Please try again."));
      return;
    }
    try {
      localStorage.setItem(GUEST_PREFERENCES_KEY, JSON.stringify({
        theme: next.theme,
        language: next.language,
        compactResponses: next.compactResponses,
        notifications: next.notifications,
      }));
      setNotice("Guest preferences saved on this device.");
    } catch {
      setNotice("The guest preference could not be saved on this device.");
    }
  }

  function saveVoice(voice: VoicePreferences) {
    const nextVoice = normalizeVoicePreferences(voice);
    setPreferences((current) => ({ ...current, voice: nextVoice }));
    if (authenticated) {
      void fetch("/api/account/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ voice: nextVoice }) }).then((response) => {
        if (!response.ok) throw new Error("Voice preferences could not be saved.");
        setNotice("Voice preferences saved to your account.");
      }).catch(() => setNotice("Voice preferences could not be saved. Please try again."));
      return;
    }
    setGuestVoicePreferences(nextVoice);
    setNotice("Voice preferences will remain available during this guest session.");
  }

  function stopVoicePreview() {
    previewGenerationRef.current += 1;
    previewPlaybackRef.current?.stop();
    previewPlaybackRef.current = null;
    setPreviewProfile(null);
  }

  function selectVoiceProfile(profileId: VoiceProfileId) {
    const voice = voiceAssignments[profileId];
    const providerVoice = previewLocale === "en" ? null : getAzureSpeechVoice(previewLocale, profileId);
    if (!voice && !(speechConfigured && providerVoice)) {
      const profile = VOICE_PROFILES.find((item) => item.id === profileId);
      setVoiceStatus(`${profile?.name ?? "This voice"} is unavailable for ${previewLocale === "so" ? "Somali" : previewLocale === "de" ? "German" : "English"}. Configure Azure Speech or choose an available matching system voice.`);
      return;
    }
    stopVoicePreview();
    saveVoice({ ...preferences.voice, voiceProfile: profileId, voiceName: voice?.name ?? "" });
    setVoiceStatus(`${VOICE_PROFILES.find((item) => item.id === profileId)?.name ?? "Voice"} selected${providerVoice ? ` · Azure ${providerVoice}` : voice ? ` · ${voice.name}` : ""}`);
  }

  function previewLanguageVoice(profileId: VoiceProfileId, language: SpeechLocale, sentence: string, languageName: string) {
    const voice = resolveBrowserVoice(availableVoices, language, { ...preferences.voice, voiceProfile: profileId, voiceName: "" });
    const profile = VOICE_PROFILES.find((item) => item.id === profileId);
    const providerVoice = getAzureSpeechVoice(language, profileId);
    if ((!speechConfigured || !providerVoice) && !voice) {
      setVoiceStatus(`${languageName} speech is unavailable for ${profile?.name ?? "this voice"}. Configure Azure Speech or install a matching ${language === "so" ? "so-SO" : language === "de" ? "de-DE" : "en"} system voice.`);
      return;
    }
    stopVoicePreview();
    const generation = ++previewGenerationRef.current;
    const previewPreferences = { ...preferences.voice, voiceProfile: profileId, voiceName: voice?.name ?? "" };
    const playback = createSpeechPlayback(sentence, previewPreferences, {
      onEnd: () => {
        if (previewGenerationRef.current !== generation) return;
        previewPlaybackRef.current = null;
        setPreviewProfile(null);
        setVoiceStatus(`${profile?.name ?? "Voice"} ${languageName} preview complete.`);
      },
      onError: (reason) => {
        if (previewGenerationRef.current !== generation) return;
        previewPlaybackRef.current = null;
        setPreviewProfile(null);
        setVoiceStatus(reason.message);
      },
    }, language);
    previewPlaybackRef.current = playback;
    setPreviewProfile(profileId);
    setVoiceStatus(`Previewing ${profile?.name ?? "voice"} · ${languageName}${providerVoice && speechConfigured ? ` · Azure ${providerVoice}` : voice ? ` · ${voice.name}` : ""}`);
    try {
      playback.start();
    } catch (reason) {
      previewGenerationRef.current += 1;
      playback.stop();
      setPreviewProfile(null);
      setVoiceStatus(reason instanceof Error ? `Voice preview failed: ${reason.message}` : "Voice preview could not play. Try again.");
    }
  }

  function previewVoice(profileId: VoiceProfileId) {
    const language = previewLocale;
    const sample = language === "so"
      ? "Asc! Ku soo dhawoow OMNIA AI. Sideen maanta kuu caawin karaa?"
      : language === "de"
        ? "Hallo! Willkommen bei OMNIA AI. Wie kann ich dir heute helfen?"
        : "Hello! Welcome to OMNIA AI. I'm here to help you today.";
    previewLanguageVoice(profileId, language, sample, language === "so" ? "Somali" : language === "de" ? "German" : "English");
  }

  function previewSomali() {
    previewLanguageVoice(preferences.voice.voiceProfile, "so", "Asc! Ku soo dhawoow OMNIA AI. Sideen maanta kuu caawin karaa?", "Somali");
  }

  function previewGerman() {
    previewLanguageVoice(preferences.voice.voiceProfile, "de", "Hallo! Willkommen bei OMNIA AI. Wie kann ich dir heute helfen?", "German");
  }

  function microphoneAccessProblem() {
    const secureLocalhost = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(window.location.hostname);
    if (!window.isSecureContext && !secureLocalhost) return "Microphone access requires HTTPS. Localhost is allowed for development.";
    if (!navigator.mediaDevices?.getUserMedia) return "This browser does not expose microphone capture. Try a current browser over HTTPS or localhost.";
    return "";
  }

  function microphoneErrorMessage(reason: unknown) {
    const name = reason instanceof DOMException ? reason.name : "";
    if (name === "NotAllowedError" || name === "SecurityError") {
      setMicrophonePermission("denied");
      return "Microphone access was denied or blocked by the browser or operating system.";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      setMicrophonePermission("unavailable");
      return "No microphone is connected or available to this browser.";
    }
    if (name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError") {
      return "The selected microphone is no longer available. Choose another input device.";
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return "The microphone is busy or unavailable. Close other apps using it and try again.";
    }
    return reason instanceof Error ? `Microphone access failed: ${reason.message}` : "Microphone access failed. Check browser settings and try again.";
  }

  async function refreshMicrophones() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setMicrophones(devices.filter((device) => device.kind === "audioinput"));
    } catch (reason) {
      console.warn("Available microphone devices could not be listed.", reason);
      setMicrophoneError("Microphone access is enabled, but input devices could not be listed.");
    }
  }

  async function enableMicrophone(): Promise<boolean> {
    if (microphoneStreamRef.current) return true;
    if (microphoneRequestInFlightRef.current) return false;
    const accessProblem = microphoneAccessProblem();
    if (accessProblem) {
      setMicrophonePermission("unavailable");
      setMicrophoneError(accessProblem);
      return false;
    }
    setMicrophoneError("");
    microphoneRequestInFlightRef.current = true;
    setMicrophoneConnecting(true);
    try {
      const microphoneDeviceId = preferences.voice.microphoneDeviceId;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: microphoneDeviceId ? { deviceId: { exact: microphoneDeviceId } } : true,
      });
      microphoneStreamRef.current = stream;
      setMicrophoneEnabled(true);
      setMicrophonePermission("granted");
      stream.getAudioTracks().forEach((track) => track.addEventListener("ended", () => {
        if (microphoneStreamRef.current !== stream) return;
        microphoneStreamRef.current = null;
        setMicrophoneEnabled(false);
        stopMicrophoneTest();
      }));
      await refreshMicrophones();
      return true;
    } catch (reason) {
      setMicrophoneError(microphoneErrorMessage(reason));
      return false;
    } finally {
      microphoneRequestInFlightRef.current = false;
      setMicrophoneConnecting(false);
    }
  }

  function stopMicrophoneTest() {
    if (microphoneAnimationFrameRef.current !== null) window.cancelAnimationFrame(microphoneAnimationFrameRef.current);
    microphoneAnimationFrameRef.current = null;
    microphoneAnalyserRef.current = null;
    const context = microphoneAudioContextRef.current;
    microphoneAudioContextRef.current = null;
    if (context && context.state !== "closed") void context.close().catch((reason: unknown) => console.warn("Microphone monitor cleanup failed.", reason));
    setMicrophoneTesting(false);
    setMicrophoneLevel(0);
  }

  async function testMicrophoneInput() {
    if (microphoneTesting) {
      stopMicrophoneTest();
      return;
    }
    if (!microphoneStreamRef.current && !await enableMicrophone()) return;
    const stream = microphoneStreamRef.current;
    const browserWindow = window as Window & { webkitAudioContext?: typeof AudioContext };
    const AudioContextConstructor = window.AudioContext ?? browserWindow.webkitAudioContext;
    if (!stream || !AudioContextConstructor) {
      setMicrophoneError("Live microphone level testing is unavailable in this browser.");
      return;
    }
    try {
      const context = new AudioContextConstructor();
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      context.createMediaStreamSource(stream).connect(analyser);
      microphoneAudioContextRef.current = context;
      microphoneAnalyserRef.current = analyser;
      const samples = new Uint8Array(analyser.fftSize);
      let lastUpdate = 0;
      setMicrophoneTesting(true);
      const drawLevel = (timestamp: number) => {
        if (!microphoneStreamRef.current || !microphoneAnalyserRef.current) return;
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) {
          const normalized = (sample - 128) / 128;
          sum += normalized * normalized;
        }
        if (timestamp - lastUpdate > 80) {
          setMicrophoneLevel(Math.min(1, Math.sqrt(sum / samples.length) * 4));
          lastUpdate = timestamp;
        }
        microphoneAnimationFrameRef.current = window.requestAnimationFrame(drawLevel);
      };
      microphoneAnimationFrameRef.current = window.requestAnimationFrame(drawLevel);
      await context.resume();
    } catch (reason) {
      stopMicrophoneTest();
      setMicrophoneError(reason instanceof Error ? `Microphone test failed: ${reason.message}` : "Microphone test failed.");
    }
  }

  function disableMicrophone() {
    stopMicrophoneTest();
    microphoneStreamRef.current?.getTracks().forEach((track) => track.stop());
    microphoneStreamRef.current = null;
    setMicrophoneEnabled(false);
    setMicrophoneError("");
  }

  async function downloadAccountExport() {
    try {
      const response = await fetch("/api/account/export", { cache: "no-store" });
      if (!response.ok) {
        const payload = await response.json() as { error?: string };
        throw new Error(payload.error ?? "Your account export could not be prepared.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "omnia-account-export.json";
      link.click();
      URL.revokeObjectURL(url);
      setNotice("Your account data export was downloaded.");
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "Your account export could not be prepared.");
    }
  }

  return (
    <div className="mx-auto grid max-w-4xl gap-5">
      <header className="mb-3"><p className="text-xs uppercase tracking-[.17em] text-white/35">{authenticated ? "Your account" : "This device"}</p><h1 className="mt-3 text-3xl font-medium tracking-tight">Settings</h1><p className="mt-2 text-sm text-white/45">{authenticated ? "Preferences follow your signed-in account." : "Guest preferences are stored on this device; chats are not."}</p></header>
      {notice && <p role="status" className="rounded-xl border border-emerald-200/15 bg-emerald-100/[.04] px-4 py-3 text-xs text-emerald-100/80">{notice}</p>}
      <section className="glass rounded-2xl p-5 sm:p-6">
        <h2 className="text-sm font-medium">Preferences</h2>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <fieldset><legend className="mb-2 text-xs text-white/55">Appearance</legend><div className="inline-flex rounded-lg border border-white/10 bg-black/15 p-1"><button onClick={() => save({ ...preferences, theme: "dark" })} className={`flex h-8 items-center gap-2 rounded-md px-3 text-[11px] ${preferences.theme === "dark" ? "bg-white/10 text-white" : "text-white/45"}`}><Moon size={13} /> Dark</button><button onClick={() => save({ ...preferences, theme: "light" })} className={`flex h-8 items-center gap-2 rounded-md px-3 text-[11px] ${preferences.theme === "light" ? "bg-white/10 text-white" : "text-white/45"}`}><Sun size={13} /> Light</button></div></fieldset>
          <label className="text-xs text-white/55">Language<select value={preferences.language} onChange={(event) => save({ ...preferences, language: event.target.value })} className="focus-ring mt-2 block h-10 w-full rounded-lg border border-white/10 bg-[#151620] px-3 text-xs text-white"><option value="en">English</option><option value="es">Español</option><option value="fr">Français</option><option value="so">Soomaali</option><option value="de">Deutsch</option><option value="ar">العربية</option></select></label>
          <label className="flex items-center justify-between gap-5 rounded-xl border border-white/[.07] p-3"><span><span className="block text-xs text-white/75">Concise responses</span><span className="mt-1 block text-[10px] text-white/35">Prefer shorter answers by default.</span></span><input type="checkbox" checked={preferences.compactResponses} onChange={(event) => save({ ...preferences, compactResponses: event.target.checked })} className="size-4 accent-violet-300" /></label>
          <label className="flex items-center justify-between gap-5 rounded-xl border border-white/[.07] p-3"><span><span className="block text-xs text-white/75">Product notifications</span><span className="mt-1 block text-[10px] text-white/35">Preference only; no notification service is connected.</span></span><input type="checkbox" checked={preferences.notifications} onChange={(event) => save({ ...preferences, notifications: event.target.checked })} className="size-4 accent-violet-300" /></label>
        </div>
      </section>
      <section className="glass rounded-2xl p-5 sm:p-6">
        <div id="voice-settings" className="scroll-mt-24 flex items-center gap-3"><div className="grid size-9 place-items-center rounded-xl bg-violet-200/[.08] text-violet-200"><Mic2 size={17} /></div><div><h2 className="text-sm font-medium">Voice Settings</h2><p className="mt-1 text-[11px] text-white/40">Microphone access and spoken AI responses.</p></div></div>
        <div className="mt-4 rounded-xl border border-white/[.07] bg-black/10 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-white/80">Microphone permission</p>
              <p role="status" aria-live="polite" className={`mt-1 text-[10px] ${microphonePermission === "granted" ? "text-emerald-200/80" : microphonePermission === "denied" || microphonePermission === "unavailable" ? "text-amber-100/80" : "text-white/40"}`}>
                {microphonePermission === "checking" ? "Checking browser permission..." :
                  microphonePermission === "granted" ? "Permission granted" :
                  microphonePermission === "denied" ? "Permission denied or blocked" :
                  microphonePermission === "unavailable" ? "Microphone access unavailable" :
                  microphonePermission === "unsupported" ? "Permission status unavailable; you can still request access" :
                  "Permission not yet granted"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {!microphoneEnabled ? <button type="button" onClick={() => void enableMicrophone()} disabled={microphoneConnecting} className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-violet-200 px-3 text-[10px] font-medium text-[#130c1b] transition hover:bg-violet-100 disabled:cursor-wait disabled:opacity-55">{microphoneConnecting ? "Requesting access..." : <><Mic size={13} /> Enable microphone</>}</button> :
                <button type="button" onClick={disableMicrophone} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-white/10 px-3 text-[10px] text-white/70 transition hover:bg-white/[.06]"><MicOff size={13} /> Disable microphone</button>}
              <button type="button" onClick={() => void testMicrophoneInput()} disabled={microphoneConnecting} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-violet-200/15 px-3 text-[10px] text-violet-100/80 transition hover:bg-violet-200/[.08] disabled:opacity-45">{microphoneTesting ? "Stop input test" : "Test microphone input"}</button>
            </div>
          </div>
          {microphones.length > 1 && <label className="mt-4 block text-[10px] text-white/55">Input device<select value={preferences.voice.microphoneDeviceId} onChange={(event) => { disableMicrophone(); saveVoice({ ...preferences.voice, microphoneDeviceId: event.target.value }); }} className="focus-ring mt-2 block h-10 w-full rounded-lg border border-white/10 bg-[#151620] px-3 text-xs text-white"><option value="">System default microphone</option>{microphones.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}</select></label>}
          {microphoneEnabled && <div className="mt-4">
            <div className="mb-1 flex items-center justify-between text-[9px] text-white/40"><span>{microphoneTesting ? "Live microphone input level" : "Microphone is enabled"}</span>{microphoneTesting && <span>{Math.round(microphoneLevel * 100)}%</span>}</div>
            <div role="progressbar" aria-label="Microphone input level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(microphoneLevel * 100)} className="h-2 overflow-hidden rounded-full bg-white/[.07]"><div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-300 transition-[width] duration-100" style={{ width: `${Math.round(microphoneLevel * 100)}%` }} /></div>
          </div>}
          {microphoneError && <p role="alert" className="mt-3 text-[10px] leading-5 text-rose-100/80">{microphoneError}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => setMicrophoneGuideOpen((open) => !open)} aria-expanded={microphoneGuideOpen} className="text-[10px] text-violet-200 underline underline-offset-2">Microphone Settings</button>
            {microphonePermission === "denied" || microphonePermission === "unavailable" ? <button type="button" onClick={() => void enableMicrophone()} disabled={microphoneConnecting} className="text-[10px] text-white/60 underline underline-offset-2 disabled:opacity-40">Try Again</button> : null}
          </div>
          {microphoneGuideOpen && <div className="mt-3 rounded-lg border border-violet-200/10 bg-violet-200/[.04] p-3 text-[10px] leading-5 text-white/60"><p className="font-medium text-violet-100/85">Allow microphone access in your browser</p><p className="mt-1">Open this site&apos;s controls beside the address bar → Site settings or Permissions → Microphone → Allow, then reload and try again. Also check your operating system&apos;s microphone privacy settings and close other apps using the microphone.</p><p className="mt-1">Microphone access requires HTTPS, except on localhost during development. A website cannot open the browser&apos;s private settings page directly.</p></div>}
        </div>
        <div className="mt-6 flex items-center gap-3 border-t border-white/[.07] pt-5"><div className="grid size-9 place-items-center rounded-xl bg-violet-200/[.08] text-violet-200"><Mic2 size={17} /></div><div><h2 className="text-sm font-medium">AI voice selection</h2><p className="mt-1 text-[11px] text-white/40">Uses Azure neural speech when configured, with strict locale-matched system voice fallback.</p></div></div>
        <div className="mt-5">
          <label className="block max-w-md text-xs text-white/55">Speaking language<select value={preferences.voice.speechLanguage} onChange={(event) => saveVoice({ ...preferences.voice, speechLanguage: event.target.value as VoicePreferences["speechLanguage"] })} className="focus-ring mt-2 block h-10 w-full rounded-lg border border-white/10 bg-[#151620] px-3 text-xs text-white">{SPEECH_LANGUAGES.map((language) => <option key={language.id} value={language.id}>{language.label}</option>)}</select></label>
          <p className="mt-2 text-[10px] leading-5 text-white/40">{speechConfigured ? "Azure Speech is configured on the server. Somali has two neural voices; some voice profiles share those available voices." : "Azure Speech is not configured. Add AZURE_SPEECH_KEY and AZURE_SPEECH_REGION to the server-only .env.local, then restart. Otherwise, Somali or German requires a matching system voice; an English voice will never be used as a substitute."}</p>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-white/60">Choose an AI voice</p>
            {speechSynthesisSupported && <span className="text-[10px] text-violet-200/70">Selected: {VOICE_PROFILES.find((profile) => profile.id === selectedProfile)?.name}</span>}
          </div>
          {!speechSynthesisSupported && !speechConfigured && <p className="mb-3 rounded-xl border border-amber-100/10 bg-amber-100/[.035] p-3 text-[10px] leading-5 text-amber-100/70">No speech provider is available in this browser. Configure Azure Speech on the server to enable spoken audio.</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            {VOICE_PROFILES.map((profile) => {
              const voice = voiceAssignments[profile.id];
              const providerVoice = previewLocale === "en" ? null : getAzureSpeechVoice(previewLocale, profile.id);
              const canSpeak = Boolean(voice || (speechConfigured && providerVoice));
              const selected = selectedProfile === profile.id;
              const previewing = previewProfile === profile.id;
              return <div key={profile.id} className={`rounded-xl border p-3 transition ${selected ? "border-violet-200/35 bg-violet-200/[.07] shadow-[0_0_24px_rgba(152,112,216,.08)]" : "border-white/[.07] bg-black/10"}`}>
                <button type="button" disabled={!canSpeak} onClick={() => selectVoiceProfile(profile.id)} aria-pressed={selected} className="w-full text-left disabled:cursor-not-allowed disabled:opacity-55">
                  <span className="flex items-center justify-between gap-2"><span className="text-xs font-medium text-white/90">{profile.name}</span>{selected && <span className="inline-flex items-center gap-1 rounded-full bg-violet-200/10 px-2 py-1 text-[9px] text-violet-100"><Check size={11} /> Selected</span>}</span>
                  <span className="mt-1 block text-[10px] text-white/50">{profile.description}</span>
                  <span className={`mt-2 block truncate text-[9px] ${canSpeak ? "text-white/35" : "text-amber-100/65"}`}>{speechConfigured && providerVoice ? `Azure neural voice: ${providerVoice}` : voice ? `System voice: ${voice.name} · ${voice.lang}` : `No matching ${previewLocale === "so" ? "Somali" : previewLocale === "de" ? "German" : "English"} voice available`}</span>
                </button>
                <button type="button" disabled={!canSpeak} title={!canSpeak ? "No matching voice is available for this profile and language." : undefined} onClick={() => previewing ? stopVoicePreview() : previewVoice(profile.id)} className="mt-3 inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-violet-200/15 px-2.5 text-[10px] text-violet-100/80 transition hover:bg-violet-200/[.08] disabled:cursor-not-allowed disabled:opacity-40">
                  {previewing ? <><AudioLines size={12} className="animate-pulse" /> Stop preview <Square size={10} fill="currentColor" /></> : <><Play size={11} /> Test Voice</>}
                </button>
                {!canSpeak && <p className="mt-2 text-[9px] text-amber-100/55">Configure Azure Speech or use a matching system voice.</p>}
              </div>;
            })}
          </div>
          {!speechConfigured && speechSynthesisSupported && distinctVoiceCount < VOICE_PROFILES.length && <p className="mt-3 text-[10px] leading-5 text-amber-100/60">This device exposes {distinctVoiceCount} distinct {previewLocale === "so" ? "Somali" : previewLocale === "de" ? "German" : "English"} system voice{distinctVoiceCount === 1 ? "" : "s"}. Install additional matching voices in your operating system to enable more profiles.</p>}
          {speechSynthesisSupported && availableVoices.length > 0 && <p className="mt-2 text-[9px] leading-4 text-white/30">System voice options are filtered by the selected language. The speech engine supplies the actual voice; OMNIA does not translate speech text.</p>}
          {voiceStatus && <p role="status" aria-live="polite" className="mt-3 text-[10px] text-violet-100/75">{voiceStatus}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={previewSomali} disabled={!((speechConfigured && getAzureSpeechVoice("so", selectedProfile)) || resolveBrowserVoice(availableVoices, "so", { ...preferences.voice, voiceProfile: selectedProfile, voiceName: "" }))} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-violet-200/15 px-2.5 text-[10px] text-violet-100/80 transition hover:bg-violet-200/[.08] disabled:cursor-not-allowed disabled:opacity-40"><Play size={11} /> Test Somali</button>
            <button type="button" onClick={previewGerman} disabled={!((speechConfigured && getAzureSpeechVoice("de", selectedProfile)) || resolveBrowserVoice(availableVoices, "de", { ...preferences.voice, voiceProfile: selectedProfile, voiceName: "" }))} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-violet-200/15 px-2.5 text-[10px] text-violet-100/80 transition hover:bg-violet-200/[.08] disabled:cursor-not-allowed disabled:opacity-40"><Play size={11} /> Test German</button>
            {previewProfile && <button type="button" onClick={stopVoicePreview} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-white/10 px-2.5 text-[10px] text-white/60 transition hover:bg-white/[.06]"><Square size={10} fill="currentColor" /> Stop preview</button>}
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="text-xs text-white/55">Speech speed <span className="float-right text-violet-200">{preferences.voice.rate.toFixed(2)}×</span><input type="range" min="0.5" max="1.5" step="0.05" value={preferences.voice.rate} onChange={(event) => saveVoice({ ...preferences.voice, rate: Number(event.target.value) })} className="mt-3 block w-full accent-violet-300" /></label>
            <label className="text-xs text-white/55">Voice volume <span className="float-right text-violet-200">{Math.round(preferences.voice.volume * 100)}%</span><input type="range" min="0" max="1" step="0.05" value={preferences.voice.volume} onChange={(event) => saveVoice({ ...preferences.voice, volume: Number(event.target.value) })} className="mt-3 block w-full accent-violet-300" /></label>
            <label className="flex items-center justify-between gap-5 rounded-xl border border-white/[.07] p-3"><span className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-lg bg-violet-200/[.08] text-violet-200">{preferences.voice.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}</span><span><span className="block text-xs text-white/75">Mute voice responses</span><span className="mt-1 block text-[10px] text-white/35">Start voice chats muted by default.</span></span></span><input type="checkbox" checked={preferences.voice.muted} onChange={(event) => saveVoice({ ...preferences.voice, muted: event.target.checked })} className="size-4 accent-violet-300" /></label>
            <label className="flex items-center justify-between gap-5 rounded-xl border border-white/[.07] p-3"><span><span className="block text-xs text-white/75">Auto-play AI responses</span><span className="mt-1 block text-[10px] text-white/35">Speak new text-chat responses aloud.</span></span><input type="checkbox" checked={preferences.voice.autoPlay} onChange={(event) => saveVoice({ ...preferences.voice, autoPlay: event.target.checked })} className="size-4 accent-violet-300" /></label>
            <label className="flex items-center justify-between gap-5 rounded-xl border border-white/[.07] p-3"><span><span className="block text-xs text-white/75">Automatic listening</span><span className="mt-1 block text-[10px] text-white/35">Listen again after OMNIA finishes speaking.</span></span><input type="checkbox" checked={preferences.voice.autoListen} onChange={(event) => saveVoice({ ...preferences.voice, autoListen: event.target.checked })} className="size-4 accent-violet-300" /></label>
            <label className="flex items-center justify-between gap-5 rounded-xl border border-white/[.07] p-3 sm:col-span-2"><span><span className="block text-xs text-white/75">Voice sounds</span><span className="mt-1 block text-[10px] text-white/35">Play subtle start/end tones where supported.</span></span><input type="checkbox" checked={preferences.voice.soundEffects} onChange={(event) => saveVoice({ ...preferences.voice, soundEffects: event.target.checked })} className="size-4 accent-violet-300" /></label>
          </div>
          <button type="button" onClick={() => saveVoice({ ...preferences.voice, voiceProfile: selectedProfile, voiceName: voiceAssignments[selectedProfile]?.name ?? preferences.voice.voiceName })} className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-lg bg-violet-200 px-3 text-[10px] font-medium text-[#130c1b] transition hover:bg-violet-100"><Check size={13} /> Save voice preference</button>
        </div>
        <p className="mt-3 text-[10px] leading-5 text-white/35">{authenticated ? "Voice preferences are saved to your account." : "Voice preferences stay in memory for this guest session only and are not written to browser storage."}</p>
      </section>
      <section className="glass rounded-2xl p-5 sm:p-6"><div className="flex items-center gap-3"><div className="grid size-9 place-items-center rounded-xl bg-violet-200/[.08] text-violet-200"><KeyRound size={17} /></div><div><h2 className="text-sm font-medium">Gemini connection</h2><p className="mt-1 text-[11px] text-white/40">The API key is read only by the server.</p></div></div><div className="mt-5 flex items-center justify-between rounded-xl border border-white/[.07] px-3 py-3"><span className="text-xs text-white/60">Gemini API</span><span className={`text-[10px] ${geminiConfigured ? "text-emerald-200" : "text-amber-100/70"}`}>{checked ? geminiConfigured ? "Configured" : "GEMINI_API_KEY required" : "Checking..."}</span></div><p className="mt-3 text-[10px] leading-5 text-white/35">Set <code>GEMINI_API_KEY</code> in <code>.env.local</code>, then restart the app. It is never sent to the browser.</p></section>
      <section className="glass rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4"><div className="flex items-center gap-3"><div className="grid size-9 place-items-center rounded-xl bg-violet-200/[.08] text-violet-200"><BrainCircuit size={17} /></div><div><h2 className="text-sm font-medium">AI Memory</h2><p className="mt-1 text-[11px] text-white/40">{authenticated ? "Useful preferences and goals remembered across chats." : "Sign in with Google to enable permanent AI memory."}</p></div></div>{authenticated && <label className="flex items-center gap-2 text-[11px] text-white/55"><span>Enabled</span><input type="checkbox" checked={memoryEnabled} onChange={(event) => { const enabled = event.target.checked; setMemoryEnabled(enabled); void fetch("/api/account/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ memoryEnabled: enabled }) }); }} className="size-4 accent-violet-300" /></label>}</div>
        {authenticated ? <><div className="mt-5 space-y-2">{memories.length ? memories.map((memory) => <div key={memory.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/[.07] px-3 py-3"><p className="text-xs leading-5 text-white/65">{memory.content}</p><button onClick={() => void fetch("/api/account/memories", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ memoryId: memory.id }) }).then(() => setMemories((current) => current.filter((item) => item.id !== memory.id)))} className="grid size-8 shrink-0 place-items-center rounded-lg text-white/35 hover:bg-white/[.07] hover:text-rose-200" aria-label="Delete memory"><Trash2 size={13} /></button></div>) : <p className="rounded-xl border border-dashed border-white/[.08] px-3 py-5 text-center text-xs text-white/35">No memories saved yet. Tell OMNIA a harmless preference or ongoing goal.</p>}</div>{memories.length > 0 && <button onClick={() => void fetch("/api/account/memories", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clearAll: true }) }).then(() => setMemories([]))} className="mt-3 text-[10px] text-rose-200/70 hover:text-rose-100">Clear all memories</button>}</> : null}
      </section>
      <section className="glass rounded-2xl p-5 sm:p-6"><h2 className="text-sm font-medium">Privacy and data</h2><p className="mt-2 text-xs leading-5 text-white/45">{authenticated ? "Your account data is stored in OMNIA's server-side SQLite database and retained until you delete it. Authorized administrators may access conversations, stored image attachments, File Library uploads (including CSVs), and website projects for support, security, and service operation. Admin views and exports of that private content are recorded. Documents, saved research reports, Data Analyst result summaries, presentations, and workflow execution records are not included in admin user-content views. Gemini features send the relevant prompts, documents, workflow instructions, and files to Google for processing; Deep Research sends questions to Tavily and retrieved excerpts to Gemini." : "Guest chats are temporary in-memory session data and are not persisted to your account database. Gemini features send the relevant prompts and files to Google for processing; Deep Research sends questions to Tavily and retrieved excerpts to Gemini."}</p>{authenticated && <p className="mt-2 text-[10px] leading-5 text-white/35">You can export or delete your account data below. After deletion, OMNIA retains only a hashed account identifier for up to 31 days to prevent existing sessions from restoring deleted data. Admin audit/error records are retained for 180 days by default; the service operator may configure this period.</p>}</section>
      {authenticated && <section className="glass rounded-2xl p-5 sm:p-6"><h2 className="text-sm font-medium">Your account data</h2><p className="mt-2 text-xs leading-5 text-white/45">Download a copy of your profile, settings, conversations, memories, projects, websites, documents, saved research reports, Data Analyst reports, presentations, workflows, and execution history. The export can contain private content; store it securely.</p><button type="button" onClick={() => void downloadAccountExport()} className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-lg border border-violet-200/20 bg-violet-200/[.06] px-3 text-xs text-violet-100/85 hover:bg-violet-200/[.1]"><Download size={14} /> Export account data</button></section>}
      {authenticated && <section className="glass rounded-2xl p-5 sm:p-6"><h2 className="text-sm font-medium text-rose-100/80">Delete account data</h2><p className="mt-2 text-xs leading-5 text-white/45">Permanently remove this Google account&apos;s conversations, messages, settings, memories, projects, documents, research and data analysis reports, presentations, workflows and execution history, library files, and saved website projects from OMNIA.</p><button onClick={() => { if (!window.confirm("Delete all OMNIA account data permanently? This cannot be undone.")) return; void fetch("/api/account/delete", { method: "DELETE" }).then(async (response) => { if (!response.ok) throw new Error("Account data could not be deleted."); window.location.assign("/login"); }).catch((reason: unknown) => setNotice(reason instanceof Error ? reason.message : "Account data could not be deleted.")); }} className="mt-4 rounded-lg border border-rose-200/15 bg-rose-100/[.04] px-3 py-2 text-xs text-rose-100/75 hover:bg-rose-100/[.08]">Delete all account data</button></section>}
    </div>
  );
}
