# OMNIA AI Figma PDF screen inventory

## Inspection record

- Source inspected: `C:\Users\Yoow\Downloads\Untitled.pdf` (the attached PDF; 36,274,752 bytes). The referenced workspace path `design/OMNIA-FIGMA-DESIGN.pdf` was not present.
- PDF metadata identifies Figma as the creator and producer.
- PDF pages: **72**. Text extraction and visual rendering completed for **72/72** pages; **0 unreadable pages**.
- Device counts, classified by the PDF frame dimensions: **18 iPhone** (393 × 852), **18 Android** (412 × 892), **18 Tablet** (864 × 700), **18 Desktop Web** (1184 × 768).
- PDF page order interleaves the device sizes. The screen numbers below are grouped by device as specified in the request; each row also gives its physical PDF page.
- The PDF uses dark navy/near-black surfaces, translucent rounded panels, white sans-serif text, small tracked uppercase labels, warm amber/orange primary actions, and electric-blue/orange orb lighting. Mobile frames use a bottom four-item navigation; tablet and desktop frames use a left workspace rail, with broader multi-column work areas on desktop. The PDF does not expose a verified font-family name.
- The PDF depicts simulated phone status strips (time, network, Wi-Fi, battery) and a home-indicator line. These are design-source content, not application features; the implementation must omit simulated OS status UI.

## Existing route coverage

“Partial” means an existing route can host the feature, but the specific designed screen or behavior is absent. “Missing” means there is no matching route/view today. Routes are mapped to the closest existing destination without claiming unimplemented functionality.

### iPhone — screens 01–18

| Screen | PDF page | Design view | Existing route / coverage |
|---:|---:|---|---|
| 01 | 1 | Welcome | `/landing` — Rebuilt as a responsive welcome screen with Google OAuth and guest entry. |
| 02 | 2 | Create account | `/register` — Google-based account creation screen; email/password registration is not configured. |
| 03 | 3 | Sign in | `/login` — Rebuilt Google OAuth and guest sign-in screen; email/Apple providers are not configured. |
| 04 | 4 | Verify email | Missing — no verification route or email-code flow. |
| 05 | 5 | Personalization | Missing — no onboarding preference step. |
| 06 | 6 | Home dashboard | `/app` — Rebuilt responsive mobile home and prompt entry. |
| 07 | 10 | New conversation | `/app/chat` — Existing. |
| 08 | 11 | Chat response | `/app/chat` — Existing; Gemini responses and message actions are supported. |
| 09 | 12 | Model picker | `/app/chat` — Partial; AI modes exist, but this is not the depicted model-selection screen. |
| 10 | 13 | Add attachment | `/app/chat` — Existing file/image attachment flow; no dedicated camera screen. |
| 11 | 14 | Voice standby | `/app/chat` — Existing Voice Mode. |
| 12 | 15 | Voice listening | `/app/chat` — Existing Voice Mode. |
| 13 | 22 | Voice transcript | `/app/chat` — Partial; voice messages are supported, but no dedicated transcript view. |
| 14 | 23 | Chat history | `/app/chat?focus=history` — Existing searchable conversation history. |
| 15 | 24 | Saved answers | `/app/chat?focus=favorites` — Partial; favorites exist, but saved answers are not a separate collection. |
| 16 | 25 | Search workspace | `/app/chat?focus=history` — Partial; chat search exists, but not cross-workspace search. |
| 17 | 26 | Notifications | Missing — no notification inbox or notification service. |
| 18 | 27 | Profile | `/settings` — Partial; account preferences exist, but the depicted profile hub is absent. |

### Android — screens 19–36

| Screen | PDF page | Design view | Existing route / coverage |
|---:|---:|---|---|
| 19 | 40 | Home dashboard | `/app` — Rebuilt responsive mobile home and prompt entry. |
| 20 | 41 | Quick capture | Missing — no quick-capture route or inbox flow. |
| 21 | 42 | Tasks | Missing — no task-list route or task store. |
| 22 | 43 | Task detail | Missing — no task-detail route or task store. |
| 23 | 44 | New reminder | Missing — no reminder scheduling/notification flow. |
| 24 | 45 | Focus timer | Missing — no focus-timer screen. |
| 25 | 52 | Daily briefing | `/app` — Partial; no dedicated daily briefing view. |
| 26 | 53 | Calendar agenda | Missing — no calendar route or connected calendar feature. |
| 27 | 54 | Meeting notes | `/app/documents` — Partial; generic documents exist, but no meeting-notes flow. |
| 28 | 55 | Summarize a link | `/app/chat` — Partial; no dedicated URL-summary screen. |
| 29 | 56 | Translate text | `/app/chat?mode=writer` — Partial; no dedicated translation form. |
| 30 | 57 | Translation result | `/app/chat?mode=writer` — Partial; no dedicated translation-result view. |
| 31 | 64 | Image prompt | `/app/chat?studio=image` — Partial; image generation exists within chat, not as this standalone screen. |
| 32 | 65 | Image results | `/app/chat?studio=image` — Partial; generated images appear in chat, not this results view. |
| 33 | 66 | Image details | `/app/chat?studio=image` — Partial; no matching standalone detail screen. |
| 34 | 67 | Download image | `/app/chat?studio=image` — Partial; no matching format/destination export screen. |
| 35 | 68 | Offline workspace | Missing — no offline workspace or offline persistence flow. |
| 36 | 69 | Android preferences | `/settings` — Partial; appearance and voice preferences exist, but not Android device preferences. |

### Tablet — screens 37–54

| Screen | PDF page | Design view | Existing route / coverage |
|---:|---:|---|---|
| 37 | 7 | Project library | `/app/projects` — Existing owner-scoped project CRUD; opening a card now enters the project workspace. |
| 38 | 8 | Project detail | `/app/projects/[projectId]` — Project description, instructions, dates, and project-scoped chat entry. |
| 39 | 9 | Project files | `/app/projects/[projectId]/files` — Uploads to the existing Library and owner-scoped links files to projects. |
| 40 | 16 | File preview | `/app/library` — Existing preview destination. |
| 41 | 17 | Research workspace | `/app/research` — Existing feature; tablet-specific workspace is partial. |
| 42 | 18 | New research session | `/app/research` — Existing research form. |
| 43 | 28 | Evidence source review | `/app/research` — Partial; no matching source-review workspace. |
| 44 | 29 | Research report | `/app/research` — Partial; saved research exists, but no matching report layout. |
| 45 | 30 | Compare sources | `/app/research` — Partial; no dedicated source-comparison view. |
| 46 | 34 | Citation library | `/app/research` — Partial; no citation-library view. |
| 47 | 35 | Writing studio | `/app/documents` or `/app/chat?mode=writer` — Partial; neither has this writing-workspace layout. |
| 48 | 36 | Outline editor | `/app/documents` — Partial; no structured outline editor. |
| 49 | 46 | Document editor | `/app/documents` — Existing document editor; layout differs. |
| 50 | 47 | Rewrite selection | `/app/chat?mode=writer` — Partial; no selection-rewrite screen. |
| 51 | 48 | Document versions | `/app/documents` — Partial; document version history is absent. |
| 52 | 58 | Review comments | `/app/documents` — Partial; comments/collaboration are absent. |
| 53 | 59 | Project sharing | `/app/projects` — Partial; collaborator invites and link sharing are absent. |
| 54 | 60 | Export document | `/app/documents` — Partial; the depicted PDF export screen is absent. |

### Desktop Web — screens 55–72

| Screen | PDF page | Design view | Existing route / coverage |
|---:|---:|---|---|
| 55 | 19 | Workspace overview | `/app` — Rebuilt responsive workspace overview with real account, Gemini configuration, and conversation data. |
| 56 | 20 | Developer studio | `/app/chat?mode=developer` — Partial; developer chat exists, not a code workspace. |
| 57 | 21 | Code assistant | `/app/chat?mode=developer` — Partial; no repository-backed code-assistant workspace. |
| 58 | 31 | Review changes | `/app/chat?mode=developer` — Partial; no code diff/review UI. |
| 59 | 32 | Test results | `/app/chat?mode=developer` — Partial; no test runner/results view. |
| 60 | 33 | Debug session | `/app/chat?mode=developer` — Partial; no debugging workspace. |
| 61 | 37 | Knowledge sources | `/app/library` — Partial; file library exists, but knowledge-source connections/indexing do not. |
| 62 | 38 | Connect a source | `/app/library` — Partial; no external source-connection flow. |
| 63 | 39 | Index status | `/app/library` — Partial; no source-indexing status view. |
| 64 | 49 | Prompt library | `/app/automation` — Partial; automation workflows exist, but no reusable prompt library. |
| 65 | 50 | Prompt editor | `/app/automation` — Partial; no prompt-template editor. |
| 66 | 51 | Weekly recap workflow | `/app/automation` — Partial; manual Gemini workflows exist; scheduled triggers and external delivery are not supported. |
| 67 | 61 | Run history | `/app/automation` — Existing workflow run history. |
| 68 | 62 | Team members | Missing — no workspace-team route; `/admin/users` is a separate admin-only surface. |
| 69 | 63 | Roles and permissions | Missing — no workspace-role management route. |
| 70 | 70 | Usage and limits | `/settings` — Partial; no matching usage/limits view. |
| 71 | 71 | Plan and billing | `/settings` — Missing; no subscription billing integration. |
| 72 | 72 | Privacy and data | `/settings` — Existing privacy, account export, and account deletion controls; layout differs. |

## Implementation implications

- Preserve current route handlers and data stores while adding missing views; do not treat the PDF's illustrative names or sample content as real user data.
- Build phone navigation separately from tablet/desktop navigation. The PDF's status strips and home-indicator line are not application chrome and must not be recreated.
- Existing app source was searched for fake clock, battery, Wi-Fi, cellular, carrier, and status-bar UI. No matching status-bar implementation was found; the `WorkspaceNav` icons and mobile menu are genuine application navigation and should remain.
- The PDF includes designs for features not present in the current app (onboarding, tasks/reminders/calendar, offline workspace, team collaboration, scheduled automation, usage/billing, and developer tooling). Those remain implementation gaps; external services must be explicitly configured before claiming their live behavior.
