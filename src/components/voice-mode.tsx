"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertTriangle, AudioLines, LoaderCircle, Mic, MicOff, PhoneOff, RotateCcw, Sparkles, Volume2, VolumeX, X } from "lucide-react";
import { getSpeechLanguageLocale, type VoicePreferences, VOICE_PROFILES } from "@/lib/voice-preferences";
import { createSpeechPlayback, type SpeechPlaybackController } from "@/lib/voice-speech";

type VoiceReply = { text: string; error?: string } | null;
type VoicePhase = "idle" | "connecting" | "listening" | "processing" | "speaking" | "muted" | "error";
type SpeechRecognitionResultLike = { isFinal: boolean; 0?: { transcript: string } };
type SpeechRecognitionResultEventLike = { resultIndex: number; results: ArrayLike<SpeechRecognitionResultLike> };
type SpeechRecognitionErrorEventLike = { error: string };
type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onstart: (() => void) | null;
  abort(): void;
  start(): void;
  stop(): void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
type VoiceWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
  webkitAudioContext?: typeof AudioContext;
};

const phaseLabels: Record<VoicePhase, string> = {
  idle: "Ready when you are",
  connecting: "Connecting to your microphone...",
  listening: "Listening...",
  processing: "Thinking...",
  speaking: "OMNIA is speaking...",
  muted: "Speaker muted",
  error: "Voice session needs attention",
};

function microphoneErrorMessage(reason: unknown) {
  if (reason instanceof DOMException) {
    if (reason.name === "NotAllowedError" || reason.name === "SecurityError") return "Microphone permission was denied. Allow microphone access for this site, then try again.";
    if (reason.name === "NotFoundError" || reason.name === "DevicesNotFoundError") return "No microphone was found. Connect a microphone or return to text chat.";
    if (reason.name === "NotReadableError" || reason.name === "TrackStartError") return "Your microphone is already in use or unavailable. Close other recording apps and try again.";
  }
  return reason instanceof Error ? `The microphone could not be started: ${reason.message}` : "The microphone could not be started. Return to text chat and try again.";
}

function recognitionErrorMessage(error: string) {
  if (error === "not-allowed" || error === "service-not-allowed") return "Speech recognition permission was denied. Allow microphone access and try again.";
  if (error === "audio-capture") return "The browser could not access a microphone.";
  if (error === "network") return "The browser speech service is unavailable. Check your connection or return to text chat.";
  return "Speech recognition stopped unexpectedly. Try resuming listening.";
}

export function VoiceMode({ onClose, onSendMessage, preferences }: {
  onClose: () => void;
  onSendMessage: (text: string) => Promise<VoiceReply>;
  preferences: VoicePreferences;
}) {
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [error, setError] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [microphoneEnabled, setMicrophoneEnabled] = useState(false);
  const [microphonePermission, setMicrophonePermission] = useState<PermissionState | "unsupported" | "unavailable">("prompt");
  const [microphoneConnecting, setMicrophoneConnecting] = useState(false);
  const [microphoneGuideOpen, setMicrophoneGuideOpen] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(preferences.muted);
  const [meterAvailable, setMeterAvailable] = useState(false);
  const [textDraft, setTextDraft] = useState("");
  const phaseRef = useRef<VoicePhase>("idle");
  const preferencesRef = useRef(preferences);
  const sendMessageRef = useRef(onSendMessage);
  const mountedRef = useRef(true);
  const shouldListenRef = useRef(false);
  const microphoneEnabledRef = useRef(false);
  const recognitionActiveRef = useRef(false);
  const microphoneRequestInFlightRef = useRef(false);
  const processingRef = useRef(false);
  const speakerMutedRef = useRef(preferences.muted);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const orbCoreRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const speechGenerationRef = useRef(0);
  const speechPlaybackRef = useRef<SpeechPlaybackController | null>(null);

  useEffect(() => { preferencesRef.current = preferences; }, [preferences]);
  useEffect(() => {
    speakerMutedRef.current = preferences.muted;
    setSpeakerMuted(preferences.muted);
  }, [preferences.muted]);
  useEffect(() => { sendMessageRef.current = onSendMessage; }, [onSendMessage]);
  useEffect(() => {
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();
    return () => previousFocusRef.current?.focus();
  }, []);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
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
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      shouldListenRef.current = false;
      speechGenerationRef.current += 1;
      recognitionRef.current?.abort();
      recognitionRef.current = null;
      if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
      speechPlaybackRef.current?.stop();
      if (animationFrameRef.current !== null) window.cancelAnimationFrame(animationFrameRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      const context = audioContextRef.current;
      audioContextRef.current = null;
      if (context && context.state !== "closed") void context.close().catch((reason: unknown) => console.warn("Voice audio context cleanup failed.", reason));
    };
  }, []);

  function changePhase(next: VoicePhase) {
    phaseRef.current = next;
    if (mountedRef.current) setPhase(next);
  }

  function playSound(frequency: number) {
    const context = audioContextRef.current;
    if (speakerMutedRef.current || !preferencesRef.current.soundEffects || !context || context.state !== "running") return;
    try {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.025, context.currentTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.12);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.13);
    } catch (reason) {
      console.warn("The optional voice sound could not be played.", reason);
    }
  }

  function startRecognition() {
    if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
    restartTimerRef.current = null;
    if (!shouldListenRef.current || !microphoneEnabledRef.current || recognitionActiveRef.current) return;
    const recognition = recognitionRef.current;
    if (!recognition) {
      changePhase("error");
      setError("Speech recognition is unavailable. Return to text chat or try a supported browser.");
      return;
    }
    try {
      recognitionActiveRef.current = true;
      recognition.start();
    } catch (reason) {
      recognitionActiveRef.current = false;
      changePhase("error");
      setError(reason instanceof Error ? `Speech recognition could not start: ${reason.message}` : "Speech recognition could not start. Try again.");
    }
  }

  function startActivityMeter(stream: MediaStream) {
    const browserWindow = window as VoiceWindow;
    const AudioContextConstructor = window.AudioContext ?? browserWindow.webkitAudioContext;
    if (!AudioContextConstructor) {
      setMeterAvailable(false);
      return;
    }
    try {
      const context = new AudioContextConstructor();
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      context.createMediaStreamSource(stream).connect(analyser);
      audioContextRef.current = context;
      setMeterAvailable(true);
      const samples = new Uint8Array(analyser.fftSize);
      const updateMeter = () => {
        if (!streamRef.current || !orbCoreRef.current) return;
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) {
          const normalized = (sample - 128) / 128;
          sum += normalized * normalized;
        }
        const level = Math.min(1, Math.sqrt(sum / samples.length) * 3.5);
        orbCoreRef.current.style.setProperty("--voice-scale", String(1 + level * 0.16));
        animationFrameRef.current = window.requestAnimationFrame(updateMeter);
      };
      animationFrameRef.current = window.requestAnimationFrame(updateMeter);
      void context.resume().catch((reason: unknown) => {
        setMeterAvailable(false);
        console.warn("Live microphone activity visualization is unavailable.", reason);
      });
    } catch (reason) {
      setMeterAvailable(false);
      console.warn("Live microphone activity visualization is unavailable.", reason);
    }
  }

  async function enableMicrophone() {
    if (phaseRef.current === "connecting" || microphoneEnabledRef.current || microphoneRequestInFlightRef.current) return;
    const secureLocalhost = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(window.location.hostname);
    if (!window.isSecureContext && !secureLocalhost) {
      setMicrophonePermission("unavailable");
      setMicrophoneGuideOpen(true);
      changePhase("error");
      setError("Microphone access requires HTTPS. Localhost is allowed during development.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicrophonePermission("unavailable");
      changePhase("error");
      setError("This browser does not expose microphone capture. Use a current browser over HTTPS or localhost. You can still type here.");
      return;
    }
    const browserWindow = window as VoiceWindow;
    const RecognitionConstructor = browserWindow.SpeechRecognition ?? browserWindow.webkitSpeechRecognition;
    if (!RecognitionConstructor) {
      changePhase("error");
      setError("This browser does not support speech recognition. You can still type a message here and hear the response.");
      return;
    }
    microphoneRequestInFlightRef.current = true;
    setMicrophoneConnecting(true);
    changePhase("connecting");
    setError("");
    try {
      const microphoneDeviceId = preferencesRef.current.microphoneDeviceId;
      const audio = microphoneDeviceId
        ? { deviceId: { exact: microphoneDeviceId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        : true;
      const stream = await navigator.mediaDevices.getUserMedia({ audio });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setMicrophonePermission("granted");
      microphoneEnabledRef.current = true;
      setMicrophoneEnabled(true);
      startActivityMeter(stream);

      const recognition = new RecognitionConstructor();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = preferencesRef.current.speechLanguage === "auto"
        ? navigator.language || "en-US"
        : getSpeechLanguageLocale(preferencesRef.current.speechLanguage);
      recognition.maxAlternatives = 1;
      recognition.onstart = () => changePhase("listening");
      recognition.onresult = (event) => {
        let finalTranscript = "";
        let interim = "";
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index];
          const transcript = result?.[0]?.transcript ?? "";
          if (result?.isFinal) finalTranscript += transcript;
          else interim += transcript;
        }
        if (mountedRef.current) setInterimTranscript(interim.trim());
        if (finalTranscript.trim() && !processingRef.current) {
          shouldListenRef.current = false;
          processingRef.current = true;
          setInterimTranscript("");
          changePhase("processing");
          recognition.stop();
          void processTranscript(finalTranscript.trim());
        }
      };
      recognition.onerror = (event) => {
        recognitionActiveRef.current = false;
        if (event.error === "aborted" || !mountedRef.current) return;
        if (event.error === "no-speech") return;
        shouldListenRef.current = false;
        processingRef.current = false;
        changePhase("error");
        setError(recognitionErrorMessage(event.error));
      };
      recognition.onend = () => {
        recognitionActiveRef.current = false;
        if (shouldListenRef.current && microphoneEnabledRef.current && !processingRef.current) {
          if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
          restartTimerRef.current = window.setTimeout(() => {
            restartTimerRef.current = null;
            startRecognition();
          }, 250);
        }
      };
      recognitionRef.current = recognition;
      shouldListenRef.current = true;
      playSound(520);
      startRecognition();
    } catch (reason) {
      recognitionRef.current?.abort();
      recognitionRef.current = null;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (animationFrameRef.current !== null) window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
      const context = audioContextRef.current;
      audioContextRef.current = null;
      if (context && context.state !== "closed") void context.close().catch((closeReason: unknown) => console.warn("Voice audio context cleanup failed.", closeReason));
      microphoneEnabledRef.current = false;
      setMicrophoneEnabled(false);
      setMeterAvailable(false);
      const name = reason instanceof DOMException ? reason.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") {
        setMicrophonePermission("denied");
        setMicrophoneGuideOpen(true);
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") {
        setMicrophonePermission("unavailable");
      }
      changePhase("error");
      setError(microphoneErrorMessage(reason));
    } finally {
      microphoneRequestInFlightRef.current = false;
      setMicrophoneConnecting(false);
    }
  }

  function speakResponse(text: string) {
    if (speakerMutedRef.current) {
      finishResponse();
      return;
    }
    const generation = ++speechGenerationRef.current;
    const playback = createSpeechPlayback(text, preferencesRef.current, {
      onStart: () => {
        if (mountedRef.current && generation === speechGenerationRef.current) changePhase(speakerMutedRef.current ? "muted" : "speaking");
      },
      onEnd: () => {
        if (!mountedRef.current || generation !== speechGenerationRef.current) return;
        speechPlaybackRef.current = null;
        finishResponse();
      },
      onError: (reason) => {
        if (!mountedRef.current || generation !== speechGenerationRef.current) return;
        speechPlaybackRef.current = null;
        processingRef.current = false;
        shouldListenRef.current = false;
        changePhase("error");
        setError(reason.message);
      },
    });
    speechPlaybackRef.current = playback;
    changePhase("processing");
    playback.start();
  }

  function finishResponse() {
    processingRef.current = false;
    playSound(660);
    if (preferencesRef.current.autoListen && microphoneEnabledRef.current) {
      shouldListenRef.current = true;
      startRecognition();
    } else {
      shouldListenRef.current = false;
      changePhase("idle");
    }
  }

  async function processTranscript(transcript: string) {
    setError("");
    playSound(620);
    try {
      const reply = await sendMessageRef.current(transcript);
      if (!mountedRef.current) return;
      if (!reply || reply.error || !reply.text.trim()) {
        processingRef.current = false;
        shouldListenRef.current = false;
        changePhase("error");
        setError(reply?.error ?? "Gemini did not return a response. You can retry in text chat.");
        return;
      }
      speakResponse(reply.text);
    } catch (reason) {
      if (!mountedRef.current) return;
      processingRef.current = false;
      shouldListenRef.current = false;
      changePhase("error");
      setError(reason instanceof Error ? reason.message : "The AI response could not be received.");
    }
  }

  async function submitTypedMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = textDraft.trim();
    if (!text || processingRef.current || phaseRef.current === "connecting") return;
    setTextDraft("");
    processingRef.current = true;
    shouldListenRef.current = false;
    changePhase("processing");
    await processTranscript(text);
  }

  function toggleMicrophone() {
    if (!microphoneEnabledRef.current) {
      void enableMicrophone();
      return;
    }
    shouldListenRef.current = false;
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    recognitionActiveRef.current = false;
    microphoneEnabledRef.current = false;
    setMicrophoneEnabled(false);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (animationFrameRef.current !== null) window.cancelAnimationFrame(animationFrameRef.current);
    animationFrameRef.current = null;
    const context = audioContextRef.current;
    audioContextRef.current = null;
    if (context && context.state !== "closed") void context.close().catch((reason: unknown) => console.warn("Voice audio context cleanup failed.", reason));
    setMeterAvailable(false);
    if (phaseRef.current === "listening" || phaseRef.current === "connecting") changePhase("idle");
  }

  function toggleSpeaker() {
    const nextMuted = !speakerMutedRef.current;
    speakerMutedRef.current = nextMuted;
    setSpeakerMuted(nextMuted);
    if (nextMuted && speechPlaybackRef.current) {
      speechPlaybackRef.current.pause();
      changePhase("muted");
    } else if (!nextMuted && speechPlaybackRef.current) {
      speechPlaybackRef.current.resume();
      changePhase("speaking");
    } else if (!nextMuted && phaseRef.current === "muted") {
      changePhase("idle");
    }
  }

  function interruptSpeech() {
    speechGenerationRef.current += 1;
    speechPlaybackRef.current?.stop();
    speechPlaybackRef.current = null;
    processingRef.current = false;
    setInterimTranscript("");
    if (microphoneEnabledRef.current) {
      shouldListenRef.current = true;
      startRecognition();
    } else {
      shouldListenRef.current = false;
      changePhase("idle");
    }
  }

  function retryVoice() {
    setError("");
    processingRef.current = false;
    if (microphoneEnabledRef.current && recognitionRef.current) {
      shouldListenRef.current = true;
      startRecognition();
    } else void enableMicrophone();
  }

  const statusLabel = speakerMuted && phase !== "speaking" && phase !== "muted"
    ? `${phaseLabels[phase]} · speaker muted`
    : phaseLabels[phase];
  const selectedVoiceLabel = VOICE_PROFILES.find((profile) => profile.id === preferences.voiceProfile)?.name ?? "System";

  return (
    <div className="voice-mode-overlay fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto bg-[#07040b]/95 p-3 backdrop-blur-xl sm:p-6" role="dialog" aria-modal="true" aria-labelledby="voice-mode-title">
      <section className="voice-mode-panel scrollbar-thin relative flex h-[min(760px,calc(100dvh-24px))] w-full max-w-3xl flex-col items-center justify-between overflow-y-auto rounded-[28px] border border-violet-200/15 bg-[radial-gradient(ellipse_at_50%_36%,rgba(105,71,136,.21),transparent_48%),linear-gradient(150deg,#171020,#0b0711_72%)] px-5 py-6 shadow-[0_30px_110px_rgba(0,0,0,.55)] sm:h-[min(800px,calc(100dvh-48px))] sm:px-10 sm:py-8">
        <header className="flex w-full items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl border border-violet-200/15 bg-violet-200/[.08] text-violet-200"><Sparkles size={18} /></span>
            <div><h1 id="voice-mode-title" className="text-sm font-medium text-white">OMNIA Voice</h1><p className="mt-1 text-[10px] text-white/40">{selectedVoiceLabel} · {preferences.voiceName || "device voice"} · Gemini text conversation</p></div>
          </div>
          <button ref={closeButtonRef} type="button" onClick={onClose} aria-label="Return to text chat" className="grid size-10 shrink-0 place-items-center rounded-full border border-white/10 text-white/55 transition hover:bg-white/[.06] hover:text-white"><X size={17} /></button>
        </header>

        <div className="flex w-full flex-1 flex-col items-center justify-center py-8">
          <div className={`voice-orb-shell voice-orb-shell--${phase} relative grid size-56 place-items-center sm:size-72`} aria-hidden="true">
            <div className="voice-orb-halo absolute inset-[5%] rounded-full" />
            <div className="voice-orb-ring voice-orb-ring--one absolute inset-[8%] rounded-full" />
            <div className="voice-orb-ring voice-orb-ring--two absolute inset-0 rounded-full" />
            <div ref={orbCoreRef} className="voice-orb-core relative grid size-[56%] place-items-center overflow-hidden rounded-full border border-violet-100/40 bg-[radial-gradient(circle_at_34%_26%,#ead9ff_0%,#a77bde_11%,#694788_42%,#29173c_76%,#120a1d_100%)] shadow-[0_0_55px_rgba(152,112,216,.3),inset_0_0_35px_rgba(232,214,255,.2)]">
              <span className="absolute inset-[12%] rounded-full border border-white/20" />
              <AudioLines className="relative z-10 text-white/90" size={30} strokeWidth={1.4} />
            </div>
            <div className={`voice-wave voice-wave--${phase} absolute bottom-[10%]`} aria-hidden="true"><i /><i /><i /><i /><i /></div>
          </div>
          <p className="mt-8 text-center text-lg font-medium tracking-tight text-white sm:text-xl" aria-live="polite">{statusLabel}</p>
          <p className="mt-2 min-h-6 max-w-xl text-center text-xs leading-5 text-white/45">
            {phase === "connecting" ? "Grant microphone access to begin." :
              phase === "listening" ? interimTranscript || "Speak naturally. Your words will be sent to Gemini when you pause." :
              phase === "processing" ? "Sending your words to Gemini..." :
              phase === "speaking" ? "Tap Interrupt and listen to speak over the response." :
              phase === "error" ? error : "Speech recognition and spoken replies use browser capabilities; this is turn-based, not native real-time audio."}
          </p>
          {error && phase !== "error" && <p role="status" className="mt-3 text-center text-[11px] text-rose-100/75">{error}</p>}
          {phase === "error" && <div role="alert" className="mt-4 flex max-w-lg items-start gap-2 rounded-xl border border-rose-200/15 bg-rose-100/[.05] px-4 py-3 text-left text-xs leading-5 text-rose-100/80"><AlertTriangle size={15} className="mt-0.5 shrink-0" /><span>{error} <Link href="/settings" className="ml-1 text-violet-100 underline underline-offset-2">Voice settings</Link></span></div>}
          {!microphoneEnabled && <p className="mt-3 text-[10px] text-white/35" aria-live="polite">
            Microphone: {microphonePermission === "granted" ? "allowed" : microphonePermission === "denied" ? "permission denied" : microphonePermission === "unavailable" ? "unavailable" : microphonePermission === "unsupported" ? "status unavailable" : "not enabled"}
          </p>}
          {microphoneGuideOpen && <div className="mt-3 max-w-lg rounded-xl border border-violet-200/15 bg-violet-200/[.05] px-4 py-3 text-left text-[11px] leading-5 text-white/60">
            <p className="font-medium text-white/80">Enable microphone access</p>
            <p className="mt-1">In your browser&apos;s site controls or Settings → Site settings → Microphone, allow access for this site. Check that the correct microphone is connected, then choose Try again. This page needs HTTPS, except on localhost.</p>
            <button type="button" onClick={() => setMicrophoneGuideOpen(false)} className="mt-2 text-violet-100 underline underline-offset-2">Dismiss guide</button>
          </div>}
          {microphoneEnabled && meterAvailable && <p className="mt-3 text-[9px] text-violet-100/40">Orb reacts to microphone activity. Browser speech output does not expose an output audio meter.</p>}
        </div>

        <div className="flex w-full flex-col items-center gap-4">
          {!microphoneEnabled && phase !== "error" && <button type="button" onClick={() => void enableMicrophone()} disabled={microphoneConnecting} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-violet-200 px-6 text-sm font-semibold text-[#130c1b] transition hover:bg-violet-100 disabled:cursor-wait disabled:opacity-60">
            {microphoneConnecting ? <LoaderCircle size={16} className="animate-spin" /> : <Mic size={16} />}
            {microphoneConnecting ? "Connecting..." : "Allow microphone and start"}
          </button>}
          {phase === "error" && <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={retryVoice} disabled={microphoneConnecting} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-violet-200/20 px-4 text-xs text-violet-100 transition hover:bg-violet-200/[.08] disabled:opacity-50"><RotateCcw size={14} /> Try again</button>
            <button type="button" onClick={() => setMicrophoneGuideOpen((open) => !open)} className="inline-flex min-h-10 items-center rounded-full border border-white/10 px-4 text-xs text-white/70 transition hover:bg-white/[.05]">Microphone settings</button>
          </div>}
          {!microphoneEnabled && <form onSubmit={(event) => void submitTypedMessage(event)} className="w-full max-w-xl rounded-2xl border border-white/10 bg-black/20 p-2">
            <label htmlFor="voice-text-fallback" className="sr-only">Continue by typing a message</label>
            <div className="flex items-center gap-2">
              <input id="voice-text-fallback" value={textDraft} onChange={(event) => setTextDraft(event.target.value)} disabled={phase === "processing" || phase === "connecting"} placeholder="Microphone unavailable? Type a message instead" className="h-11 min-w-0 flex-1 bg-transparent px-3 text-sm text-white outline-none placeholder:text-white/30 disabled:opacity-50" />
              <button type="submit" disabled={!textDraft.trim() || phase === "processing" || phase === "connecting"} className="h-10 shrink-0 rounded-xl bg-violet-200 px-4 text-xs font-semibold text-[#130c1b] transition hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-40">
                {phase === "processing" ? "Sending..." : "Send"}
              </button>
            </div>
          </form>}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button type="button" onClick={toggleMicrophone} disabled={phase === "connecting"} aria-label={microphoneEnabled ? "Turn microphone off" : "Turn microphone on"} aria-pressed={microphoneEnabled} className={`grid size-12 place-items-center rounded-full border transition disabled:opacity-45 ${microphoneEnabled ? "border-violet-200/25 bg-violet-200/[.12] text-violet-100 hover:bg-violet-200/[.2]" : "border-white/10 bg-white/[.04] text-white/70 hover:bg-white/[.08]"}`}>{microphoneEnabled ? <Mic size={18} /> : <MicOff size={18} />}</button>
            <button type="button" onClick={toggleSpeaker} aria-label={speakerMuted ? "Unmute speaker" : "Mute speaker"} aria-pressed={speakerMuted} className={`grid size-12 place-items-center rounded-full border transition ${speakerMuted ? "border-violet-200/25 bg-violet-200/[.12] text-violet-100" : "border-white/10 bg-white/[.04] text-white/70 hover:bg-white/[.08]"}`}>{speakerMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
            {phase === "speaking" || phase === "muted" ? <button type="button" onClick={interruptSpeech} className="inline-flex h-12 items-center gap-2 rounded-full border border-violet-200/20 bg-violet-200/[.08] px-4 text-xs font-medium text-violet-50 transition hover:bg-violet-200/[.15]"><AudioLines size={15} /> Interrupt and listen</button> :
              microphoneEnabled && phase !== "listening" && phase !== "processing" && <button type="button" onClick={() => { setError(""); shouldListenRef.current = true; startRecognition(); }} className="inline-flex h-12 items-center gap-2 rounded-full border border-white/10 px-4 text-xs font-medium text-white/75 transition hover:bg-white/[.06]"><Mic size={15} /> Resume listening</button>}
            <button type="button" onClick={onClose} className="inline-flex h-12 items-center gap-2 rounded-full border border-rose-200/15 px-4 text-xs font-medium text-rose-100/75 transition hover:bg-rose-100/[.06]"><PhoneOff size={15} /> End voice</button>
          </div>
          <p className="text-center text-[9px] leading-4 text-white/30">Voice is processed as speech-to-text → Gemini → browser speech. You can return to text chat at any time.</p>
        </div>
      </section>
    </div>
  );
}
