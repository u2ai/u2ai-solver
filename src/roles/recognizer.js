/**
 * @file src/roles/recognizer.js
 * @module roles/recognizer
 * @purpose The prompt of the recognizer: what a picture says.
 *
 *   The recognizer is the eye of the solver. It reads a picture and names what is
 *   in it: the words on it, the objects, the geometry of the page.
 *
 *   The picture travels in the request as itself, so the model sees it and does not
 *   read a wall of base64. The answer is the reading: the text, the objects, the
 *   layout, and the confidence of the reading — a word it is not sure of is
 *   marked, not guessed.
 *
 * @depends none
 * @usedBy roles/index
 * @exports RECOGNIZER_SCHEMA, recognizerPrompt, shapeRecognition, recognizePicture
 * @ai.tags roles, recognition, vision
 * @ai.hint pure
 */

/** The schema of the answer of the recognizer. */
export const RECOGNIZER_SCHEMA = Object.freeze({
    type: 'object',
    properties: {
        kind: {
            type: 'string',
            enum: ['text', 'formula', 'diagram', 'photo', 'ui', 'chart', 'other'],
            description: 'What the picture shows.',
        },
        text: {
            type: 'string',
            description: 'The text of the picture, exactly as it is written. Empty when the picture has no text.',
        },
        objects: {
            type: 'array',
            description: 'What is in the picture: the objects, the parts, the elements of the page.',
            items: { type: 'string' },
        },
        math: {
            type: 'array',
            description: 'The formulas of the picture, in LaTeX.',
            items: { type: 'string' },
        },
        summary: {
            type: 'string',
            description: 'One sentence about what the picture shows.',
        },
        confidence: {
            type: 'string',
            enum: ['high', 'medium', 'low', 'unknown'],
            description: 'How sure the reading is.',
        },
        notes: {
            type: 'array',
            description: 'What could not be read, and why.',
            items: { type: 'string' },
        },
    },
    required: ['kind', 'text', 'objects', 'math', 'summary', 'confidence', 'notes'],
    additionalProperties: false,
});

/**
 * The prompt of the recognizer.
 * @param {{ task?: string, contextText?: string, language?: string|null }} [options]
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function recognizerPrompt({ task = '', contextText = '', language = null } = {}) {
    const lines = [
        'Read the picture. Say what it shows.',
        'Write the text exactly as it is written, with its case, its punctuation and its line breaks.',
        'A formula of the picture goes into LaTeX, and nothing else.',
        'When a word is not certain, say so in the notes and leave the reading empty: a wrong word is worse than no word.',
    ];
    if (language && language !== 'auto') lines.push(`Answer in ${language}.`);
    if (String(task ?? '').trim()) lines.push('', `The question of the user: ${String(task).trim()}`);
    if (String(contextText ?? '').trim()) lines.push('', 'Context:', String(contextText).trim());
    return lines.join('\n');
}

/**
 * The shape of the answer of the recognizer.
 * @param {object|null} data
 * @returns {object}
 * @exports
 * @ai.hint pure
 */
export function shapeRecognition(data) {
    const source = data && typeof data === 'object' ? data : {};
    const list = (value) => (Array.isArray(value) ? value.map(String).filter(Boolean) : []);
    const kind = ['text', 'formula', 'diagram', 'photo', 'ui', 'chart', 'other'].includes(source.kind)
        ? source.kind
        : 'other';
    const confidence = ['high', 'medium', 'low', 'unknown'].includes(source.confidence)
        ? source.confidence
        : 'unknown';
    return {
        kind,
        text: typeof source.text === 'string' ? source.text : '',
        objects: list(source.objects),
        math: list(source.math),
        summary: typeof source.summary === 'string' ? source.summary : '',
        confidence,
        notes: list(source.notes),
    };
}

/**
 * Run the recognizer over a picture.
 * @param {{ ask: Function, task?: string, contextText?: string, language?: string|null }} request
 * @returns {Promise<object>}
 * @exports
 * @ai.hint io
 */
export async function recognizePicture({ ask, task = '', contextText = '', language = null, parts = null } = {}) {
    const answer = await ask({
        prompt: recognizerPrompt({ task, contextText, language }),
        parts,
        schema: RECOGNIZER_SCHEMA,
        schemaName: 'recognition',
    });
    return { ...answer, recognition: shapeRecognition(answer?.data) };
}
