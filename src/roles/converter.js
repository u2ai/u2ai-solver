/**
 * @file src/roles/converter.js
 * @module roles/converter
 * @purpose The prompt of the converter: one format of a document into another.
 *
 *   The house converts the formats of a document without the model: markdown, html,
 *   latex, mathml and katex are spellings of the same thing, and the conversion
 *   between them is exact. So the work of the converter is *not* to convert — the
 *   harness does that — but to convert what the harness cannot: the parts of a
 *   document that are prose, the meaning of a table, the reading of a formula that
 *   has no exact spelling.
 *
 *   The answer of the converter says what was converted, what was kept and what
 *   was lost. A silent loss is a lie about the document.
 *
 * @depends none
 * @usedBy roles/index
 * @exports CONVERTER_SCHEMA, converterPrompt, shapeConversion, convertDocument
 * @ai.tags roles, formats, conversion
 * @ai.hint pure
 */

/** The schema of the answer of the converter. */
export const CONVERTER_SCHEMA = Object.freeze({
    type: 'object',
    properties: {
        format: {
            type: 'string',
            enum: ['md', 'html', 'latex', 'mathml', 'katex', 'text'],
            description: 'The format the answer is written in.',
        },
        content: {
            type: 'string',
            description: 'The converted document, in the format that is named.',
        },
        kept: {
            type: 'array',
            description: 'The parts of the document that came through unchanged.',
            items: { type: 'string' },
        },
        changed: {
            type: 'array',
            description: 'The parts of the document that the conversion changed, and how.',
            items: { type: 'string' },
        },
        lost: {
            type: 'array',
            description: 'The parts of the document that the format cannot carry.',
            items: { type: 'string' },
        },
    },
    required: ['format', 'content', 'kept', 'changed', 'lost'],
    additionalProperties: false,
});

/**
 * The prompt of the converter.
 * @param {{ task?: string, from?: string|null, to?: string|null, contextText?: string,
 *           language?: string|null }} [options]
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function converterPrompt({ task = '', from = null, to = null, contextText = '', language = null } = {}) {
    const lines = [
        'Convert the document into the format that is named.',
        'The mathematics of the document keeps its exact spelling: a formula goes into LaTeX, and it comes back unchanged.',
        'Keep the meaning of the document: the links, the lists, the tables and the code blocks survive the conversion.',
        'Say what the conversion lost. A format that cannot carry a part of the document says so instead of dropping it silently.',
    ];
    if (from) lines.push(`The document is in ${from}.`);
    if (to) lines.push(`The answer must be in ${to}.`);
    if (language && language !== 'auto') lines.push(`Answer in ${language}.`);
    if (String(task ?? '').trim()) lines.push('', `Task: ${String(task).trim()}`);
    if (String(contextText ?? '').trim()) lines.push('', 'Context:', String(contextText).trim());
    return lines.join('\n');
}

/**
 * The shape of the answer of the converter.
 * @param {object|null} data
 * @returns {object}
 * @exports
 * @ai.hint pure
 */
export function shapeConversion(data) {
    const source = data && typeof data === 'object' ? data : {};
    const list = (value) => (Array.isArray(value) ? value.map(String).filter(Boolean) : []);
    const format = ['md', 'html', 'latex', 'mathml', 'katex', 'text'].includes(source.format)
        ? source.format
        : 'md';
    return {
        format,
        content: typeof source.content === 'string' ? source.content : '',
        kept: list(source.kept),
        changed: list(source.changed),
        lost: list(source.lost),
    };
}

/**
 * Run the converter over a document.
 * @param {{ ask: Function, task?: string, from?: string|null, to?: string|null,
 *           contextText?: string, language?: string|null }} request
 * @returns {Promise<object>}
 * @exports
 * @ai.hint io
 */
export async function convertDocument({ ask, task = '', from = null, to = null, contextText = '', language = null } = {}) {
    const answer = await ask({
        prompt: converterPrompt({ task, from, to, contextText, language }),
        schema: CONVERTER_SCHEMA,
        schemaName: 'conversion',
    });
    return { ...answer, conversion: shapeConversion(answer?.data) };
}
