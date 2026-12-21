import type { EntityKind } from '@/features/model';
import type { ExtractedRelation, WorldGraph } from './types';

/**
 * Heuristic entity extraction for a seed the built-in engine has no bundled
 * knowledge of: capitalised phrases become entities, their kind is guessed from
 * the words around them, and two entities mentioned in one sentence are related.
 * ponytail: good enough to make any pasted story come alive without a model;
 * the LLM engine replaces it when a key is set.
 */

const MAX_ENTITIES = 40;
const MAX_RELATIONS = 80;

const ORGANIZATION_WORDS = /\b(association|authority|board|bureau|coalition|committee|company|corp|corporation|council|department|foundation|group|inc|institute|lab|labs|league|ministry|mutual|office|party|union|university|agency|bank|club|federation|fund|guild|network|press|times|tribune|ledger|herald|gazette|chronicle|post|news|compute|cloud|holdings|ltd|llc|plc|trust|school|hospital|church|team|studios?|airlines?|railways?)\b/i;
const PLACE_WORDS = /\b(city|district|island|point|town|street|avenue|bay|harbou?r|valley|county|ward|quarter|river|bridge|square|park|coast|region|province|state|village|port|hill|lake|mountain|north|south|east|west|bank)\b/i;
/** Words right after a name that mark it as a place ("the Greenfield ground"). */
const PLACE_NEARBY_WORDS = /\b(ground|stadium|arena|venue|neighbou?rhood|suburb|waterfront|campus|ward|district|borough|county|island|valley)\b/i;
const EVENT_WORDS = /\b(vote|election|summit|strike|storm|release|launch|hearing|trial|festival|match|final|referendum|deadline|solstice|conference|protest|merger|ipo)\b/i;
const ASSET_WORDS = /\b(model|lamp|letter|bill|act|report|plan|charge|tram|fund|token|bond|app|platform|product|protocol|contract|patent|study|petition)\b/i;
const PERSON_TITLES = /\b(mr|mrs|ms|dr|prof|professor|mayor|councillor|councilman|senator|minister|president|chief|ceo|director|judge|captain|inspector|old|sir|dame)\b/i;
/** Role nouns that precede a name in prose ("Striker Jonah Reyes") and are not part of it. */
const ROLE_WORDS = new Set(['Striker', 'Chairman', 'Chairwoman', 'Chair', 'Leader', 'Director', 'Manager', 'Professor', 'Mayor', 'Councillor', 'Councilman', 'Senator', 'Minister', 'President', 'Captain', 'Inspector', 'Officer', 'Coach', 'Doctor', 'Dr', 'Judge', 'Reverend', 'Engineer', 'Restaurateur', 'Journalist', 'Editor', 'Chief', 'Governor', 'General', 'Commissioner', 'Spokesperson', 'Analyst', 'Founder', 'Old']);
const STOP_WORDS = new Set(['The', 'A', 'An', 'In', 'On', 'At', 'By', 'For', 'From', 'With', 'And', 'But', 'Or', 'Of', 'To', 'As', 'It', 'Its', 'He', 'She', 'They', 'We', 'His', 'Her', 'Their', 'This', 'That', 'These', 'Those', 'When', 'While', 'After', 'Before', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'Chapter', 'Every', 'Chief', 'Old', 'Dr', 'Professor', 'Mayor', 'Councillor', 'Exclusive', 'Notice']);

/** Candidate phrases: runs of capitalised words, allowing one lowercase joiner ("of", "the", "-"). */
const PHRASE_PATTERN = /\b(?:[A-Z][\w'’-]*)(?:\s+(?:of|the|de|van|von|al)\s+[A-Z][\w'’-]*|\s+[A-Z][\w'’-]*)*/g;

interface Mention {
    readonly name: string;
    readonly sentence: number;
    readonly context: string;
}

function splitSentences(text: string): string[] {
    return text
        .replace(/\s+/g, ' ')
        .split(/(?<=[.!?])\s+(?=[A-Z“"])/)
        .map((sentence) => sentence.trim())
        .filter(Boolean);
}

function stripLeadingStopWords(phrase: string): string {
    const words = phrase.split(' ');
    while (words.length > 1 && (STOP_WORDS.has(words[0]) || ROLE_WORDS.has(words[0]))) words.shift();
    return words.join(' ');
}

function guessKind(name: string, context: string): EntityKind {
    const start = context.indexOf(name);
    const nearby = context.slice(Math.max(0, start - 60), start + name.length + 60);
    const rightAfter = context.slice(start + name.length, start + name.length + 12);
    if (ORGANIZATION_WORDS.test(name)) return 'organization';
    if (PLACE_WORDS.test(name) || PLACE_NEARBY_WORDS.test(rightAfter)) return 'place';
    if (EVENT_WORDS.test(name)) return 'event';
    if (ASSET_WORDS.test(name)) return 'asset';
    if (PERSON_TITLES.test(nearby) || /\b(said|wrote|announced|warned|argued|insists|told|asked|called|replied)\b/i.test(nearby)) return 'person';
    return name.split(' ').length >= 2 ? 'person' : 'topic';
}

export function slug(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

/**
 * Extracts a world graph from free text. Deterministic; no randomness.
 * @param seed - the story
 * @param question - the scenario question, used to bias stance keywords
 */
export function extractWorldGraph(seed: string, question: string): WorldGraph {
    const sentences = splitSentences(seed);
    const mentions: Mention[] = [];
    sentences.forEach((sentence, index) => {
        for (const match of sentence.matchAll(PHRASE_PATTERN)) {
            const name = stripLeadingStopWords(match[0]).replace(/[’']s$/, '').trim();
            if (name.length < 3 || STOP_WORDS.has(name)) continue;
            if (!/[a-z]/.test(name) && name.length < 5) continue;
            mentions.push({ name, sentence: index, context: sentence });
        }
    });

    // Rank by mention count; a two-word name that extends a one-word name wins ("Dana Okafor" over "Okafor").
    const counts = new Map<string, Mention[]>();
    for (const mention of mentions) {
        const list = counts.get(mention.name) ?? [];
        list.push(mention);
        counts.set(mention.name, list);
    }
    const names = [...counts.keys()];
    const canonical = new Map<string, string>();
    for (const name of names) {
        const longer = names.find((other) => other !== name && other.split(' ').length > name.split(' ').length && other.split(' ').includes(name));
        canonical.set(name, longer ?? name);
    }
    const merged = new Map<string, Mention[]>();
    for (const [name, list] of counts) {
        const key = canonical.get(name) ?? name;
        merged.set(key, [...(merged.get(key) ?? []), ...list]);
    }

    const ranked = [...merged.entries()]
        .sort((a, b) => b[1].length - a[1].length || a[1][0].sentence - b[1][0].sentence)
        .slice(0, MAX_ENTITIES);
    const maxCount = ranked[0]?.[1].length ?? 1;
    const questionWords = new Set(question.toLowerCase().match(/[a-z]{5,}/g) ?? []);

    const entities = ranked.map(([name, list]) => {
        const context = list[0].context;
        const kind = guessKind(name, context);
        const sentiment = scoreSentiment(list.map((mention) => mention.context).join(' '), questionWords);
        return {
            id: slug(name),
            name,
            kind,
            summary: context.length > 160 ? `${context.slice(0, 157)}…` : context,
            influence: 0.3 + 0.7 * (list.length / maxCount),
            stance: sentiment,
        };
    });

    const idByName = new Map(entities.map((entity) => [entity.name, entity.id]));
    const relationKeys = new Set<string>();
    const relations: ExtractedRelation[] = [];
    for (const [name, list] of ranked) {
        for (const mention of list) {
            const others = ranked.filter(([other, otherList]) => other !== name && otherList.some((candidate) => candidate.sentence === mention.sentence));
            for (const [other] of others) {
                const source = idByName.get(name);
                const target = idByName.get(other);
                if (!source || !target) continue;
                const key = [source, target].sort().join('|');
                if (relationKeys.has(key) || relations.length >= MAX_RELATIONS) continue;
                relationKeys.add(key);
                relations.push({ id: `rel-${key}`, source, target, label: relationLabel(mention.context, name, other), weight: 0.5 });
            }
        }
    }
    return { entities, relations };
}

/**
 * Resolves an extracted name to an existing entity: exact, case-insensitive, or
 * one name containing the other ("Okafor" → "Dana Okafor", "Transit Authority"
 * → "Harbor Transit Authority"). ponytail: string matching; the LLM engine
 * resolves aliases by meaning.
 */
export function matchEntityName(name: string, candidates: ReadonlyArray<{ readonly id: string; readonly name: string }>): string | undefined {
    const needle = name.toLowerCase();
    const exact = candidates.find((candidate) => candidate.name.toLowerCase() === needle);
    if (exact) return exact.id;
    const partial = candidates.filter((candidate) => {
        const existing = candidate.name.toLowerCase();
        return needle.length >= 4 && (existing.includes(needle) || needle.includes(existing));
    });
    return partial.length === 1 ? partial[0].id : undefined;
}

/** The verb phrase between two names in a sentence, or a neutral label. */
function relationLabel(sentence: string, first: string, second: string): string {
    const start = sentence.indexOf(first);
    const end = sentence.indexOf(second);
    if (start === -1 || end === -1) return 'mentioned with';
    const [from, to] = start < end ? [start + first.length, end] : [end + second.length, start];
    const between = sentence.slice(from, to).replace(/[,;:“”"()]/g, ' ').replace(/\s+/g, ' ').trim();
    const words = between.split(' ').filter(Boolean);
    if (words.length === 0 || words.length > 6) return 'mentioned with';
    return words.join(' ').toLowerCase();
}

const POSITIVE = /\b(support|back|welcome|praise|petition|call(ed)? for|in favou?r|cheer|celebrate|approve|gather|signatures|hope|benefit|cut|improve|fund|love)\b/i;
const NEGATIVE = /\b(oppos|against|warn|strike|refuse|reject|criticis|question|delay|empty|kill|fail|risk|lag|concern|protest|sceptic|skeptic|never)\b/i;

function scoreSentiment(text: string, questionWords: ReadonlySet<string>): number {
    let score = 0;
    if (POSITIVE.test(text)) score += 0.45;
    if (NEGATIVE.test(text)) score -= 0.45;
    const overlap = (text.toLowerCase().match(/[a-z]{5,}/g) ?? []).filter((word) => questionWords.has(word)).length;
    return Math.max(-0.9, Math.min(0.9, score + Math.min(0.2, overlap * 0.05)));
}
