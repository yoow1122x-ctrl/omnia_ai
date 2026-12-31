export type VoiceProfileId = "nova" | "aria" | "atlas" | "leo" | "echo";
export type SpeechLanguage = "auto" | "so" | "de" | "en";

export type VoicePreferences = {
  voiceProfile: VoiceProfileId;
  voiceName: string;
  speechLanguage: SpeechLanguage;
  rate: number;
  volume: number;
  muted: boolean;
  autoPlay: boolean;
  microphoneDeviceId: string;
  autoListen: boolean;
  soundEffects: boolean;
};

export type BrowserVoiceOption = { name: string; lang: string; default?: boolean };
export type SpeechLocale = Exclude<SpeechLanguage, "auto">;

export const SPEECH_LANGUAGES: ReadonlyArray<{ id: SpeechLanguage; label: string; locale: string }> = [
  { id: "auto", label: "Auto Detect", locale: "" },
  { id: "so", label: "Somali (Af-Soomaali)", locale: "so-SO" },
  { id: "de", label: "German (Deutsch)", locale: "de-DE" },
  { id: "en", label: "English", locale: "en-US" },
];

const AZURE_SPEECH_VOICES: Record<SpeechLocale, Partial<Record<VoiceProfileId, string>>> = {
  so: {
    nova: "so-SO-UbaxNeural",
    aria: "so-SO-UbaxNeural",
    atlas: "so-SO-MuuseNeural",
    leo: "so-SO-MuuseNeural",
  },
  de: {
    nova: "de-DE-KatjaNeural",
    aria: "de-DE-AmalaNeural",
    atlas: "de-DE-ConradNeural",
    leo: "de-DE-BerndNeural",
    echo: "de-DE-KillianNeural",
  },
  en: {},
};

export function getAzureSpeechVoice(language: SpeechLocale, profile: VoiceProfileId) {
  return AZURE_SPEECH_VOICES[language][profile] ?? null;
}

export function getSpeechLanguageLocale(language: SpeechLanguage) {
  return SPEECH_LANGUAGES.find((option) => option.id === language)?.locale ?? "";
}

export const VOICE_PROFILES: ReadonlyArray<{
  id: VoiceProfileId;
  name: string;
  description: string;
  matchNames: readonly string[];
}> = [
  { id: "nova", name: "Nova", description: "Female · friendly and natural", matchNames: ["nova", "ava", "samantha", "zira", "jenny", "kendra", "joanna", "victoria", "hedda", "katja", "female"] },
  { id: "aria", name: "Aria", description: "Female · soft and calm", matchNames: ["aria", "susan", "lisa", "karen", "serena", "moira", "fiona", "hedda", "katja", "female"] },
  { id: "atlas", name: "Atlas", description: "Male · deep and confident", matchNames: ["atlas", "david", "daniel", "george", "andrew", "brian", "male"] },
  { id: "leo", name: "Leo", description: "Male · warm and friendly", matchNames: ["leo", "alex", "mark", "guy", "james", "ryan", "tom", "male"] },
  { id: "echo", name: "Echo", description: "Neutral · clear and professional", matchNames: ["echo", "neutral", "google us english"] },
];

export const DEFAULT_VOICE_PREFERENCES: VoicePreferences = {
  voiceProfile: "nova",
  voiceName: "",
  speechLanguage: "auto",
  rate: 1,
  volume: 1,
  muted: false,
  autoPlay: false,
  microphoneDeviceId: "",
  autoListen: true,
  soundEffects: false,
};

export function assignVoiceProfiles<T extends BrowserVoiceOption>(
  voices: readonly T[],
  preferred?: { voiceProfile: VoiceProfileId; voiceName: string },
): Record<VoiceProfileId, T | null> {
  const uniqueVoices = voices
    .filter((voice, index) => voice.name.trim() && voices.findIndex((other) => other.name.toLocaleLowerCase() === voice.name.toLocaleLowerCase()) === index)
    .slice()
    .sort((left, right) => left.name.localeCompare(right.name) || left.lang.localeCompare(right.lang));
  const assignments: Record<VoiceProfileId, T | null> = { nova: null, aria: null, atlas: null, leo: null, echo: null };

  const preferredIndex = preferred?.voiceName
    ? uniqueVoices.findIndex((voice) => voice.name === preferred.voiceName)
    : -1;
  if (preferred && preferredIndex >= 0) assignments[preferred.voiceProfile] = uniqueVoices.splice(preferredIndex, 1)[0] ?? null;

  for (const profile of VOICE_PROFILES) {
    if (!uniqueVoices.length) break;
    if (assignments[profile.id]) continue;
    let selectedIndex = 0;
    let selectedScore = -1;
    uniqueVoices.forEach((voice, index) => {
      const name = voice.name.toLocaleLowerCase();
      const tokens = name.split(/[^a-z0-9]+/);
      const score = profile.matchNames.findIndex((candidate) => candidate.includes(" ") ? name.includes(candidate) : tokens.includes(candidate));
      if (score >= 0 && (selectedScore < 0 || score < selectedScore)) {
        selectedScore = score;
        selectedIndex = index;
      }
    });
    assignments[profile.id] = uniqueVoices.splice(selectedIndex, 1)[0] ?? null;
  }

  return assignments;
}

export function resolveVoiceForPreferences<T extends BrowserVoiceOption>(
  voices: readonly T[],
  preferences: VoicePreferences,
): { voice: T | null; issue: "saved" | "profile" | null } {
  if (preferences.voiceName) {
    const savedVoice = voices.find((voice) => voice.name === preferences.voiceName);
    return savedVoice ? { voice: savedVoice, issue: null } : { voice: null, issue: "saved" };
  }
  if (!voices.length) return { voice: null, issue: null };
  const voice = assignVoiceProfiles(voices, preferences)[preferences.voiceProfile];
  return voice ? { voice, issue: null } : { voice: null, issue: "profile" };
}

export function normalizeVoicePreferences(value: unknown): VoicePreferences {
  if (!value || typeof value !== "object") return { ...DEFAULT_VOICE_PREFERENCES };
  const preferences = value as Partial<VoicePreferences>;
  const voiceProfiles = ["nova", "aria", "atlas", "leo", "echo"] as const;
  const voiceProfile = voiceProfiles.find((profile) => profile === preferences.voiceProfile);
  const speechLanguages = ["auto", "so", "de", "en"] as const;
  const speechLanguage = speechLanguages.find((language) => language === preferences.speechLanguage);
  return {
    voiceProfile: voiceProfile ?? DEFAULT_VOICE_PREFERENCES.voiceProfile,
    voiceName: typeof preferences.voiceName === "string" ? preferences.voiceName.slice(0, 200) : "",
    speechLanguage: speechLanguage ?? DEFAULT_VOICE_PREFERENCES.speechLanguage,
    rate: typeof preferences.rate === "number" && Number.isFinite(preferences.rate)
      ? Math.min(1.5, Math.max(0.5, preferences.rate))
      : DEFAULT_VOICE_PREFERENCES.rate,
    volume: typeof preferences.volume === "number" && Number.isFinite(preferences.volume)
      ? Math.min(1, Math.max(0, preferences.volume))
      : DEFAULT_VOICE_PREFERENCES.volume,
    muted: typeof preferences.muted === "boolean" ? preferences.muted : DEFAULT_VOICE_PREFERENCES.muted,
    autoPlay: typeof preferences.autoPlay === "boolean" ? preferences.autoPlay : DEFAULT_VOICE_PREFERENCES.autoPlay,
    microphoneDeviceId: typeof preferences.microphoneDeviceId === "string" ? preferences.microphoneDeviceId.slice(0, 512) : "",
    autoListen: typeof preferences.autoListen === "boolean" ? preferences.autoListen : DEFAULT_VOICE_PREFERENCES.autoListen,
    soundEffects: typeof preferences.soundEffects === "boolean" ? preferences.soundEffects : DEFAULT_VOICE_PREFERENCES.soundEffects,
  };
}
