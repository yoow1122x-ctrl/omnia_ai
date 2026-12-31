import assert from "node:assert/strict";
import test from "node:test";
import { getAdminEmails, isAdminEmail } from "./admin-policy.ts";

test("admin access matches only normalized allowlisted emails", () => {
  const previousAdminEmails = process.env.ADMIN_EMAILS;
  const previousLegacyEmails = process.env.OMNIA_ADMIN_EMAILS;
  process.env.ADMIN_EMAILS = "Owner@Example.com, second@example.com";
  process.env.OMNIA_ADMIN_EMAILS = "ignored@example.com";
  try {
    assert.equal(isAdminEmail("owner@example.com"), true);
    assert.equal(isAdminEmail(" SECOND@example.com "), true);
    assert.equal(isAdminEmail("other@example.com"), false);
    assert.equal(isAdminEmail(null), false);
    assert.equal(getAdminEmails().size, 2);
  } finally {
    if (previousAdminEmails === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = previousAdminEmails;
    if (previousLegacyEmails === undefined) delete process.env.OMNIA_ADMIN_EMAILS;
    else process.env.OMNIA_ADMIN_EMAILS = previousLegacyEmails;
  }
});

test("empty admin allowlist grants nobody access", () => {
  const previousAdminEmails = process.env.ADMIN_EMAILS;
  const previousLegacyEmails = process.env.OMNIA_ADMIN_EMAILS;
  delete process.env.ADMIN_EMAILS;
  delete process.env.OMNIA_ADMIN_EMAILS;
  try {
    assert.equal(isAdminEmail("owner@example.com"), false);
    assert.equal(getAdminEmails().size, 0);
  } finally {
    if (previousAdminEmails !== undefined) process.env.ADMIN_EMAILS = previousAdminEmails;
    if (previousLegacyEmails !== undefined) process.env.OMNIA_ADMIN_EMAILS = previousLegacyEmails;
  }
});

test("legacy admin allowlist is used only when the new variable is unset", () => {
  const previousAdminEmails = process.env.ADMIN_EMAILS;
  const previousLegacyEmails = process.env.OMNIA_ADMIN_EMAILS;
  delete process.env.ADMIN_EMAILS;
  process.env.OMNIA_ADMIN_EMAILS = "legacy@example.com";
  try {
    assert.equal(isAdminEmail("legacy@example.com"), true);
    assert.equal(getAdminEmails().size, 1);
  } finally {
    if (previousAdminEmails === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = previousAdminEmails;
    if (previousLegacyEmails === undefined) delete process.env.OMNIA_ADMIN_EMAILS;
    else process.env.OMNIA_ADMIN_EMAILS = previousLegacyEmails;
  }
});
