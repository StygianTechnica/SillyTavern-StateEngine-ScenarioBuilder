// Scenario Builder's persisted settings, kept in SillyTavern's own
// extension_settings under the "scenarioBuilder" key so they are saved
// with the rest of the user's settings.
//
// Two kinds of document also live here, each with its own single write
// entry point (spec SB-014) - never written from anywhere else:
//   settings.library[settingId]  library organisation per State Engine
//                                setting (src/store/setting-store.js)
//   settings.chats[chatKey]      per-chat state: canonical values, drift,
//                                candidates, history (src/store/chat-store.js)
// The objects themselves live in State Engine (spec SB-010/011); nothing
// here duplicates their data. No chat metadata is used (spec SB-012).

import { DEFAULT_POLICIES } from './validate/drift.js';
import { DEFAULT_SECTIONS } from './guidance/build.js';
import { DEFAULT_IMAGE_OPTIONS } from './images/prompt.js';

const SETTINGS_KEY = 'scenarioBuilder';

const DEFAULTS = {
    // The drawer's "Enable Scenario Builder" switch. Off: outputs are empty,
    // listeners idle, stored data stays (spec SB-503).
    enabled: true,
    // "Pause": the same as off for the outputs, without leaving the
    // validation queue (a quick toggle while the user steers by hand).
    paused: false,
    // Token budget for sb__guidance (spec SB-305), estimated as chars/4.
    // Generous: the guidance is meant to replace world-info entries.
    tokenBudget: 2000,
    // Which guidance sections are built (spec 9.2), { [key]: boolean }.
    sections: { ...DEFAULT_SECTIONS },
    // Whether sb__state_block is written (spec SB-301).
    stateBlockEnabled: true,
    // The note for this reply (sb__guidance_now): who arrives, what the
    // story set off - placed in the chat as a system note this many
    // messages from the end (1: just before the player's latest message).
    nowNote: true,
    nowNoteDepth: 1,
    autoPronouns: true,     // new replies' he / she put right as they land
    // Resolution policy per validated field: 'canonical' | 'observed' |
    // 'ask' (spec SB-222; defaults are OPEN-2 and documented in
    // src/validate/drift.js).
    policies: { ...DEFAULT_POLICIES },
    // How many AI replies a correction line stays in the guidance.
    correctionTurns: 2,
    // SillyTavern Connection Profile for content generation (src/generate/;
    // '' = the active connection).
    connectionProfileId: '',
    // Generation: detail level ('brief' | 'standard' | 'rich', SB-133b) and
    // answer size.
    // autoEnrich: objects newly confirmed into the setting get their empty
    // fields written in the background (SB-133b; canon switches permitting).
    // showNsfw: characters' Intimate scenes tab and the Scene tab's intimate
    // switch are shown at all (off: none of it is seen, or written).
    // nsfwInEnrich: Enrich all / Fill empty on a character also writes its
    // intimate-scene note (src/generate/intimacy.js) - only with showNsfw.
    generation: { detail: 'standard', maxTokens: 1200, autoEnrich: true, showNsfw: false, nsfwInEnrich: false },
    // Which version of the Scenario State preset blueprint is installed
    // (src/preset/blueprint.js, PRESET_VERSION). null = none yet.
    presetVersion: null,
    // Image prompt options (src/images/prompt.js): provider, style,
    // Midjourney parameters. The user's last choices.
    imagePrompts: structuredClone(DEFAULT_IMAGE_OPTIONS),
    // Catalog browser preferences: view per chapter ('grid' | 'list' |
    // 'tree'), sort order (the old one for every chapter; sorts: per type),
    // the filter per type (src/ui/catalog-model.js normalizeFilter), saved
    // filters per setting id ([{ name, type, filter, sort }]).
    catalog: { views: {}, sort: 'name', sorts: {}, filters: {}, saved: {} },
    // Quests (src/quests/): make quest objects from Archivist's quest seeds,
    // goals and plans automatically; how many active quests are tracked.
    quests: { autoCreate: true, tracked: 5 },
    // The name generator (src/naming/): avoidOtherWorlds keeps names used in
    // the user's other worlds out of this one; shared is that list (folded
    // names, newest last, capped). live: the director, planner, events and
    // missions get a pool of names and made-up ones are swapped (no extra
    // call); narrator: the narrator is also told the pool (off by default).
    naming: { avoidOtherWorlds: true, shared: [], live: true, narrator: false },
    // Lore (src/library/lore-sync.js): make Lore entries from Archivist's
    // compiled world lore automatically.
    lore: { autoCreate: true },
    // The director (src/director/): a game master's briefing written before
    // each reply. timeout: seconds the reply waits for it (the last note is
    // used when it is late); allowCreate: it may add the rooms, people and
    // items the scene needs to the library (never in a canon-only setting).
    // thinkAhead: the briefing is written right after each AI reply, in
    // the background, so the player's next message goes out without a wait
    // (src/director/ahead.js) - it cannot see that message.
    // perspective: each person here is listed with the recent memories they
    // did not witness (src/director/perspective.js), at most
    // perspectiveTokens of the director's prompt - no extra call.
    // pov: the narration's point of view - 'free' (the narrator's habit),
    // 'limited' (third person, the player character's senses), 'second'
    // ("you"), 'omniscient' (src/director/perspective.js povRule).
    // travelAtNight: a journey goes on through the night; off, the party
    // makes camp at dusk and goes on in the morning.
    // fightReplies: the most replies a fight lasts (src/director/fight.js).
    // powersEvery: a power whose champion is here may act unasked at most
    // once in this many replies (0: only when invoked or a champion is
    // failing) - src/library/powers.js.
    // contextTokens: the context window of the model the director runs on;
    // its prompt is trimmed to fit (src/director/fit.js).
    // Story triggers (src/triggers/): onMessage - their flags are also
    // checked against the player's message before each reply (one small
    // State Engine call, only while some are armed), waiting at most
    // waitSeconds; off, only after AI replies.
    triggers: { onMessage: true, waitSeconds: 20 },
    // Combat (src/director/combat.js): stance - who may die by default
    // ('free' | 'allies' | 'named'; a chat can set its own); foesFall - how
    // readily foes are worn down ('quickly' | 'standard' | 'slowly');
    // alliesPressed - whether allies are worn down too ('spared' |
    // 'pressed' | 'hard').
    combat: { stance: 'free', foesFall: 'standard', alliesPressed: 'spared' },
    // Changes the story makes to the world (src/state/changes.js): suggest -
    // list them in Review (no call); auto - write each one's current
    // description at once (one call per change).
    changes: { suggest: true, auto: false },
    // Standing from the story (src/state/standing.js): a pattern in how
    // someone has behaved, offered in Review. No model call.
    standing: { suggest: true },
    director: { enabled: true, timeout: 45, allowCreate: true, maxTokens: 700, thinkAhead: false, perspective: true, perspectiveTokens: 600, pov: 'free', travelAtNight: false, contextTokens: 8192, fightReplies: 5, powersEvery: 8, jealousy: true, opposition: true },
    // The clock (src/calendar/clock.js): on = Scenario Builder keeps the
    // time and weather; perTurn = how much time a reply covers when the
    // director does not say.
    time: { enabled: true, perTurn: '5 minutes' },
    // The GM planner (src/planner/, docs/DESIGN - GM PLANNER.md): background
    // passes that plan each in-game day and keep it in step with the story.
    // level: 'light' | 'moderate' | 'heavy' (how often it checks; null
    // overrides take the level's own numbers: checkEvery, dayExpire,
    // outlineEvery, ideasEvery); pacing: 'off' | 'gentle' |
    // 'brisk' | 'fast' (how readily an idle scene moves on); showSpoilers:
    // the day plan is shown in the GM Plan tab (off: veiled).
    // profileId / contextTokens: the planner's own connection - the outline,
    // the day plan and their checks are background calls that think about
    // the whole story, and gain the most from a bigger model than the one
    // the chat runs on ('' / 0: the generation connection and the
    // director's context). checkOutline: one more call after an outline is
    // written or its beats to come change, holding them to what the story
    // has settled, who knows what and what the user asked
    // (src/planner/logic.js).
    planner: { enabled: true, level: 'moderate', checkEvery: null, dayExpire: null, outlineEvery: null, ideasEvery: null, pacing: 'gentle', showSpoilers: false, maxTokens: 1200, steerObjects: true, profileId: '', contextTokens: 0, checkOutline: true },
    // The world meanwhile (docs/DESIGN - THE WORLD MEANWHILE.md): people and
    // factions off scene pursue schemes of their own. level: 'off' |
    // 'quiet' (moved by the planner's DAY pass - no call of its own) |
    // 'lively' | 'turbulent' (a WORLD pass of its own - src/world/model.js
    // LEVEL_LIMITS); surfacing: 'all' | 'talk' (rumours and news only) |
    // 'log' (side log only); places: changes to places off scene - 'on' |
    // 'ask' (wait on the World card) | 'off'; deaths: off-scene deaths of
    // named characters - 'ask' | 'allow' | 'never' (src/world/situations.js).
    world: { level: 'off', surfacing: 'all', places: 'on', deaths: 'ask' },
    // Settings migrations already applied.
    migrated: [],
    // { [settingId]: library document } - src/store/setting-store.js.
    library: {},
    // { [chatKey]: chat document } - src/store/chat-store.js.
    chats: {},
    // Starting points and playthroughs (src/worlds/model.js); the starting
    // points themselves are files in the user's data folder.
    worlds: { startingPoints: {}, playthroughs: {} },
    // { [settingId]: { ready, records } } - each world's base catalog, what
    // Start Over copies (src/worlds/base.js, src/store/setting-store.js).
    baseCatalog: {},
};

// Returns the live settings object, creating it (and filling in any
// missing defaults) on first use.
export function getSettings() {
    const { extensionSettings } = SillyTavern.getContext();
    if (!extensionSettings[SETTINGS_KEY] || typeof extensionSettings[SETTINGS_KEY] !== 'object') {
        extensionSettings[SETTINGS_KEY] = {};
    }
    const settings = extensionSettings[SETTINGS_KEY];
    for (const [key, value] of Object.entries(DEFAULTS)) {
        if (settings[key] === undefined) settings[key] = structuredClone(value);
    }
    // New sections/policies added by an update get their defaults.
    for (const [key, value] of Object.entries(DEFAULT_SECTIONS)) settings.sections[key] ??= value;
    for (const [key, value] of Object.entries(DEFAULTS.director)) settings.director[key] ??= value;
    settings.combat ??= {};
    for (const [key, value] of Object.entries(DEFAULTS.combat)) settings.combat[key] ??= value;
    settings.triggers ??= {};
    for (const [key, value] of Object.entries(DEFAULTS.triggers)) settings.triggers[key] ??= value;
    for (const [key, value] of Object.entries(DEFAULTS.time)) settings.time[key] ??= value;
    settings.planner ??= structuredClone(DEFAULTS.planner);
    for (const [key, value] of Object.entries(DEFAULTS.planner)) if (settings.planner[key] === undefined) settings.planner[key] = value;
    settings.world ??= {};
    for (const [key, value] of Object.entries(DEFAULTS.world)) settings.world[key] ??= value;
    // The old 600-token default was far too small for a narrative briefing.
    if (!settings.migrated.includes('budget-2000')) {
        if (settings.tokenBudget === 600) settings.tokenBudget = DEFAULTS.tokenBudget;
        settings.migrated.push('budget-2000');
    }
    for (const [key, value] of Object.entries(DEFAULT_POLICIES)) settings.policies[key] ??= value;
    for (const [key, value] of Object.entries(DEFAULT_IMAGE_OPTIONS)) settings.imagePrompts[key] ??= structuredClone(value);
    for (const [key, value] of Object.entries(DEFAULT_IMAGE_OPTIONS.midjourney)) settings.imagePrompts.midjourney[key] ??= value;
    settings.catalog.views ??= {};
    settings.catalog.sorts ??= {};
    settings.catalog.filters ??= {};
    settings.catalog.saved ??= {};
    settings.generation.detail ??= 'standard';
    settings.generation.maxTokens ??= 1200;
    settings.generation.autoEnrich ??= true;
    settings.generation.showNsfw ??= false;
    settings.generation.nsfwInEnrich ??= false;
    settings.quests ??= { autoCreate: true, tracked: 5 };
    settings.quests.autoCreate ??= true;
    settings.quests.tracked ??= 5;
    settings.lore ??= { autoCreate: true };
    settings.lore.autoCreate ??= true;
    settings.naming ??= structuredClone(DEFAULTS.naming);
    settings.naming.avoidOtherWorlds ??= true;
    settings.naming.live ??= true;
    settings.naming.narrator ??= false;
    if (!Array.isArray(settings.naming.shared)) settings.naming.shared = [];
    return settings;
}

export function saveSettings() {
    SillyTavern.getContext().saveSettingsDebounced();
}

// Whether the outputs should be written at all right now.
export function isActive() {
    const settings = getSettings();
    return settings.enabled === true && settings.paused !== true;
}
