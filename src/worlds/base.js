// The base catalog - the runner (the pure half: src/worlds/model.js; the
// store: src/store/setting-store.js getBaseCatalog/updateBaseCatalog).
//
// Each world keeps its entries as the USER last left them, so Start Over can
// begin a new playthrough with the catalog and none of the story: what the
// director, the world passes, Archivist's lore or State Engine's prompted
// updates add or change never reaches it.
//
//   ensureBase()       a world's first base catalog (seeded from what it
//                      holds, without the story's additions)
//   baseAfterCreate()  an entry the user made (by hand, import) joins it
//   baseAfterEdit()    the fields the user edited follow; an entry not in it
//                      yet joins whole when `adopt` (editing makes it theirs)
//   adoptIntoBase()    an entry the user confirmed or kept joins whole
//   dropFromBase()     an entry the user deleted leaves it
//   baseAll()          a copy made from a base: everything in it is base
//
// Nothing here throws: a failure is logged and the catalog carries on.

import { LOG_PREFIX } from '../constants.js';
import * as se from '../api/objects.js';
import { getSettingDoc, getBaseCatalog, updateBaseCatalog } from '../store/setting-store.js';
import { recordsOf, seedBaseRecords, withEditedFields } from './model.js';

const seeding = new Map();

// The world's base catalog, seeded first when it has none yet.
export async function ensureBase(settingId) {
    if (!settingId) return null;
    const base = getBaseCatalog(settingId);
    if (base.ready) return base;
    if (!seeding.has(settingId)) {
        seeding.set(settingId, (async () => {
            if (!await se.canCopyWorlds()) return null;
            const now = await se.exportSetting(settingId);
            if (!now) return null;
            if (getBaseCatalog(settingId).ready) return getBaseCatalog(settingId);
            return updateBaseCatalog(settingId, (b) => { b.records = seedBaseRecords(now, getSettingDoc(settingId)); b.ready = true; });
        })().finally(() => seeding.delete(settingId)));
    }
    return seeding.get(settingId);
}

// One object's export record: { type, record } or null (a story type, or gone).
async function liveRecord(settingId, id) {
    const data = await se.exportSetting(settingId, { ids: [id] });
    return recordsOf(data)[id] ?? null;
}

async function safely(what, fn) {
    try {
        return await fn();
    } catch (err) {
        console.warn(LOG_PREFIX, `could not keep the base catalog (${what})`, err);
        return null;
    }
}

export function adoptIntoBase(settingId, id) {
    return safely('adopt', async () => {
        if (!settingId || !id || !await ensureBase(settingId)) return;
        const live = await liveRecord(settingId, id);
        if (live) updateBaseCatalog(settingId, (b) => { b.records[id] = live; });
    });
}

export function baseAfterCreate(settingId, id) {
    return adoptIntoBase(settingId, id);
}

export function baseAfterEdit(settingId, id, keys, { adopt = true } = {}) {
    return safely('edit', async () => {
        if (!settingId || !id || !await ensureBase(settingId)) return;
        const live = await liveRecord(settingId, id);
        if (!live) return;
        updateBaseCatalog(settingId, (b) => {
            const had = b.records[id];
            if (had) b.records[id] = { type: had.type, record: withEditedFields(had.record, live.record, keys) };
            else if (adopt) b.records[id] = live;
        });
    });
}

export function dropFromBase(settingId, id) {
    return safely('drop', async () => {
        if (!settingId || !id || !getBaseCatalog(settingId).ready) return;
        updateBaseCatalog(settingId, (b) => { delete b.records[id]; });
    });
}

export function baseAll(settingId) {
    return safely('copy', async () => {
        const now = await se.exportSetting(settingId);
        if (now) updateBaseCatalog(settingId, (b) => { b.records = recordsOf(now); b.ready = true; });
    });
}
