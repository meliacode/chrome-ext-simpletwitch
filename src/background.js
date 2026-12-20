globalThis.importScripts('assignmentStorage.js');

const assignmentStorage = globalThis.assignmentStorage;

// The enable value is retained for legacy compatibility. Twitch integration is always active.
const DEFAULT_SETTINGS = {
    enabled: true,
    categories: [],
    hideSidebarLiveChannels: false,
    hideSidebarRecommendedCategories: false,
    hideSidebarViewerRecommendations: false,
};

// The oldest releases kept these values in sync storage. Local values take precedence on upgrade.
const LEGACY_SYNC_KEYS = {
    enabled: 'doCategorizeFollowingChannels',
    categories: 'categories',
    assignments: 'channelCategoryAssigned',
};

/**
 * Default settings and storage migration.
 */

// Fills missing defaults and migrates the old assignment map in one local write.
async function initializeStorage() {
    const { legacyKey, versionKey, version, readLegacy, makeChunks } = assignmentStorage;
    const local = await chrome.storage.local.get([...Object.keys(DEFAULT_SETTINGS), versionKey, legacyKey]);
    const missingSettings = Object.keys(DEFAULT_SETTINGS).filter((key) => local[key] === undefined);
    const needsMigration = local[versionKey] === undefined;
    const hasLegacyMap = local[legacyKey] !== undefined;
    const needsSyncAssignments = needsMigration && !hasLegacyMap;
    const syncKeys = missingSettings.map((key) => LEGACY_SYNC_KEYS[key]).filter(Boolean);

    if (needsSyncAssignments) {
        syncKeys.push(LEGACY_SYNC_KEYS.assignments);
    }

    const legacy = syncKeys.length > 0 ? await chrome.storage.sync.get(syncKeys) : {};
    const updates = Object.fromEntries(
        missingSettings.map((key) => [key, legacy[LEGACY_SYNC_KEYS[key]] ?? DEFAULT_SETTINGS[key]])
    );

    if (needsMigration) {
        const source = hasLegacyMap ? local[legacyKey] : legacy[LEGACY_SYNC_KEYS.assignments];
        Object.assign(updates, makeChunks(readLegacy(source)), { [versionKey]: version });
        // Replace the old value in the same write to avoid consuming quota for both copies.
        if (hasLegacyMap) {
            updates[legacyKey] = {};
        }
    }

    if (Object.keys(updates).length > 0) {
        await chrome.storage.local.set(updates);
    }

    if (hasLegacyMap && (local[versionKey] === version || needsMigration)) {
        // A failed write leaves the legacy map intact. Cleanup of an empty key can wait for the next startup.
        await chrome.storage.local.remove(legacyKey).catch(() => {});
    }
}

// Prepares storage and opens Options on a fresh install or an extension update.
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
    try {
        await queueStorageTask(initializeStorage);
    } finally {
        if (reason === 'install' || reason === 'update') {
            await chrome.runtime.openOptionsPage();
        }
    }
});

// Repairs missing defaults at browser startup while keeping saved preferences.
chrome.runtime.onStartup.addListener(() => queueStorageTask(initializeStorage));

/**
 * Channel assignments and category edits.
 */

// Adds or clears one assignment by writing its chunk only.
async function setChannelCategory(channel, categoryId) {
    const login = channel.toLowerCase();
    const key = assignmentStorage.keyFor(login);
    const stored = await chrome.storage.local.get(['categories', key]);
    const categories = Array.isArray(stored.categories) ? stored.categories : [];
    if (categoryId && !categories.some(({ id }) => id === categoryId)) {
        throw new Error(chrome.i18n.getMessage('categoryUnavailable'));
    }
    const assignments = assignmentStorage.readChunk(stored[key]);
    if ((assignments[login] || '') === categoryId) {
        return;
    }
    if (categoryId) {
        assignments[login] = categoryId;
    } else {
        delete assignments[login];
    }
    await chrome.storage.local.set({ [key]: assignmentStorage.encodeChunk(assignments) });
}

// Updates the category list and clears affected assignments atomically on deletion.
async function updateCategory({ type, categoryId, name }) {
    const deleting = type === 'deleteCategory';
    const keys = deleting ? ['categories', ...assignmentStorage.chunkKeys] : ['categories'];
    const stored = await chrome.storage.local.get(keys);
    const categories = Array.isArray(stored.categories) ? stored.categories : [];
    const existing = categories.find(({ id }) => id === categoryId);

    if (deleting) {
        const updates = { categories: categories.filter(({ id }) => id !== categoryId) };
        for (const key of assignmentStorage.chunkKeys) {
            if (stored[key] && Object.hasOwn(stored[key], categoryId)) {
                const groups = { ...stored[key] };
                delete groups[categoryId];
                updates[key] = groups;
            }
        }
        await chrome.storage.local.set(updates);
        return;
    }

    if (type === 'renameCategory' && !existing) {
        throw new Error(chrome.i18n.getMessage('categoryUnavailable'));
    }
    if (
        categories.some(
            ({ id, name: currentName }) =>
                id !== categoryId && currentName.localeCompare(name, undefined, { sensitivity: 'base' }) === 0
        )
    ) {
        throw new Error(chrome.i18n.getMessage('duplicateCategory', name));
    }
    const nextCategories = existing
        ? categories.map((entry) => (entry.id === categoryId ? { ...entry, name } : entry))
        : [...categories, { id: categoryId, name }];
    await chrome.storage.local.set({ categories: nextCategories });
}

/**
 * Messages and serialized storage writes.
 */

const STORAGE_MESSAGE_HANDLERS = {
    setChannelCategory: ({ channel, categoryId }) => setChannelCategory(channel, categoryId),
    addCategory: updateCategory,
    renameCategory: updateCategory,
    deleteCategory: updateCategory,
};

let storageQueue = Promise.resolve();

// Runs one write at a time across tabs and lets later requests proceed after a failure.
function queueStorageTask(task) {
    const result = storageQueue.then(task);
    storageQueue = result.catch(() => {});
    return result;
}

// Completes migration before writing and protects data saved by an unsupported future format.
async function ensureAssignmentStorage() {
    const { versionKey, version } = assignmentStorage;
    const stored = await chrome.storage.local.get(versionKey);
    if (stored[versionKey] === undefined) {
        await initializeStorage();
    } else if (stored[versionKey] !== version) {
        throw new Error(chrome.i18n.getMessage('storageUpdateFailed'));
    }
}

// Routes requests from Twitch and Options, keeping responses open for queued writes.
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const type = message?.type;
    if (type === 'open-options') {
        chrome.runtime.openOptionsPage();
        return false;
    }
    if (!Object.hasOwn(STORAGE_MESSAGE_HANDLERS, type)) {
        return false;
    }

    queueStorageTask(async () => {
        await ensureAssignmentStorage();
        await STORAGE_MESSAGE_HANDLERS[type](message);
    }).then(
        () => sendResponse({ ok: true }),
        (error) => sendResponse({ ok: false, error: error.message })
    );
    return true;
});
