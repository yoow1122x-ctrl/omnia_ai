import { NextResponse } from "next/server";
import { z } from "zod";
import { allowGuestRequest } from "@/lib/ai/guest-rate-limit";
import { getAzureSpeechVoice } from "@/lib/voice-preferences";
import { withApiErrors } from "@/lib/api-errors";

export const runtime = "nodejs";

const requestSchema = z.object({
  text: z.string().trim().min(1).max(3000),
  language: z.enum(["so", "de", "en"]),
  profile: z.enum(["nova", "aria", "atlas", "leo", "echo"]),
  rate: z.number().min(0.5).max(1.5),
  volume: z.number().min(0).max(1),
});

const jsonHeaders = { "Cache-Control": "no-store" };

function escapeXml(text: string) {
  return text.replace(/[<>&'"]/g, (character) => ({
    "<": "&lt;",
    ">": "&gt;",
    "&": "&amp;",
    "'": "&apos;",
    "\"": "&quot;",
  })[character] ?? character);
}

async function handlePost(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > 12_000) {
    return NextResponse.json({ error: "Speech text is too large." }, { status: 413, headers: jsonHeaders });
  }

  if (!allowGuestRequest(request, "speech-synthesis", 12)) {
    return NextResponse.json({ error: "Too many speech requests. Wait a minute and try again." }, { status: 429, headers: jsonHeaders });
  }
  if (!process.env.AZURE_SPEECH_KEY || !process.env.AZURE_SPEECH_REGION) {
    return NextResponse.json({ error: "Azure Speech is not configured.", speechConfigured: false }, { status: 503, headers: jsonHeaders });
  }
  const region = process.env.AZURE_SPEECH_REGION.trim();
  if (!/^[a-z0-9-]{2,50}$/i.test(region)) {
    return NextResponse.json({ error: "The Azure Speech region is invalid. Set AZURE_SPEECH_REGION to the resource region." }, { status: 503, headers: jsonHeaders });
  }
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid speech request." }, { status: 400, headers: jsonHeaders });
  }
  const parsed = requestSchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Provide valid speech text and voice settings." }, { status: 400, headers: jsonHeaders });
  const { text, language, profile, rate } = parsed.data;
  const voice = getAzureSpeechVoice(language, profile);
  if (!voice) {
    return NextResponse.json({ error: "Azure Speech does not provide this voice profile in the selected language.", fallbackAllowed: true }, { status: 422, headers: jsonHeaders });
  }

  const ratePercent = Math.round((rate - 1) * 100);
  const ssml = `<speak version="1.0" xml:lang="${language === "so" ? "so-SO" : language === "de" ? "de-DE" : "en-US"}"><voice name="${voice}"><prosody rate="${ratePercent >= 0 ? "+" : ""}${ratePercent}%">${escapeXml(text)}</prosody></voice></speak>`;
  let response: Response;
  try {
    response = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": process.env.AZURE_SPEECH_KEY,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
        "User-Agent": "OMNIA-AI",
      },
      body: ssml,
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return NextResponse.json({ error: "Azure Speech could not be reached. Check the region and network, then try again." }, { status: 502, headers: jsonHeaders });
  }
  if (!response.ok) {
    const status = response.status === 429 ? 429 : response.status === 401 || response.status === 403 ? 503 : 502;
    const error = response.status === 429
      ? "Azure Speech quota or rate limit reached. Check the Speech resource quota and billing."
      : response.status === 401 || response.status === 403
        ? "Azure Speech rejected its server configuration. Verify the Speech resource key and region."
        : response.status === 404
          ? "Azure Speech could not find this voice in the selected region."
          : "Azure Speech could not synthesize audio. Check the server configuration and try again.";
    console.error("Azure Speech synthesis failed", { status: response.status });
    return NextResponse.json({ error }, { status, headers: jsonHeaders });
  }

  return new Response(response.body, {
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const POST = withApiErrors(handlePost);
