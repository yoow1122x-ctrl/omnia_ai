import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyImageGenerationError,
  imageGenerationRetryDelayMs,
  parseRetryAfterMs,
} from "./image-generation-errors.ts";

function apiError(status, details) {
  return { status, message: JSON.stringify({ error: { code: status, ...details } }) };
}

test("daily quota errors are not retried", () => {
  const failure = classifyImageGenerationError(apiError(429, {
    status: "RESOURCE_EXHAUSTED",
    message: "Quota exceeded for GenerateRequestsPerDayPerProjectPerModel",
  }), 1_000);

  assert.equal(failure.kind, "quota_exhausted");
  assert.equal(failure.retryable, false);
  assert.equal(failure.message, "Your image-generation quota has been reached. Check your Google AI Studio usage and limits.");
});

test("Google quota metric names distinguish daily limits from per-minute throttling", () => {
  const daily = classifyImageGenerationError(apiError(429, {
    status: "RESOURCE_EXHAUSTED",
    message: "GenerateRequestsPerDayPerProjectPerModel",
  }));
  const perMinute = classifyImageGenerationError(apiError(429, {
    status: "RESOURCE_EXHAUSTED",
    message: "GenerateRequestsPerMinutePerProjectPerModel",
  }));

  assert.equal(daily.kind, "quota_exhausted");
  assert.equal(daily.retryable, false);
  assert.equal(perMinute.kind, "temporary_rate_limit");
  assert.equal(perMinute.retryable, true);
});

test("transient rate limits can be retried", () => {
  const failure = classifyImageGenerationError(apiError(429, {
    status: "RESOURCE_EXHAUSTED",
    message: "Rate limit exceeded. Try again later.",
  }));

  assert.equal(failure.kind, "temporary_rate_limit");
  assert.equal(failure.retryable, true);
});

test("long provider retry windows are treated as exhausted quota", () => {
  const failure = classifyImageGenerationError(apiError(429, {
    status: "RESOURCE_EXHAUSTED",
    message: "Resource exhausted.",
  }), 10 * 60 * 60 * 1000);

  assert.equal(failure.kind, "quota_exhausted");
  assert.equal(failure.retryable, false);
});

test("billing, auth, and invalid-model failures remain distinct", () => {
  const billing = classifyImageGenerationError(apiError(403, {
    status: "PERMISSION_DENIED",
    message: "Billing account disabled for this project.",
  }));
  assert.equal(billing.kind, "billing");
  assert.equal(billing.retryable, false);
  assert.equal(billing.message, "Image generation billing needs attention.");
  assert.equal(classifyImageGenerationError(apiError(403, {
    status: "PERMISSION_DENIED",
    message: "Billing must be enabled for this project.",
  })).kind, "billing");
  assert.equal(classifyImageGenerationError(apiError(403, {
    status: "PERMISSION_DENIED",
    message: "Enable billing to continue.",
  })).kind, "billing");
  assert.equal(classifyImageGenerationError(apiError(401, {
    status: "UNAUTHENTICATED",
    message: "API key invalid.",
  })).kind, "configuration");
  assert.equal(classifyImageGenerationError(apiError(404, {
    status: "NOT_FOUND",
    message: "Model not found.",
  })).kind, "invalid_model");
});

test("upstream server errors remain retryable and distinct", () => {
  const failure = classifyImageGenerationError(apiError(503, {
    status: "UNAVAILABLE",
    message: "The service is temporarily unavailable.",
  }));

  assert.equal(failure.kind, "server_error");
  assert.equal(failure.retryable, true);
});

test("Retry-After supports seconds, HTTP dates, and millisecond headers", () => {
  const now = Date.UTC(2026, 0, 1);
  assert.equal(parseRetryAfterMs("2", null, now), 2_000);
  assert.equal(parseRetryAfterMs(new Date(now + 3_000).toUTCString(), null, now), 3_000);
  assert.equal(parseRetryAfterMs("invalid", "1250", now), 1_250);
});

test("backoff is exponential unless the provider specifies a delay", () => {
  assert.equal(imageGenerationRetryDelayMs(0), 500);
  assert.equal(imageGenerationRetryDelayMs(1), 1_000);
  assert.equal(imageGenerationRetryDelayMs(5), 5_000);
  assert.equal(imageGenerationRetryDelayMs(1, 2_500), 2_500);
});
