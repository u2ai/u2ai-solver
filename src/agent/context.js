/**
 * @file src/agent/context.js
 * @module agent/context
 * @purpose The context of a run: what it already knows, and what it learned.
 *
 *   The context is the memory of one run: the facts it found, the answers it got,
 *   and the brief that the roles read before their first request.
 *
 *   The brief is the part that matters: a role that starts with an empty head reads
 *   the project again and asks the model the questions that were already answered.
 *   So the brief is short, it names the facts, and it is written in the words of the
 *   run.
 *
 * @depends @u2ai/shared/house
 * @usedBy cli, roles/index
 * @exports createContext, formatBrief
 * @ai.tags context, agent
 * @ai.hint io
 */

const textOf = (value) => (typeof value === 'string' ? value : '');

/**
 * Format the facts of a context into the brief of the roles.
 *
 * The brief is bounded: it is the head of the run, not its diary. A brief that
 * grows without a bound costs the tokens of every turn of every role.
 *
 * @param {{ facts?: object[], notes?: string[], maxChars?: number }} context
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function formatBrief(context, { maxChars = 4000 } = {}) {
    const facts = Array.isArray(context?.facts) ? context.facts : [];
    const notes = Array.isArray(context?.notes) ? context.notes : [];
    const lines = [];
    for (const fact of facts) {
        const key = textOf(fact?.key);
        const value = textOf(fact?.value);
        if (!key.trim()) continue;
        lines.push(`- ${key}: ${value || '(the value is empty)'}`);
    }
    for (const note of notes) {
        const text = textOf(note);
        if (text.trim()) lines.push(`- ${text.trim()}`);
    }
    if (!lines.length) return '';
    const brief = lines.join('\n');
    return brief.length > maxChars ? `${brief.slice(0, maxChars)}\n(the brief is cut)` : brief;
}

/**
 * Create the context of a run.
 *
 * The context lives in the memory of the run and dies with it: a new run starts
 * with a clean head, and an old run never gets in the way of a new one.
 *
 * @param {{ runId?: string, root?: string, maxBriefChars?: number }} [options]
 * @returns {{
 *   brief: Function, note: Function, answer: Function, fact: Function,
 *   facts: Function, notes: Function, size: Function,
 * }}
 * @exports
 * @ai.hint pure
 */
export function createContext({ maxBriefChars = 4000 } = {}) {
    const facts = new Map();
    const notes = [];
    const answers = [];

    /**
     * The brief of the context: what the roles read before their first request.
     * @returns {string}
     * @ai.hint pure
     */
    const brief = () => formatBrief({ facts: [...facts.values()], notes }, { maxChars: maxBriefChars });

    /**
     * Add a note of the run.
     * @param {string} text
     * @returns {void}
     * @ai.hint pure
     */
    const note = (text) => {
        const body = textOf(text).trim();
        if (body) notes.push(body);
    };

    /**
     * Add a fact of the run: a named value that the later roles read.
     * @param {string} key
     * @param {string} value
     * @returns {void}
     * @ai.hint pure
     */
    const fact = (key, value) => {
        const name = textOf(key).trim();
        if (!name) return;
        facts.set(name, { key: name, value: textOf(value) });
    };

    /**
     * Remember an answer of the run.
     * @param {string} text
     * @returns {void}
     * @ai.hint pure
     */
    const answer = (text) => {
        const body = textOf(text).trim();
        if (body) answers.push(body);
    };

    return {
        brief,
        note,
        fact,
        answer,
        facts: () => [...facts.values()],
        notes: () => [...notes],
        size: () => ({ facts: facts.size, notes: notes.length, answers: answers.length }),
    };
}
