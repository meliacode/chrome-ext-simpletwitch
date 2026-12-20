import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

function storageSize(values) {
    const encoder = new TextEncoder();
    return Object.entries(values).reduce(
        (size, [key, value]) => size + encoder.encode(key).length + encoder.encode(JSON.stringify(value)).length,
        0
    );
}

function createWorker({ local = {}, sync = {}, quota = Infinity } = {}) {
    let stored = structuredClone(local);
    let onMessage;
    let onInstalled;
    let rejectNextWrite = false;
    const writes = [];
    const get = (values, keys) =>
        structuredClone(
            Object.fromEntries(
                (typeof keys === 'string' ? [keys] : keys)
                    .filter((key) => Object.hasOwn(values, key))
                    .map((key) => [key, values[key]])
            )
        );

    const context = createContext({
        chrome: {
            storage: {
                local: {
                    get: async (keys) => get(stored, keys),
                    set: async (updates) => {
                        const next = { ...stored, ...structuredClone(updates) };
                        if (rejectNextWrite || storageSize(next) > quota) {
                            rejectNextWrite = false;
                            throw new Error('QUOTA_BYTES exceeded');
                        }
                        writes.push(Object.keys(updates));
                        stored = next;
                    },
                    remove: async (keys) => {
                        for (const key of keys) {
                            delete stored[key];
                        }
                    },
                },
                sync: { get: async (keys) => get(sync, keys) },
            },
            i18n: { getMessage: (key) => key },
            runtime: {
                onMessage: {
                    addListener: (callback) => {
                        onMessage = callback;
                    },
                },
                onInstalled: {
                    addListener: (callback) => {
                        onInstalled = callback;
                    },
                },
                onStartup: { addListener() {} },
            },
        },
        importScripts: (name) =>
            runInContext(readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8'), context),
    });
    runInContext(readFileSync(new URL('../src/background.js', import.meta.url), 'utf8'), context);

    return {
        install: () => onInstalled({ reason: 'update' }),
        send: (message) => new Promise((resolve) => onMessage(message, {}, resolve)),
        snapshot: () => structuredClone(stored),
        assignments: () => ({ ...context.assignmentStorage.read(stored) }),
        writes,
        failNextWrite: () => {
            rejectNextWrite = true;
        },
    };
}

test('migrates a large local map within its original quota and uses compact chunks', async () => {
    const categoryId = '71ce53bd-9221-47db-9062-30752d90f5de';
    const local = {
        enabled: false,
        categories: [{ id: categoryId, name: 'Artists' }],
        assignments: Object.fromEntries(Array.from({ length: 20000 }, (_, index) => [`channel_${index}`, categoryId])),
    };
    const worker = createWorker({
        local,
        sync: { channelCategoryAssigned: { stale: categoryId } },
        quota: storageSize(local),
    });

    await worker.install();

    const result = worker.snapshot();
    assert.deepEqual(worker.assignments(), local.assignments);
    assert.equal(result.enabled, false);
    assert.equal(Object.hasOwn(result, 'assignments'), false);
    assert.equal(result.stw_assignments_version, 1);
    assert.ok(Object.keys(result).filter((key) => key.startsWith('stw_assignments_chunk_')).length > 1);
    assert.ok(storageSize(result) < storageSize(local) / 2);

    await worker.install();
    assert.equal(worker.writes.length, 1);
});

test('preserves local data after a rejected migration and retries on the next edit', async () => {
    const local = { categories: [{ id: 'artists', name: 'Artists' }], assignments: { first: 'artists' } };
    const worker = createWorker({ local });
    worker.failNextWrite();

    await assert.rejects(worker.install(), /QUOTA_BYTES/);
    assert.deepEqual(worker.snapshot(), local);
    assert.deepEqual(worker.assignments(), local.assignments);

    assert.equal(
        (await worker.send({ type: 'setChannelCategory', channel: 'SECOND', categoryId: 'artists' })).ok,
        true
    );
    assert.deepEqual(worker.assignments(), { first: 'artists', second: 'artists' });
});

test('serializes edits across tabs, writes one chunk and deletes only the selected category', async () => {
    const worker = createWorker({
        sync: {
            categories: [
                { id: 'artists', name: 'Artists' },
                { id: 'gaming', name: 'Gaming' },
            ],
            channelCategoryAssigned: { FIRST: 'artists', second: 'gaming' },
        },
    });
    await worker.install();
    assert.deepEqual(worker.assignments(), { first: 'artists', second: 'gaming' });

    const results = await Promise.all([
        worker.send({ type: 'setChannelCategory', channel: 'third', categoryId: 'artists' }),
        worker.send({ type: 'setChannelCategory', channel: 'fourth', categoryId: 'gaming' }),
        worker.send({ type: 'deleteCategory', categoryId: 'artists' }),
        worker.send({ type: 'setChannelCategory', channel: 'fifth', categoryId: 'artists' }),
    ]);

    assert.deepEqual(
        results.map(({ ok }) => ok),
        [true, true, true, false]
    );
    assert.deepEqual(worker.assignments(), { second: 'gaming', fourth: 'gaming' });
    assert.deepEqual(worker.snapshot().categories, [{ id: 'gaming', name: 'Gaming' }]);
    assert.ok(
        worker.writes
            .slice(1, 3)
            .every(([key, ...otherKeys]) => key.startsWith('stw_assignments_chunk_') && otherKeys.length === 0)
    );

    assert.equal((await worker.send({ type: 'setChannelCategory', channel: 'second', categoryId: '' })).ok, true);
    assert.deepEqual(worker.assignments(), { fourth: 'gaming' });
});

test('renames already chunked assignments without restoring older data', async () => {
    const local = {
        enabled: true,
        categories: [{ id: 'artists', name: 'Artists' }],
        assignmentStorageVersion: 1,
        assignments: { stale: 'artists' },
        assignments_chunk_12: { artists: ['first', 'second'] },
    };
    const worker = createWorker({ local, sync: { channelCategoryAssigned: { staleSync: 'artists' } } });
    assert.deepEqual(worker.assignments(), { first: 'artists', second: 'artists' });

    worker.failNextWrite();
    await assert.rejects(worker.install(), /QUOTA_BYTES/);
    assert.deepEqual(worker.snapshot(), local);

    await worker.install();
    const migrated = worker.snapshot();
    assert.deepEqual(worker.assignments(), { first: 'artists', second: 'artists' });
    assert.equal(migrated.stw_assignments_version, 1);
    assert.equal(Object.hasOwn(migrated, 'assignmentStorageVersion'), false);
    assert.equal(Object.hasOwn(migrated, 'assignments_chunk_12'), false);

    assert.equal((await worker.send({ type: 'setChannelCategory', channel: 'first', categoryId: '' })).ok, true);
    await worker.install();
    assert.deepEqual(worker.assignments(), { second: 'artists' });
});
