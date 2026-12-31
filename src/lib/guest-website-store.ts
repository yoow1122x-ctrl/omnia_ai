import type { WebsiteProject } from "@/lib/web-builder/project";

type WebsiteProjectStore = typeof globalThis & { __omniaWebsiteDrafts?: Record<string, WebsiteProject[]> };
const websiteProjectStore = globalThis as WebsiteProjectStore;

function temporaryProjects(accountId?: string | null) {
  const drafts = websiteProjectStore.__omniaWebsiteDrafts ??= {};
  const scope = accountId ? `account:${accountId}` : "guest";
  drafts[scope] ??= [];
  return drafts[scope];
}

export function listTemporaryWebsites(accountId?: string | null) {
  return temporaryProjects(accountId).slice().sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

export function getTemporaryWebsite(id: string, accountId?: string | null) {
  return temporaryProjects(accountId).find((project) => project.id === id) ?? null;
}

export function saveTemporaryWebsite(project: WebsiteProject, accountId?: string | null) {
  const drafts = websiteProjectStore.__omniaWebsiteDrafts ??= {};
  const projects = temporaryProjects(accountId);
  const scope = accountId ? `account:${accountId}` : "guest";
  drafts[scope] = [project, ...projects.filter((existing) => existing.id !== project.id)];
  return project;
}

export function renameTemporaryWebsite(id: string, name: string, accountId?: string | null) {
  const project = temporaryProjects(accountId).find((existing) => existing.id === id);
  if (!project) return false;
  project.name = name;
  project.updatedAt = new Date().toISOString();
  return true;
}

export function deleteTemporaryWebsite(id: string, accountId?: string | null) {
  const drafts = websiteProjectStore.__omniaWebsiteDrafts ??= {};
  const projects = temporaryProjects(accountId);
  const count = projects.length;
  const scope = accountId ? `account:${accountId}` : "guest";
  drafts[scope] = projects.filter((project) => project.id !== id);
  return count !== drafts[scope].length;
}
