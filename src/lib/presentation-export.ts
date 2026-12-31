import type { PresentationDeck, PresentationTheme } from "@/lib/presentation-store";

type ExportableDeck = Pick<PresentationDeck, "title" | "theme" | "slides">;

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]!);
}

export function presentationFileName(title: string) {
  return title.normalize("NFKD").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100) || "omnia-presentation";
}

export function createPresentationHtml(deck: ExportableDeck) {
  const themes: Record<PresentationTheme, { background: string; foreground: string; accent: string }> = {
    violet: { background: "#100b18", foreground: "#f8f6ff", accent: "#c4b5fd" },
    midnight: { background: "#07111d", foreground: "#eff8ff", accent: "#7dd3fc" },
    light: { background: "#f5f6fa", foreground: "#1d2330", accent: "#6d28d9" },
  };
  const theme = themes[deck.theme];
  const slides = deck.slides.map((slide, index) => `<section class="slide"><p class="eyebrow">OMNIA AI · ${index + 1} / ${deck.slides.length}</p><h1>${escapeHtml(slide.title)}</h1><p class="content">${escapeHtml(slide.content).replace(/\r?\n/g, "<br>")}</p></section>`).join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(deck.title)}</title>
<style>
:root{color-scheme:dark;--bg:${theme.background};--fg:${theme.foreground};--accent:${theme.accent}}
*{box-sizing:border-box}body{margin:0;background:#08070d;color:var(--fg);font:16px/1.65 system-ui,-apple-system,"Segoe UI",sans-serif}
.slide{width:min(100% - 32px,1120px);min-height:min(72vh,760px);margin:7vh auto;padding:clamp(32px,7vw,88px);display:flex;flex-direction:column;justify-content:center;border:1px solid color-mix(in srgb,var(--accent) 25%,transparent);border-radius:24px;background:var(--bg);box-shadow:0 24px 80px #0006;page-break-after:always}
.eyebrow{font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:var(--accent)}h1{font-size:clamp(32px,6vw,64px);line-height:1.08;letter-spacing:-.04em;margin:24px 0}.content{white-space:pre-wrap;font-size:clamp(16px,2.1vw,22px);max-width:70ch}
@media print{body{background:white}.slide{width:100%;min-height:100vh;margin:0;border:0;border-radius:0;box-shadow:none;break-after:page}.slide:last-child{break-after:auto}}
</style></head><body>${slides}</body></html>`;
}

export function createPresentationMarkdown(deck: ExportableDeck) {
  return `# ${deck.title}\n\n${deck.slides.map((slide, index) => `## ${index + 1}. ${slide.title}\n\n${slide.content}`).join("\n\n---\n\n")}\n`;
}
