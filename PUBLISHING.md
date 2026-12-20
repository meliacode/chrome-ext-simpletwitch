# Publishing SimpleTwitch to the Chrome Web Store

## Prepare a release

1. Update `src/manifest.json` and `package.json` to the same new version. Update the root version metadata in `package-lock.json` when applicable.
2. Move the relevant **Unreleased** notes in [CHANGELOG.md](CHANGELOG.md) into a dated release entry. Update the README and privacy policy if the release changes behavior or data handling.
3. Run the automated checks and follow the manual checks in [CONTRIBUTING.md](CONTRIBUTING.md).

    ```bash
    npm ci
    node --test
    npm run lint
    ```

## Build and verify the package

```bash
npm run package
version=$(node -p "require('./src/manifest.json').version")
unzip -l "dist/releases/simpletwitch-v${version}.zip"
```

Check that `manifest.json` is at the archive root and that the scripts, styles, localization files, and icons referenced by the manifest are present.

## Publish the release

1. Commit and push the release changes, then create and push the version tag.

    ```bash
    version=$(node -p "require('./src/manifest.json').version")
    git tag -a "v${version}" -m "SimpleTwitch v${version}"
    git push origin "v${version}"
    ```

2. Select **SimpleTwitch** in the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole/). Open **Package → Upload new package** and upload the ZIP.
3. Review the **Store listing** and **Privacy** tabs. Update screenshots, release notes, and disclosures as needed. Listing artwork is kept in [`dist/assets/`](dist/assets/).
4. Submit the update for review. [Chrome Web Store update guide](https://developer.chrome.com/docs/webstore/update/)

## Release checklist

- [ ] Versions match and the changelog has a dated entry.
- [ ] `node --test`, `npm run lint`, and the manual checks pass.
- [ ] The ZIP contains the extension files at its root.
- [ ] The listing and privacy disclosures match the release.
- [ ] Screenshots meet the Store requirements. The small promotional tile is 440×280 if supplied. [Listing asset requirements](https://developer.chrome.com/docs/webstore/cws-dashboard-listing#graphic-assets)
- [ ] The release commit and tag are pushed, and the update is submitted for review.
