"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowUp, Check, Copy, Download, FileText, ImagePlus, LoaderCircle, Maximize2, MessageSquare, Mic, MoreHorizontal, Paperclip, Pause, Pencil, Pin, PinOff, Play, Plus, RotateCcw, Search, Sparkles, Square, Star, Trash2, Volume2, VolumeX, WandSparkles, X } from "lucide-react";
import { AI_MODES, resolveAiMode, type AiMode } from "@/lib/ai/modes";
import { type GuestAttachment, type GuestChat, type GuestMessage } from "@/lib/guest-storage";
import { createUuid } from "@/lib/uuid";
import { DEFAULT_VOICE_PREFERENCES, normalizeVoicePreferences, type VoicePreferences } from "@/lib/voice-preferences";
import { createSpeechPlayback, type SpeechPlaybackController } from "@/lib/voice-speech";
import { clearPersistedGuestVoicePreferences, getGuestVoicePreferences, setGuestVoicePreferences } from "@/lib/guest-voice-preferences";
import { VoiceMode } from "@/components/voice-mode";
import { AiOrb } from "@/components/ai-orb";

type Chat = GuestChat;
type Message = GuestMessage;
type FileAttachment = { name: string; mimeType: string; text?: string; base64?: string; size: number };
type ImageGenerationOptions = { aspectRatios: string[]; imageSizes: string[] };
type ImageRetryRequest = { prompt: string; aspectRatio: string; imageSize: string };
type ConfigResponse = {
  geminiConfigured?: boolean;
  imageGenerationConfigured?: boolean;
  imageModel?: string;
  imageGenerationOptions?: ImageGenerationOptions;
};

async function describeChatResponseError(response: Response) {
  const contentType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() ?? "";
  const body = await response.text();
  if (contentType === "application/json" || contentType.endsWith("+json")) {
    try {
      const payload: unknown = JSON.parse(body);
      if (payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string") return payload.error;
    } catch {
      // Fall through to a status-based message when a server sends invalid JSON.
    }
  }
  if (contentType === "text/html" || /^\s*(?:<!doctype\s+html|<html\b)/i.test(body)) {
    if (response.status === 404) return "The chat API returned an HTML 404 page. The running app build is missing /api/chat; rebuild and restart the server.";
    return `The chat API returned an HTML error page (HTTP ${response.status}) instead of a response. Check the server logs.`;
  }
  return `The chat API returned an unexpected response (HTTP ${response.status}${contentType ? `, ${contentType}` : ""}).`;
}

const quickActions = [
  { label: "Summarize text", prompt: "Summarize the following clearly, preserving the key ideas:\n\n" },
  { label: "Improve writing", prompt: "Improve this writing for clarity and flow while preserving my meaning and voice:\n\n" },
  { label: "Explain code", prompt: "Explain what this code does, step by step, and call out any important edge cases:\n\n" },
  { label: "Generate code", prompt: "Help me write code for this. Ask one clarifying question only if it's essential:\n\n" },
  { label: "Translate text", prompt: "Translate the following. Preserve tone and nuance; ask which language only if it is unclear:\n\n" },
];

function CodeBlock({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(ref.current?.innerText ?? "");
    setCopied(true); window.setTimeout(() => setCopied(false), 1400);
  }
  return <div className="relative"><button onClick={copy} className="absolute right-2 top-2 z-10 rounded-lg border border-white/10 bg-[#151620] p-2 text-white/50 transition hover:text-white" title="Copy code" aria-label="Copy code">{copied ? <Check size={13} /> : <Copy size={13} />}</button><pre ref={ref}>{children}</pre></div>;
}

function AssistantContent({ content }: { content: string }) {
  return <div className="markdown-body text-[13px] leading-6 text-white/80"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} components={{ pre: ({ children }) => <CodeBlock>{children}</CodeBlock> }}>{content}</ReactMarkdown></div>;
}

function MessageAttachments({ attachments, onOpen }: { attachments?: Array<{ name: string; mimeType: string; base64?: string }>; onOpen: (src: string, name: string) => void }) {
  const images = attachments?.filter((attachment) => attachment.base64 && /^image\/(png|jpeg|webp)$/.test(attachment.mimeType)) ?? [];
  if (!images.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {images.map((image) => {
        const src = `data:${image.mimeType};base64,${image.base64}`;
        return (
          <button key={image.name} type="button" onClick={() => onOpen(src, image.name)} className="block overflow-hidden rounded-xl border border-white/10 bg-black/20" title={`Open ${image.name}`}>
            <Image src={src} alt={image.name} width={320} height={240} unoptimized className="h-auto max-h-64 w-auto max-w-[min(320px,70vw)] object-contain" />
          </button>
        );
      })}
    </div>
  );
}

function GeneratedImageCard({ attachment, onOpen, onCopyPrompt, onGenerateAnother }: {
  attachment: GuestAttachment;
  onOpen: (src: string, name: string) => void;
  onCopyPrompt: (prompt: string) => void;
  onGenerateAnother: (prompt: string) => void;
}) {
  if (!attachment.base64 || !attachment.prompt) return null;
  const prompt = attachment.prompt;
  const src = `data:${attachment.mimeType};base64,${attachment.base64}`;
  return (
    <figure className="mt-3 max-w-2xl overflow-hidden rounded-2xl border border-violet-200/15 bg-[#100b18] shadow-[0_0_35px_rgba(152,112,216,.08)]">
      <button type="button" onClick={() => onOpen(src, attachment.name)} aria-label="Open generated image fullscreen" className="block w-full bg-black/25 p-2">
        <Image src={src} alt={attachment.prompt} width={1400} height={1400} unoptimized className="mx-auto max-h-[min(70vh,720px)] w-full rounded-xl object-contain" />
      </button>
      <figcaption className="border-t border-white/[.07] p-4">
        <p className="text-[9px] font-semibold uppercase tracking-[.14em] text-violet-200/65">Generated from prompt</p>
        <p className="mt-1 text-xs leading-5 text-white/75">{prompt}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href={src} download={attachment.name} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-violet-200/15 bg-violet-200/[.06] px-2.5 text-[10px] text-violet-100/80 transition hover:bg-violet-200/[.12]"><Download size={12} /> Download image</a>
          <button type="button" onClick={() => onCopyPrompt(prompt)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[.08] px-2.5 text-[10px] text-white/55 transition hover:bg-white/[.06] hover:text-white"><Copy size={12} /> Copy prompt</button>
          <button type="button" onClick={() => onGenerateAnother(prompt)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-violet-200/15 px-2.5 text-[10px] text-violet-100/75 transition hover:bg-violet-200/[.08]"><ImagePlus size={12} /> Generate another</button>
          <button type="button" onClick={() => onOpen(src, attachment.name)} aria-label="Fullscreen image preview" title="Fullscreen preview" className="ml-auto grid size-8 place-items-center rounded-lg border border-white/[.08] text-white/50 transition hover:bg-white/[.06] hover:text-white"><Maximize2 size={13} /></button>
        </div>
      </figcaption>
    </figure>
  );
}

export function ChatInterface() {
  const searchParams = useSearchParams();
  const reducedMotion = useReducedMotion();
  const [mode, setMode] = useState<AiMode>(() => resolveAiMode(searchParams.get("mode")));
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChat, setActiveChat] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState(searchParams.get("prompt") ?? "");
  const [imageMode, setImageMode] = useState(searchParams.get("studio") === "image");
  const [search, setSearch] = useState("");
  const [loadingChats, setLoadingChats] = useState(true);
  const [chatsLoaded, setChatsLoaded] = useState(false);
  const [capabilitiesLoaded, setCapabilitiesLoaded] = useState(false);
  const [toolCapabilities, setToolCapabilities] = useState({ chat: true, imageUnderstanding: false, pdfAnalysis: false, imageGeneration: false });
  const [imageModel, setImageModel] = useState("");
  const [imageGenerationOptions, setImageGenerationOptions] = useState<ImageGenerationOptions>({ aspectRatios: [], imageSizes: [] });
  const [aspectRatio, setAspectRatio] = useState("1:1");
  const [imageSize, setImageSize] = useState("1K");
  const [generating, setGenerating] = useState(false);
  const [imageGenerating, setImageGenerating] = useState(false);
  const [imageRetry, setImageRetry] = useState<ImageRetryRequest | null>(null);
  const [retryCountdown, setRetryCountdown] = useState(0);
  const [error, setError] = useState("");
  const [toolPanel, setToolPanel] = useState(false);
  const [renameId, setRenameId] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const [menuChat, setMenuChat] = useState("");
  const [mobileHistory, setMobileHistory] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [attachments, setAttachments] = useState<FileAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState("");
  const [lightboxImage, setLightboxImage] = useState<{ src: string; name: string } | null>(null);
  const [accountAuthenticated, setAccountAuthenticated] = useState(false);
  const [accountHydrated, setAccountHydrated] = useState(false);
  const [accountPreferences, setAccountPreferences] = useState({ language: "en", compactResponses: false });
  const [voicePreferences, setVoicePreferences] = useState<VoicePreferences>(DEFAULT_VOICE_PREFERENCES);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [activeSpeechMessageId, setActiveSpeechMessageId] = useState("");
  const [speechPlaybackState, setSpeechPlaybackState] = useState<"playing" | "paused" | "">("");
  const [speechError, setSpeechError] = useState("");
  const speechPlaybackRef = useRef<SpeechPlaybackController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const imageControllerRef = useRef<AbortController | null>(null);
  const imageRequestInFlightRef = useRef(false);
  const speechGenerationRef = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const historySearchRef = useRef<HTMLInputElement>(null);
  const queriedChat = searchParams.get("chat");

  function openFilePicker() {
    if (uploading || generating || imageGenerating || imageMode) return;
    const input = fileRef.current;
    if (!input) {
      setError("The file picker is unavailable. Refresh the chat page and try again.");
      return;
    }
    input.value = "";
    input.click();
  }

  function formatFileSize(bytes: number) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  async function uploadAttachments(files: File[]) {
    if (!files.length) return;
    setError("");
    const availableSlots = 5 - attachments.length;
    if (availableSlots <= 0) {
      setError("Attach up to five files per message.");
      return;
    }
    for (const file of files.slice(0, availableSlots)) {
      await uploadAttachment(file);
    }
    if (files.length > availableSlots) setError("Only five files can be attached per message.");
  }

  async function openChat(chatId: string) {
    setMobileHistory(false);
    setError(""); setAttachments([]); setImageMode(false);
    const chat = chats.find((item) => item.id === chatId);
    if (!chat) { setError("This conversation is no longer available on this device."); return; }
    setActiveChat(chat); setMode(chat.mode); setMessages(chat.messages);
    window.history.replaceState(null, "", `/app/chat?chat=${chatId}`);
  }
  useEffect(() => {
    let active = true;
    setChats([]); setChatsLoaded(true); setLoadingChats(false);
    fetch("/api/config", { cache: "no-store" }).then((response) => response.json() as Promise<ConfigResponse>).then((data) => {
      if (!active) return;
      const options = data.imageGenerationOptions ?? { aspectRatios: [], imageSizes: [] };
      setToolCapabilities({ chat: true, imageUnderstanding: Boolean(data.geminiConfigured), pdfAnalysis: Boolean(data.geminiConfigured), imageGeneration: Boolean(data.imageGenerationConfigured) });
      setImageModel(data.imageModel ?? "");
      setImageGenerationOptions(options);
      setAspectRatio(options.aspectRatios[0] ?? "1:1");
      setImageSize(options.imageSizes[0] ?? "1K");
    }).catch(() => {
      if (active) {
        setToolCapabilities({ chat: true, imageUnderstanding: false, pdfAnalysis: false, imageGeneration: false });
        setImageModel("");
        setImageGenerationOptions({ aspectRatios: [], imageSizes: [] });
      }
    }).finally(() => { if (active) setCapabilitiesLoaded(true); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    fetch("/api/account/session", { cache: "no-store" }).then((response) => response.json()).then(async (data) => {
      if (!active || !data.authenticated) return;
      setAccountAuthenticated(true);
      fetch("/api/account/settings", { cache: "no-store" }).then((response) => response.json()).then((data) => {
        if (data.settings) {
          setAccountPreferences({ language: data.settings.language ?? "en", compactResponses: Boolean(data.settings.compactResponses) });
          setVoicePreferences(normalizeVoicePreferences(data.settings.voice));
        }
      }).catch((reason: unknown) => console.warn("Account voice preferences could not be loaded.", reason));
      const response = await fetch("/api/account/chats", { cache: "no-store" });
      if (!response.ok) return;
      const accountData = await response.json();
      const accountChats = (accountData.chats as Chat[]).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      setChats(accountChats);
      setChatsLoaded(true);
      setLoadingChats(false);
      setAccountHydrated(true);
    }).catch(() => setAccountAuthenticated(false));
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (accountAuthenticated) return;
    clearPersistedGuestVoicePreferences();
    setVoicePreferences(getGuestVoicePreferences());
  }, [accountAuthenticated]);
  useEffect(() => {
    if (!chatsLoaded || !queriedChat) return;
    const selected = chats.find((item) => item.id === queriedChat);
    if (selected) { setActiveChat(selected); setMode(selected.mode); setMessages(selected.messages); }
    else setError("This conversation is no longer available on this device.");
  }, [queriedChat, chatsLoaded, chats]);
  useEffect(() => {
    if (queriedChat) return;
    const focus = searchParams.get("focus");
    if (focus === "history" || focus === "favorites") {
      setFavoritesOnly(focus === "favorites");
      setMobileHistory(true);
      if (focus === "history") window.setTimeout(() => historySearchRef.current?.focus(), 0);
      return;
    }
    setFavoritesOnly(false);
    const nextMode = resolveAiMode(searchParams.get("mode"));
    const nextImageMode = searchParams.get("studio") === "image";
    const nextPrompt = searchParams.get("prompt") ?? "";
    setMode(nextMode);
    setImageMode(nextImageMode);
    setDraft(nextPrompt);
    setActiveChat(null);
    setMessages([]);
    setAttachments([]);
  }, [queriedChat, searchParams]);
  useEffect(() => () => {
    controllerRef.current?.abort();
    imageControllerRef.current?.abort();
    speechPlaybackRef.current?.stop();
  }, []);
  useEffect(() => {
    setSpeechSupported("speechSynthesis" in window || typeof Audio !== "undefined");
    return () => {
      speechGenerationRef.current += 1;
      speechPlaybackRef.current?.stop();
    };
  }, []);
  useEffect(() => {
    if (!chatsLoaded) return;
    if (accountAuthenticated && accountHydrated) {
      fetch("/api/account/chats", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chats }),
      }).catch(() => setError("The account conversation could not be synced."));
    }
  }, [chats, chatsLoaded, accountAuthenticated, accountHydrated]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "end" }); }, [messages, imageGenerating, reducedMotion]);
  useEffect(() => {
    if (retryCountdown <= 0) return;
    const timer = window.setTimeout(() => setRetryCountdown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [retryCountdown]);
  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") setLightboxImage(null); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxImage]);

  function createChat() {
    setError("");
    setAttachments([]);
    const now = new Date().toISOString();
    const chat: Chat = { id: createUuid(), title: "New conversation", mode, messages: [], createdAt: now, updatedAt: now };
    setMobileHistory(false);
    setActiveChat(chat); setMessages([]); window.history.replaceState(null, "", `/app/chat?chat=${chat.id}`);
    setChats((previous) => [chat, ...previous]);
    return chat;
  }

  async function uploadAttachment(file: File) {
    if (attachments.length >= 5) { setError("Attach up to five files per message."); return; }
    if (file.size > 10 * 1024 * 1024) { setError("Choose a file smaller than 10 MB."); return; }
    setUploading(true); setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch("/api/upload", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "The file could not be uploaded.");
      setAttachments((previous) => [...previous, { name: data.name, mimeType: data.mimeType, text: data.text, base64: data.base64, size: file.size }]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The file could not be uploaded.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function saveVoicePreferences(next: VoicePreferences) {
    const normalized = normalizeVoicePreferences(next);
    setVoicePreferences(normalized);
    if (accountAuthenticated) {
      void fetch("/api/account/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voice: normalized }),
      }).then((response) => {
        if (!response.ok) throw new Error("Voice preferences could not be saved.");
      }).catch(() => setError("Voice preferences could not be saved. Update them in Settings."));
    } else {
      setGuestVoicePreferences(normalized);
    }
  }

  function stopMessageSpeech() {
    speechGenerationRef.current += 1;
    speechPlaybackRef.current?.stop();
    speechPlaybackRef.current = null;
    setActiveSpeechMessageId("");
    setSpeechPlaybackState("");
  }

  function playMessageSpeech(messageId: string, text: string, allowIncomplete = false) {
    if (!allowIncomplete && generating && messages.at(-1)?.id === messageId) {
      setSpeechError("Wait for the response to finish so its language can be identified correctly.");
      return;
    }
    if (!speechSupported) {
      setActiveSpeechMessageId(messageId);
      setSpeechError("Spoken playback is not supported by this browser.");
      return;
    }
    if (voicePreferences.muted) {
      setSpeechError("Unmute AI speech to play this response.");
      setActiveSpeechMessageId(messageId);
      return;
    }
    stopMessageSpeech();
    setSpeechError("");
    const generation = ++speechGenerationRef.current;
    const playback = createSpeechPlayback(text, voicePreferences, {
      onStart: () => {
        if (generation === speechGenerationRef.current) setSpeechPlaybackState("playing");
      },
      onEnd: () => {
        if (generation !== speechGenerationRef.current) return;
        speechPlaybackRef.current = null;
        setActiveSpeechMessageId("");
        setSpeechPlaybackState("");
      },
      onError: (reason) => {
        if (generation !== speechGenerationRef.current) return;
        speechPlaybackRef.current = null;
        setSpeechPlaybackState("");
        setSpeechError(reason.message);
      },
    });
    speechPlaybackRef.current = playback;
    setActiveSpeechMessageId(messageId);
    setSpeechPlaybackState("playing");
    playback.start();
  }

  function setMessageSpeechPaused(paused: boolean) {
    if (!activeSpeechMessageId) return;
    if (paused) {
      speechPlaybackRef.current?.pause();
      setSpeechPlaybackState("paused");
    } else {
      speechPlaybackRef.current?.resume();
      setSpeechPlaybackState("playing");
    }
  }

  function toggleMessageSpeechMute() {
    const muted = !voicePreferences.muted;
    saveVoicePreferences({ ...voicePreferences, muted });
    if (muted && activeSpeechMessageId) {
      speechPlaybackRef.current?.pause();
      setSpeechPlaybackState("paused");
    } else if (!muted && activeSpeechMessageId) {
      speechPlaybackRef.current?.resume();
      setSpeechPlaybackState("playing");
    }
  }

  async function sendMessage(text = draft, regenerate = false, options: { suppressSpeech?: boolean } = {}): Promise<{ text: string; error?: string } | null> {
    const content = text.trim() || (attachments.length ? "Please analyze the attached file(s) and summarize the most important information." : "");
    if (((!content && !regenerate && attachments.length === 0) || generating || imageGenerating)) return null;
    setError(""); setGenerating(true);
    let chat = activeChat;
    let pendingMessages: Message[] = [];
    try {
      if (!chat) chat = await createChat();
      const timestamp = new Date().toISOString();
      const sentAttachments = attachments
        .filter((attachment) => Boolean(attachment.base64))
        .map((attachment) => ({ name: attachment.name, mimeType: attachment.mimeType, size: attachment.size, base64: attachment.base64 }));
      const userMessage = !regenerate
        ? { id: createUuid(), role: "user" as const, content, createdAt: timestamp, attachments: sentAttachments }
        : null;
      let contextMessages: Message[];
      if (regenerate) {
        contextMessages = messages.filter((item) => item.role !== "assistant" || item.id !== messages.at(-1)?.id);
      } else if (editingMessageId) {
        const editIndex = messages.findIndex((item) => item.id === editingMessageId);
        contextMessages = editIndex >= 0 ? [...messages.slice(0, editIndex), ...(userMessage ? [userMessage] : [])] : [...messages, ...(userMessage ? [userMessage] : [])];
      } else {
        contextMessages = [...messages, ...(userMessage ? [userMessage] : [])];
      }
      const title = chat.title === "New conversation" && userMessage ? content.slice(0, 60) : chat.title;
      const assistantMessageId = createUuid();
      pendingMessages = [...contextMessages, { id: assistantMessageId, role: "assistant", content: "", createdAt: timestamp }];
      chat = { ...chat, title, mode, messages: pendingMessages, updatedAt: timestamp };
      setActiveChat(chat); setMessages(pendingMessages);
      setChats((previous) => [chat!, ...previous.filter((item) => item.id !== chat!.id)]);
      if (!regenerate) {
        setDraft("");
        setEditingMessageId("");
      }
      const controller = new AbortController(); controllerRef.current = controller;
      const lastUserAttachment = contextMessages.filter((item) => item.role === "user").at(-1)?.attachments ?? [];
      const requestAttachments = attachments.length
        ? attachments.map(({ name, mimeType, text, base64 }) => ({ name, mimeType, text, base64 }))
        : lastUserAttachment.map(({ name, mimeType, base64 }) => ({ name, mimeType, base64 }));
      const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: contextMessages.map(({ role, content: messageContent }) => ({ role, content: messageContent })), mode, preferredLanguage: accountPreferences.language, concise: accountPreferences.compactResponses, attachments: requestAttachments, conversationId: accountAuthenticated ? chat.id : undefined }), signal: controller.signal });
      if (!response.ok) throw new Error(await describeChatResponseError(response));
      const contentType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
      if (contentType !== "text/event-stream") throw new Error(await describeChatResponseError(response));
      if (!response.body) throw new Error("Streaming is not supported by this browser.");
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = "";
      let assistantText = "";
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n"); buffer = events.pop() ?? "";
        for (const event of events) {
          const line = event.split("\n").find((entry) => entry.startsWith("data: "));
          if (!line) continue;
          const payload = JSON.parse(line.slice(6)) as { type: string; text?: string; error?: string };
          if (payload.type === "delta" && payload.text) {
            assistantText += payload.text;
            pendingMessages = [...pendingMessages.slice(0, -1), { ...pendingMessages.at(-1)!, content: assistantText }];
            setMessages(pendingMessages);
            chat = { ...chat!, messages: pendingMessages, updatedAt: new Date().toISOString() };
            setActiveChat(chat);
            setChats((saved) => [chat!, ...saved.filter((item) => item.id !== chat!.id)]);
          }
          if (payload.type === "error") throw new Error(payload.error ?? "The response stopped unexpectedly.");
        }
      }
      chat = { ...chat!, messages: pendingMessages, updatedAt: new Date().toISOString() };
      setActiveChat(chat);
      setChats((saved) => [chat!, ...saved.filter((item) => item.id !== chat!.id)]);
      setAttachments([]);
      if (assistantText.trim() && voicePreferences.autoPlay && !voicePreferences.muted && !options.suppressSpeech) {
        playMessageSpeech(assistantMessageId, assistantText, true);
      }
      return { text: assistantText };
    } catch (reason) {
      if (chat && pendingMessages.length) {
        const messagesWithoutPlaceholder = pendingMessages.filter((item, index) => index !== pendingMessages.length - 1 || item.content.length > 0);
        chat = { ...chat, messages: messagesWithoutPlaceholder, updatedAt: new Date().toISOString() };
        setMessages(messagesWithoutPlaceholder); setActiveChat(chat);
        setChats((saved) => [chat!, ...saved.filter((item) => item.id !== chat!.id)]);
      }
      const message = reason instanceof Error ? reason.message : "The message could not be sent.";
      const aborted = reason instanceof DOMException && reason.name === "AbortError";
      if (!aborted) setError(message);
      return { text: "", error: aborted ? "The response was stopped." : message };
    } finally { setGenerating(false); controllerRef.current = null; }
  }

  function closeVoiceMode() {
    controllerRef.current?.abort();
    setVoiceOpen(false);
  }

  async function renameChat(chatId: string) {
    const title = renameValue.trim(); if (!title) return;
    const updatedAt = new Date().toISOString();
    setChats((previous) => previous.map((chat) => chat.id === chatId ? { ...chat, title, updatedAt } : chat));
    if (activeChat?.id === chatId) setActiveChat((previous) => previous ? { ...previous, title, updatedAt } : null);
    setRenameId(""); setMenuChat("");
  }
  function toggleChatFlag(chatId: string, flag: "pinned" | "favorite") {
    const updatedChats = chats.map((chat) => chat.id === chatId ? { ...chat, [flag]: !chat[flag] } : chat);
    setChats(updatedChats);
    setActiveChat((current) => current?.id === chatId ? { ...current, [flag]: !current[flag] } : current);
    setMenuChat("");
  }
  async function deleteChat(chatId: string) {
    if (!window.confirm("Delete this conversation permanently from this browser?")) return;
    setError("");
    try {
      if (accountAuthenticated) {
        const response = await fetch("/api/account/chats", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: chatId }) });
        if (!response.ok) {
          const payload = await response.json() as { error?: unknown };
          throw new Error(typeof payload.error === "string" ? payload.error : "The conversation could not be deleted.");
        }
      }
      setChats((previous) => previous.filter((chat) => chat.id !== chatId));
      setMenuChat("");
      if (activeChat?.id === chatId) { setActiveChat(null); setMessages([]); window.history.replaceState(null, "", "/app/chat"); }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The conversation could not be deleted.");
    }
  }
  async function generateImage(promptText = draft, requestedAspectRatio = aspectRatio, requestedImageSize = imageSize) {
    const prompt = promptText.trim();
    if (!prompt) { setError("Describe the image you want to create first."); return; }
    if (!toolCapabilities.imageGeneration) { setError("Image generation is unavailable. Configure Gemini and a supported image model on the server."); return; }
    if (imageRequestInFlightRef.current || imageGenerating || generating) return;
    imageRequestInFlightRef.current = true;
    setImageGenerating(true);
    setError("");
    setImageRetry(null);
    setRetryCountdown(0);
    const controller = new AbortController();
    imageControllerRef.current = controller;
    try {
      const requestBody: { prompt: string; aspectRatio?: string; imageSize?: string } = { prompt };
      if (imageGenerationOptions.aspectRatios.includes(requestedAspectRatio)) requestBody.aspectRatio = requestedAspectRatio;
      if (imageGenerationOptions.imageSizes.includes(requestedImageSize)) requestBody.imageSize = requestedImageSize;
      const response = await fetch("/api/image-generation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });
      const data = await response.json() as {
        image?: unknown;
        mimeType?: unknown;
        error?: unknown;
        retryable?: unknown;
        retryAfterSeconds?: unknown;
      };
      if (!response.ok) {
        if (data.retryable === true) {
          const retryAfterSeconds = typeof data.retryAfterSeconds === "number" && Number.isFinite(data.retryAfterSeconds)
            ? Math.min(86_400, Math.max(0, Math.ceil(data.retryAfterSeconds)))
            : 0;
          setImageRetry({ prompt, aspectRatio: requestedAspectRatio, imageSize: requestedImageSize });
          setRetryCountdown(retryAfterSeconds);
        }
        setError(typeof data.error === "string" ? data.error : "Image generation failed.");
        return;
      }
      if (typeof data.image !== "string" || (data.mimeType !== "image/png" && data.mimeType !== "image/jpeg")) throw new Error("Gemini did not return a valid generated image.");

      const timestamp = new Date().toISOString();
      const imageExtension = data.mimeType === "image/jpeg" ? "jpg" : "png";
      const imageAttachment: GuestAttachment = {
        name: `omnia-generated-${createUuid()}.${imageExtension}`,
        mimeType: data.mimeType,
        size: Math.floor(data.image.length * 3 / 4),
        base64: data.image,
        kind: "generated-image",
        prompt,
        ...(requestBody.aspectRatio ? { aspectRatio: requestBody.aspectRatio } : {}),
        ...(requestBody.imageSize ? { imageSize: requestBody.imageSize } : {}),
      };
      const baseMessages = activeChat?.messages ?? messages;
      const nextMessages: Message[] = [
        ...baseMessages,
        { id: createUuid(), role: "user", content: prompt, createdAt: timestamp },
        { id: createUuid(), role: "assistant", content: "", createdAt: timestamp, attachments: [imageAttachment] },
      ];
      const currentChat = activeChat ?? {
        id: createUuid(),
        title: prompt.slice(0, 60),
        mode,
        messages: [],
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      const updatedChat = {
        ...currentChat,
        title: currentChat.title === "New conversation" ? prompt.slice(0, 60) : currentChat.title,
        messages: nextMessages,
        updatedAt: timestamp,
      };
      setActiveChat(updatedChat);
      setMessages(nextMessages);
      setChats((previous) => [updatedChat, ...previous.filter((chat) => chat.id !== updatedChat.id)]);
      setDraft("");
      setEditingMessageId("");
      setToolPanel(false);
      setImageRetry(null);
      setRetryCountdown(0);
      window.history.replaceState(null, "", `/app/chat?chat=${updatedChat.id}`);
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === "AbortError")) {
        setImageRetry(null);
        setError(reason instanceof Error ? reason.message : "Image generation failed.");
      }
    } finally {
      imageRequestInFlightRef.current = false;
      setImageGenerating(false);
      imageControllerRef.current = null;
    }
  }

  async function copyPrompt(prompt: string) {
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      setError("The prompt could not be copied to the clipboard.");
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (imageMode) void generateImage();
      else void sendMessage();
    }
  }
  const searchTerm = search.trim().toLocaleLowerCase();
  const visibleChats = chats.filter((chat) => {
    const matchesSearch = !searchTerm ||
      chat.title.toLocaleLowerCase().includes(searchTerm) ||
      chat.messages.some((message) => message.content.toLocaleLowerCase().includes(searchTerm));
    return (!favoritesOnly || Boolean(chat.favorite)) && matchesSearch;
  }).sort((left, right) => Number(Boolean(right.pinned)) - Number(Boolean(left.pinned)) || right.updatedAt.localeCompare(left.updatedAt));
  const groupedChats = visibleChats.reduce<Array<{ label: string; chats: Chat[] }>>((groups, chat) => {
    if (chat.pinned) {
      const pinnedGroup = groups.find((item) => item.label === "Pinned");
      if (pinnedGroup) pinnedGroup.chats.push(chat);
      else groups.unshift({ label: "Pinned", chats: [chat] });
      return groups;
    }
    const updated = new Date(chat.updatedAt);
    const today = new Date();
    const startToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const startUpdated = new Date(updated.getFullYear(), updated.getMonth(), updated.getDate()).getTime();
    const diffDays = Math.round((startToday - startUpdated) / 86_400_000);
    const label = diffDays === 0 ? "Today" : diffDays === 1 ? "Yesterday" : diffDays < 7 ? "Previous 7 days" : updated.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const group = groups.find((item) => item.label === label);
    if (group) group.chats.push(chat); else groups.push({ label, chats: [chat] });
    return groups;
  }, []);
  const currentMode = AI_MODES[mode];
  const lastUserMessage = messages.filter((item) => item.role === "user").at(-1)?.content ?? "";

  return <>
    <input ref={fileRef} type="file" multiple accept=".pdf,.txt,.docx,.csv,.xlsx,.png,.jpg,.jpeg,.webp" className="hidden" onChange={(event) => { const files = Array.from(event.target.files ?? []); if (files.length) void uploadAttachments(files); event.target.value = ""; }} />
    <section className="zyricon-chat mx-auto flex h-[calc(100dvh-112px)] min-h-[520px] max-w-[1440px] overflow-hidden rounded-2xl border lg:h-[calc(100dvh-52px)]">
    <AnimatePresence>{mobileHistory && <motion.button aria-label="Close conversation history" className="fixed inset-0 z-30 bg-black/55 md:hidden" initial={reducedMotion ? false : { opacity: 0 }} animate={reducedMotion ? undefined : { opacity: 1 }} exit={reducedMotion ? undefined : { opacity: 0 }} onClick={() => setMobileHistory(false)} />}</AnimatePresence>
    <aside className={`${mobileHistory ? "fixed bottom-0 left-0 top-14 z-40 flex shadow-2xl" : "hidden"} w-[260px] shrink-0 border-r border-white/[.07] bg-black/[.12] p-3 md:static md:flex md:flex-col md:shadow-none`}>
      <div className="flex items-center justify-between px-1 py-1"><span className="text-[10px] font-semibold uppercase tracking-[.15em] text-white/40">{favoritesOnly ? "Favorites" : "Conversations"}</span><span className="flex items-center gap-1"><button onClick={() => setMobileHistory(false)} title="Close history" aria-label="Close history" className="grid size-8 place-items-center rounded-lg text-white/45 md:hidden"><X size={15} /></button><button onClick={() => { setActiveChat(null); setMessages([]); setAttachments([]); setImageMode(false); setEditingMessageId(""); setMobileHistory(false); window.history.replaceState(null, "", "/app/chat"); }} title="New conversation" aria-label="New conversation" className="grid size-8 place-items-center rounded-lg border border-white/10 text-white/50 transition hover:bg-white/[.07] hover:text-white"><Plus size={15} /></button></span></div>
      <label className="relative mt-3 block"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" size={14} /><input ref={historySearchRef} value={search} onChange={(event) => setSearch(event.target.value)} placeholder={favoritesOnly ? "Search favorites" : "Search history"} className="h-9 w-full rounded-lg border border-white/[.07] bg-white/[.025] pl-9 pr-3 text-[11px] outline-none placeholder:text-white/25 focus:border-white/20" /></label>
      <div className="scrollbar-thin mt-3 flex-1 space-y-3 overflow-y-auto">
        {loadingChats && <div className="px-2 py-4 text-[11px] text-white/30">Loading history...</div>}
        {groupedChats.map((group) => (
          <div key={group.label}>
            <p className="mb-1 px-2 text-[9px] font-semibold uppercase tracking-[.12em] text-white/25">{group.label}</p>
            <div className="space-y-1">
              {group.chats.map((chat) => (
                <div key={chat.id} className={`group relative rounded-lg ${activeChat?.id === chat.id ? "bg-white/[.075]" : "hover:bg-white/[.04]"}`}>
                  {renameId === chat.id ? (
                    <div className="flex gap-1 p-1">
                      <input autoFocus value={renameValue} onChange={(event) => setRenameValue(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void renameChat(chat.id); if (event.key === "Escape") setRenameId(""); }} className="min-w-0 flex-1 rounded bg-black/30 px-2 py-1 text-[11px] outline-none" />
                      <button onClick={() => void renameChat(chat.id)} className="text-emerald-200" aria-label="Save title"><Check size={14} /></button>
                    </div>
                  ) : (
                    <button onClick={() => void openChat(chat.id)} className="flex min-h-10 w-full items-center gap-2 px-2.5 pr-8 text-left"><MessageSquare className="shrink-0 text-white/35" size={13} /><span className="truncate text-[11px] text-white/70">{chat.title}</span>{chat.favorite && <Star aria-label="Favorite" size={11} className="shrink-0 fill-violet-200/50 text-violet-200/65" />}</button>
                  )}
                  <button onClick={() => setMenuChat(menuChat === chat.id ? "" : chat.id)} aria-label="Conversation actions" className="absolute right-1 top-1 grid size-8 place-items-center rounded text-white/25 opacity-0 transition hover:bg-white/[.08] hover:text-white group-hover:opacity-100"><MoreHorizontal size={15} /></button>
                  {menuChat === chat.id && (
                    <div className="absolute right-1 top-9 z-20 w-36 rounded-xl border border-white/10 bg-[#171822] p-1 shadow-xl">
                      <button onClick={() => toggleChatFlag(chat.id, "pinned")} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[11px] text-white/70 hover:bg-white/[.07]">{chat.pinned ? <PinOff size={12} /> : <Pin size={12} />}{chat.pinned ? "Unpin" : "Pin"}</button>
                      <button onClick={() => toggleChatFlag(chat.id, "favorite")} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[11px] text-white/70 hover:bg-white/[.07]"><Star size={12} className={chat.favorite ? "fill-violet-200/50 text-violet-200" : ""} />{chat.favorite ? "Remove favorite" : "Add favorite"}</button>
                      <button onClick={() => { setRenameId(chat.id); setRenameValue(chat.title); setMenuChat(""); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[11px] text-white/70 hover:bg-white/[.07]"><Pencil size={12} /> Rename</button>
                      <button onClick={() => void deleteChat(chat.id)} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[11px] text-rose-200/80 hover:bg-rose-300/[.08]"><Trash2 size={12} /> Delete</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
        {!loadingChats && !visibleChats.length && <p className="px-2 py-4 text-[11px] leading-5 text-white/30">{search ? "No matching conversations." : "Your saved conversations will appear here."}</p>}
      </div>
      <div className="border-t border-white/[.07] pt-3"><Link href="/settings" className="flex items-center gap-2 rounded-lg px-2 py-2 text-[10px] text-white/35 transition hover:text-white/70"><Sparkles size={13} /> AI features are configured in Settings</Link></div>
    </aside>

    <div className="flex min-w-0 flex-1 flex-col">
      <header className="flex min-h-[58px] items-center justify-between gap-2 border-b border-white/[.07] px-3 sm:gap-3 sm:px-5">
        <button onClick={() => setMobileHistory(true)} aria-label="Open conversation history" title="Open conversation history" className="grid size-8 shrink-0 place-items-center rounded-lg border border-white/[.08] text-white/50 md:hidden"><MessageSquare size={14} /></button>
        <div className="min-w-0 flex-1">
          {imageMode ? <><p className="text-xs font-medium text-cyan-100">Image generation</p><p className="mt-1 truncate text-[10px] text-white/35">{imageModel || "Gemini image model"}</p></> : <><select aria-label="AI mode" value={mode} onChange={(event) => setMode(event.target.value as AiMode)} className="max-w-[220px] cursor-pointer bg-transparent text-xs font-medium text-white outline-none">{Object.entries(AI_MODES).map(([key, item]) => <option key={key} className="bg-[#151620]" value={key}>{item.label}</option>)}</select><p className="mt-1 truncate text-[10px] text-white/35">{currentMode.hint}</p></>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <div role="group" aria-label="AI workspace mode" className="flex rounded-xl border border-white/[.08] bg-black/20 p-0.5">
            <button type="button" onClick={() => setImageMode(false)} disabled={imageGenerating || generating} aria-pressed={!imageMode} className={`flex h-7 items-center gap-1.5 rounded-lg px-2 text-[10px] transition disabled:opacity-40 sm:px-2.5 ${imageMode ? "text-white/45 hover:text-white" : "bg-white/[.09] text-white"}`}><MessageSquare size={12} /><span className="hidden sm:inline">Chat</span></button>
            <button type="button" onClick={() => setImageMode(true)} disabled={imageGenerating || generating} aria-pressed={imageMode} className={`flex h-7 items-center gap-1.5 rounded-lg px-2 text-[10px] transition disabled:opacity-40 sm:px-2.5 ${imageMode ? "bg-violet-200/[.12] text-violet-100" : "text-white/45 hover:text-white"}`}><ImagePlus size={12} /><span className="hidden sm:inline">Image</span></button>
          </div>
          <button onClick={() => setToolPanel(!toolPanel)} className={`grid size-8 place-items-center rounded-lg border transition ${toolPanel ? "border-violet-200/25 bg-violet-200/[.1] text-violet-100" : "border-white/[.08] text-white/50 hover:bg-white/[.05] hover:text-white"}`} aria-label="Tools" title="Tools"><WandSparkles size={13} /></button>
          <button onClick={() => { setActiveChat(null); setMessages([]); setAttachments([]); setImageMode(false); setEditingMessageId(""); window.history.replaceState(null, "", "/app/chat"); }} aria-label="New conversation" title="New conversation" className="grid size-8 place-items-center rounded-lg border border-white/[.08] text-white/50 transition hover:bg-white/[.06] hover:text-white"><Plus size={15} /></button>
        </div>
      </header>

      {!accountAuthenticated && <div className="border-b border-amber-100/[.08] bg-amber-100/[.025] px-4 py-2 text-[10px] text-amber-100/55 sm:px-5">Guest mode — conversations are temporary and disappear when the session ends. <button type="button" onClick={() => void signIn("google", { callbackUrl: "/app" })} className="ml-1 text-violet-200 underline underline-offset-2">Continue with Google to save permanently</button></div>}
      <AnimatePresence>{toolPanel && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden border-b border-white/[.07]"><div className="flex flex-wrap items-center gap-2 px-4 py-3 sm:px-5"><span className="mr-1 text-[10px] text-white/35">Quick actions</span>{quickActions.map(({ label, prompt }) => <button key={label} disabled={!toolCapabilities.chat || imageGenerating} onClick={() => { setImageMode(false); setDraft(prompt); document.getElementById("chat-composer")?.focus(); }} className="rounded-full border border-white/[.08] px-2.5 py-1.5 text-[10px] text-white/55 transition hover:border-white/20 hover:text-white disabled:cursor-not-allowed disabled:opacity-40">{label}</button>)}{toolCapabilities.chat ? <button type="button" onClick={openFilePicker} disabled={uploading || imageMode || imageGenerating} className="inline-flex items-center gap-1.5 rounded-full border border-white/[.08] px-2.5 py-1.5 text-[10px] text-white/55 transition hover:border-white/20 hover:text-white disabled:opacity-40"><Paperclip size={12} /> {uploading ? "Reading file..." : "Attach file"}</button> : null}<button type="button" onClick={() => { setImageMode(true); setToolPanel(false); }} disabled={imageGenerating} className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/15 px-2.5 py-1.5 text-[10px] text-emerald-100/75 transition hover:bg-emerald-200/[.08] disabled:opacity-40"><ImagePlus size={12} /> Generate image</button>{!toolCapabilities.chat && <Link href="/settings" className="text-[10px] text-amber-100/70">Gemini key required in Settings</Link>}</div></motion.div>}</AnimatePresence>

      <div className="scrollbar-thin flex-1 overflow-y-auto px-4 py-6 sm:px-7">
        <div className="mx-auto max-w-3xl space-y-7">
          {messages.length === 0 && (
            <section className="flex min-h-[min(56vh,520px)] flex-col items-center justify-center px-1 py-8 text-center">
              <p className="text-[9px] font-semibold uppercase tracking-[.22em] text-orange-100/65">OMNIA / Intelligence</p>
              <AiOrb className="my-7 size-28 sm:size-36" />
              <h1 className="text-[24px] font-semibold tracking-[-.035em] sm:text-[30px]">{imageMode ? "Imagine something new." : "What can I help you with?"}</h1>
              <p className="mt-2 max-w-sm text-[11px] leading-5 text-white/45">{imageMode ? "Describe the image you have in mind in the composer below." : currentMode.hint}</p>
              {!imageMode && (
                <div className="mt-6 grid w-full max-w-xl grid-cols-2 gap-2">
                  {quickActions.slice(0, 4).map(({ label, prompt }) => (
                    <button
                      key={label}
                      type="button"
                      disabled={!toolCapabilities.chat || generating}
                      onClick={() => { setDraft(prompt); document.getElementById("chat-composer")?.focus(); }}
                      className="min-h-10 rounded-xl border border-white/[.09] bg-white/[.025] px-3 py-2 text-left text-[10px] text-white/60 transition hover:border-orange-100/20 hover:bg-white/[.05] hover:text-white/85 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
          {messages.map((message, index) => (
            <motion.article initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} key={message.id} className={message.role === "user" ? "ml-auto max-w-[88%]" : "mr-auto max-w-full"}>
              <div className={`mb-2 flex items-center gap-2 text-[10px] ${message.role === "user" ? "justify-end text-white/35" : "text-white/35"}`}>
                {message.role === "assistant" && <span className="grid size-6 place-items-center rounded-lg border border-white/10 bg-white/[.05] text-violet-200"><Sparkles size={12} /></span>}
                {message.role === "user" ? "You" : "OMNIA"}
                {message.role === "user" && <><button onClick={() => { setImageMode(false); setEditingMessageId(message.id); setDraft(message.content); document.getElementById("chat-composer")?.focus(); }} title="Edit and resend" aria-label="Edit and resend" className="rounded p-1 text-white/25 hover:bg-white/[.06] hover:text-white"><Pencil size={11} /></button><span className="grid size-6 place-items-center rounded-full bg-white/10 text-[9px] text-white/80">Y</span></>}
              </div>
              <div className={message.role === "user" ? "rounded-2xl rounded-tr-md border border-white/[.08] bg-white/[.06] px-3 py-3 text-[13px] leading-6 text-white/85" : "pl-1"}>
                {message.role === "user" ? <>
                  {message.attachments?.length ? <div className="mb-2"><MessageAttachments attachments={message.attachments} onOpen={(src, name) => setLightboxImage({ src, name })} /></div> : null}
                  {message.content && message.content !== "Please analyze the attached file(s) and summarize the most important information." ? <p className="whitespace-pre-wrap">{message.content}</p> : null}
                </> : <>
                  {message.content ? <AssistantContent content={message.content} /> : generating && index === messages.length - 1 ? <div className="flex items-center gap-1.5 py-2"><i className="size-1.5 animate-pulse rounded-full bg-violet-200/70" /><i className="size-1.5 animate-pulse rounded-full bg-violet-200/50 [animation-delay:150ms]" /><i className="size-1.5 animate-pulse rounded-full bg-violet-200/30 [animation-delay:300ms]" /></div> : null}
                  {message.attachments?.filter((attachment) => attachment.kind === "generated-image").map((attachment) => <GeneratedImageCard key={attachment.name} attachment={attachment} onOpen={(src, name) => setLightboxImage({ src, name })} onCopyPrompt={(prompt) => void copyPrompt(prompt)} onGenerateAnother={(prompt) => void generateImage(prompt)} />)}
                </>}
              </div>
              {message.role === "assistant" && message.content && <div className="mt-2 flex flex-wrap items-center gap-1">
                <button type="button" onClick={() => playMessageSpeech(message.id, message.content)} disabled={!speechSupported || (generating && messages.at(-1)?.id === message.id)} title={generating && messages.at(-1)?.id === message.id ? "Wait for the response to finish" : speechSupported ? "Play response audio" : "Speech synthesis is unavailable in this browser"} aria-label="Play response audio" className="rounded-lg p-2 text-white/35 transition hover:bg-white/[.06] hover:text-violet-100 disabled:cursor-not-allowed disabled:opacity-35"><Play size={13} /></button>
                {activeSpeechMessageId === message.id && speechPlaybackState === "playing" && <button type="button" onClick={() => setMessageSpeechPaused(true)} title="Pause audio" aria-label="Pause audio" className="rounded-lg p-2 text-white/35 transition hover:bg-white/[.06] hover:text-violet-100"><Pause size={13} /></button>}
                {activeSpeechMessageId === message.id && speechPlaybackState === "paused" && <button type="button" onClick={() => setMessageSpeechPaused(false)} title="Resume audio" aria-label="Resume audio" className="rounded-lg p-2 text-white/35 transition hover:bg-white/[.06] hover:text-violet-100"><Play size={13} /></button>}
                <button type="button" onClick={() => playMessageSpeech(message.id, message.content)} disabled={!speechSupported || (generating && messages.at(-1)?.id === message.id)} title="Replay from beginning" aria-label="Replay response audio" className="rounded-lg p-2 text-white/35 transition hover:bg-white/[.06] hover:text-violet-100 disabled:cursor-not-allowed disabled:opacity-35"><RotateCcw size={13} /></button>
                {activeSpeechMessageId === message.id && <button type="button" onClick={stopMessageSpeech} title="Stop audio" aria-label="Stop audio" className="rounded-lg p-2 text-white/35 transition hover:bg-white/[.06] hover:text-violet-100"><Square size={12} /></button>}
                <button type="button" onClick={toggleMessageSpeechMute} aria-pressed={voicePreferences.muted} title={voicePreferences.muted ? "Unmute AI speech" : "Mute AI speech"} aria-label={voicePreferences.muted ? "Unmute AI speech" : "Mute AI speech"} className={`rounded-lg p-2 transition hover:bg-white/[.06] ${voicePreferences.muted ? "text-violet-100" : "text-white/35 hover:text-violet-100"}`}>{voicePreferences.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}</button>
                {activeSpeechMessageId === message.id && speechPlaybackState && <span role="status" className="px-1 text-[9px] text-violet-100/50">{speechPlaybackState === "playing" ? "Speaking" : "Paused"}</span>}
                {activeSpeechMessageId === message.id && speechError && <span role="status" className="basis-full px-2 text-[10px] text-amber-100/70">{speechError}</span>}
                {index === messages.length - 1 && <button type="button" onClick={() => void navigator.clipboard.writeText(message.content)} title="Copy response" aria-label="Copy response" className="rounded-lg p-2 text-white/30 transition hover:bg-white/[.06] hover:text-white"><Copy size={13} /></button>}
                {index === messages.length - 1 && <button type="button" onClick={() => void sendMessage(lastUserMessage, true)} disabled={generating} title="Regenerate response" aria-label="Regenerate response" className="rounded-lg px-2 py-1.5 text-[10px] text-white/35 transition hover:bg-white/[.06] hover:text-white">Regenerate</button>}
              </div>}
            </motion.article>
          ))}
        </div>
        {imageMode && capabilitiesLoaded && !toolCapabilities.imageGeneration && <div role="status" className="mx-auto mt-5 max-w-3xl rounded-xl border border-amber-200/15 bg-amber-100/[.04] px-4 py-3 text-xs leading-5 text-amber-100/75">Image generation needs a server-side <code>GEMINI_API_KEY</code> and a supported <code>GEMINI_IMAGE_MODEL</code>. <Link href="/settings" className="underline underline-offset-2">View Gemini settings</Link>.</div>}
        {imageGenerating && <div role="status" aria-live="polite" className="mx-auto mt-5 flex max-w-3xl items-center gap-3 rounded-2xl border border-violet-200/15 bg-violet-100/[.035] p-4">
          <LoaderCircle size={18} className="shrink-0 animate-spin text-violet-200" />
          <div className="min-w-0 flex-1"><p className="text-xs font-medium text-violet-100/90">Creating your image with Gemini</p><p className="mt-1 truncate text-[10px] text-white/40">{imageModel || "Configured image model"} · generation can take a little while</p><div className="mt-3 h-1 overflow-hidden rounded-full bg-white/[.07]"><motion.div className="h-full w-1/3 rounded-full bg-gradient-to-r from-violet-400 to-fuchsia-300" animate={{ x: ["-100%", "300%"] }} transition={{ duration: 1.7, repeat: Infinity, ease: "easeInOut" }} /></div></div>
          <button type="button" onClick={() => imageControllerRef.current?.abort()} className="shrink-0 rounded-lg border border-white/10 px-3 py-2 text-[10px] text-white/65 transition hover:bg-white/[.06] hover:text-white">Cancel</button>
        </div>}
        {error && <div role="alert" className="mx-auto mt-4 flex max-w-3xl items-start justify-between gap-3 rounded-xl border border-rose-200/15 bg-rose-100/[.045] px-4 py-3 text-xs leading-5 text-rose-100/80"><span>{error}</span><div className="flex shrink-0 items-center gap-2">{imageMode && imageRetry && <button type="button" disabled={retryCountdown > 0 || imageGenerating || generating} onClick={() => { if (retryCountdown === 0) void generateImage(imageRetry.prompt, imageRetry.aspectRatio, imageRetry.imageSize); }} className="rounded-lg border border-rose-100/20 px-2.5 py-1 text-[10px] text-rose-50 transition hover:bg-rose-100/10 disabled:cursor-wait disabled:opacity-45">{retryCountdown > 0 ? `Retry in ${retryCountdown}s` : "Retry"}</button>}<button type="button" onClick={() => { setError(""); setImageRetry(null); setRetryCountdown(0); }} aria-label="Dismiss error"><X size={14} /></button></div></div>}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-white/[.07] px-3 pb-3 pt-3 sm:px-5 sm:pb-4">
        <form onSubmit={(event: FormEvent) => { event.preventDefault(); if (imageMode) void generateImage(); else void sendMessage(); }} className="mx-auto max-w-3xl">
          <div className="rounded-2xl border border-violet-100/10 bg-[#171020] p-2 shadow-lg shadow-black/10 focus-within:border-violet-100/25">
            {imageMode && <div className="flex flex-wrap items-center gap-2 border-b border-white/[.06] px-2 pb-2">
              <span className="mr-auto text-[10px] font-medium text-violet-100/75">Image options</span>
              {imageGenerationOptions.aspectRatios.length > 0 && <label className="flex items-center gap-1.5 text-[9px] text-white/40">Aspect<select value={aspectRatio} onChange={(event) => setAspectRatio(event.target.value)} disabled={imageGenerating} className="h-7 rounded-md border border-white/10 bg-[#171822] px-2 text-[10px] text-white/75 outline-none"><option value="">Auto</option>{imageGenerationOptions.aspectRatios.map((ratio) => <option key={ratio} value={ratio}>{ratio}</option>)}</select></label>}
              {imageGenerationOptions.imageSizes.length > 0 && <label className="flex items-center gap-1.5 text-[9px] text-white/40">Resolution<select value={imageSize} onChange={(event) => setImageSize(event.target.value)} disabled={imageGenerating} className="h-7 rounded-md border border-white/10 bg-[#171822] px-2 text-[10px] text-white/75 outline-none">{imageGenerationOptions.imageSizes.map((size) => <option key={size} value={size}>{size}</option>)}</select></label>}
              {!imageGenerationOptions.aspectRatios.length && !imageGenerationOptions.imageSizes.length && imageModel && <span className="text-[9px] text-white/35">Using this model&apos;s default aspect ratio and resolution</span>}
            </div>}
            {attachments.length > 0 && <div className="flex flex-wrap gap-2 px-2 pb-2">{attachments.map((attachment, index) => <div key={`${attachment.name}-${index}`} className="flex max-w-[260px] items-center gap-2 rounded-lg border border-violet-200/10 bg-violet-100/[.05] p-1.5 pr-2">{attachment.base64 ? <Image src={`data:${attachment.mimeType};base64,${attachment.base64}`} alt={attachment.name} width={36} height={36} unoptimized className="size-9 shrink-0 rounded-md border border-white/10 object-cover" /> : <span className="grid size-9 shrink-0 place-items-center rounded-md border border-white/10 bg-white/[.04] text-violet-200"><FileText size={14} /></span>}<span className="min-w-0"><span className="block max-w-[150px] truncate text-[10px] text-white/70" title={attachment.name}>{attachment.name}</span><span className="mt-0.5 block text-[9px] text-white/35">{formatFileSize(attachment.size)}</span></span><button type="button" onClick={() => setAttachments((previous) => previous.filter((_, itemIndex) => itemIndex !== index))} className="ml-auto shrink-0 text-white/35 hover:text-white" aria-label={`Remove ${attachment.name}`}><X size={12} /></button></div>)}</div>}
            <textarea id="chat-composer" value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={onKeyDown} rows={2} maxLength={imageMode ? 2000 : 12000} placeholder={imageMode ? "Describe the image you want to create..." : capabilitiesLoaded && !toolCapabilities.chat ? "Configure Gemini in Settings to begin" : `Message ${currentMode.label}...`} disabled={imageMode ? !toolCapabilities.imageGeneration : !toolCapabilities.chat} className="scrollbar-thin max-h-40 min-h-[54px] w-full resize-y bg-transparent px-3 py-2 text-[13px] leading-6 text-white outline-none placeholder:text-white/30 disabled:cursor-not-allowed" />
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-1">
                <button type="button" onClick={openFilePicker} disabled={uploading || generating || imageGenerating || imageMode || !toolCapabilities.chat} className="grid size-8 place-items-center rounded-lg text-white/35 transition hover:bg-white/[.07] hover:text-white disabled:opacity-40" title="Attach file" aria-label="Attach file"><Paperclip size={15} /></button>
                <button type="button" onClick={() => setVoiceOpen(true)} disabled={uploading || generating || imageGenerating || imageMode || !toolCapabilities.chat} className="grid size-8 place-items-center rounded-lg text-white/35 transition hover:bg-violet-200/[.08] hover:text-violet-100 disabled:opacity-40" title="Start voice conversation" aria-label="Start voice conversation"><Mic size={15} /></button>
                <button type="button" onClick={() => setToolPanel(!toolPanel)} disabled={imageGenerating} className="grid size-8 place-items-center rounded-lg text-white/35 transition hover:bg-white/[.07] hover:text-white disabled:opacity-40" title="Open tools" aria-label="Open tools"><WandSparkles size={15} /></button>
                <span className="hidden text-[10px] text-white/25 sm:inline">{uploading ? "Reading file..." : imageMode ? "Enter to generate · Shift + Enter for a new line" : "Enter to send · Shift + Enter for a new line"}</span>
              </div>
              {imageGenerating ? <button type="button" onClick={() => imageControllerRef.current?.abort()} className="flex h-9 items-center gap-1.5 rounded-xl border border-rose-200/15 bg-rose-100/[.06] px-3 text-[10px] text-rose-100/85 transition hover:bg-rose-100/[.12]" title="Cancel image generation" aria-label="Cancel image generation"><Square size={12} fill="currentColor" /> Cancel</button> : generating ? <button type="button" onClick={() => controllerRef.current?.abort()} className="grid size-9 place-items-center rounded-xl bg-white text-[#101117] transition hover:bg-violet-100" title="Stop generation" aria-label="Stop generation"><Square size={13} fill="currentColor" /></button> : <button type="submit" disabled={!draft.trim() || uploading || (imageMode ? !toolCapabilities.imageGeneration : !toolCapabilities.chat)} className={`grid size-9 place-items-center rounded-xl text-[#101117] transition disabled:cursor-not-allowed disabled:opacity-30 ${imageMode ? "bg-violet-200 hover:bg-violet-100" : "bg-white hover:bg-violet-100"}`} title={imageMode ? "Generate image" : "Send message"} aria-label={imageMode ? "Generate image" : "Send message"}>{imageMode ? <ImagePlus size={16} /> : <ArrowUp size={17} />}</button>}
            </div>
          </div>
          <p className="mt-2 text-center text-[9px] text-white/25">{imageMode ? toolCapabilities.imageGeneration ? "Generated image files are saved with this chat for signed-in accounts." : <Link href="/settings" className="text-amber-100/70">Connect Gemini in Settings to generate images.</Link> : toolCapabilities.chat ? "AI can make mistakes. Review important information." : <Link href="/settings" className="text-amber-100/70">Connect Gemini in Settings to start chatting.</Link>}</p>
        </form>
      </div>
    </div>
  </section>
  {voiceOpen && <VoiceMode onClose={closeVoiceMode} onSendMessage={(text) => sendMessage(text, false, { suppressSpeech: true })} preferences={voicePreferences} />}
  <AnimatePresence>{lightboxImage && (
    <motion.div role="dialog" aria-modal="true" aria-label={lightboxImage.name} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[100] grid place-items-center bg-black/90 p-4 backdrop-blur-md" onClick={() => setLightboxImage(null)}>
      <button type="button" onClick={() => setLightboxImage(null)} aria-label="Close image viewer" title="Close" className="fixed right-4 top-4 z-[101] grid size-10 place-items-center rounded-full border border-white/15 bg-black/60 text-white/80 hover:bg-white/10"><X size={18} /></button>
      <Image src={lightboxImage.src} alt={lightboxImage.name} width={1600} height={1200} unoptimized onClick={(event) => event.stopPropagation()} className="max-h-[90vh] max-w-[92vw] rounded-xl object-contain shadow-2xl" />
    </motion.div>
  )}</AnimatePresence>
  </>;
}