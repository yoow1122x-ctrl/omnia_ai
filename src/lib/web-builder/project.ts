export type WebsiteFile = { path: string; content: string };
export type WebsiteProject = {
  id: string;
  name: string;
  prompt: string;
  summary: string;
  files: WebsiteFile[];
  createdAt: string;
  updatedAt: string;
};

export const WEBSITE_TEMPLATES = [
  { id: "business", name: "Business Website", detail: "A polished home for a growing company", prompt: "Create a polished, responsive business website with a clear value proposition, services, trust signals, testimonials, and a contact form." },
  { id: "portfolio", name: "Portfolio Website", detail: "Showcase work with a distinct point of view", prompt: "Create a distinctive, responsive creative portfolio with a strong introduction, selected projects, about section, and contact call to action." },
  { id: "store", name: "E-commerce Store", detail: "Product discovery and an interactive cart", prompt: "Create a responsive e-commerce storefront with product cards, category filters, a working client-side shopping cart, quantity controls, and a cart total." },
  { id: "saas", name: "SaaS Landing Page", detail: "Explain a product and convert visitors", prompt: "Create a conversion-focused SaaS landing page with a clear hero, product benefits, pricing cards, FAQ, and responsive navigation." },
  { id: "blog", name: "Blog Website", detail: "Editorial layout for stories and ideas", prompt: "Create a responsive editorial blog with featured stories, topic filters, article cards, and a readable article view." },
  { id: "dashboard", name: "Dashboard", detail: "A useful, interactive product dashboard", prompt: "Create a responsive analytics dashboard with a sidebar, metric cards, a chart built with CSS or SVG, recent activity, and working navigation." },
  { id: "restaurant", name: "Restaurant Website", detail: "Menu, story, and reservation experience", prompt: "Create a welcoming responsive restaurant website with a menu, opening hours, location, and an interactive reservation form." },
  { id: "auth", name: "Login & Registration", detail: "A complete authentication UI flow", prompt: "Create a responsive sign-in and registration experience with form validation, password visibility, and a switch between sign-in and create-account views. Do not connect to a real authentication service." },
] as const;

const MAX_SOURCE_FILES = 24;
const MAX_FILE_CHARS = 24_000;
const MAX_TOTAL_CHARS = 110_000;
const SAFE_SOURCE_PATH = /^src\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:js|jsx|css)$/;
const FRAMEWORK_PATHS = new Set(["index.html", "package.json", "vite.config.js", "README.md"]);

export function safeProjectName(value: string) {
  const name = value.trim().replace(/\s+/g, " ").slice(0, 80);
  return name || "Untitled Website";
}

function npmPackageName(name: string) {
  return name.normalize("NFKD").toLocaleLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "omnia-website";
}

export function createFrameworkFiles(projectName: string, appSource?: string): WebsiteFile[] {
  const name = safeProjectName(projectName);
  return [
    { path: "index.html", content: `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <meta name="theme-color" content="#090611" />\n    <title>${name.replace(/[<>&"]/g, "")}</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.jsx"></script>\n  </body>\n</html>\n` },
    createEntryFile(appSource),
    { path: "package.json", content: `${JSON.stringify({
      name: npmPackageName(name),
      private: true,
      version: "1.0.0",
      type: "module",
      scripts: { dev: "vite --host 0.0.0.0", build: "vite build", preview: "vite preview --host 0.0.0.0" },
      dependencies: { react: "^19.1.1", "react-dom": "^19.1.1" },
      devDependencies: { "@vitejs/plugin-react": "^4.7.0", vite: "^6.4.1" },
    }, null, 2)}\n` },
    { path: "vite.config.js", content: `import { defineConfig } from "vite";\nimport react from "@vitejs/plugin-react";\n\nexport default defineConfig({ plugins: [react()] });\n` },
    { path: "README.md", content: `# ${name}\n\nA React website generated with OMNIA AI.\n\n## Run locally\n\n1. Install Node.js 20 or newer.\n2. Run \`npm install\`.\n3. Run \`npm run dev\` and open the local URL shown in your terminal.\n4. Run \`npm run build\` to validate a production build.\n\n## Deployment\n\nImport this folder into Vercel as a Vite project. Build command: \`npm run build\`. Output directory: \`dist\`. This generated frontend has no server secrets or environment variables configured.\n` },
  ];
}

export function createEntryFile(appSource = ""): WebsiteFile {
  const hasDefaultExport = /\bexport\s+default\b|\bexport\s*\{[^}]*\bdefault\b/i.test(appSource);
  const hasNamedAppExport = /\bexport\s+(?:async\s+)?function\s+App\b|\bexport\s+(?:const|let|var|class)\s+App\b|\bexport\s*\{[^}]*\bApp\b/i.test(appSource);
  const importApp = hasDefaultExport
    ? 'import App from "./App.jsx";'
    : hasNamedAppExport
      ? 'import { App } from "./App.jsx";'
      : 'import * as AppModule from "./App.jsx";\nconst App = AppModule.default ?? AppModule.App;';
  return {
    path: "src/main.jsx",
    content: `import React from "react";\nimport { createRoot } from "react-dom/client";\n${importApp}\nimport "./styles.css";\n\ncreateRoot(document.getElementById("root")).render(<React.StrictMode><App /></React.StrictMode>);\n`,
  };
}

export function validateSourceFiles(value: unknown): WebsiteFile[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > MAX_SOURCE_FILES) {
    throw new Error(`A project must contain between 2 and ${MAX_SOURCE_FILES} source files.`);
  }
  const files: WebsiteFile[] = [];
  const paths = new Set<string>();
  let totalChars = 0;
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || !("path" in entry) || !("content" in entry)) {
      throw new Error("Every project file must include a path and text content.");
    }
    const { path, content } = entry as { path: unknown; content: unknown };
    if (typeof path !== "string" || typeof content !== "string" || !SAFE_SOURCE_PATH.test(path)
      || path.includes("\\") || path.split("/").some((part) => part === "." || part === "..")) {
      throw new Error("Project files must use safe JavaScript, JSX, or CSS paths inside src/.");
    }
    if (path === "src/main.jsx") continue;
    if (!content.trim()) throw new Error(`${path} must contain source code.`);
    if (content.length > MAX_FILE_CHARS) throw new Error(`${path} exceeds the 24,000 character file limit.`);
    if (paths.has(path)) throw new Error(`The project contains a duplicate file path: ${path}`);
    totalChars += content.length;
    if (totalChars > MAX_TOTAL_CHARS) throw new Error("The project's source files exceed the 110,000 character limit.");
    paths.add(path);
    files.push({ path, content });
  }
  if (!paths.has("src/App.jsx") || !paths.has("src/styles.css")) {
    throw new Error("The project must include src/App.jsx and src/styles.css.");
  }
  const appSource = files.find((file) => file.path === "src/App.jsx")?.content ?? "";
  if (!/\bexport\s+default\b|\bexport\s*\{[^}]*\bdefault\b/i.test(appSource)
    && !/\bexport\s+(?:async\s+)?function\s+App\b|\bexport\s+(?:const|let|var|class)\s+App\b|\bexport\s*\{[^}]*\bApp\b/i.test(appSource)) {
    throw new Error("src/App.jsx must export the main component as default or as a named App export.");
  }
  return files.sort((left, right) => left.path.localeCompare(right.path));
}

export function normalizeProjectFiles(value: unknown, projectName: string): WebsiteFile[] {
  if (!Array.isArray(value) || value.length > MAX_SOURCE_FILES + FRAMEWORK_PATHS.size + 1) {
    throw new Error("The project contains too many files.");
  }
  const source: unknown[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || !("path" in item) || !("content" in item)) {
      throw new Error("Every project file must include a path and text content.");
    }
    const { path, content } = item as { path: unknown; content: unknown };
    if (typeof path !== "string" || typeof content !== "string") throw new Error("Project file paths and content must be text.");
    if (FRAMEWORK_PATHS.has(path)) continue;
    source.push({ path, content });
  }
  const validatedSource = validateSourceFiles(source);
  const appSource = validatedSource.find((file) => file.path === "src/App.jsx")?.content ?? "";
  return [...createFrameworkFiles(projectName, appSource), ...validatedSource];
}

export function sourceFiles(files: readonly WebsiteFile[]) {
  return files.filter((file) => file.path.startsWith("src/") && file.path !== "src/main.jsx");
}

