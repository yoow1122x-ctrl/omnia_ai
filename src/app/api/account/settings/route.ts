import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { getSettings, saveSettings } from "@/lib/account-data";
import { DEFAULT_VOICE_PREFERENCES } from "@/lib/voice-preferences";
import { withApiErrors } from "@/lib/api-errors";

async function handleGet() {
  const session = await auth();
  if (session?.user?.deleted) return NextResponse.json({ error: "This account's data has been deleted." }, { status: 410 });
  if (session?.user?.suspended) return NextResponse.json({ error: "This account is suspended." }, { status: 403 });
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const row = getSettings(session.user.id);
  return NextResponse.json({ settings: row ? {
    memoryEnabled: Boolean(row.memory_enabled),
    language: row.language,
    compactResponses: Boolean(row.compact_responses),
    theme: row.theme,
    notifications: Boolean(row.notifications),
    voice: {
      voiceProfile: row.voice_profile,
      voiceName: row.voice_name,
      rate: row.voice_rate,
      volume: row.voice_volume,
      muted: Boolean(row.voice_muted),
      autoPlay: Boolean(row.voice_auto_play),
      microphoneDeviceId: row.voice_microphone_device_id,
      autoListen: Boolean(row.voice_auto_listen),
      soundEffects: Boolean(row.voice_sound_effects),
      speechLanguage: row.voice_speech_language,
    },
  } : { memoryEnabled: true, language: "en", compactResponses: false, theme: "dark", notifications: false, voice: DEFAULT_VOICE_PREFERENCES } });
}

async function handlePut(request: Request) {
  const session = await auth();
  if (session?.user?.deleted) return NextResponse.json({ error: "This account's data has been deleted." }, { status: 410 });
  if (session?.user?.suspended) return NextResponse.json({ error: "This account is suspended." }, { status: 403 });
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  let raw: unknown;
  try { raw = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = z.object({
    memoryEnabled: z.boolean().optional(),
    language: z.string().min(2).max(16).optional(),
    compactResponses: z.boolean().optional(),
    theme: z.enum(["dark","light"]).optional(),
    notifications: z.boolean().optional(),
    voice: z.object({
      voiceName: z.string().max(200),
      rate: z.number().min(0.5).max(1.5),
      voiceProfile: z.enum(["nova", "aria", "atlas", "leo", "echo"]).optional(),
      volume: z.number().min(0).max(1).optional(),
      muted: z.boolean().optional(),
      autoPlay: z.boolean().optional(),
      microphoneDeviceId: z.string().max(512).optional(),
      autoListen: z.boolean(),
      soundEffects: z.boolean(),
      speechLanguage: z.enum(["auto", "so", "de", "en"]).optional(),
    }).optional(),
  }).safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Invalid settings." }, { status: 400 });
  saveSettings(session.user.id, parsed.data);
  return NextResponse.json({ saved: true });
}

export const GET = withApiErrors(handleGet);
export const PUT = withApiErrors(handlePut);
