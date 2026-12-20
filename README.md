# SimpleTwitch — Following Channels Manager

SimpleTwitch helps you organize the channels you follow on Twitch. Create categories, assign channels, and filter your Following Channels page and sidebar.

## Features

- Create, rename, and delete followed-channel categories.
- Assign categories directly from channel cards.
- Filter the Following Channels page and sidebar by category or show all or unassigned channels.
- Load more matching channels automatically while keeping the page in place.
- Hide Live Channels, Recommended Categories, and Viewers Also Watch independently.

## Installation

Install [SimpleTwitch from the Chrome Web Store](https://chromewebstore.google.com/detail/hbpddapnkiapbgiemjefojdglgninebh) and open **Options** from the browser’s Extensions menu. A Twitch account is needed to use followed-channel or subscription categories.

## Usage

1. Open **Options** and create categories such as `Coding`, `Music`, or `Friends`.
2. Visit [Twitch Following Channels](https://www.twitch.tv/directory/following/channels).
3. Select a category at the top right of a channel card to assign it. Choose **Unassigned** to clear the assignment.
4. Use the filter above the channel list or in the sidebar. The two controls share the active filter.
5. Use **Options → Twitch sidebar** to choose which sidebar sections to hide.

The toolbar shows the number of matching channels after Twitch finishes loading more results. Deleting a category also clears its channel assignments.

## How it works

- `chrome.storage.local` holds sidebar preferences, categories, and channel assignments. Assignment chunks use the `stw_assignments_chunk_` prefix and group logins by category. Earlier assignment maps migrate automatically.
- A mutation observer handles new and recycled channel cards as Twitch updates the page. The pagination script advances Twitch’s native loading while keeping visible results in place.
- The service worker serializes assignment and category writes. Chrome i18n supplies the English interface text in `src/_locales/en/messages.json`.

## Local development

1. Clone the repository and install the locked dependencies.

    ```bash
    git clone https://github.com/meliacode/chrome-ext-simpletwitch.git
    cd chrome-ext-simpletwitch
    npm ci
    ```

2. In `chrome://extensions/`, enable **Developer mode**, choose **Load unpacked**, and select `src/`.
3. Reload the extension and refresh the Twitch page after changing extension scripts or styles.
4. Run the tests and static checks.

    ```bash
    node --test
    npm run lint
    ```

See [CONTRIBUTING.md](CONTRIBUTING.md) for manual verification and [PUBLISHING.md](PUBLISHING.md) for packaging and release instructions.

## Project structure

```text
src/
├── manifest.json            # Manifest V3 configuration and content-script match
├── background.js            # Defaults, legacy migration, queued writes, and install/update behavior
├── assignmentStorage.js     # Assignment chunk format and storage helpers
├── i18n.js                  # Shared localization helpers
├── content.js               # Following Channels and sidebar controls
├── content.css              # Twitch interface styles
├── followingPagination.js   # Background loading of followed channels
├── _locales/                # English interface messages
├── options.html             # Options-page markup
├── options.js               # Preferences and category management
├── options.css              # Options-page components
└── styles.css               # Shared options-page styles
```

## Privacy

SimpleTwitch processes Twitch pages on the device. Current settings and assignments stay in local browser storage. See [PRIVACY_POLICIES.md](PRIVACY_POLICIES.md) for details.

## License

This project is licensed under the [MIT License](LICENSE).
