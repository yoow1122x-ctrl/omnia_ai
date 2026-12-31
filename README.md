# OMNIA AI

OMNIA AI is a guest-first Next.js App Router application. It needs no account, email, password, or external database. Guest chat history and preferences stay in the current browser.

## Run locally

Requirements: Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

Open `http://localhost:3001` and choose **Continue as Guest**. The dev server uses port 3001 to match the local OAuth callback configuration. If that port is occupied, stop the other process or change the dev port and update `AUTH_URL` plus the Google OAuth origin and redirect URI to match. The guest session is remembered in browser storage. **Clear guest session** in the sidebar clears that session and its local chat history.

## Enable real AI responses

The app and local chat history work without AI credentials, but real AI responses require a Google Gemini API key. Add it to the server-side `.env.local` file:

```env
GEMINI_API_KEY=your-google-gemini-api-key
GEMINI_MODEL=gemini-2.5-flash
GEMINI_IMAGE_MODEL=gemini-nano-banana-3
```

Keep the key server-side. It is read only by Next.js API routes and is never exposed to client code. Restart the dev server after changing environment variables. Without a real key, AI requests return a clear configuration error; the application does not fabricate replies.

Image/PDF analysis and image generation also require the Gemini key and project access to the selected models; provider usage is subject to Google AI quota and pricing. Image generation uses the configured `GEMINI_IMAGE_MODEL` (default `gemini-nano-banana-3`) through Google's Gemini Interactions API. Image outputs are stored in authenticated conversation message attachments in the existing SQLite database; guest-generated images remain temporary in the current session. The available aspect-ratio and resolution controls depend on the selected model.

Temporary image-generation rate limits are retried at most twice using exponential backoff and the provider's `Retry-After` value when available. Daily quota exhaustion, billing failures, and configuration errors are not retried. The Google project is the project associated with `GEMINI_API_KEY`; OMNIA does not select a separate project ID.

The workspace dashboard links to existing Gemini chat modes for writing, coding, and research, plus the configured image-generation mode. Use `Ctrl+K` (or `⌘K`) to open the workspace command palette. Dashboard model labels show server configuration; provider quota or billing can still prevent an image request.

## Data and deployment

Guest chats are temporary in-memory data and are not persisted in local storage, session storage, or IndexedDB. Google account chats, settings, memories, projects, documents, uploaded library files, and saved research reports are private to the signed-in account and stored in SQLite. Gemini calls are validated, size-bounded, rate-limited per client address, and executed by server routes. Use HTTPS in production and configure `GEMINI_API_KEY` in the hosting provider's server environment.

### Privacy, account data, and administration

Authenticated account data is stored in the server-side `.data/omnia.sqlite` database and retained until the account owner deletes it. Signed-in users can download a JSON export and permanently delete their account data from Settings. Guest conversations and guest research reports remain temporary. Account deletion cascades through saved chats, messages, settings, memories, workspace projects, documents, research runs, Data Analyst reports, presentations, automation workflows and runs, library files, and website projects. After deletion, a SHA-256 hash of the account identifier is retained for up to 31 days to prevent an unexpired stateless login session from recreating the deleted account; a fresh Google sign-in explicitly clears the marker and starts a new account.

An operator may configure `ADMIN_EMAILS` with the exact Google sign-in email(s) authorized to use `/admin`. The older `OMNIA_ADMIN_EMAILS` name remains supported when `ADMIN_EMAILS` is not set. Authorized administrators can view account conversations, stored image attachments, File Library uploads, and website projects for support, security, and service operation. Documents, saved Deep Research reports, Data Analyst result summaries, presentations, and workflow execution records are excluded from admin user-content views. Views and exports of admin-accessible private account content are recorded in an admin audit log. Unexpected API errors are recorded separately without request bodies or environment values. Admin audit and error records are retained for 180 days by default; `OMNIA_ADMIN_LOG_RETENTION_DAYS` can set a retention period from 1 to 3,650 days. Admin access does not expose authentication tokens, API keys, or server environment variables.

For example, set `ADMIN_EMAILS=admin@example.com` in the server-only `.env.local` (or hosting environment), then restart the app. Do not put an administrator email list in client-side `NEXT_PUBLIC_*` variables.

Deep Research requires a server-only `TAVILY_API_KEY` for live web search and the existing server-only `GEMINI_API_KEY` for cited synthesis. Without both, the app reports the feature as not configured and does not fabricate search results. Signed-in research runs are stored with the account, included in account export, and deleted when the account is deleted; guest runs are temporary.

Documents are private SQLite-backed Markdown notes with folders, search, preview, and explicit save controls. The Data Analyst accepts CSV files from the signed-in user's File Library, analyzes up to 5 MB/50,000 rows/100 columns/1,000,000 cells, and stores private reports for later review. It reports summary statistics, category distributions, and a table preview; it does not claim statistical or causal conclusions beyond these calculations. Presentation Studio saves private slide decks and exports standalone HTML (printable to PDF in a browser) or Markdown; it does not generate PowerPoint files. Automation Studio stores manual Gemini workflows and their execution history. Successful runs save generated output as a private Document; scheduled triggers and external service actions are not currently supported.

This describes application behavior; it is not a claim of legal compliance. The operator must publish their lawful basis, contact details, processor/subprocessor disclosures, jurisdiction-specific rights and retention policy, and configure hosting/database backups and deletion accordingly.

## Enable Google Sign-In

OMNIA uses Auth.js (next-auth) with Google's official OAuth 2.0 provider.

1. Create or select a project in Google Cloud Console.
2. Configure the OAuth consent screen and add the required test users while the app is in testing mode.
3. Create an OAuth 2.0 Client ID for a Web application.
4. Add this exact local origin:
   - `http://localhost:3001`
5. Add this exact local redirect URI:
   - `http://localhost:3001/api/auth/callback/google`
6. Copy the Client ID and Client Secret into the project-root `.env.local`:

```env
AUTH_SECRET=generate-a-long-random-secret
AUTH_GOOGLE_ID=your-google-client-id.apps.googleusercontent.com
AUTH_GOOGLE_SECRET=your-google-client-secret
AUTH_URL=http://localhost:3001
```

Generate `AUTH_SECRET` with `npx auth secret` or another cryptographically secure random secret generator. Never place `AUTH_GOOGLE_SECRET` or `AUTH_SECRET` in frontend code. Restart Next.js after changing OAuth variables.

Sign-in is available at `/login`. Authenticated conversations, messages, attachments, settings, and memories are stored separately by verified Google account ID in `.data/omnia.sqlite` on the server. The SQLite file is created automatically. Guest conversations are never written to browser storage or the database. Google account profile data is read from the server session. For production hosting, use HTTPS and set `AUTH_URL` to the public origin, replacing both the origin and redirect URI in Google Cloud Console.

## Customize the interface

The shared visual system is in `src/app/globals.css`. Edit the CSS custom properties near the top to adjust dark-mode colors, font stack, spacing, radii, and panel shadows; the corresponding light-mode values are grouped under `html[data-theme="light"]`. The Settings page switches between the persisted dark and light themes.

The shared workspace shell and sidebar are in `src/app/(workspace)/layout.tsx` and `src/components/workspace-nav.tsx`. Add or reorder destinations in the `navigationGroups` array in `workspace-nav.tsx`; each item points to an existing route or chat mode. Reusable surface, button, and navigation styles are the `.ui-card`, `.ui-button`, and `.ui-nav-link` classes in the global stylesheet. Shared route spacing and entry animation are controlled by the workspace layout and `.workspace-content`.

## Checks

```bash
npm run typecheck
npm run lint
npm run build
```
