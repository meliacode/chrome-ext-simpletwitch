# SimpleTwitch Privacy Policy

Effective date: 2026-07-22

## Overview

SimpleTwitch organizes followed Twitch channels into user-created categories and filters the Following Channels page and sidebar.

## Data stored by the extension

SimpleTwitch stores the following in `chrome.storage.local`:

- Preferences for which sidebar sections to show.
- Category names and their identifiers.
- Channel-to-category assignments keyed by Twitch channel login.

Current preferences and assignments stay in the browser profile. During upgrades from older versions, SimpleTwitch can read previously saved settings from the legacy extension sync store and copy them into local storage.

## How the extension uses data

The content script reads the Twitch page currently open to identify followed-channel cards and sidebar sections and apply the user’s settings. This processing takes place on the device. SimpleTwitch has no developer-operated data collection, analytics, advertising integration, or external data server.

## Permissions

- **Storage** saves the settings described above.
- **Access to Twitch pages** runs the extension’s controls on `https://www.twitch.tv/*` to apply the user’s filters.

## Managing saved data

Use **Options** to change sidebar preferences or delete categories and their assignments. Choose **Unassigned** on a channel card to remove an individual assignment. Chrome removes the extension’s local storage when the extension is uninstalled. [Chrome Storage API documentation](https://developer.chrome.com/docs/extensions/reference/api/storage)

## Changes to this policy

Updates to this policy are published on this page with an updated effective date.

## Contact

For privacy questions, use the [SimpleTwitch GitHub issues page](https://github.com/meliacode/chrome-ext-simpletwitch/issues).
