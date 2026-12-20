# Contributing to SimpleTwitch

## Getting started

1. Fork the repository and create a branch for your change.
2. Install the locked dependencies with `npm ci`.
3. Load `src/` as an unpacked extension in `chrome://extensions/` with **Developer mode** enabled. After changing content scripts or styles, reload the extension and refresh Twitch.

See the [local development instructions](README.md#local-development) for setup details.

## Validation

Run these commands from the repository root.

```bash
node --test
npm run lint
```

For changes that affect the extension in the browser, run the relevant manual checks.

- Check category assignment, clearing, and storage after reloading the extension.
- Check the Following Channels filter and sidebar together, including progressive loading and navigation between Twitch tabs.
- Check sidebar visibility preferences on the relevant Twitch pages.

CI uses Node.js 22, `npm ci`, `npm audit --audit-level=critical`, and `npm run lint`.

## Issues and pull requests

- For a bug, include reproduction steps, expected behavior, and the affected page.
- For a feature request, explain the workflow and expected behavior.
- Use the [pull request template](.github/pull_request_template.md) and describe the change and how it was tested.
- Add user-facing changes to the **Unreleased** section in [CHANGELOG.md](CHANGELOG.md). Follow [PUBLISHING.md](PUBLISHING.md) for release version changes.
