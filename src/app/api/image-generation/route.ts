import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { allowGuestRequest } from "@/lib/ai/guest-rate-limit";
import { withApiErrors } from "@/lib/api-errors";
import { DEFAULT_IMAGE_MODEL, getImageGenerationCapabilities } from "@/lib/ai/image-generation";
import {
  classifyImageGenerationError,
  imageGenerationRetryDelayMs,
  parseRetryAfterMs,
  type ImageGenerationFailure,
} from "@/lib/ai/image-generation-errors";

export const runtime = "nodejs";

const schema = z.object({
  prompt: z.string().trim().min(3).max(2000),
  aspectRatio: z.enum(["1:1", "9:16", "16:9"]).optional(),
  imageSize: z.enum(["512", "1K", "2K", "4K", "8K"]).optional(),
});

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const JPEG_SIGNATURE = [255, 216, 255];
const MAX_PROVIDER_RETRIES = 2;
const MAX_RETRY_DELAY_MS = 5_000;
const MAX_TOTAL_RETRY_DELAY_MS = 6_000;

function failureResponse(failure: ImageGenerationFailure, retryAfterMs?: number) {
  const retryAfterSeconds = retryAfterMs === undefined ? undefined : Math.ceil(retryAfterMs / 1000);
  const headers = retryAfterSeconds === undefined ? undefined : { "Retry-After": String(retryAfterSeconds) };
  return NextResponse.json({
    error: failure.message,
    kind: failure.kind,
    retryable: failure.retryable,
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
  }, { status: failure.statusCode, headers });
}

function waitForRetry(delayMs: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
      return;
    }

    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, delayMs);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function handlePost(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > 12_000) {
    return NextResponse.json({ error: "The image prompt or options are too large." }, { status: 413 });
  }

  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json({
      error: "Image generation is not configured. Set GEMINI_API_KEY in the server environment.",
      kind: "configuration",
      retryable: false,
    }, { status: 503 });
  }
  if (!allowGuestRequest(request, "image-generation", 3)) {
    return NextResponse.json({
      error: "Image generation is busy. Please try again shortly.",
      kind: "temporary_rate_limit",
      retryable: true,
      retryAfterSeconds: 60,
    }, { status: 429, headers: { "Retry-After": "60" } });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid image-generation request." }, { status: 400 });
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter an image prompt between 3 and 2,000 characters and choose supported options." }, { status: 400 });
  }

  const model = process.env.GEMINI_IMAGE_MODEL?.trim() || DEFAULT_IMAGE_MODEL;
  const capabilities = getImageGenerationCapabilities(model);
  const { prompt, aspectRatio, imageSize } = parsed.data;
  if (aspectRatio && !capabilities.aspectRatios.includes(aspectRatio)) {
    return NextResponse.json({ error: "The configured image model does not support the selected aspect ratio." }, { status: 400 });
  }
  if (imageSize && !capabilities.imageSizes.includes(imageSize)) {
    return NextResponse.json({ error: "The configured image model does not support the selected image size." }, { status: 400 });
  }

  const imageConfig = capabilities.aspectRatios.length || capabilities.imageSizes.length
    ? {
        type: "image" as const,
        mime_type: "image/png",
        ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}),
        ...(imageSize ? { image_size: imageSize } : {}),
      }
    : undefined;
  let retryHeaders = { retryAfter: null as string | null, retryAfterMs: null as string | null };
  const client = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      retryOptions: { attempts: 1 },
      fetch: async (input, init) => {
        const response = await globalThis.fetch(input, init);
        retryHeaders = {
          retryAfter: response.headers.get("retry-after"),
          retryAfterMs: response.headers.get("retry-after-ms"),
        };
        return response;
      },
    },
  });
  let imageBase64: string | undefined;
  let mimeType = "image/png";
  let completed = false;
  let finalFailure: ImageGenerationFailure | undefined;
  let finalRetryAfterMs: number | undefined;
  let totalRetryDelayMs = 0;

  try {
    for (let attempt = 0; attempt <= MAX_PROVIDER_RETRIES; attempt += 1) {
      retryHeaders = { retryAfter: null, retryAfterMs: null };
      try {
        const interaction = await client.interactions.create({
          model,
          input: prompt,
          store: false,
          automatic_continuation: false,
          ...(imageConfig ? { response_format: imageConfig } : {}),
        }, { signal: request.signal, timeout_ms: 120_000 });
        completed = true;
        imageBase64 = interaction.output_image?.data;
        mimeType = interaction.output_image?.mime_type ?? "image/png";
        break;
      } catch (error) {
        if (request.signal.aborted) return new Response(null, { status: 499 });
        const retryAfterMs = parseRetryAfterMs(retryHeaders.retryAfter, retryHeaders.retryAfterMs);
        const failure = classifyImageGenerationError(error, retryAfterMs);
        const canRetry = failure.kind === "temporary_rate_limit"
          && failure.retryable
          && attempt < MAX_PROVIDER_RETRIES;
        const delayMs = canRetry ? imageGenerationRetryDelayMs(attempt, retryAfterMs) : undefined;
        const withinRetryBudget = delayMs !== undefined
          && delayMs <= MAX_RETRY_DELAY_MS
          && totalRetryDelayMs + delayMs <= MAX_TOTAL_RETRY_DELAY_MS;
        const willRetry = canRetry && withinRetryBudget;

        console.warn("Gemini image generation provider failure", {
          providerStatus: failure.providerStatus,
          providerCode: failure.providerCode ?? null,
          model,
          kind: failure.kind,
          attempt: attempt + 1,
          retryScheduled: willRetry,
        });

        if (willRetry && delayMs !== undefined) {
          totalRetryDelayMs += delayMs;
          await waitForRetry(delayMs, request.signal);
          continue;
        }
        finalFailure = failure;
        finalRetryAfterMs = retryAfterMs;
        break;
      }
    }

    if (!completed) {
      const failure = finalFailure ?? classifyImageGenerationError(new Error("Image generation did not complete."));
      return failureResponse(failure, finalRetryAfterMs);
    }
    if (!imageBase64 || !["image/png", "image/jpeg"].includes(mimeType) || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(imageBase64)) {
      return NextResponse.json({ error: "Gemini returned no valid image file. The configured model may not support image generation." }, { status: 502 });
    }

    const imageBytes = Buffer.from(imageBase64, "base64");
    const expectedSignature = mimeType === "image/png" ? PNG_SIGNATURE : JPEG_SIGNATURE;
    if (!imageBytes.length || imageBytes.length > MAX_IMAGE_BYTES || !expectedSignature.every((byte, index) => imageBytes[index] === byte)) {
      return NextResponse.json({ error: "Gemini returned an invalid or oversized image file." }, { status: 502 });
    }

    return NextResponse.json({ image: imageBase64, mimeType, model });
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    const retryAfterMs = parseRetryAfterMs(retryHeaders.retryAfter, retryHeaders.retryAfterMs);
    const failure = classifyImageGenerationError(error, retryAfterMs);
    console.error("Gemini image generation failed", {
      providerStatus: failure.providerStatus,
      providerCode: failure.providerCode ?? null,
      model,
      kind: failure.kind,
    });
    return failureResponse(failure, retryAfterMs);
  }
}

export const POST = withApiErrors(handlePost);
