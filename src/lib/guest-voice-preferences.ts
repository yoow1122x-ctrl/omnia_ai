"use client";

import { DEFAULT_VOICE_PREFERENCES, normalizeVoicePreferences, type VoicePreferences } from "@/lib/voice-preferences";
import { GUEST_PREFERENCES_KEY } from "@/lib/guest-storage";

let guestVoicePreferences = { ...DEFAULT_VOICE_PREFERENCES };

export function getGuestVoicePreferences() {
  return { ...guestVoicePreferences };
}

export function setGuestVoicePreferences(preferences: VoicePreferences) {
  guestVoicePreferences = normalizeVoicePreferences(preferences);
}

export function clearPersistedGuestVoicePreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(GUEST_PREFERENCES_KEY) ?? "null") as Record<string, unknown> | null;
    if (!saved || typeof saved !== "object" || !("voice" in saved)) return;
    const settings = { ...saved };
    delete settings.voice;
    localStorage.setItem(GUEST_PREFERENCES_KEY, JSON.stringify(settings));
  } catch (reason) {
    console.warn("Previously saved guest voice settings could not be removed.", reason);
  }
}
