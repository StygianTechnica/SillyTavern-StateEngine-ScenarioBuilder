// The GM planner's background passes - prompts and answer readers (pure;
// docs/DESIGN - GM PLANNER.md §4). Each pass asks for JSON; src/planner/
// run.js reads the reply (generate/prompt.js readModelJson) and hands the
// object to the matching read*() here, which keeps only what fits.
//
//   DAY      plans one in-game day: moments, agendas, off-screen moves,
//            and which queued requests they answer
//   CHECK    keeps the day's plan in step with the story: moments done or
//            gone, new ones (for queued requests); whether the outline's
//            beat has played out; a tension reading without Archivist
//   OUTLINE  writes or reviews the long-term outline along the story's
//            shape and tension (src/planner/shapes.js)
//   INSPIRE  distils an inspiration text into motifs - never its plot

import { readWorld } from '../world/prompts.js';

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const cut = (v, n) => { const t = clean(v); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
// A sentence to follow a comma: lower-case start, no closing stop.
// Evening, dusk or night: little of the day is left to spread a plan over.
const lateInDay = (part) => /\b(?:evening|dusk|sunset|twilight|night|midnight|late)\b/i.test(clean(part));
const unstopFirst = (v) => { const t = clean(v).replace(/[.!?]+$/, ''); return t ? t.charAt(0).toLowerCase() + t.slice(1) : ''; };
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const texts = (v, max) => list(v).map((x) => clean(typeof x === 'string' ? x : x?.text)).filter(Boolean).slice(0, max);

// The factions the story has hardly touched (src/planner/model.js
// factionsOutOfPlay), headed for the pass reading them. -> [line] or [].
function untouchedPart(untouched, heading) {
    const list = (Array.isArray(untouched) ? untouched : []).filter((f) => clean(f?.name));
    if (!list.length) return [];
    return ['', heading, ...list.map((f) => `- ${clean(f.name)}${clean(f.description) ? `: ${cut(f.description, 180)}` : ''}${(f.ties ?? []).length ? ` - ${f.ties.map(clean).join('; ')}` : ''}`)];
}

function rules(userName) {
    return [
        `${userName} is the player character, played by a human: never plan what ${userName} says, does, thinks or feels, and never make a moment depend on ${userName} choosing it. Plan what the world and the other characters do; ${userName} reacts as they please.`,
        'Use only the people, places, factions and threads given, or ones that grow plainly out of them. People know only what they have learned.',
        'Call every place by its own name and never put one place inside another: a settlement or faction mentioned somewhere is not where the scene is. Something that is somewhere else - an object kept far away, a goal that needs a journey - cannot happen here until the story travels there.',
        'People act as the story has shown them: no betrayals, attacks or hidden schemes the story has not set up.',
        'Answer with JSON only - no prose before or after it.',
    ].join(' ');
}

function recentText(messages, userName) {
    return list(messages).slice(-8).map((m) => `${clean(m.name) || (m.isUser ? userName : 'Narrator')}: ${cut(m.text, 700)}`).join('\n\n') || '(the story has not started yet)';
}

// story: { shape, act, beat, next, aim: { word, lean, why } } -> lines.
function storyText(story) {
    if (!story) return '';
    return [
        clean(story.shape) ? `- The story's shape: ${clean(story.shape)}${clean(story.act) ? `, now in "${clean(story.act)}"` : ''}.` : '',
        clean(story.beat) ? `- The beat now: ${clean(story.beat)}` : '',
        clean(story.next) ? `- The beat after it: ${clean(story.next)}` : '',
        story.aim ? `- Tension: ${story.aim.word} (${story.aim.lean}) - ${clean(story.aim.why)}.` : '',
    ].filter(Boolean).join('\n');
}

function requestsText(requests) {
    return list(requests).map((r) => `- [${r.id}] ${clean(r.text)} (${r.urgency === 'soon' ? 'soon' : r.urgency === 'today' ? 'today' : 'whenever it fits'})`).join('\n');
}

// input: { dossier (dossierText), dateText, dayPart, userName, messages,
//   requests: [{ id, text, urgency }], motifs: [text], gmStyle,
//   previous: { moments, offscreen } | null, rest: true when re-planning
//   the rest of a day already under way, happenings: [{ id, text, when,
//   due: 'today' | 'tomorrow', late: days put off, promise: set by the
//   story }] (the agenda's, src/planner/model.js), newcomers and
//   returning (the beat's people not seen since it began; those of them
//   seen before) }
export function buildDayPrompt(input) {
    const userName = clean(input.userName) || 'the player';
    const system = [
        'You are the game master of an ongoing roleplay, planning ahead in private. Another writer narrates the story; before each reply you brief it.',
        `Now you plan ${input.rest ? 'the rest of this in-game day' : 'one in-game day'}: a handful of things that could happen, what the people who matter want and will do, and what goes on off-screen. The plan is a set of opportunities, not a script - the player may go anywhere, and the plan bends.`,
        rules(userName),
        clean(input.gmStyle) ? `How the user wants this story run - follow it: ${cut(input.gmStyle, 600)}` : '',
    ].filter(Boolean).join(' ');
    const parts = [clean(input.dossier), '', 'THE LATEST CHAT (all of this has already happened)', recentText(input.messages, userName)];
    if (input.previous?.moments?.length) {
        parts.push('', 'WHAT WAS PLANNED BEFORE (and how it went)');
        for (const m of input.previous.moments) parts.push(`- ${m.text} - ${m.status}${m.note ? `: ${m.note}` : ''}`);
    }
    const settled = texts(input.settled, 12);
    if (settled.length) parts.push('', 'SETTLED IN THE STORY (true and agreed - no moment acts as if it were otherwise, argues it again or asks for it again)', ...settled.map((t) => `- ${t}`));
    // src/planner/aims.js: every moment says whose it is ("stop Enrique's
    // heist", never "the heist").
    // Who has lost standing (src/state/standing-model.js): fewer moments.
    if (clean(input.sidelined)) parts.push('', 'WHO IS NOT TAKEN SERIOUSLY NOW', clean(input.sidelined));
    if (String(input.heldBack ?? '').trim()) parts.push('', 'WHO IS HELD BACK', String(input.heldBack).trim());
    if (clean(input.jobs)) parts.push('', 'WHOSE JOB IS WHOSE (every moment and agenda names whose it is - "stop Enrique\'s heist", never a bare "the heist")', clean(input.jobs));
    if (input.requests?.length) parts.push('', `WHAT THE USER WOULD LIKE TO SEE (fit these in where they are natural; each id is the request's)`, requestsText(input.requests));
    if (input.motifs?.length) parts.push('', 'MOTIFS FROM THE USER\'S INSPIRATION (echo them as images and turns of fate, never as literal events)', input.motifs.map((m) => `- ${clean(m)}`).join('\n'));
    const story = storyText(input.story);
    if (story) parts.push('', 'WHERE THE STORY IS GOING (let today serve this beat and this aim, without forcing it)', story);
    // The beats after the next, and what the chat set a time for beyond the
    // latest messages: the day built toward neither (src/planner/timed.js).
    const coming = texts(input.coming, 3).filter((t) => t !== clean(input.story?.next) && t !== clean(input.story?.beat));
    if (coming.length) parts.push('', 'LATER IN THE OUTLINE (where the story is headed after that)', ...coming.map((t) => `- ${t}`));
    const said = list(input.saidWhen).filter((x) => clean(x?.what) && clean(x?.when));
    if (said.length) parts.push('', 'WHAT THE CHAT SET A TIME FOR (the recent chat, oldest first; the latest words win, and "tonight" said on an earlier day is past)', ...said.map((x) => `- ${cut(x.what, 200)} [${clean(x.when)}]`));
    const buildsTo = said.length || coming.length;
    parts.push(...untouchedPart(input.untouched, `FACTIONS NOT YET IN PLAY (an agenda, an off-screen move or a moment of the day may come from one of these where it fits - someone of theirs, word of them; work or an offer ${userName} is given can come from them, not always from the same faction)`));
    // The beat's people the story has not shown yet: an agenda alone keeps
    // them off stage, so the day brings them to the player.
    const newcomers = texts(input.newcomers, 4);
    const returning = new Set(texts(input.returning, 4).map((n) => n.toLowerCase()));
    const seenBefore = newcomers.filter((n) => returning.has(n.toLowerCase()));
    const seenWords = seenBefore.length === newcomers.length ? 'away from the story since this beat began - no strangers to those they have met' : seenBefore.length ? `not yet seen in this beat (${seenBefore.join(', ')} ${seenBefore.length === 1 ? 'has' : 'have'} been in the story before)` : 'not yet seen in the story';
    if (story && newcomers.length) parts.push(`The beat brings in ${newcomers.join(', ')}, ${seenWords}. Plan the first moment of the day as ${newcomers.length === 1 ? 'their' : 'each one\'s'} coming to ${userName} in person: they arrive where ${userName} is, walk in on the scene, or send for ${userName}. Not a talk with others out of ${userName}'s sight - an agenda alone is not enough. Its trigger is empty, its time "any time".`);
    // Who the player has had enough of (src/director/company.js): no moment
    // is built around them.
    if (clean(input.company)) parts.push('', String(input.company).trim(), `No moment of the day is built around those ${userName} has had enough of, and no agenda brings them to ${userName}.`);
    const happenings = list(input.happenings).filter((x) => clean(x?.text));
    if (happenings.length) {
        parts.push('', 'ON THE CALENDAR (happenings set for these days: plan a moment for each one due today, and give that moment its id; one due tomorrow may be foreshadowed)');
        // What the story set, and what was put off before, must not slip again.
        const firm = (x) => [x.promise ? 'set in the story: those involved keep it themselves, no one stands in for them' : '', x.late > 0 ? `put off ${x.late} day${x.late === 1 ? '' : 's'} already - it must happen today, early` : ''].filter(Boolean).join('; ');
        for (const x of happenings) parts.push(`- [${x.id}] ${clean(x.text)} - ${x.due === 'tomorrow' ? 'tomorrow' : 'today'}${clean(x.when) ? `, ${clean(x.when)}` : ''}${x.due !== 'tomorrow' && firm(x) ? ` (${firm(x)})` : ''}`);
    }
    const happeningField = happenings.length ? ',"happening":"<the calendar id it plays out, or empty>"' : '';
    // The world meanwhile (src/world/prompts.js worldPart): its schemes take
    // the place of free off-screen lines.
    const world = clean(input.world?.text) ? input.world : null;
    if (world) parts.push('', world.text);
    parts.push(
        '',
        `PLAN ${input.rest ? 'THE REST OF THE DAY' : 'THE DAY'}${clean(input.dateText) ? ` - ${clean(input.dateText)}` : ''}${clean(input.dayPart) ? `, starting ${clean(input.dayPart)}` : ''}`,
        ...(clean(input.place) ? [`The scene is at ${clean(input.place)}${clean(input.situation) ? `, where ${unstopFirst(input.situation)}` : ''}. That is where things stand - already played. The plan picks up after it; moments elsewhere happen only if the story would plausibly go there today.`] : []),
        'Three to five moments, in the order they could happen: something someone does, an arrival, news, a discovery, a complication, a quiet beat. Each grows out of what is above, moves a thread, a person\'s agenda or a request along, and leaves the player free to respond. Vary them: not every moment is a crisis.',
        // Late in the day the plan came back as two quiet moments of people
        // taking up positions - on the night of the heist (Assassins Inc).
        lateInDay(input.dayPart)
            ? `It is ${clean(input.dayPart)}, but the day does not end at bedtime while something is under way: an operation, a hunt or a vigil can run on for hours, through the night. The moments follow what is under way through those hours, one after another, and together they carry the beat now and what the scene is set up for to a turning point - an arrival, a clash, a choice that cannot wait. No moment is only someone taking up a position or getting ready.${buildsTo ? ' What was set for tonight (above) happens in them.' : ''} Only when nothing is under way does the night wind down to rest.`
            : `Spread them across the day from now to its end, not all in the next hour - and not more of what the scene is already doing.${buildsTo ? ` When something is set for later today (above), the day builds to it: the moments get the people ready and bring them together for it, and the last of them is it beginning at its time.` : ''}`,
        `A moment is what the world does around ${userName}, never what ${userName} does: its subject is someone else, a faction, or the world itself (news, an arrival, a turn of events). Never "${userName} goes" or "${userName} and a friend confront" - you do not play ${userName}. Where a moment answers something ${userName} might do, that goes in its trigger and the moment is how the world answers it (trigger "if ${userName} goes to the docks", moment "a crew is waiting there with a job").`,
        ...(clean(input.story?.beat) ? [
            `The first moment moves the beat now along - "${clean(input.story.beat).replace(/[.!?]+$/, '')}" - done by the people it names. An agenda fits the beat: someone the beat has acting today wants to get there (they may hesitate or bargain on the way), not the opposite - unless the latest chat shows them refusing it.`,
            `If the talk under way in THE LATEST CHAT is where the beat now should come about (a briefing whose beat is the assignment, a negotiation whose beat is the deal), plan its outcome as the first moment: what the people the beat names decide or do as the talk comes to its point (e.g. "the leader hands out the assignments: the two of them go in, with a partner"). Its trigger is empty, its time "any time". That is not the talk said again - it is where the talk lands, so the story does not drift past it.`,
        ] : []),
        `Every moment is something that has NOT happened yet: what comes next, later today, or from somewhere else - never what THE LATEST CHAT already shows, said again or a little reworded. A talk under way is not a moment; what it leads to, once it is over, can be${clean(input.story?.beat) ? ' - and so can where it lands, when the beat now comes about there (above)' : ''}. Give each its time of day and the names it involves.`,
        'Answer in this JSON shape:',
        `{"moments":[{"text":"<what someone other than ${userName} does, or what happens around ${userName}, one sentence>","when":"<morning|midday|afternoon|evening|night|any time>","trigger":"<the condition, e.g. 'if the scene is at the forge'; empty if none>","ties":["<names of the people, places, factions or threads it involves>"],"droppable":true${happeningField}}],`,
        ' "agendas":[{"who":"<a person who matters today, not the player>","wants":"<what they want>","will":"<what they will do about it>","hidden":"<what they hide, or empty>"}],',
        ...(world ? [] : [' "offscreen":["<what a faction or absent person is doing meanwhile>"],']),
        ` "requests":[{"request":"<request id>","moments":[<the number of each moment that answers it, from 1>]}]${world ? `,\n${world.field}` : ''}}`,
    );
    return { system, prompt: parts.join('\n') };
}

// A moment the player character leads ("Cyril confronts Bartin", "Inji and
// Cyril work with Zane"): the planner does not play them, so it goes. Names
// are the player character's (full and first).
export function playerLed(text, playerNames = []) {
    const t = clean(text).replace(/^["'*]+/, '');
    const names = [...new Set(list(playerNames).flatMap((n) => [clean(n), clean(n).split(' ')[0]]).filter((n) => n.length > 1))];
    const esc = (n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // "Cyril receives a call", "Cyril is cornered": the world acting on them.
    const onThem = '(?:is|was|are|has|had|gets|got|receives|received|hears|heard)\\b';
    return names.some((n) => new RegExp(`^(?:[A-Z][\\w'-]*(?:\\s+[A-Z][\\w'-]*)?\\s+and\\s+)?${esc(n)}(?:\\s+and\\s+[A-Z][\\w'-]*(?:\\s+[A-Z][\\w'-]*)?)?\\s+(?!${onThem})[a-z]`).test(t));
}

// Moments without those the player character leads - all of them if none
// would be left (a plan of the player's moves beats none at all).
function worldSide(moments, playerNames) {
    if (!list(playerNames).length) return moments;
    const kept = moments.filter((m) => !playerLed(m.text, playerNames));
    return kept.length ? kept : moments;
}

function readMoment(m) {
    if (!isObject(m) || !clean(m.text)) return null;
    const happening = clean(m.happening).replace(/^\[|\]$/g, '');
    return { text: cut(m.text, 300), when: cut(m.when, 40), trigger: cut(m.trigger, 160), ties: texts(m.ties, 6), droppable: m.droppable !== false, ...(happening ? { happening } : {}) };
}

function readLinks(v) {
    return list(v).filter(isObject).map((x) => ({ request: clean(x.request ?? x.id), moments: list(x.moments).map(Number).filter((n) => Number.isInteger(n) && n > 0) }))
        .filter((x) => x.request && x.moments.length);
}

// -> { moments, agendas, offscreen, requests } or null when nothing usable.
// playerNames: the player character's - moments they lead are dropped.
// (Request links count moments as the model numbered them, so they are
// renumbered past any dropped.)
export function readDayPlan(json, { playerNames = [] } = {}) {
    if (!isObject(json)) return null;
    const all = list(json.moments).map(readMoment);
    const kept = worldSide(all.filter(Boolean), playerNames);
    const moments = kept.slice(0, 6);
    if (!moments.length) return null;
    // The model's number of a moment -> its number now (none if dropped).
    const renumber = (n) => { const i = moments.indexOf(all[n - 1]); return i < 0 ? 0 : i + 1; };
    return {
        moments,
        agendas: list(json.agendas).filter((a) => isObject(a) && clean(a.who) && clean(a.wants))
            .map((a) => ({ who: cut(a.who, 60), wants: cut(a.wants, 200), will: cut(a.will, 200), hidden: cut(a.hidden, 200) })).slice(0, 6),
        offscreen: texts(json.offscreen, 4).map((t) => cut(t, 240)),
        requests: readLinks(json.requests).map((r) => ({ ...r, moments: r.moments.map(renumber).filter(Boolean) })).filter((r) => r.moments.length),
        world: readWorld(json.world),
    };
}

// input: { userName, messages, moments: [moment] (pending and done),
//   requests: [{ id, text, urgency }], dayPart, beat (the outline's beat
//   now, to ask whether it has played out), askTension (no Archivist: the
//   pass reads the tension itself) }
export function buildCheckPrompt(input) {
    const userName = clean(input.userName) || 'the player';
    const system = [
        'You are the game master of an ongoing roleplay, keeping your private plan for the day in step with what has actually happened.',
        rules(userName),
    ].join(' ');
    const parts = ['THE LATEST CHAT', recentText(input.messages, userName), '', `TODAY'S PLAN${clean(input.dayPart) ? ` (it is now ${clean(input.dayPart)})` : ''}`];
    for (const m of list(input.moments)) parts.push(`- [${m.id}] ${m.text}${m.when ? ` (${m.when})` : ''} - ${m.status}${m.status === 'pending' && clean(m.meant) ? ` (a reply was meant to play it out: "${cut(m.meant, 120)}" - check the chat, it may not have)` : ''}`);
    if (input.requests?.length) parts.push('', 'WHAT THE USER WOULD LIKE TO SEE, NOT YET PLANNED (each id is the request\'s)', requestsText(input.requests));
    if (clean(input.beat)) parts.push('', 'THE STORY\'S BEAT NOW (from the long-term outline)', `- ${clean(input.beat)}`);
    parts.push(
        '',
        'Which pending moments has the story already played out ("done"), and which can no longer happen or no longer fit where the story went ("skipped")? Leave the rest alone.',
        'Only what THE LATEST CHAT shows counts as done: someone who appears nowhere in it has done nothing yet, and a moment planned for them is still pending.',
        'A moment is done only when the chat shows all of it happen, as it says: begun, hinted at, talked about, offered or about to happen is still pending, and so is a small part of it (one bottle is not handing out drinks and pills to everyone).',
        `Add a new moment only for a request above, or when the story has opened something the plan lacks (at most two) - something the world or someone other than ${userName} does, never what ${userName} does.`,
    );
    if (clean(input.beat)) parts.push(
        `If the talk under way in THE LATEST CHAT is where the beat above should come about, and no pending moment lands it, add one for its outcome: what the people the beat names decide or do as the talk comes to its point.`,
        'Say whether the story has now played out the beat above: first name what in THE LATEST CHAT shows it happen ("beat_shown", or "nothing"), then "yes" when the chat has shown what it says happen (said or done, even in other words), "no" when it has not come about yet, or only part of it, or it is only set up, talked about or about to happen.',
    );
    if (input.askTension) parts.push('Rate the story\'s tension as the latest chat leaves it, each from 0 (none) to 5 (unbearable): threat (danger to people), uncertainty (open questions, mistrust, the unknown) and emotional (what is at stake between people), with a few words on what drives it.');
    parts.push(
        'Answer in this JSON shape:',
        // The beat asked first and with no value to copy: shown as
        // "beat_done":false, a small model answered false every time and
        // Assassins Inc's beat stayed open after Adam had done it word for word.
        `{${clean(input.beat) ? '"beat_shown":"<what in the latest chat shows the beat happen, or nothing>","beat_done":"<yes or no>",' : ''}"done":[{"id":"<moment id>","how":"<a few words>"}],"skipped":[{"id":"<moment id>","why":"<a few words>"}],`,
        ` "add":[{"text":"<what happens around ${userName}>","when":"<time of day or any time>","trigger":"<condition or empty>","ties":["<names>"],"droppable":true}],`,
        ` "requests":[{"request":"<request id>","moments":[<number of each added moment that answers it, from 1>]}]${input.askTension ? ',\n "tension":{"threat":0,"uncertainty":0,"emotional":0,"reason":"<what drives it>"}' : ''}}`,
    );
    return { system, prompt: parts.join('\n') };
}

const rating = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && v !== '' && v !== null ? Math.min(5, Math.max(0, n)) : null;
};

// A tension reading from a pass, or null.
function readTension(t) {
    if (!isObject(t)) return null;
    const r = { threat: rating(t.threat), uncertainty: rating(t.uncertainty), emotional: rating(t.emotional), reason: cut(t.reason, 200) };
    return [r.threat, r.uncertainty, r.emotional].some((v) => v !== null) ? r : null;
}

// -> { done: [{ id, how }], skipped: [{ id, why }], add: [moment], requests,
//      beatDone, tension }
// playerNames: the player character's - moments they lead are not added.
export function readCheck(json, { playerNames = [] } = {}) {
    if (!isObject(json)) return { done: [], skipped: [], add: [], requests: [], beatDone: false, tension: null };
    const all = list(json.add).map(readMoment);
    const add = all.filter((m) => m && !(list(playerNames).length && playerLed(m.text, playerNames))).slice(0, 2);
    const renumber = (n) => { const i = add.indexOf(all[n - 1]); return i < 0 ? 0 : i + 1; };
    // "[m2]" as the plan lists it is m2.
    const bare = (v) => clean(v).replace(/^\[|\]$/g, '').trim().toLowerCase();
    const ids = (v, key) => list(v).map((x) => (typeof x === 'string' ? { id: bare(x), [key]: '' } : isObject(x) ? { id: bare(x.id), [key]: cut(x[key], 160) } : null)).filter((x) => x?.id);
    return {
        done: ids(json.done, 'how'),
        skipped: ids(json.skipped, 'why'),
        add,
        requests: readLinks(json.requests).map((r) => ({ ...r, moments: r.moments.map(renumber).filter(Boolean) })).filter((r) => r.moments.length),
        // A "yes" that can name nothing in the chat showing it is a guess.
        beatDone: [json.beat_done, json.beatDone].some((v) => v === true || /^\s*(?:yes|y|true|done)\b/i.test(typeof v === 'string' ? v : ''))
            && !(typeof json.beat_shown === 'string' && /^\s*(?:nothing|none|n\/?a|no|-)?\s*[.!]?\s*$/i.test(json.beat_shown)),
        tension: readTension(json.tension),
    };
}

// input: { dossier, userName, messages, shape: { label, blurb, lean, acts:
//   [{ title, share, band }] }, outline (current, or null), tension:
//   { now, recent } (readings), motifs, gmStyle, rewrite (start over,
//   keeping only what is done and what the user locked), storySoFar (what
//   has happened: the user's note, Archivist's summary and major events,
//   threads and quests), underWay (the story is well past its beginning),
//   startAct: { index, title } (the user says the story is in this act now),
//   keepLocked (a rewrite keeps the user's locked beats; default true),
//   wish (the user's steer for a rewrite, or ''), newVolume: { number }
//   (the first outline of a new volume: it starts at its first act, growing
//   out of the volumes before) }
// How many beats an act gets at the user's pace (settings.planner.pacing):
// a gentle story gives each chapter room to breathe, a fast one gets on.
export function beatsPerAct(pacing) {
    return { gentle: 'four to six', brisk: 'three to four', fast: 'two to three' }[pacing] ?? 'two to four';
}

export function buildOutlinePrompt(input) {
    const userName = clean(input.userName) || 'the player';
    const shape = input.shape;
    const writing = !input.outline || input.rewrite;
    const fresh = writing && !!input.newVolume;
    const joining = writing && !fresh && (input.underWay || !!input.startAct || !!String(input.storySoFar ?? '').trim());
    const system = [
        'You are the game master of an ongoing roleplay, keeping the long-term outline of the story in private. Another writer narrates; you steer through briefings. The outline is where the story could go - a direction, never a script: the player may take it anywhere, and the outline follows.',
        joining ? 'This story is already under way: you are taking over a game in progress. Never start it over or go back to its beginning - the outline begins where the story already is.' : '',
        rules(userName),
        clean(input.gmStyle) ? `How the user wants this story run - follow it: ${cut(input.gmStyle, 600)}` : '',
    ].filter(Boolean).join(' ');
    const parts = [clean(input.dossier)];
    const sofar = String(input.storySoFar ?? '').trim();
    if (sofar) parts.push('', 'THE STORY SO FAR (what has already happened - it matters more than how the setting describes the start)', sofar.slice(0, 6000));
    parts.push('', 'THE LATEST CHAT', recentText(input.messages, userName));
    parts.push('', `THE STORY'S SHAPE: ${clean(shape.label)} - ${clean(shape.blurb)}`, `It leans on ${shape.lean} tension. Its acts, in order (share of the story; target tension 0-5):`);
    for (const a of shape.acts) parts.push(`- ${a.title} (${Math.round(a.share * 100)}%; ${a.band[0]}-${a.band[1]})`);
    const t = input.tension?.now;
    if (t) parts.push('', 'THE STORY\'S TENSION NOW (0-5)', `- overall ${t.overall}${Number.isFinite(t.threat) ? `; threat ${t.threat}, uncertainty ${t.uncertainty}, emotional ${t.emotional}` : ''}${clean(t.reason) ? ` - ${clean(t.reason)}` : ''}`);
    const outline = input.outline;
    if (outline && !input.rewrite) {
        // A locked beat keeps its words, not its status: told only "keep
        // their words", reviews left Assassins Inc's locked beats pending
        // after the story had played them out (the night at Vex's hideout,
        // played under the beat before it).
        parts.push('', 'THE OUTLINE SO FAR (each beat has its id and status; [locked] beats are the user\'s - keep their words, but their status follows the story like any other beat: "done" once the story has played it out, even out of order or under another beat, "skipped" once the story has made it impossible)');
        if (clean(outline.premise)) parts.push(`Premise: ${clean(outline.premise)}`);
        outline.acts.forEach((a, i) => {
            parts.push(`Act ${i + 1}: ${a.title}`);
            for (const b of a.beats) parts.push(`- [${b.id}] ${b.text} - ${b.status}${b.locked ? ' [locked]' : ''}`);
        });
    } else if (outline) {
        const keepLocked = input.keepLocked !== false;
        const keep = outline.acts.flatMap((a) => a.beats.filter((b) => (keepLocked && b.locked) || b.status === 'done'));
        if (keep.length) {
            parts.push('', `START THE OUTLINE OVER, BUT KEEP THESE (${keepLocked ? 'done, or the user\'s own' : 'what the story has done'} - same ids, same words; one the story has since played out is "done", even out of order)`);
            for (const b of keep) parts.push(`- [${b.id}] ${b.text} - ${b.status}${b.locked ? ' [locked]' : ''}`);
        }
    }
    parts.push(...untouchedPart(input.untouched, 'FACTIONS NOT YET IN PLAY (beats still to come may draw on them, so the story does not keep going back to the same faction)'));
    if (input.motifs?.length) parts.push('', 'MOTIFS FROM THE USER\'S INSPIRATION (weave them in as recurring images, echoes and turns of fate - never as literal events or retold plot)', input.motifs.map((m) => `- ${clean(m)}`).join('\n'));
    if (fresh) {
        parts.push(
            '',
            `A NEW VOLUME - VOLUME ${input.newVolume.number}`,
            'The volumes before this one are finished (see the story so far). This is a new arc in the same world, with the same people and their history: it begins at the first act of the shape, now. Grow it out of where the last volume left things - its threads carried forward, the people\'s changed relationships, what was won and lost - without retelling it. Every beat starts "pending" except the first, which is "active".',
        );
    }
    if (joining) {
        const start = input.startAct;
        parts.push(
            '',
            'TAKING OVER A STORY IN PROGRESS',
            start
                ? `The user says the story is now in act ${start.index + 1}, "${clean(start.title)}". For the acts before it, write one or two beats each that sum up what has already happened, marked "done". In act ${start.index + 1}, mark "done" what has already happened in it, then the beat under way now "active", then what could come next "pending".`
                : 'Judge from the story so far and the latest chat which act of the shape the story is in now. For the acts it has already passed, write one or two beats each that sum up what has already happened, marked "done". In the current act, mark what has happened "done", the beat under way now "active", and what could come next "pending".',
            'The beats still to come grow out of where the story is now - its open threads and the people\'s agendas - not out of how the setting or the first messages introduced it.',
        );
    }
    parts.push(...steerLines(input.steer));
    if (clean(input.wish) && clean(input.wish) !== clean(input.steer)) parts.push('', 'WHAT THE USER WANTS FROM THIS OUTLINE (follow it)', `- ${cut(input.wish, 4000)}`);
    // Who knows what, what is settled, whose job is whose, the user's turns
    // (src/planner/logic.js) - never trimmed (src/planner/fit.js).
    if (list(input.logic).length) parts.push('', 'THE STORY\'S LOGIC (true - every beat keeps to it)', ...input.logic);
    parts.push(
        '',
        outline && !input.rewrite ? 'REVIEW THE OUTLINE' : 'WRITE THE OUTLINE',
        `${outline && !input.rewrite ? 'Bring it up to date with the story: mark the beats the story has played out "done", the one under way "active", and any the story has made impossible "skipped". Rewrite or replace beats still to come if the story has moved somewhere better - keep each kept beat\'s id. Never add a new beat for something that has already happened. ' : ''}One act per act of the shape, in its order, ${beatsPerAct(input.pacing)} beats each. A beat is a turn in the story, loose enough to happen many ways ("the alliance is tested by a betrayal from within"), growing out of the threads, factions, frictions and people above. Everyday moments - a watch, a meal, waking, making camp, a stretch of road where nothing happens - are never beats, and nor is the journey itself: a beat is what happens where they arrive. Each beat happens in one place; two places are two beats, in the order the story will reach them (somewhere beyond the bridge comes after the bridge). Let each act's beats reach that act's target tension. A beat still to come is what the world and the other people do around ${userName} - an arrival, a betrayal, an offer, an attack, news - never what ${userName} does, thinks or feels ("${userName} confronts", "${userName} goes outside to think"): you do not play ${userName}, so such a beat never happens. When a turn needs ${userName} to act, the beat is what the others do that puts it before ${userName}, or how the world answers once ${userName} has acted. A beat already "done" may tell what ${userName} did. No one in a beat acts on what they do not know: someone who believes a person dead is never angered by them or hunts them, until a beat of its own has them learn the truth - and a reveal never comes before a later beat that needs it kept. No one robs, raids or works against their own operation, event or people. The last beats grow out of what the story has shown of ${userName}: a choice only between things ${userName} has shown real pull toward. Add a few seeds: small things to plant early so a later beat pays off.`,
        'Answer in this JSON shape:',
        '{"premise":"<what this story is about, two or three sentences>","themes":["<theme>"],',
        ' "acts":[{"title":"<act title>","beats":[{"id":"<the id of a beat kept from above, or empty for a new one>","text":"<the beat>","ties":["<names>"],"status":"pending|active|done|skipped"}]}],',
        ' "seeds":[{"text":"<what to plant>","payoff":"<the beat it pays off>"}],',
        ' "triggers":[{"when":"<a concrete thing the story will SHOW happening, for a beat of this act or the next>","then":"<what happens because of it>"}]}',
        'Triggers are optional (at most three): only for a beat that must follow from something the characters do ("when Remus opens his predecessor\'s tomb" -> "the corrupted champion rises and attacks"). Each "when" is watched in the story and the "then" is set off the moment it happens.',
    );
    return { system, prompt: parts.join('\n') };
}

// RECAP: the narrative of a finished volume, for the user (§5.1).
// input: { userName, number, shape (label), outline, chronicle: [{ day,
//   text }], summary (Archivist's story summary, or ''), events: [text]
//   (its major events in the volume), quests: [{ name, status }],
//   previous (the volumes before, short), closedEarly, words (a target) }
export function buildRecapPrompt(input) {
    const userName = clean(input.userName) || 'the player';
    const outline = input.outline;
    const system = [
        'You are the chronicler of an ongoing roleplay. A volume of the story has ended, and you write its recap for the person who plays it - so they have the full picture of what has happened.',
        `Write it as narrative prose in the past tense, like the "previously" of a novel series: what happened from the beginning to the end of this volume, who did what, what was won and lost, what changed between people, and what was left unresolved. ${userName} is the player character; tell what ${userName} did as history.`,
        'Use only what the material below says happened; never invent events. Answer with JSON only.',
    ].join(' ');
    const parts = [];
    if (clean(input.previous)) parts.push('THE VOLUMES BEFORE (for context only - do not recap them again)', String(input.previous).slice(0, 3000), '');
    parts.push(`VOLUME ${input.number}${clean(input.shape) ? ` (${clean(input.shape)})` : ''}${input.closedEarly ? ' - closed before its outline was finished' : ''}`);
    if (clean(outline?.premise)) parts.push(`What it was about: ${clean(outline.premise)}`);
    if (outline?.acts?.length) {
        parts.push('', 'ITS OUTLINE (what the story played out, and what it never reached)');
        outline.acts.forEach((a, i) => {
            parts.push(`Chapter ${i + 1}: ${a.title}`);
            for (const b of a.beats) parts.push(`- ${b.text} - ${b.status === 'done' ? 'happened' : b.status === 'skipped' ? 'did not happen' : 'not reached'}${b.note ? ` (${b.note})` : ''}`);
        });
    }
    const chronicle = list(input.chronicle);
    if (chronicle.length) {
        parts.push('', 'WHAT PLAYED OUT, IN ORDER');
        for (const c of chronicle) parts.push(`- ${Number.isInteger(c.day) ? `[day ${c.day}] ` : ''}${clean(c.text)}`);
    }
    if (clean(input.summary)) parts.push('', 'THE STORY\'S OWN SUMMARY (from its memory)', cut(input.summary, 2500));
    const events = texts(input.events, 20);
    if (events.length) parts.push('', 'MAJOR EVENTS', ...events.map((e) => `- ${e}`));
    const quests = list(input.quests).filter((q) => clean(q?.name));
    if (quests.length) parts.push('', 'QUESTS', ...quests.map((q) => `- ${clean(q.name)}: ${clean(q.status) || 'open'}`));
    const words = Number.isInteger(input.words) ? input.words : 600;
    parts.push(
        '',
        'WRITE THE RECAP',
        `About ${words} words in several paragraphs, the first one a short overview of the whole volume. Then give the volume a title of two to six words, and list the threads still open that should matter in the next volume (one short line each).`,
        'Answer in this JSON shape: {"title":"<title>","recap":"<the recap; paragraphs separated by \\n\\n>","threads":["<an open thread>"]}',
    );
    return { system, prompt: parts.join('\n') };
}

// -> { title, recap, threads } or null.
export function readRecap(json) {
    if (!isObject(json)) return null;
    const recap = String(json.recap ?? '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
    if (recap.length < 40) return null;
    return { title: cut(json.title, 80), recap: recap.slice(0, 8000), threads: texts(json.threads, 10).map((t) => cut(t, 200)) };
}

// A JSON answer cut off before its end (the model ran out of tokens): the
// part up to its last complete object, with what was left open closed.
// -> the repaired text, or '' when there is no complete object in it.
export function closeCutJson(raw) {
    const text = String(raw ?? '');
    const start = text.indexOf('{');
    if (start < 0) return '';
    const stack = [];
    let inString = false;
    let escaped = false;
    let lastGood = -1;
    let lastStack = null;
    for (let i = start; i < text.length; i++) {
        const ch = text[i];
        if (inString) {
            if (escaped) escaped = false;
            else if (ch === '\\') escaped = true;
            else if (ch === '"') inString = false;
            continue;
        }
        if (ch === '"') inString = true;
        else if (ch === '{' || ch === '[') stack.push(ch === '{' ? '}' : ']');
        else if (ch === '}' || ch === ']') {
            stack.pop();
            if (ch === '}') { lastGood = i; lastStack = [...stack]; }
            if (!stack.length) return text.slice(start, i + 1);
        }
    }
    if (lastGood < 0) return '';
    return text.slice(start, lastGood + 1).replace(/,\s*$/, '') + lastStack.reverse().join('');
}

// A recap answer that is not clean JSON - long prose with an unescaped
// quote, a reply cut short, or plain prose with no JSON at all: what can be
// read of it. -> { title, recap, threads } or null (nothing usable).
export function readRecapText(raw) {
    const text = String(raw ?? '').replace(/\r/g, '').replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').trim();
    if (!text) return null;
    const unescape = (s) => s.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    const title = /"title"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text)?.[1] ?? '';
    let recap = '';
    const at = /"recap"\s*:\s*"/.exec(text);
    if (at) {
        // Up to where the threads begin, the object closes, or the text ends.
        const rest = text.slice(at.index + at[0].length);
        const end = rest.search(/"\s*,\s*"threads"\s*:|"\s*}\s*$/);
        recap = unescape(end >= 0 ? rest.slice(0, end) : rest.replace(/"?\s*}?\s*$/, ''));
    } else if (!/^[{[]/.test(text)) {
        // Plain prose: the recap itself (a "Title:" line taken as the title).
        const m = /^(?:#+\s*|title\s*:\s*)([^\n]{2,80})\n+/i.exec(text);
        recap = m ? text.slice(m[0].length) : text;
        return readRecap({ title: m ? m[1] : '', recap, threads: [] });
    }
    const threads = [...(/"threads"\s*:\s*\[([\s\S]*?)(?:\]|$)/.exec(text)?.[1] ?? '').matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => unescape(m[1]));
    return readRecap({ title: unescape(title), recap, threads });
}

// BEAT: one beat of the outline written afresh. input: { dossier,
//   userName, messages, shape, outline, beatId, wish (the user's steer, or
//   ''), storySoFar }
// The user's steer for the volume under way (gm.volume.direction): where
// it should go. Every outline and beat pass is given it, not only the first.
export function steerLines(steer) {
    if (!clean(steer)) return [];
    return ['', 'WHERE THE USER WANTS THIS VOLUME TO GO (follow it: it outranks older threads, quests and places the story has moved past - those come back only if this steer brings them back)', cut(steer, 4000)];
}

export function buildBeatPrompt(input) {
    const userName = clean(input.userName) || 'the player';
    const outline = input.outline;
    const system = [
        'You are the game master of an ongoing roleplay, keeping the long-term outline of the story in private. The user did not like one beat of it: write that one beat again, differently.',
        rules(userName),
    ].join(' ');
    const parts = [clean(input.dossier)];
    const sofar = String(input.storySoFar ?? '').trim();
    if (sofar) parts.push('', 'THE STORY SO FAR', sofar.slice(0, 3000));
    parts.push('', 'THE LATEST CHAT', recentText(list(input.messages).slice(-6), userName), '', `THE OUTLINE (${clean(input.shape?.label)}) - the beat to write again is marked >>`);
    let old = null;
    outline.acts.forEach((a, i) => {
        parts.push(`Act ${i + 1}: ${a.title}`);
        for (const b of a.beats) {
            if (b.id === input.beatId) old = b;
            parts.push(`${b.id === input.beatId ? '>>' : '-'} ${b.text} - ${b.status}`);
        }
    });
    if (list(input.logic).length) parts.push('', 'THE STORY\'S LOGIC (true - the beat keeps to it)', ...input.logic);
    parts.push(
        '',
        'WRITE IT AGAIN',
        `A different turn in the story for the same place in the outline: it follows from the beats before it and leads toward the ones after. Not a rewording of "${clean(old?.text)}" - a different idea. It is what the world or the other people do around ${userName}, never what ${userName} does, thinks or feels. No one in it acts on what they do not know, works against their own, or spoils a beat after it.`,
        ...steerLines(input.steer),
        ...(clean(input.wish) ? [`The user wants: ${clean(input.wish)}`] : []),
        'Answer in this JSON shape: {"text":"<the beat, one sentence>","ties":["<names of the people, places, factions or threads it involves>"]}',
    );
    return { system, prompt: parts.join('\n') };
}

// -> { text, ties } or null.
export function readBeat(json) {
    if (!isObject(json) || !clean(json.text)) return null;
    return { text: cut(json.text, 300), ties: texts(json.ties, 6) };
}

// -> { premise, themes, acts, seeds } or null.
// Models other than the one the prompt was tuned on answer the same shape
// in their own words (Assassins Inc, on a larger model: "The outline had
// no beats in it"): wrapped in { "outline": ... }, acts called chapters,
// beats called events or steps, a beat as a bare string or with its words
// under "beat", "description" or "summary". All are read.
const ACT_KEYS = ['acts', 'chapters', 'parts', 'sections'];
const BEAT_KEYS = ['beats', 'events', 'steps', 'scenes', 'moments'];
const firstList = (o, keys) => keys.map((k) => o?.[k]).find((v) => Array.isArray(v) && v.length) ?? [];
const beatText = (b) => (typeof b === 'string' ? b : clean(b?.text) || clean(b?.beat) || clean(b?.description) || clean(b?.summary) || clean(b?.event) || clean(b?.title));
function outlineRoot(json) {
    if (!isObject(json)) return null;
    if (firstList(json, ACT_KEYS).length || firstList(json, BEAT_KEYS).length) return json;
    for (const v of Object.values(json)) if (isObject(v) && (firstList(v, ACT_KEYS).length || firstList(v, BEAT_KEYS).length)) return v;
    return json;
}
// Whether a written outline (readOutline()) has beats still to come, and
// every chapter of the shape as well.
export const outlineToCome = (p) => (p?.acts ?? []).some((a) => (a.beats ?? []).some((b) => b.status === 'pending' || b.status === 'active'));
export const wholeOutline = (p, shape) => outlineToCome(p) && (p?.acts?.length ?? 0) >= (shape?.acts?.length ?? 0);

export function readOutline(raw) {
    const json = outlineRoot(raw);
    if (!isObject(json)) return null;
    // No acts, only beats: one act holds them.
    const actList = firstList(json, ACT_KEYS).length ? firstList(json, ACT_KEYS) : [{ title: '', beats: firstList(json, BEAT_KEYS) }];
    const acts = actList.filter(isObject).map((a) => ({
        title: cut(a.title ?? a.name, 80),
        beats: firstList(a, BEAT_KEYS).filter((b) => clean(beatText(b))).map((b) => ({
            id: clean(b?.id).replace(/^\[|\]$/g, ''),
            text: cut(beatText(b), 300),
            ties: texts(b?.ties, 6),
            status: ['pending', 'active', 'done', 'skipped'].includes(clean(b?.status).toLowerCase()) ? clean(b?.status).toLowerCase() : 'pending',
        })).slice(0, 8),
    })).filter((a) => a.beats.length);
    if (!acts.length) return null;
    return {
        premise: cut(json.premise, 800),
        themes: texts(json.themes, 6).map((t) => cut(t, 80)),
        acts: acts.slice(0, 8),
        seeds: list(json.seeds).filter((x) => isObject(x) && clean(x.text)).map((x) => ({ text: cut(x.text, 200), payoff: cut(x.payoff, 200) })).slice(0, 6),
        triggers: list(json.triggers).filter((x) => isObject(x) && clean(x.when) && clean(x.then)).map((x) => ({ when: cut(x.when, 240), then: cut(x.then, 300) })).slice(0, 3),
    };
}

// A read outline without the beats still to come that the player character
// leads (playerLed) - the planner does not play them, so they never happen.
// Beats already played out may tell what they did; `keepIds` (the user's
// locked beats) always stay, and an act keeps its beats if it would have
// none left. -> { outline, dropped: [text] }
export function withoutPlayerBeats(outline, playerNames = [], keepIds = []) {
    if (!outline || !list(playerNames).length) return { outline, dropped: [] };
    const keep = new Set(list(keepIds));
    const dropped = [];
    const acts = outline.acts.map((a) => {
        const out = a.beats.filter((b) => b.status !== 'pending' || keep.has(b.id) || !playerLed(b.text, playerNames));
        if (!out.length) return a;
        dropped.push(...a.beats.filter((b) => !out.includes(b)).map((b) => b.text));
        return { ...a, beats: out };
    });
    return { outline: { ...outline, acts }, dropped };
}

// input: { title, text }
export function buildInspirePrompt(input) {
    const system = [
        'You help a game master find inspiration. The user has given a piece of writing - a story, a poem or song lyrics - to inspire a roleplay. It is not to be retold or quoted, and its events are not to happen in the story.',
        'Read it for what lies under the surface: its images, symbols, emotional tones and themes. Distil them into short motifs a storyteller could echo - a recurring image, a turn of fate, a mood - in a world of their own.',
        'Never quote the text; write every motif in your own words. Answer with JSON only.',
    ].join(' ');
    const prompt = [
        clean(input.title) ? `THE WRITING: ${clean(input.title)}` : 'THE WRITING',
        String(input.text ?? '').slice(0, 8000),
        '',
        'Give five to eight motifs, each a short phrase of your own (under 15 words): images, symbols, tensions and feelings to weave in symbolically.',
        'Answer in this JSON shape: {"motifs":["<motif>"]}',
    ].join('\n');
    return { system, prompt };
}

// -> [motif]
export function readInspiration(json, sourceText = '') {
    const source = clean(sourceText).toLowerCase();
    // A "motif" that copies a long run of the source is a quote: dropped.
    const quotes = (m) => {
        const w = m.toLowerCase().split(' ');
        for (let i = 0; i + 6 <= w.length; i++) if (source.includes(w.slice(i, i + 6).join(' '))) return true;
        return false;
    };
    return texts(isObject(json) ? json.motifs : json, 8).map((m) => cut(m, 120)).filter((m) => !quotes(m));
}

// IDEAS: proactive worldbuilding (§3.4) - frictions, standing quests and
// lore the scene isn't using, turned into proposals.
// input: { dossier, userName, messages, story ({ shape, act, beat, next,
//   aim }), frictions: [text], quests: [{ name, status, type, objectives
//   (count), description }], lore: [{ name, description }] (not in play),
//   agenda: [{ text, inDays }], motifs, dismissed: [text] (turned down
//   before), canonOnly (no new quests and no added detail: happenings and
//   seeds only), gmStyle }
export function buildIdeasPrompt(input) {
    const userName = clean(input.userName) || 'the player';
    const system = [
        'You are the game master of an ongoing roleplay, thinking ahead in private between scenes. Look past the current scene at the world: the frictions between people and factions, the quests standing open, the lore nobody has used yet.',
        'Invent interesting things that could happen and grow out of what is there and what the story is doing now - never at random. Each idea names what it grows out of.',
        rules(userName),
        clean(input.gmStyle) ? `How the user wants this story run - follow it: ${cut(input.gmStyle, 600)}` : '',
    ].filter(Boolean).join(' ');
    const parts = [clean(input.dossier), '', 'THE LATEST CHAT', recentText(list(input.messages).slice(-6), userName)];
    const story = storyText(input.story);
    if (story) parts.push('', 'WHERE THE STORY IS GOING', story);
    const frictions = texts(input.frictions, 12);
    if (frictions.length) parts.push('', 'FRICTIONS (between people, factions; secrets kept; oaths pending or broken)', ...frictions.map((f) => `- ${f}`));
    const quests = list(input.quests).filter((q) => clean(q?.name));
    if (quests.length) {
        parts.push('', 'QUESTS STANDING OPEN (thin ones could use detail)');
        for (const q of quests.slice(0, 10)) parts.push(`- ${clean(q.name)} (${clean(q.status) || 'open'}${q.type ? `, ${clean(q.type)}` : ''}; ${q.objectives || 0} objectives)${clean(q.description) ? `: ${cut(q.description, 200)}` : ''}`);
    }
    const lore = list(input.lore).filter((l) => clean(l?.name));
    if (lore.length) parts.push('', 'LORE NOT YET IN PLAY (bring some of it in, tied to the story)', ...lore.slice(0, 10).map((l) => `- ${clean(l.name)}${clean(l.description) ? `: ${cut(l.description, 180)}` : ''}`));
    parts.push(...untouchedPart(input.untouched, 'FACTIONS NOT YET IN PLAY (the story has hardly touched them: ground at least one idea in one of these, tied to what the story is doing now, so not every lead goes back to the same faction)'));
    const agenda = list(input.agenda).filter((a) => clean(a?.text));
    if (agenda.length) parts.push('', 'ALREADY ON THE CALENDAR', ...agenda.map((a) => `- ${clean(a.text)} (in ${a.inDays} day${a.inDays === 1 ? '' : 's'})`));
    if (input.motifs?.length) parts.push('', 'MOTIFS FROM THE USER\'S INSPIRATION (echo them symbolically)', input.motifs.map((m) => `- ${clean(m)}`).join('\n'));
    const dismissed = texts(input.dismissed, 20);
    if (dismissed.length) parts.push('', 'TURNED DOWN BEFORE (do not propose these or anything like them)', ...dismissed.map((d) => `- ${d}`));
    const canon = input.canonOnly === true;
    parts.push(
        '',
        'YOUR IDEAS',
        canon
            ? 'This setting is fixed canon: invent no new quests and add no detail to existing ones. Give only happenings and seeds.'
            : 'At most two of each kind; fewer is fine, and none of a kind is fine. A quest is a new potential quest tied to the current story (it starts not yet taken up): something definite to do and a way to finish it, opened by someone in THE LATEST CHAT, named in its ties. A conversation, a mood, a rumour or a backstory is no quest; usually there is none. An enrichment adds lore, a complication or objectives to an open quest above. ',
        'A happening is something set for a later in-game day (one to fourteen days on) that should come up then without disrupting the scene now. A seed is a small thing to plant now so a later beat pays off.',
        'An event is a structured contest or expedition - an arena, a tournament, a dungeon crawl, or a programme (a festival, a trial) - but only when the story itself speaks of one coming ("the tournament at midsummer", "the old mine nobody comes back from") or the place would plainly hold one now. At most one; usually none.',
        'Answer in this JSON shape:',
        `{${canon ? '' : '"quests":[{"name":"<quest name>","description":"<two sentences>","why":"<what it grows out of, by name>","ties":["<names>"]}],"enrich":[{"quest":"<an open quest\'s name>","text":"<the lore or complication>","objectives":["<a new objective>"]}],'}"happenings":[{"text":"<what happens>","in_days":3,"when":"<time of day, or empty>","why":"<what it grows out of>","ties":["<names>"]}],"seeds":[{"text":"<what to plant>","payoff":"<what it pays off later>"}],"events":[{"kind":"arena|tournament|crawl|programme","name":"<its name>","text":"<what it is, where, and who takes part>","in_days":0,"why":"<what in the story points to it>","ties":["<names>"]}]}`,
    );
    return { system, prompt: parts.join('\n') };
}

// -> [idea] (src/planner/model.js addIdeas shape), at most two per kind.
export function readIdeas(json, { canonOnly = false } = {}) {
    if (!isObject(json)) return [];
    const out = [];
    if (!canonOnly) {
        for (const q of list(json.quests).filter((x) => isObject(x) && clean(x.name)).slice(0, 2)) {
            out.push({ kind: 'quest', name: cut(q.name, 80), text: cut(q.description, 500), why: cut(q.why, 200), ties: texts(q.ties, 6) });
        }
        for (const e of list(json.enrich).filter((x) => isObject(x) && clean(x.quest) && clean(x.text)).slice(0, 2)) {
            out.push({ kind: 'enrich', target: cut(e.quest, 80), text: cut(e.text, 500), objectives: texts(e.objectives, 3).map((o) => cut(o, 160)) });
        }
    }
    for (const h of list(json.happenings).filter((x) => isObject(x) && clean(x.text)).slice(0, 2)) {
        const n = Math.round(Number(h.in_days ?? h.inDays));
        out.push({ kind: 'happening', text: cut(h.text, 300), why: cut(h.why, 200), ties: texts(h.ties, 6), inDays: Number.isFinite(n) ? Math.min(30, Math.max(1, n)) : 3, when: cut(h.when, 40) });
    }
    for (const s of list(json.seeds).filter((x) => isObject(x) && clean(x.text)).slice(0, 2)) {
        out.push({ kind: 'seed', text: cut(s.text, 300), why: cut(s.payoff, 200) });
    }
    for (const e of list(json.events).filter((x) => isObject(x) && clean(x.name) && clean(x.text)).slice(0, 1)) {
        const kind = clean(e.kind).toLowerCase().replace(/^dungeon\s*(crawl)?$/, 'crawl');
        const n = Math.round(Number(e.in_days ?? e.inDays));
        out.push({ kind: 'event', eventKind: ['arena', 'tournament', 'crawl', 'programme'].includes(kind) ? kind : 'programme', name: cut(e.name, 80), text: cut(e.text, 400), why: cut(e.why, 200), ties: texts(e.ties, 6), inDays: Number.isFinite(n) ? Math.min(60, Math.max(0, n)) : 0 });
    }
    return out;
}

// STEER OBJECTS: the people, places and groups the user names in a new
// volume's steer that the library does not have yet - taken out first, with
// the user's own words about them, before anything else reads the steer, so
// the detail the user wrote is kept on the objects themselves.
// input: { steer, known: [name] (the library's), userName }
export function buildSteerObjectsPrompt(input) {
    const userName = clean(input.userName) || 'the player';
    const known = texts(input.known, 400);
    const system = [
        'You read a game master\'s notes for the next part of a roleplay and list the named people, places and groups in them that are not in the world yet. You copy what the notes say about each - you add nothing.',
        `${userName} is the player character: never list them.`,
    ].join(' ');
    const parts = [
        'THE NOTES (the user\'s own words)', String(input.steer ?? '').trim().slice(0, 4000),
        '',
        known.length ? `ALREADY IN THE WORLD (never list these, or another name for one of them)\n${known.join(', ')}` : '',
        '',
        'YOUR TASK',
        'List every person, place and group the notes name with a proper name (or a clear title such as "the Ash Queen") and that is not already in the world. A person is anyone - a protagonist, an antagonist, an ally, a god. A place is anywhere - a city, a temple, a ruin, a room. A group is a faction, an order, a cult, a guild, an army.',
        '- details: everything the notes say about it, as close to the notes\' own words as you can - who they are, what they want, what they look like, what they do in this part of the story. Never add anything the notes do not say. Empty if they say nothing.',
        '- role (people only): protagonist, antagonist, ally or other - as the notes make them.',
        '- inside (places only): the larger place the notes put it in, or empty.',
        'Nothing named and new: empty lists.',
        'Answer in this JSON shape:',
        '{"people":[{"name":"<name>","role":"antagonist","details":"<from the notes>"}],"places":[{"name":"<name>","inside":"<a larger place, or empty>","details":"<from the notes>"}],"groups":[{"name":"<name>","details":"<from the notes>"}]}',
    ].filter((p, i, all) => p !== '' || all[i - 1] !== '');
    return { system, prompt: parts.join('\n') };
}

const STEER_ROLES = ['protagonist', 'antagonist', 'ally', 'other'];

// -> [{ type: 'character' | 'location' | 'faction', name, details, role,
// inside }], without the player character, names the library has (known:
// [{ name, aliases }] through isKnown), or names the notes never use.
export function readSteerObjects(json, { steer = '', userName = '', isKnown = () => false } = {}) {
    if (!isObject(json)) return [];
    const text = String(steer ?? '').toLowerCase();
    const player = clean(userName).toLowerCase();
    const out = [];
    const seen = new Set();
    const take = (type, x) => {
        const name = cut(x?.name, 80);
        const key = name.toLowerCase();
        if (!name || seen.has(key) || key === player || isKnown(name)) return;
        // Only what the user wrote: the name (or its last word, "Maziel" for
        // "Lord Maziel") is in their text.
        const last = key.split(' ').pop();
        if (!text.includes(key) && !(last.length > 3 && text.includes(last))) return;
        seen.add(key);
        out.push({
            type, name, details: cut(x?.details, 1200),
            role: type === 'character' && STEER_ROLES.includes(clean(x?.role).toLowerCase()) ? clean(x.role).toLowerCase() : '',
            inside: type === 'location' ? cut(x?.inside, 80) : '',
        });
    };
    for (const p of list(json.people).slice(0, 12)) take('character', p);
    for (const p of list(json.places).slice(0, 12)) take('location', p);
    for (const g of list(json.groups).slice(0, 8)) take('faction', g);
    return out;
}

// ---- the starter post (an opening for the current scene)

// input: { dossier, userName (the player character), story (storyWords),
//   premise (the outline's), gmStyle, pov (a point-of-view rule, or ''),
//   messages (the chat so far: [{ name, text, isUser }]), wish,
//   rules (the table's own narrator rules - the user's Curator blocks), retry
//   (true when a first answer wrote the player's actions) }
// -> { system, prompt }. The answer is the post itself, in prose.
export function buildStarterPrompt(input) {
    const userName = clean(input.userName) || 'the player character';
    const underWay = list(input.messages).length > 0;
    const system = [
        'You are the narrator of an ongoing roleplay. Write the post that opens the current scene - the first thing the player reads before they act.',
        `${userName} is the player character, played by a human: never write what ${userName} says, does, thinks, feels or decides. Write the world and the other characters; leave ${userName} free to act.`,
        'Use only the people, places and things given; invent no new named ones. People act as they have been shown and know only what they have learned.',
    ].join(' ') + (clean(input.rules) ? `\n\nThe table's own rules for the narrator - follow them:\n${String(input.rules).trim()}` : '');
    const parts = [clean(input.dossier)];
    const story = storyText(input.story);
    if (clean(input.premise)) parts.push('', 'WHAT THE STORY IS ABOUT', clean(input.premise));
    if (story) parts.push('', 'WHERE THE STORY STANDS', story);
    if (underWay) parts.push('', 'THE LATEST CHAT (the new scene follows on from it)', recentText(list(input.messages).slice(-4), userName));
    parts.push(
        '',
        'WRITE THE OPENING POST',
        '- Set the scene through the senses: where this is, the time of day and the weather, what it looks, sounds and smells like.',
        '- Show who is here and what they are doing right now, each acting on their own aims.',
        story ? '- Set up the beat now: put its tension in motion, but do not resolve it.' : '- Put something in motion: a tension, a need or a question the scene is about.',
        `- End on an open moment that calls for ${userName} to act - someone turns to them, something happens, a choice is in front of them. Do not answer it for them.`,
        '- Three to five paragraphs of prose. No title, no headings, no notes, nothing out of character.',
        ...(clean(input.pov) ? [`- ${clean(input.pov)}`] : []),
        ...(clean(input.gmStyle) ? [`- The game master's style: ${cut(input.gmStyle, 400)}`] : []),
        ...(clean(input.wish) ? [`- The user wants: ${cut(input.wish, 400)}`] : []),
        '',
        // Last, where it weighs most: the beat and the chat are full of the
        // player's doings, and a model follows them into narrating them.
        `${input.retry ? `Your last answer wrote what ${userName} did. ` : ''}${userName} does nothing in this post: no action, word, thought or feeling of theirs - not even "${userName} watches". Where the beat is something ${userName} does, write only what leads up to it and leave the doing to them.`,
        'Reply with the post only.',
    );
    return { system, prompt: parts.join('\n') };
}

// The model's post without what it wraps it in: a "Here is..." line, code
// fences, a heading, quotes around the whole. '' when nothing is left.
export function readStarter(raw) {
    let t = String(raw ?? '').replace(/\r\n/g, '\n').trim();
    t = t.replace(/^```[a-z]*\n?|\n?```$/gi, '').trim();
    t = t.replace(/^(?:here(?:'s| is)[^\n]*|sure[^\n]*|opening post[^\n]*|#+[^\n]*)\n+/i, '').trim();
    t = t.replace(/^\*\*[^*\n]{1,60}\*\*\n+/, '').trim();
    if (/^["“][\s\S]*["”]$/.test(t) && !/["“”]/.test(t.slice(1, -1))) t = t.slice(1, -1).trim();
    return t;
}

// Whether a post narrates the player character: a sentence (outside
// dialogue) whose subject is them - their name or first name - followed by
// a verb of their own ("Cyril steps", "Cyril's hand tightens"). Others
// talking to or about them is fine; so is "you" in a second-person post,
// which shows what the player senses. Pure.
export function writesForPlayer(text, player) {
    const full = clean(player);
    const names = [...new Set([full, full.split(' ')[0]].filter((n) => n.length > 1))];
    if (!names.length) return false;
    const prose = String(text ?? '').replace(/["“][^"”]*["”]/g, ' ');
    const who = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    const subject = new RegExp(`(?:^|[.!?…]\\s+|\\n)\\s*(?:${who})(?:'s\\s+\\w+)?\\s+(?!is\\b|was\\b|has\\b|had\\b|are\\b|were\\b|have\\b)\\w+(?:s|ed)\\b`, 'u');
    return subject.test(prose);
}
