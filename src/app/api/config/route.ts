import { NextResponse } from "next/server";
import { DEFAULT_IMAGE_MODEL, getImageGenerationCapabilities } from "@/lib/ai/image-generation";
import { withApiErrors } from "@/lib/api-errors";

function handleGet() {
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY);
  const imageModel = process.env.GEMINI_IMAGE_MODEL?.trim() || DEFAULT_IMAGE_MODEL;
  return NextResponse.json({
    geminiConfigured,
    chatModel: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    imageGenerationConfigured: geminiConfigured,
    imageModel,
    imageGenerationOptions: getImageGenerationCapabilities(imageModel),
    speechConfigured: Boolean(process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION),
    researchConfigured: Boolean(process.env.TAVILY_API_KEY && process.env.GEMINI_API_KEY),
  }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = withApiErrors(handleGet);