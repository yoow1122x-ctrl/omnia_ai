import {
  assignVoiceProfiles,
  getSpeechLanguageLocale,
  type BrowserVoiceOption,
  type SpeechLocale,
  type VoicePreferences,
} from "@/lib/voice-preferences";

const languageWords: Record<SpeechLocale, ReadonlySet<string>> = {
  so: new Set(["af", "ah", "ayaa", "caawin", "dhawoow", "haye", "haa", "kale", "maaha", "maanta", "mahadsanid", "maya", "maxaa", "nabad", "sidee", "sideen", "soo", "soomaali", "tahay", "waan", "waa", "waxa", "waxaan", "walaal", "iyo", "ku", "kuu"]),
  de: new Set(["aber", "bei", "bin", "bist", "das", "der", "die", "du", "ein", "eine", "für", "hallo", "helfen", "heute", "ich", "ist", "kann", "mit", "nicht", "und", "wie", "willkommen", "wir"]),
  en: new Set(["are", "can", "for", "hello", "help", "how", "is", "the", "today", "welcome", "what", "you"]),
};

export function detectSpeechLanguage(text: string): SpeechLocale {
  if (/[äöüß]/iu.test(text)) return "de";
  if (/\b(?:asc|asalaamu|salaan|soomaali|haa|maya|waan|waxaan|maanta|sidee|mahadsanid|nabad)\b/iu.test(text)) return "so";
  if (/\b(?:hallo|tschüss|danke|bitte|ja|nein|guten\s+(?:morgen|tag|abend)|auf\s+wiedersehen)\b/iu.test(text)) return "de";
  const words = text.toLocaleLowerCase().match(/\p{L}+/gu) ?? [];
  const scores: Record<SpeechLocale, number> = { so: 0, de: 0, en: 0 };
  for (const word of words) {
    for (const language of Object.keys(languageWords) as SpeechLocale[]) {
      if (languageWords[language].has(word)) scores[language] += 1;
    }
  }
  if (scores.so >= 2 && scores.so > scores.de) return "so";
  if (scores.de >= 2 && scores.de >= scores.so) return "de";
  return "en";
}

export function resolveSpeechLocale(text: string, preference: VoicePreferences["speechLanguage"]): SpeechLocale {
  return preference === "auto" ? detectSpeechLanguage(text) : preference;
}

export function cleanSpeechText(text: string) {
  return text
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/(?:https?:\/\/|www\.)\S+/gi, " ")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, "")
    .replace(/[|*_~]/g, " ")
    .replace(/\n{2,}/g, ". ")
    .replace(/\s+/g, " ")
    .trim();
}

export function splitSpeechText(text: string, maxLength = 220) {
  const sentences = text.match(/[^.!?。！？]+[.!?。！？]*/gu) ?? [];
  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;
    if (current && current.length + trimmed.length + 1 > maxLength) {
      chunks.push(current);
      current = "";
    }
    if (trimmed.length <= maxLength) {
      current = current ? `${current} ${trimmed}` : trimmed;
      continue;
    }
    for (const word of trimmed.split(/\s+/)) {
      if (current && current.length + word.length + 1 > maxLength) {
        chunks.push(current);
        current = word;
      } else current = current ? `${current} ${word}` : word;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function browserVoicesForLanguage<T extends BrowserVoiceOption>(voices: readonly T[], language: SpeechLocale) {
  return voices.filter((voice) => {
    const locale = voice.lang.toLocaleLowerCase();
    if (language === "so") return locale === "so-so" || locale.startsWith("so-");
    if (language === "de") return locale === "de-de";
    return locale.startsWith("en-");
  });
}

export function loadBrowserSpeechVoices() {
  if (!("speechSynthesis" in window)) return Promise.resolve<SpeechSynthesisVoice[]>([]);
  const synthesis = window.speechSynthesis;
  const initialVoices = synthesis.getVoices();
  if (initialVoices.length) return Promise.resolve(initialVoices);

  return new Promise<SpeechSynthesisVoice[]>((resolve) => {
    const finish = () => {
      window.clearTimeout(timeout);
      synthesis.removeEventListener("voiceschanged", finish);
      resolve(synthesis.getVoices());
    };
    const timeout = window.setTimeout(finish, 2000);
    synthesis.addEventListener("voiceschanged", finish);
  });
}

export function resolveBrowserVoice<T extends BrowserVoiceOption>(
  voices: readonly T[],
  language: SpeechLocale,
  preferences: VoicePreferences,
) {
  const matchingVoices = browserVoicesForLanguage(voices, language);
  if (preferences.voiceName) {
    const savedVoice = matchingVoices.find((voice) => voice.name === preferences.voiceName);
    if (savedVoice) return savedVoice;
  }
  return assignVoiceProfiles(matchingVoices, preferences)[preferences.voiceProfile]
    ?? matchingVoices.find((voice) => voice.default)
    ?? null;
}

export async function requestAzureSpeech(text: string, language: SpeechLocale, profile: VoicePreferences["voiceProfile"], rate: number, volume: number, signal?: AbortSignal) {
  const response = await fetch("/api/voice/synthesize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, language, profile, rate, volume }),
    signal,
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: unknown; speechConfigured?: unknown; fallbackAllowed?: unknown } | null;
    if (result?.speechConfigured === false || result?.fallbackAllowed === true) return null;
    throw new Error(typeof result?.error === "string" ? result.error : "The neural speech service could not synthesize audio.");
  }
  const blob = await response.blob();
  if (!blob.size || !blob.type.startsWith("audio/")) throw new Error("The speech service returned invalid audio.");
  return blob;
}

export type SpeechPlaybackCallbacks = {
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (error: Error) => void;
};

export type SpeechPlaybackController = {
  start: () => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
};

export function createSpeechPlayback(text: string, preferences: VoicePreferences, callbacks: SpeechPlaybackCallbacks = {}, languageOverride?: SpeechLocale): SpeechPlaybackController {
  const cleanedText = cleanSpeechText(text);
  const chunks = splitSpeechText(cleanedText, 2800);
  const language = languageOverride ?? resolveSpeechLocale(cleanedText, preferences.speechLanguage);
  let chunkIndex = 0;
  let stopped = false;
  let activeAudio: HTMLAudioElement | null = null;
  let activeAudioUrl = "";
  let activeRequest: AbortController | null = null;
  let generation = 0;
  let paused = false;

  const releaseAudio = () => {
    if (activeAudio) {
      activeAudio.onended = null;
      activeAudio.onerror = null;
      activeAudio.onplay = null;
      activeAudio.pause();
      activeAudio = null;
    }
    if (activeAudioUrl) {
      URL.revokeObjectURL(activeAudioUrl);
      activeAudioUrl = "";
    }
  };

  const fail = (reason: unknown) => {
    if (stopped) return;
    stopped = true;
    generation += 1;
    activeRequest?.abort();
    releaseAudio();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    callbacks.onError?.(reason instanceof Error ? reason : new Error("Speech playback failed."));
  };

  const speakNext = async (run: number) => {
    if (stopped || run !== generation) return;
    if (chunkIndex >= chunks.length) {
      stopped = true;
      callbacks.onEnd?.();
      return;
    }
    const chunk = chunks[chunkIndex];
    try {
      activeRequest = new AbortController();
      const audioBlob = await requestAzureSpeech(chunk, language, preferences.voiceProfile, preferences.rate, preferences.volume, activeRequest.signal);
      activeRequest = null;
      if (stopped || run !== generation) return;
      if (audioBlob) {
        activeAudioUrl = URL.createObjectURL(audioBlob);
        activeAudio = new Audio(activeAudioUrl);
        activeAudio.volume = preferences.volume;
        activeAudio.onplay = () => callbacks.onStart?.();
        activeAudio.onended = () => {
          if (stopped || run !== generation) return;
          releaseAudio();
          chunkIndex += 1;
          void speakNext(run);
        };
        activeAudio.onerror = () => fail(new Error("The generated speech audio could not be played by this browser."));
        await activeAudio.play();
        if (paused) activeAudio.pause();
        return;
      }

      if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
        throw new Error(`No ${language === "so" ? "Somali" : language === "de" ? "German" : "English"} speech voice is available. Configure Azure Speech or install a matching system voice.`);
      }
      const voices = await loadBrowserSpeechVoices();
      if (stopped || run !== generation) return;
      const voice = resolveBrowserVoice(voices, language, preferences);
      if (!voice) {
        throw new Error(`No ${language === "so" ? "Somali" : language === "de" ? "German" : "English"} voice is available. Configure Azure Speech or install a matching ${getSpeechLanguageLocale(language)} system voice.`);
      }
      const browserChunks = splitSpeechText(chunk);
      let browserChunkIndex = 0;
      const speakBrowserChunk = () => {
        if (stopped || run !== generation) return;
        if (browserChunkIndex >= browserChunks.length) {
          chunkIndex += 1;
          void speakNext(run);
          return;
        }
        const utterance = new SpeechSynthesisUtterance(browserChunks[browserChunkIndex]);
        browserChunkIndex += 1;
        utterance.voice = voice;
        utterance.lang = getSpeechLanguageLocale(language);
        utterance.rate = preferences.rate;
        utterance.volume = preferences.volume;
        utterance.onstart = () => callbacks.onStart?.();
        utterance.onend = speakBrowserChunk;
        utterance.onerror = (event) => {
          if (stopped || run !== generation || event.error === "interrupted" || event.error === "canceled") return;
          fail(new Error("The browser could not play this response. Check your device's speech settings and try again."));
        };
        window.speechSynthesis.speak(utterance);
        if (paused) window.speechSynthesis.pause();
      };
      speakBrowserChunk();
    } catch (reason) {
      activeRequest = null;
      if (stopped || run !== generation) return;
      fail(reason);
    }
  };

  return {
    start() {
      if (stopped) return;
      if (!chunks.length) {
        stopped = true;
        callbacks.onEnd?.();
        return;
      }
      generation += 1;
      void speakNext(generation);
    },
    pause() {
      paused = true;
      if (activeAudio) activeAudio.pause();
      else if ("speechSynthesis" in window) window.speechSynthesis.pause();
    },
    resume() {
      paused = false;
      if (activeAudio) void activeAudio.play().catch((reason: unknown) => fail(reason));
      else if ("speechSynthesis" in window) window.speechSynthesis.resume();
    },
    stop() {
      if (stopped) return;
      stopped = true;
      generation += 1;
      activeRequest?.abort();
      activeRequest = null;
      releaseAudio();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    },
  };
}
