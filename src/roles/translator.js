/**
 * @file src/roles/translator.js
 * @module roles/translator
 * @purpose The prompt of the translator: a text in another language.
 *
 *   The translator is the house's answer to the question of a translation service:
 *   the text goes in one language and comes out in another, and nothing else is
 *   added to it.
 *
 *   Two rules keep the translation honest. The words of the original that have no
 *   counterpart are kept and marked, because a translator that invents a word loses
 *   the meaning. And the formatting of the original survives: the code, the links
 *   and the formulas are not translated, they are carried.
 *
 * @depends none
 * @usedBy roles/index
 * @exports TRANSLATOR_SCHEMA, translatorPrompt, shapeTranslation, translateText
 * @ai.tags roles, translation
 * @ai.hint pure
 */

/** The schema of the answer of the translator. */
export const TRANSLATOR_SCHEMA = Object.freeze({
    type: 'object',
    properties: {
        text: {
            type: 'string',
            description: 'The translated text, and nothing else.',
        },
        language: {
            type: 'string',
            description: 'The language of the answer.',
        },
        sourceLanguage: {
            type: 'string',
            description: 'The language of the original text.',
        },
        untranslated: {
            type: 'array',
            description: 'The words of the original that were kept as they were, and why.',
            items: {
                type: 'object',
                properties: {
                    term: { type: 'string', description: 'The word of the original.' },
                    reason: { type: 'string', description: 'Why the word was not translated.' },
                },
                required: ['term', 'reason'],
                additionalProperties: false,
            },
        },
        notes: {
            type: 'array',
            description: 'What the translation could not carry over.',
            items: { type: 'string' },
        },
    },
    required: ['text', 'language', 'sourceLanguage', 'untranslated', 'notes'],
    additionalProperties: false,
});

/**
 * The prompt of the translator.
 * @param {{ task?: string, to?: string|null, from?: string|null, contextText?: string }} [options]
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function translatorPrompt({ task = '', to = null, from = null, contextText = '' } = {}) {
    const lines = [
        'Translate the text. Give the translation and nothing else.',
        'Keep the formatting of the original: the code, the links and the formulas are carried, not translated.',
        'A word with no counterpart is kept as it is and named in the list — a word that is invented loses the meaning.',
    ];
    if (to && to !== 'auto') lines.push(`Translate into ${to}.`);
    if (from && from !== 'auto') lines.push(`The original is in ${from}.`);
    if (String(task ?? '').trim()) lines.push('', `Task: ${String(task).trim()}`);
    if (String(contextText ?? '').trim()) lines.push('', 'Context:', String(contextText).trim());
    return lines.join('\n');
}

/**
 * The shape of the answer of the translator.
 * @param {object|null} data
 * @returns {object}
 * @exports
 * @ai.hint pure
 */
export function shapeTranslation(data) {
    const source = data && typeof data === 'object' ? data : {};
    const untranslated = [];
    for (const item of Array.isArray(source.untranslated) ? source.untranslated : []) {
        if (!item || typeof item !== 'object') continue;
        const term = typeof item.term === 'string' ? item.term : '';
        if (!term.trim()) continue;
        untranslated.push({ term, reason: typeof item.reason === 'string' ? item.reason : '' });
    }
    return {
        text: typeof source.text === 'string' ? source.text : '',
        language: typeof source.language === 'string' ? source.language : '',
        sourceLanguage: typeof source.sourceLanguage === 'string' ? source.sourceLanguage : '',
        untranslated,
        notes: Array.isArray(source.notes) ? source.notes.map(String).filter(Boolean) : [],
    };
}

/**
 * Run the translator over a text.
 * @param {{ ask: Function, task?: string, to?: string|null, from?: string|null, contextText?: string }} request
 * @returns {Promise<object>}
 * @exports
 * @ai.hint io
 */
export async function translateText({ ask, task = '', to = null, from = null, contextText = '' } = {}) {
    const answer = await ask({
        prompt: translatorPrompt({ task, to, from, contextText }),
        schema: TRANSLATOR_SCHEMA,
        schemaName: 'translation',
    });
    return { ...answer, translation: shapeTranslation(answer?.data) };
}
