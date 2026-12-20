/**
 * Default settings and storage migration.
 */

const DEFAULT_SETTINGS = {
    enabled: true,
    categories: [],
    assignments: {},
};

// Initializes local settings and migrates values saved by the legacy sync-storage implementation.
async function initializeStorage() {
    const localSettings = await chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS));
    const legacySyncSettings = await chrome.storage.sync.get([
        'doCategorizeFollowingChannels',
        'categories',
        'channelCategoryAssigned',
    ]);
    const missingLocalSettings = {};

    // Retain the legacy setting for storage compatibility. Twitch integration is now always active.
    if (typeof localSettings.enabled === 'undefined') {
        missingLocalSettings.enabled = legacySyncSettings.doCategorizeFollowingChannels ?? DEFAULT_SETTINGS.enabled;
    }
    if (typeof localSettings.categories === 'undefined') {
        missingLocalSettings.categories = legacySyncSettings.categories ?? DEFAULT_SETTINGS.categories;
    }
    if (typeof localSettings.assignments === 'undefined') {
        missingLocalSettings.assignments = legacySyncSettings.channelCategoryAssigned ?? DEFAULT_SETTINGS.assignments;
    }

    if (Object.keys(missingLocalSettings).length > 0) {
        await chrome.storage.local.set(missingLocalSettings);
    }
}

/**
 * Extension lifecycle handlers.
 */

// Ensures storage exists after install/update and opens setup only for a first installation.
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
    await initializeStorage();

    if (reason === 'install') {
        await chrome.runtime.openOptionsPage();
    }
});

// Repairs missing defaults when the browser starts without overwriting existing user data.
chrome.runtime.onStartup.addListener(initializeStorage);

/**
 * Content-script message handlers.
 */

// Gives content-script controls a CSP-safe way to open the extension options page.
chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === 'open-options') {
        chrome.runtime.openOptionsPage();
    }
});
