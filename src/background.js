globalThis.importScripts('assignmentStorage.js');

const assignmentStorage = globalThis.assignmentStorage;

const DEFAULT_SETTINGS = {
    enabled: true,
    categories: [],
};

const LEGACY_SYNC_KEYS = {
    enabled: 'doCategorizeFollowingChannels',
    categories: 'categories',
    assignments: 'channelCategoryAssigned',
};

/**
 * Default settings and storage migration.
 */

// Retain the legacy enable setting for compatibility. Twitch integration is always active.
async function initializeStorage() {
    const { legacyKey, legacyKeys, previousVersionKey, versionKey, version, read, readLegacy, makeChunks } =
        assignmentStorage;
    const settingKeys = Object.keys(DEFAULT_SETTINGS);
    const local = await chrome.storage.local.get([...settingKeys, versionKey, ...legacyKeys]);
    const missingSettings = settingKeys.filter((key) => local[key] === undefined);
    const needsMigration = local[versionKey] === undefined;
    const existingLegacyKeys = legacyKeys.filter((key) => local[key] !== undefined);
    const needsSyncAssignments =
        needsMigration && local[legacyKey] === undefined && local[previousVersionKey] === undefined;
    const syncKeys = missingSettings.map((key) => LEGACY_SYNC_KEYS[key]);
    if (needsSyncAssignments) {
        syncKeys.push(LEGACY_SYNC_KEYS.assignments);
    }
    const legacy = syncKeys.length ? await chrome.storage.sync.get(syncKeys) : {};
    const updates = Object.fromEntries(
        missingSettings.map((key) => [key, legacy[LEGACY_SYNC_KEYS[key]] ?? DEFAULT_SETTINGS[key]])
    );

    if (needsMigration) {
        const assignments = needsSyncAssignments ? readLegacy(legacy[LEGACY_SYNC_KEYS.assignments]) : read(local);
        // Free the legacy values in the same write so the migration needs no duplicate storage.
        for (const key of existingLegacyKeys) {
            updates[key] = {};
        }
        Object.assign(updates, makeChunks(assignments), { [versionKey]: version });
    }

    if (Object.keys(updates).length > 0) {
        await chrome.storage.local.set(updates);
    }
    if (local[versionKey] === version || needsMigration) {
        // Empty legacy keys are harmless if cleanup fails and can be removed on the next startup.
        if (existingLegacyKeys.length > 0) {
            await chrome.storage.local.remove(existingLegacyKeys).catch(() => {});
        }
    }
}

// Serialize assignment and category writes across Twitch tabs and extension pages.
let storageQueue = Promise.resolve();
function queueStorageTask(task) {
    const result = storageQueue.then(task);
    storageQueue = result.catch(() => {});
    return result;
}

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
    try {
        await queueStorageTask(initializeStorage);
    } finally {
        if (reason === 'install') {
            await chrome.runtime.openOptionsPage();
        }
    }
});

chrome.runtime.onStartup.addListener(() => queueStorageTask(initializeStorage));

/**
 * Channel assignments and category edits.
 */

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

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'open-options') {
        chrome.runtime.openOptionsPage();
        return false;
    }
    if (!['setChannelCategory', 'addCategory', 'renameCategory', 'deleteCategory'].includes(message?.type)) {
        return false;
    }

    queueStorageTask(async () => {
        const { versionKey, version } = assignmentStorage;
        const stored = await chrome.storage.local.get(versionKey);
        if (stored[versionKey] === undefined) {
            await initializeStorage();
        } else if (stored[versionKey] !== version) {
            throw new Error(chrome.i18n.getMessage('storageUpdateFailed'));
        }

        if (message.type === 'setChannelCategory') {
            await setChannelCategory(message.channel, message.categoryId);
        } else {
            await updateCategory(message);
        }
    }).then(
        () => sendResponse({ ok: true }),
        (error) => sendResponse({ ok: false, error: error.message })
    );
    return true;
});
