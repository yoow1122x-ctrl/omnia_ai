export function getAdminEmails() {
  return new Set(
    (process.env.ADMIN_EMAILS ?? process.env.OMNIA_ADMIN_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLocaleLowerCase())
      .filter(Boolean),
  );
}

export function isAdminEmail(email: string | null | undefined) {
  return Boolean(email && getAdminEmails().has(email.trim().toLocaleLowerCase()));
}
