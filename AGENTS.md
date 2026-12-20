# SimpleTwitch agent instructions

## Project

- SimpleTwitch is a plain-JavaScript Chrome extension using Manifest V3.
- It organizes followed Twitch channels into user-defined categories and filters the Following Channels page and sidebar.
- The extension is local-only: it has no backend, analytics, telemetry, or external API integration.
- Files under `src/` are loaded directly by Chrome; there is no compilation step.

## Repository layout

- `src/manifest.json`: MV3 permissions, service worker, options page, and Twitch content-script registration.
- `src/background.js`: storage defaults, legacy migration, queued writes, and install/update behavior.
- `src/assignmentStorage.js`: shared assignment chunk format and storage readers.
- `src/options.html`, `src/options.js`, `src/options.css`, `src/styles.css`: category and setting management.
- `src/content.js`, `src/content.css`: injected controls and filtering on Twitch.
- `src/followingPagination.js`: background loading of Twitch channel batches while the visible results stay in place.
- `src/_locales/`: extension-facing localized strings.
- `src/i18n.js`: shared `chrome.i18n` lookup and options-page localization helpers.
- `README.md`, `CHANGELOG.md`, and `PUBLISHING.md`: behavior, release history, and packaging procedure.

## Development workflow

- Install locked dependencies with `npm ci`.
- Run storage tests with `node --test` and static checks with `npm run lint`.
- Apply configured ESLint and Prettier fixes with `npm run lint:fix` when appropriate.
- Use `node --check src/<file>.js` for a focused JavaScript syntax check.
- Load `src/` as an unpacked extension from `chrome://extensions/`; reload the extension and refresh Twitch after changes.
- Build a store archive with `npm run package` only when packaging or release verification is relevant.

## Chrome extension guardrails

- Keep the extension on Manifest V3.
- Ask before adding or broadening `permissions`, `host_permissions`, or content-script match patterns.
- Preserve the Content Security Policy; do not add remote executable code, `eval`, or equivalent mechanisms.
- Do not add network calls, analytics, telemetry, or collection of browsing data unless explicitly requested.
- Treat the background service worker as ephemeral; persist required state in Chrome storage rather than globals.
- Keep injected DOM and CSS names narrowly scoped to avoid collisions with the host page.
- Keep user-facing strings in `src/_locales/en/messages.json`; use message keys rather than translated labels as stored values or internal IDs.
- Do not edit generated archives under `dist/` unless the task is specifically about a release artifact.

## Application rules

- Use `chrome.storage.local` for current settings and keep the existing storage keys backward compatible.
- Preserve migration of the legacy sync keys in `background.js`; never overwrite an existing local value during migration.
- Categories and sidebar preferences are stored separately from the `stw_assignments_chunk_` keys. Keep the legacy `assignments` map readable until its migration succeeds.
- When adding a setting, define its default, expose it in the options UI when appropriate, and react to changes without resetting existing users.
- Normalize Twitch channel logins to lowercase before using them as assignment keys.
- Treat Twitch as a single-page application. Inject controls idempotently and clean up state when routes or settings change.
- Keep the page and sidebar filters synchronized and preserve the active filter where possible.
- Use `data-stw-*` hooks to locate extension elements and reserve presentation classes for CSS. Scope Twitch selectors carefully and skip missing elements.
- Preserve Twitch progressive loading when filtering hides cards.

## Validation and release hygiene

- Run `npm run lint` after code or documentation changes covered by the formatter.
- Manually test affected behavior on Twitch, including SPA navigation, dynamically loaded cards, sidebar filtering, and persistence when relevant.
- For releases, keep `package.json` and `src/manifest.json` on the same semantic version and update `CHANGELOG.md`.
- The package must contain the contents of `src/`, not a parent `src` directory.
- Keep changes focused and avoid unrelated refactors.
