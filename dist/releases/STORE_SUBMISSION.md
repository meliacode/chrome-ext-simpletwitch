# SimpleTwitch 0.3.2 — Chrome Web Store submission

## Package

- Upload: `simpletwitch-v0.3.2.zip`
- Version: `0.3.2`
- Manifest: Manifest V3
- Language: English

## Store listing

**Name**

SimpleTwitch — Following Manager

**Summary**

Organize followed Twitch channels into categories and filter them from the page or Twitch sidebar.

**Detailed description**

SimpleTwitch keeps your Twitch following list easy to navigate. Create categories such as Coding, Music, Esports, or Friends; assign a category directly from each followed-channel card; and filter both the Following Channels page and Twitch's left sidebar.

Categories and assignments stay in Chrome's local extension storage. SimpleTwitch requires no account, sends no data to the developer or third parties, includes no analytics or advertising, and makes no external network requests.

Key features:

- Create, rename, and delete custom categories.
- Assign categories from Twitch followed-channel cards.
- Filter the Following Channels page and left sidebar together.
- Show all channels or only unassigned channels.
- Keep filters working as Twitch loads more channels.
- Disable categorization without deleting saved settings.

## What's new

Version 0.3.2 synchronizes the release metadata, refreshes the Chrome Web Store visuals, and packages the current filtering and progressive-loading improvements for publication.

## Privacy tab

**Single purpose**

Organize and filter the Twitch channels the user follows with locally stored custom categories.

**Storage permission justification**

Stores the enabled setting, user-created category names, and mappings between Twitch channel logins and category IDs locally in the browser so the extension can preserve the user's organization between visits.

**Host access justification**

Runs the content script only on `https://www.twitch.tv/*` to display category selectors and synchronized filters on Twitch's Following Channels page and followed-channels sidebar.

**Remote code**

No. All executable code is included in the extension package.

**Data disclosure**

The extension handles user-created category names and Twitch channel login assignments locally on the user's device. It does not collect or transmit this information to the developer or third parties, and it does not use analytics, advertising, or external services.

**Privacy policy URL**

Use the public URL for `PRIVACY_POLICIES.md` in the repository root.

## Test instructions

1. Install the submitted package and open the extension's Options page.
2. Confirm categorization is enabled and create two categories.
3. Sign in to Twitch with an account that follows at least two channels.
4. Open `https://www.twitch.tv/directory/following/channels`.
5. Assign categories from the selectors on channel cards.
6. Use the SimpleTwitch page filter and confirm the left sidebar uses the same filter.
7. Choose Unassigned and All channels, then scroll to confirm newly loaded cards receive selectors.

No dedicated extension account or test credentials are required. A Twitch account with followed channels is required to exercise the feature.

## Listing assets

- `../assets/screenshot-01-options.png` — category management and sidebar settings (1280×800)
- `../assets/screenshot-02-twitch-all-channels.png` — assignments and all-channel view (1280×800)
- `../assets/screenshot-03-twitch-gaming-filter.png` — synchronized Gaming filter on the page and in the sidebar (1280×800)
- `../assets/promo-small-440x280.png` — required small promotional image (440×280)
