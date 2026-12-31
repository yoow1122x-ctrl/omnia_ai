export function makePreviewDocument(javascript: string, css: string) {
  const errorReporter = `addEventListener("error",event=>parent.postMessage({type:"omnia-preview-error",message:String(event.message||"Website runtime error")},"*"));addEventListener("unhandledrejection",event=>parent.postMessage({type:"omnia-preview-error",message:String(event.reason||"Website runtime error")},"*"));`;
  const encodedJavascript = Buffer.from(`${errorReporter}\n${javascript}`, "utf8").toString("base64");
  const encodedCss = Buffer.from(css, "utf8").toString("base64");
  const contentSecurityPolicy = [
    "default-src 'none'",
    "script-src data:",
    "style-src data: https://fonts.googleapis.com 'unsafe-inline'",
    "img-src https: data: blob:",
    "font-src https://fonts.gstatic.com data:",
    "connect-src 'none'",
    "form-action 'none'",
    "object-src 'none'",
    "base-uri 'none'",
  ].join("; ");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy}"><link rel="stylesheet" href="data:text/css;base64,${encodedCss}"></head><body><div id="root"></div><script src="data:text/javascript;base64,${encodedJavascript}"></script></body></html>`;
}
