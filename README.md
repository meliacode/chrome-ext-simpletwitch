# SimpleTwitch — Following Channels Manager

SimpleTwitch is a Chrome extension for organizing the channels you follow on Twitch. Create your own categories, assign them to followed channels, and use category filters on Twitch's **Following Channels** page to find the streams you want to watch.

## Features

- Create, rename, and delete custom channel categories.
- Assign a category to each followed Twitch channel from its channel card.
- Filter the Following Channels page by category, show all channels, or show unassigned channels.
- Filter the Followed Channels list in Twitch's left sidebar from any Twitch page.
- Process additional channel cards as Twitch lazy-loads or recycles them during scrolling.
- Keep Twitch's lazy-load trigger reachable even when a category filter hides most loaded cards.
- Hide per-card category selectors until at least one category has been created.
- Keep categories and assignments locally in the browser; no account or external service is required.
- Turn categorization off without deleting saved categories or assignments.
- Use an English-only interface that works regardless of Twitch's selected language or theme.

## Installation

Install SimpleTwitch from the Chrome Web Store, then open the extension's **Options** page from Chrome's extensions menu to create your categories.

For a local build, follow the development instructions below.

## Usage

1. Open SimpleTwitch's **Options** page and make sure **Enable following channels categorization** is selected.
2. Add categories such as `Coding`, `Music`, or `Friends`.
3. Visit [Twitch Following Channels](https://www.twitch.tv/directory/following/channels).
4. Select a category on a channel card to assign it.
5. Use the filter above the channel list or in Twitch's left sidebar to show a category, all channels, or unassigned channels.

Category selectors appear at the top-right of followed-channel cards so they do not overlap Twitch's native actions. The channel summary reports only the cards currently loaded by Twitch and updates as additional cards enter the page.

## How it works

- `categories` stores user-created `{ id, name }` records in `chrome.storage.local`.
- `assignments` maps Twitch's language-independent channel login to a category ID.
- The page and sidebar use one in-memory active filter so navigation within Twitch keeps both views consistent.
- A mutation observer processes cards added or recycled by Twitch's single-page application. Extension-owned DOM updates are ignored to prevent render loops.
- While a category filter is active, the original grid height is preserved so Twitch can continue reaching its progressive-loading sentinel.

## Local development

1. Clone the repository and enter it:

    ```bash
    git clone <repository-url>
    cd chrome-ext-simpletwitch
    ```

2. In Chrome, open `chrome://extensions/`, enable **Developer mode**, choose **Load unpacked**, and select the `src/` folder.
3. Make changes, then reload the extension from `chrome://extensions/` and refresh the Twitch page being tested.
4. Run the checks and create a store-ready archive when needed:

    ```bash
    npm install
    npm run lint
    npm run package
    ```

The package command creates `dist/releases/simpletwitch-v<version>.zip`. The archive contains the contents of `src/`, which is the layout required by the Chrome Web Store.

## Project structure

```text
src/
├── manifest.json  # Manifest V3 configuration and Twitch content-script match
├── background.js  # Initializes storage defaults and opens options after install/update
├── content.js     # Injects category controls and applies Following Channels filters
├── content.css    # Styles injected Twitch controls
├── _locales/      # English extension interface strings
├── options.html   # Options-page markup
├── options.js     # Category and setting management
└── styles.css     # Options-page styles
```

## Privacy

SimpleTwitch does not collect or transmit personal data. Category preferences and channel assignments stay in the browser's local extension storage. See [PRIVACY_POLICIES.md](PRIVACY_POLICIES.md) for details.

## License

This project is licensed under the MIT License.
