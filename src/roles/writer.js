/**
 * @file src/roles/writer.js
 * @module roles/writer
 * @purpose The prompt of the writer: the answer, written out.
 *
 *   The writer writes what the run has found: the answer of the user, in the
 *   format that is named, with the sources it came from.
 *
 *   The writer adds nothing of its own. A sentence that is not in the material and
 *   not in the task is a sentence the reader will believe and the writer cannot
 *   defend.
 *
 * @depends none
 * @usedBy roles/index
 * @exports WRITER_SCHEMA, writerPrompt, shapeWriting, writeAnswer
 * @ai.tags roles, writing
 * @ai.hint pure
 */

/** The schema of the answer of the writer. */
export const WRITER_SCHEMA = Object.freeze({
    type: 'object',
    properties: {
        format: {
            type: 'string',
            enum: ['md', 'html', 'latex', 'mathml', 'katex', 'text'],
            description: 'The format the answer is written in.',
        },
        answer: {
            type: 'string',
            description: 'The answer, written in the format that is named.',
        },
        sources: {
            type: 'array',
            description: 'The paths the answer came from.',
            items: { type: 'string' },
        },
        open: {
            type: 'array',
            description: 'The questions the material did not answer.',
            items: { type: 'string' },
        },
    },
    required: ['format', 'answer', 'sources', 'open'],
    additionalProperties: false,
});

/**
 * The prompt of the writer.
 * @param {{ task?: string, to?: string|null, contextText?: string, language?: string|null }} [options]
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function writerPrompt({ task = '', to = null, contextText = '', language = null } = {}) {
    const lines = [
        'Write the answer of the user.',
        'Use the material and nothing else: a sentence that is not in the material and not in the task is a sentence you cannot defend.',
        'Name the questions the material did not answer instead of guessing them.',
    ];
    if (to) lines.push(`The answer must be in ${to}.`);
    if (language && language !== 'auto') lines.push(`Answer in ${language}.`);
    if (String(task ?? '').trim()) lines.push('', `Task: ${String(task).trim()}`);
    if (String(contextText ?? '').trim()) lines.push('', 'Material:', String(contextText).trim());
    return lines.join('\n');
}

/**
 * The shape of the answer of the writer.
 * @param {object|null} data
 * @returns {object}
 * @exports
 * @ai.hint pure
 */
export function shapeWriting(data) {
    const source = data && typeof data === 'object' ? data : {};
    const list = (value) => (Array.isArray(value) ? value.map(String).filter(Boolean) : []);
    const format = ['md', 'html', 'latex', 'mathml', 'katex', 'text'].includes(source.format)
        ? source.format
        : 'md';
    return {
        format,
        answer: typeof source.answer === 'string' ? source.answer : '',
        sources: list(source.sources),
        open: list(source.open),
    };
}

/**
 * Run the writer over the material of a run.
 * @param {{ ask: Function, task?: string, to?: string|null, contextText?: string,
 *           language?: string|null }} request
 * @returns {Promise<object>}
 * @exports
 * @ai.hint io
 */
export async function writeAnswer({ ask, task = '', to = null, contextText = '', language = null } = {}) {
    const answer = await ask({
        prompt: writerPrompt({ task, to, contextText, language }),
        schema: WRITER_SCHEMA,
        schemaName: 'writing',
    });
    return { ...answer, writing: shapeWriting(answer?.data) };
}
