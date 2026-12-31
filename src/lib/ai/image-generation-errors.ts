export type ImageGenerationFailureKind =
  | "temporary_rate_limit"
  | "quota_exhausted"
  | "billing"
  | "configuration"
  | "invalid_model"
  | "server_error";

export type ImageGenerationFailure = {
  statusCode: number;
  providerStatus: number;
  kind: ImageGenerationFailureKind;
  message: string;
  retryable: boolean;
  providerCode?: string;
};

const temporaryRateLimitMessage = "Image generation is busy. Please try again shortly.";
const MAX_TRANSIENT_RETRY_AFTER_MS = 60 * 60 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function providerErrorDetails(error: unknown) {
  const errorRecord = isRecord(error) ? error : {};
  const errorMessage = typeof errorRecord.message === "string" ? errorRecord.message : "";
  let providerError: Record<string, unknown> = {};

  try {
    const parsed: unknown = JSON.parse(errorMessage);
    if (isRecord(parsed) && isRecord(parsed.error)) providerError = parsed.error;
  } catch {
    // The SDK may return a plain error message instead of its usual JSON body.
  }

  const rawStatus = errorRecord.status ?? errorRecord.statusCode;
  const status = typeof rawStatus === "number"
    ? rawStatus
    : typeof providerError.code === "number"
      ? providerError.code
      : 0;
  const providerCodeValue = providerError.status ?? providerError.code;
  const providerCode = typeof providerCodeValue === "string" && /^[A-Z][A-Z0-9_]{0,63}$/.test(providerCodeValue)
    ? providerCodeValue
    : undefined;
  const details = `${errorMessage} ${JSON.stringify(providerError)}`.toLowerCase();

  return { status, providerCode, details };
}

export function classifyImageGenerationError(error: unknown, retryAfterMs?: number): ImageGenerationFailure {
  const { status, providerCode, details } = providerErrorDetails(error);
  const hasBillingFailure = /billing[_\s-]*(?:disabled|inactive|failed|limit|issue|required)/.test(details)
    || /billing.{0,48}(?:must be enabled|not enabled|is disabled|account.{0,20}(?:disabled|inactive|not found)|limit exceeded)/.test(details)
    || /enabl(?:e|ed)[_\s-]+billing|payment[_\s-]*(?:required|failed|declined)/.test(details);
  const isInvalidModel = status === 404 || /(?:model|model id).{0,48}(?:not found|does not exist|unavailable|unsupported|invalid)|(?:not found|unknown|invalid).{0,32}model/.test(details);

  if (hasBillingFailure) {
    return { statusCode: 402, providerStatus: status, kind: "billing", message: "Image generation billing needs attention.", retryable: false, providerCode };
  }
  if (isInvalidModel) {
    return {
      statusCode: 503,
      providerStatus: status,
      kind: "invalid_model",
      message: "The configured image model is unavailable. Set the server-side GEMINI_IMAGE_MODEL to an image-generation model enabled for the Google project used by GEMINI_API_KEY.",
      retryable: false,
      providerCode,
    };
  }
  if (status === 401 || status === 403 || /unauthenticated|api[_\s-]?key[_\s-]?(?:invalid|not valid)|permission_denied/.test(details)) {
    return {
      statusCode: 503,
      providerStatus: status,
      kind: "configuration",
      message: "Image generation configuration needs attention. Check the server-side GEMINI_API_KEY and verify that its Google project can access the configured image model.",
      retryable: false,
      providerCode,
    };
  }

  if (status === 429) {
    const longWindowQuota = /daily|monthly|weekly|per[_\s-]?day|per[_\s-]?month|per[_\s-]?week/.test(details);
    const likelyQuotaReset = retryAfterMs !== undefined && retryAfterMs > MAX_TRANSIENT_RETRY_AFTER_MS;
    const quotaExhausted = /(?:quota|limit).{0,48}(?:exceeded|exhausted|reached)|(?:exceeded|exhausted|reached).{0,48}(?:quota|limit)/.test(details);
    const temporaryRateSignal = /rate[_\s-]?limit|too many requests|try again later|per[_\s-]?minute|requests per minute/.test(details);

    if (longWindowQuota || likelyQuotaReset || (quotaExhausted && !temporaryRateSignal)) {
      return {
        statusCode: 429,
        providerStatus: status,
        kind: "quota_exhausted",
        message: "Your image-generation quota has been reached. Check your Google AI Studio usage and limits.",
        retryable: false,
        providerCode,
      };
    }
    if (temporaryRateSignal || retryAfterMs !== undefined) {
      return { statusCode: 429, providerStatus: status, kind: "temporary_rate_limit", message: temporaryRateLimitMessage, retryable: true, providerCode };
    }
    return {
      statusCode: 429,
      providerStatus: status,
      kind: "quota_exhausted",
      message: "Your image-generation quota has been reached. Check your Google AI Studio usage and limits.",
      retryable: false,
      providerCode,
    };
  }

  if (status >= 500 || status === 0) {
    return {
      statusCode: status >= 500 ? status : 502,
      providerStatus: status,
      kind: "server_error",
      message: "Gemini image generation is temporarily unavailable. Please try again shortly.",
      retryable: [0, 500, 502, 503, 504, 529].includes(status),
      providerCode,
    };
  }

  return {
    statusCode: 503,
    providerStatus: status,
    kind: "configuration",
    message: "Image generation configuration needs attention. Check the server-side GEMINI_IMAGE_MODEL and its supported options.",
    retryable: false,
    providerCode,
  };
}

export function parseRetryAfterMs(retryAfter: string | null, retryAfterMs: string | null, now = Date.now()): number | undefined {
  if (retryAfterMs !== null) {
    const milliseconds = Number(retryAfterMs);
    if (Number.isFinite(milliseconds) && milliseconds >= 0) return Math.ceil(milliseconds);
  }
  if (retryAfter === null) return undefined;

  if (/^\s*\d+(?:\.\d+)?\s*$/.test(retryAfter)) {
    return Math.ceil(Number(retryAfter) * 1000);
  }
  const retryAt = Date.parse(retryAfter);
  return Number.isFinite(retryAt) && retryAt > now ? retryAt - now : undefined;
}

export function imageGenerationRetryDelayMs(retryIndex: number, retryAfterMs?: number): number {
  return retryAfterMs ?? Math.min(500 * 2 ** retryIndex, 5_000);
}
