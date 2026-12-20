/** Local assignment chunks, shared by the service worker, options and Twitch. */
(() => {
    // Pre-chunk releases used one assignment map. Keep this fallback for upgrades from those releases.
    const legacyKey = 'assignments';
    const versionKey = 'stw_assignments_version';
    const version = 1;
    const chunkPrefix = 'stw_assignments_chunk_';
    const chunkCount = 128;
    const chunkKeys = Array.from({ length: chunkCount }, (_, index) => `${chunkPrefix}${index}`);
    const keys = [versionKey, legacyKey, ...chunkKeys];
    const watchedKeys = new Set(keys);

    // A stable bucket lets a single-channel edit replace only one chunk.
    function keyFor(login) {
        let index = 0;
        for (const character of login) {
            index = (Math.imul(index, 31) + character.codePointAt(0)) % chunkCount;
        }
        return chunkKeys[index];
    }

    // Validates a pre-chunk assignment map and normalizes its Twitch logins.
    function readLegacy(value) {
        const assignments = Object.create(null);
        if (value && typeof value === 'object' && !Array.isArray(value)) {
            for (const [login, categoryId] of Object.entries(value)) {
                if (typeof categoryId === 'string' && categoryId) {
                    assignments[login.toLowerCase()] = categoryId;
                }
            }
        }
        return assignments;
    }

    // Store a category ID once per chunk rather than repeating it for each channel.
    function encodeChunk(assignments) {
        const groups = Object.create(null);
        for (const [login, categoryId] of Object.entries(assignments)) {
            (groups[categoryId] ??= []).push(login);
        }
        return groups;
    }

    // Expands one grouped chunk back into a login-to-category map.
    function readChunk(groups) {
        const assignments = Object.create(null);
        for (const [categoryId, logins] of Object.entries(groups ?? {})) {
            if (Array.isArray(logins)) {
                for (const login of logins) {
                    assignments[login] = categoryId;
                }
            }
        }
        return assignments;
    }

    // Partitions a complete assignment map when migrating older storage.
    function makeChunks(assignments) {
        const chunks = new Map();
        for (const [login, categoryId] of Object.entries(assignments)) {
            const key = keyFor(login);
            if (!chunks.has(key)) {
                chunks.set(key, Object.create(null));
            }
            chunks.get(key)[login] = categoryId;
        }
        return Object.fromEntries([...chunks].map(([key, value]) => [key, encodeChunk(value)]));
    }

    // Returns the full assignment map, with the legacy map readable until migration commits.
    function read(stored) {
        if (stored[versionKey] === undefined) {
            return readLegacy(stored[legacyKey]);
        }
        return Object.assign(Object.create(null), ...chunkKeys.map((key) => readChunk(stored[key])));
    }

    // Recognizes changes that should refresh assignment views.
    function isChange(changes) {
        return Object.keys(changes).some((key) => watchedKeys.has(key));
    }

    // Sends a write through the service worker queue and turns rejected edits into UI errors.
    async function request(message) {
        const response = await chrome.runtime.sendMessage(message);
        if (!response?.ok) {
            throw new Error(response?.error || chrome.i18n.getMessage('storageUpdateFailed'));
        }
    }

    globalThis.assignmentStorage = {
        legacyKey,
        versionKey,
        version,
        keys,
        chunkKeys,
        keyFor,
        readLegacy,
        encodeChunk,
        readChunk,
        makeChunks,
        read,
        isChange,
        request,
    };
})();
