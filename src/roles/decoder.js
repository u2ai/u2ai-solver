/**
 * @file src/roles/decoder.js
 * @module roles/decoder
 * @purpose The prompt of the decoder: the data of a format, read out of it.
 *
 *   The decoder reads data that is written in a format of the house and says what
 *   the data says. The formats are the ones the shared package knows: JSON, JSON5,
 *   JSON6, JSOX, TOON and YAML.
 *
 *   The decoder names the part of the text it could not read. A data set that is
 *   broken in the middle is still read up to that point, and the place of the
 *   break is named.
 *
 * @depends none
 * @usedBy roles/index
 * @exports DECODER_SCHEMA, decoderPrompt, shapeDecoding, decodeData
 * @ai.tags roles, decoding, data
 * @ai.hint pure
 */

/** The schema of the answer of the decoder. */
export const DECODER_SCHEMA = Object.freeze({
    type: 'object',
    properties: {
        format: {
            type: 'string',
            enum: ['json', 'json5', 'json6', 'jsox', 'toon', 'yaml'],
            description: 'The format the data was read from.',
        },
        data: {
            type: 'object',
            description: 'The data, read into the plain values.',
        },
        keys: {
            type: 'array',
            description: 'The names of the fields of the data.',
            items: { type: 'string' },
        },
        broken: {
            type: 'array',
            description: 'The parts of the text that could not be read, and where they are.',
            items: { type: 'string' },
        },
        notes: {
            type: 'array',
            description: 'What the reader of the data should know.',
            items: { type: 'string' },
        },
    },
    required: ['format', 'data', 'keys', 'broken', 'notes'],
    additionalProperties: false,
});

/**
 * The prompt of the decoder.
 * @param {{ task?: string, from?: string|null, contextText?: string }} [options]
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function decoderPrompt({ task = '', from = null, contextText = '' } = {}) {
    const lines = [
        'Read the data of the format that is named and say what it says.',
        'Give the plain values: a number stays a number, a list stays a list.',
        'Name the part of the text that could not be read, and where it is.',
    ];
    if (from) lines.push(`The data is in ${from}.`);
    if (String(task ?? '').trim()) lines.push('', `Task: ${String(task).trim()}`);
    if (String(contextText ?? '').trim()) lines.push('', 'Context:', String(contextText).trim());
    return lines.join('\n');
}

/**
 * The shape of the answer of the decoder.
 * @param {object|null} data
 * @returns {object}
 * @exports
 * @ai.hint pure
 */
export function shapeDecoding(data) {
    const source = data && typeof data === 'object' ? data : {};
    const list = (value) => (Array.isArray(value) ? value.map(String).filter(Boolean) : []);
    const format = ['json', 'json5', 'json6', 'jsox', 'toon', 'yaml'].includes(source.format)
        ? source.format
        : 'json';
    const payload = source.data && typeof source.data === 'object' && !Array.isArray(source.data)
        ? source.data
        : (Array.isArray(source.data) ? { items: source.data } : {});
    const keys = list(source.keys).length ? list(source.keys) : Object.keys(payload);
    return {
        format,
        data: payload,
        keys,
        broken: list(source.broken),
        notes: list(source.notes),
    };
}

/**
 * Run the decoder over the data of a task.
 * @param {{ ask: Function, task?: string, from?: string|null, contextText?: string }} request
 * @returns {Promise<object>}
 * @exports
 * @ai.hint io
 */
export async function decodeData({ ask, task = '', from = null, contextText = '' } = {}) {
    const answer = await ask({
        prompt: decoderPrompt({ task, from, contextText }),
        schema: DECODER_SCHEMA,
        schemaName: 'decoding',
    });
    return { ...answer, decoding: shapeDecoding(answer?.data) };
}
