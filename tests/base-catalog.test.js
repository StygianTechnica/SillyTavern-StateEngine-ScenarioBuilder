// Start Over begins a new playthrough with the user's catalog - every entry
// they made, imported, confirmed or edited, as they last left it - and none
// of the story: a world's "Original" was kept when it held 4 places, the
// catalog grew to 31 entries after, and starting over from "Original" lost
// all of it.
import { recordsOf, seedBaseRecords, withEditedFields, worldFromBase, chatToLeaveTo } from '../src/worlds/model.js';

const seExport = (objects = {}) => ({ format: 'state-engine-setting', version: 1, name: 'Default', fields: { character: [{ name: 'role' }] }, objects });

describe('a world\'s first base catalog', () => {
    it('holds every entry but what the story or the director added', () => {
        const now = seExport({
            character: { chr_mine: { id: 'chr_mine', name: 'Inji' }, chr_story: { id: 'chr_story', name: 'the barkeep' } },
            location: { loc_dir: { id: 'loc_dir', name: 'Back alley' }, loc_imp: { id: 'loc_imp', name: 'Dock 9' } },
        });
        const doc = { entries: { chr_story: { origin: 'story' }, loc_dir: { origin: 'director' }, loc_imp: { origin: 'import' } } };
        const base = seedBaseRecords(now, doc);
        expect(Object.keys(base).sort()).toEqual(['chr_mine', 'loc_imp']);
        expect(base.chr_mine).toEqual({ type: 'character', record: { id: 'chr_mine', name: 'Inji' } });
    });

    it('is a copy - the export is untouched', () => {
        const now = seExport({ character: { chr_a: { id: 'chr_a', name: 'A' } } });
        recordsOf(now).chr_a.record.name = 'changed';
        expect(now.objects.character.chr_a.name).toBe('A');
    });
});

describe('an edit by the user', () => {
    const base = { id: 'chr_a', name: 'Inji', description: 'A courier.', role: 'courier', startValues: { mood: 'calm' } };
    const live = { id: 'chr_a', name: 'Inji', description: 'A courier, now hunted by the Syndicate.', role: 'fugitive', startValues: { mood: 'tense' } };

    it('takes only the fields the user edited; the story\'s changes stay out', () => {
        const userEdited = { ...live, name: 'Inji Miyama' };
        const out = withEditedFields(base, userEdited, ['name']);
        expect(out).toEqual({ ...base, name: 'Inji Miyama' });
    });

    it('takes a runtime field\'s starting value the user set', () => {
        expect(withEditedFields(base, live, ['mood']).startValues).toEqual({ mood: 'tense' });
        expect(withEditedFields(base, live, ['mood']).role).toBe('courier');
    });
});

describe('the world a start over makes', () => {
    const now = seExport({
        character: {
            chr_mine: { id: 'chr_mine', name: 'Inji', role: 'fugitive', related_memory_ids: ['mem_1'] },
            chr_story: { id: 'chr_story', name: 'Bartin' },
        },
        location: { loc_a: { id: 'loc_a', name: 'Dock 9' } },
        lore: {},
    });
    const records = {
        chr_mine: { type: 'character', record: { id: 'chr_mine', name: 'Inji', role: 'courier' } },
        loc_a: { type: 'location', record: { id: 'loc_a', name: 'Dock 9' } },
        // Deleted by the story since - the base still has it.
        loc_gone: { type: 'location', record: { id: 'loc_gone', name: 'Old pier' } },
    };
    const doc = {
        entries: { chr_mine: { tags: ['crew'] }, chr_story: { origin: 'story' }, loc_a: {}, loc_gone: { parentId: 'loc_a' } },
        relations: [{ from: 'chr_mine', to: 'chr_story', kind: 'rival' }, { from: 'chr_mine', to: 'loc_a', kind: 'lives' }],
        tracked: ['chr_mine', 'chr_story', 'loc_a'],
        groups: [{ id: 'g1', name: 'Crew', entryIds: ['chr_mine', 'chr_story'] }],
        routes: [{ id: 'r1', from: 'loc_a', to: 'loc_gone' }],
        graph: { positions: { chr_story: { x: 1, y: 1 }, chr_mine: { x: 2, y: 2 } }, map: {} },
        playerId: 'chr_story',
        overview: { premise: 'Assassins for hire.' },
    };
    const built = worldFromBase(now, doc, records);

    it('has the base\'s records, as the user left them', () => {
        expect(built.setting.objects.character).toEqual({ chr_mine: { id: 'chr_mine', name: 'Inji', role: 'courier', related_memory_ids: [] } });
        expect(Object.keys(built.setting.objects.location).sort()).toEqual(['loc_a', 'loc_gone']);
        expect(built.setting.fields).toEqual(now.fields);
        expect(built.kept).toBe(3);
        expect(built.left).toBe(1);
    });

    it('keeps the library\'s organisation only for what comes along', () => {
        expect(Object.keys(built.library.entries).sort()).toEqual(['chr_mine', 'loc_a', 'loc_gone']);
        expect(built.library.relations).toEqual([{ from: 'chr_mine', to: 'loc_a', kind: 'lives' }]);
        expect(built.library.tracked).toEqual(['chr_mine', 'loc_a']);
        expect(built.library.groups[0].entryIds).toEqual(['chr_mine']);
        expect(built.library.routes).toHaveLength(1);
        expect(built.library.graph.positions).toEqual({ chr_mine: { x: 2, y: 2 } });
        expect(built.library.playerId).toBe('');
        expect(built.library.overview).toEqual(doc.overview);
    });

    it('leaves the world and its document as they were', () => {
        expect(now.objects.character.chr_mine.role).toBe('fugitive');
        expect(doc.relations).toHaveLength(2);
    });
});

describe('deleting the playthrough open now', () => {
    const playthroughs = [
        { setting: { id: 'set_p2', name: 'Default - Playthrough 2' }, number: 2, chats: [{ chatKey: 'char:a.png:p2-chat' }] },
        { setting: { id: 'default', name: 'Default' }, number: 1, chats: [{ chatKey: 'char:a.png:old' }, { chatKey: 'char:a.png:latest' }] },
        { setting: { id: 'set_p3', name: 'Default - Playthrough 3' }, number: 3, chats: [] },
    ];

    it('goes to the latest chat of another playthrough, the world it began with first', () => {
        expect(chatToLeaveTo(playthroughs, 'set_p2')).toEqual({ chatKey: 'char:a.png:latest', name: 'Default' });
        expect(chatToLeaveTo(playthroughs, 'default')).toEqual({ chatKey: 'char:a.png:p2-chat', name: 'Default - Playthrough 2' });
    });

    it('has nowhere to go when no other playthrough has a chat', () => {
        expect(chatToLeaveTo([playthroughs[0], playthroughs[2]], 'set_p2')).toBeNull();
    });
});
