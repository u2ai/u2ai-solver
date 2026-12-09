/**
 * @file src/roles/encoder.js
 * @module roles/encoder
 * @purpose The prompt of the encoder: data written in a named format.
 *
 *   The encoder writes data in the format that is asked for: JSON, JSON5, JSON6,
 *   JSOX, TOON or YAML. The formats of the house are the ones the shared package
 *   knows, and the encoder keeps every value that the format can carry.
 *
 *   The encoder says what it could not write: a value that the format cannot hold
 *   is named, not dropped.
 *
 * @depends none
 * @usedBy roles/index
 * @exports ENCODER_SCHEMA, encoderPrompt, shapeEncoding, encodeData
 * @ai.tags roles, encoding, data
 * @ai.hint pure
 */

/** The schema of the answer of the encoder. */
export const ENCODER_SCHEMA = Object.freeze({
    type: 'object',
    properties: {
        format: {
            type: 'string',
            enum: ['json', 'json5', 'json6', 'jsox', 'toon', 'yaml'],
            description: 'The format the data is written in.',
        },
        data: {
            type: 'string',
            description: 'The data, written in the format that is named.',
        },
        dropped: {
            type: 'array',
            description: 'The values that the format could not carry.',
            items: { type: 'string' },
        },
        notes: {
            type: 'array',
            description: 'What the reader of the data should know.',
            items: { type: 'string' },
        },
    },
    required: ['format', 'data', 'dropped', 'notes'],
    additionalProperties: false,
});

/**
 * The prompt of the encoder.
 * @param {{ task?: string, to?: string|null, contextText?: string }} [options]
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function encoderPrompt({ task = '', to = null, contextText = '' } = {}) {
    const lines = [
        'Write the data in the format that is named.',
        'Keep every value that the format can carry: a number stays a number, a string stays a string.',
        'Name the values that the format cannot hold instead of dropping them.',
        'Give the data and nothing else around it.',
    ];
    if (to) lines.push(`The format is ${to}.`);
    if (String(task ?? '').trim()) lines.push('', `Task: ${String(task).trim()}`);
    if (String(contextText ?? '').trim()) lines.push('', 'Context:', String(contextText).trim());
    return lines.join('\n');
}

/**
 * The shape of the answer of the encoder.
 * @param {object|null} data
 * @returns {object}
 * @exports
 * @ai.hint pure
 */
export function shapeEncoding(data) {
    const source = data && typeof data === 'object' ? data : {};
    const list = (value) => (Array.isArray(value) ? value.map(String).filter(Boolean) : []);
    const format = ['json', 'json5', 'json6', 'jsox', 'toon', 'yaml'].includes(source.format)
        ? source.format
        : 'json';
    return {
        format,
        data: typeof source.data === 'string' ? source.data : '',
        dropped: list(source.dropped),
        notes: list(source.notes),
    };
}

/**
 * Run the encoder over the data of a task.
 * @param {{ ask: Function, task?: string, to?: string|null, contextText?: string }} request
 * @returns {Promise<object>}
 * @exports
 * @ai.hint io
 */
export async function encodeData({ ask, task = '', to = null, contextText = '' } = {}) {
    const answer = await ask({
        prompt: encoderPrompt({ task, to, contextText }),
        schema: ENCODER_SCHEMA,
        schemaName: 'encoding',
    });
    return { ...answer, encoding: shapeEncoding(answer?.data) };
}
