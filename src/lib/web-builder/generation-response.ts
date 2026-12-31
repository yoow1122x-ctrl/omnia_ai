type GeneratedFile = { path: string; content: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeFileList(value: unknown) {
  if (Array.isArray(value)) return value;
  if (isRecord(value)) return Object.entries(value).map(([path, content]) => ({ path, content }));
  return value;
}

function unwrapProject(value: unknown, fallbackName: string): unknown {
  if (!isRecord(value)) return value;
  for (const key of ["project", "website", "result"]) {
    const nested = value[key];
    if (isRecord(nested) && "files" in nested) return { ...nested, files: normalizeFileList(nested.files) };
  }
  if ("files" in value) return { ...value, files: normalizeFileList(value.files) };

  const files = Object.entries(value)
    .filter(([path, content]) => path.startsWith("src/") && typeof content === "string")
    .map(([path, content]) => ({ path, content }));
  if (files.length) return { name: fallbackName, summary: `Generated source files for: ${fallbackName}`, files };
  return value;
}

function fencedBlocks(text: string) {
  return [...text.matchAll(/```[^\r\n]*\r?\n([\s\S]*?)```/g)].map((match) => match[1].trim());
}

function balancedJsonObjects(text: string) {
  const objects: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === "\"") inString = false;
      continue;
    }
    if (character === "\"") inString = true;
    else if (character === "{") {
      if (depth === 0) start = index;
      depth += 1;
    } else if (character === "}" && depth > 0) {
      depth -= 1;
      if (depth === 0 && start >= 0) objects.push(text.slice(start, index + 1));
    }
  }
  return objects;
}

function parseJsonCandidate(candidate: string): unknown | undefined {
  try {
    const value: unknown = JSON.parse(candidate);
    if (typeof value === "string" && /^[\s\uFEFF]*[\[{]/.test(value)) return JSON.parse(value) as unknown;
    return value;
  } catch {
    return undefined;
  }
}

function isProjectCandidate(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (Array.isArray(value.files) || isRecord(value.files)) return true;
  return Object.entries(value).some(([path, content]) => path.startsWith("src/") && typeof content === "string");
}

function extractLabeledFiles(text: string): GeneratedFile[] {
  const pathHeading = /^\s*(?:#{1,6}\s*)?(?:[-*]\s*)?(?:file\s*:\s*)?[`* ]*(src\/[A-Za-z0-9_./-]+\.(?:js|jsx|css))[`* ]*\s*:?\s*$/i;
  const openingFence = /^\s*```(?:[A-Za-z0-9_-]+)?\s*$/;
  const closingFence = /^\s*```\s*$/;
  const files: GeneratedFile[] = [];
  const lines = text.split(/\r?\n/);
  let pendingPath: string | null = null;
  let readingCode = false;
  let code: string[] = [];

  for (const line of lines) {
    if (readingCode) {
      if (closingFence.test(line)) {
        if (pendingPath) files.push({ path: pendingPath, content: code.join("\n") });
        pendingPath = null;
        code = [];
        readingCode = false;
      } else {
        code.push(line);
      }
      continue;
    }

    const pathMatch = line.match(pathHeading);
    if (pathMatch) {
      pendingPath = pathMatch[1];
      continue;
    }
    if (pendingPath && openingFence.test(line)) {
      readingCode = true;
      code = [];
    }
  }
  return files;
}

function labeledMetadata(text: string, label: string) {
  return text.match(new RegExp(`^\\s*(?:${label})\\s*:\\s*(.+)$`, "im"))?.[1]?.trim();
}

export function parseGeneratedResponse(text: string, fallbackName: string): unknown {
  const normalized = text.replace(/^\uFEFF/, "").trim();
  if (!normalized) throw new Error("Gemini returned an empty response.");

  const blocks = fencedBlocks(normalized);
  const candidates = [normalized, ...blocks, ...balancedJsonObjects(normalized), ...blocks.flatMap(balancedJsonObjects)];
  for (const candidate of candidates) {
    const parsed = parseJsonCandidate(candidate);
    if (parsed === undefined) continue;
    const project = unwrapProject(parsed, fallbackName);
    if (isProjectCandidate(project)) return project;
  }

  const files = extractLabeledFiles(normalized);
  if (files.length) {
    return {
      name: labeledMetadata(normalized, "(?:project\\s+)?name") ?? fallbackName,
      summary: labeledMetadata(normalized, "summary|description") ?? `Generated source files for: ${fallbackName}`,
      files,
    };
  }
  throw new Error("Gemini returned no complete JSON project or path-labeled source files.");
}
