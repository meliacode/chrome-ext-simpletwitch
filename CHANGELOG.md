# Changelog

All notable changes to SimpleTwitch are documented here.

## Unreleased

## 0.4.0 — 2026-12-20

- Make Twitch integration active whenever the extension is enabled and add a Feedback link in Options.
- Add independent visibility preferences for Live Channels, Recommended Categories, and Viewers Also Watch.
- Load more matching channels while keeping the filtered results visible in place.
- Store assignments in compact, prefixed local chunks and migrate the previous single-map format.
- Refresh Options and the Chrome Web Store artwork.

## 0.3.2 — 2026-07-22

- Synchronized the extension and project release versions.
- Added refreshed Chrome Web Store screenshots and promotional artwork.

## 0.3.1 — 2026-07-22

- Kept Twitch's progressive followed-channel loading functional while a category filter is active.
- Processed newly loaded and recycled followed-channel cards as the user scrolls.
- Clarified that the page counter represents the channels currently loaded by Twitch.
- Hid category selectors when no categories exist and moved them to the top of channel cards.

## 0.3.0 — 2026-07-22

- Added a category filter to Twitch's Followed Channels list in the left sidebar on every Twitch page.
- Shared the active filter between the sidebar and the Following Channels page during SPA navigation.
- Changed all extension-facing copy and localization metadata to English only.
- Restricted the content script to secure `https://www.twitch.tv/*` pages.
- Updated privacy and publishing documentation for local-only storage and the new Twitch surface.

## 0.2.0 — 2026-07-22

- Rebuilt the options page with a minimal Twitch-inspired interface supporting category creation, rename, and deletion.
- Added per-channel category selectors and All/Unassigned/category filtering to the Following Channels page.
- Migrated legacy sync-storage values into `chrome.storage.local` without overwriting existing local settings.
- Added extension enable/disable handling, assignment counts, validation feedback, and theme-compatible styles.
- Added Chrome i18n-backed interface strings and release packaging documentation.

## 0.1.0 — 2026-07-22

- Renamed the extension from SimpleTube to SimpleTwitch.
- Added the Manifest V3 service worker, options page, and Twitch content-script configuration.
- Added category management for followed Twitch channels, including category filters for the Following Channels page.
- Added the `simpletwitch-v<version>.zip` packaging target.
