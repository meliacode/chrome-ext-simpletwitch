# Copilot instructions for SimpleTwitch

## Purpose

SimpleTwitch is a Manifest V3 Chrome extension that helps users organize followed Twitch channels on the **Following Channels** page.

## Architecture

- `src/manifest.json` registers the MV3 service worker, options page, icons, and content assets for `https://www.twitch.tv/*`.
- `src/background.js` initializes missing sync-storage defaults, opens options on first install, and opens options after a version update.
- `src/options.html`, `src/options.js`, and `src/styles.css` provide the category-management UI.
- `src/content.js` injects category selectors into followed-channel cards and filter chips above the Following Channels list.
- `src/content.css` styles the injected Twitch-page controls and hides cards excluded by the active category filter.

## Shared storage contract

- `doCategorizeFollowingChannels` (`boolean`): whether Twitch-page categorization UI is active.
- `categories` (`Array<{ id: string, name: string }>`): user-defined categories.
- `channelCategoryAssigned` (`Record<string, string>`): normalized Twitch channel login to category ID.

When adding a setting, define its default in `background.js`, expose it in the options page when appropriate, and handle changes in the content script without overwriting existing users' values.

## Conventions

- Use `chrome.storage.sync`; read the values needed for a change before writing and keep the storage keys above backward compatible.
- Treat Twitch as a single-page application. Make injected controls idempotent and clean them up when the route changes or categorization is disabled.
- Normalize channel logins to lowercase before using them as assignment keys.
- Keep DOM selectors narrowly scoped to the Following Channels page. Twitch markup can change, so safely no-op when an expected element is absent.
- Preserve the active filter where possible when refreshing injected controls.

## Validation and packaging

- Load `src/` through `chrome://extensions/` with Developer mode enabled, then refresh Twitch after content-script changes.
- Run `npm run lint` before releasing. `node --check src/<file>.js` is useful for a focused syntax check.
- Run `npm run package` to build `simpletwitch-v<manifest-version>.zip`; the archive must contain the files inside `src/`, not a parent `src` directory.
- Keep `package.json` and `src/manifest.json` on the same semantic version, and record each release in `CHANGELOG.md`.
