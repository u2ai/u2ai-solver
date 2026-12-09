/**
 * @file src/roles/analyzer.js
 * @module roles/analyzer
 * @purpose The prompt of the analyzer: what a document is and what it says.
 *
 *   The analyzer reads a document and names it: the kind of the document, the
 *   structure of it, the claims it makes and what is missing from it. It never
 *   changes anything — the analysis is the reading, and the reading is the work.
 *
 * @depends none
 * @usedBy roles/index
 * @exports ANALYZER_SCHEMA, analyzerPrompt, shapeAnalysis, analyzeDocument
 * @ai.tags roles, analysis
 * @ai.hint pure
 */

/** The schema of the answer of the analyzer. */
export const ANALYZER_SCHEMA = Object.freeze({
    type: 'object',
    properties: {
        kind: {
            type: 'string',
            description: 'The kind of the document: code, article, table, specification, letter, report, or another one.',
        },
        title: {
            type: 'string',
            description: 'The title of the document, if it has one.',
        },
        summary: {
            type: 'string',
            description: 'What the document says, in a few sentences.',
        },
        structure: {
            type: 'array',
            description: 'The parts of the document, in the order they come.',
            items: {
                type: 'object',
                properties: {
                    name: { type: 'string', description: 'The name of the part.' },
                    kind: { type: 'string', description: 'The kind of the part: heading, list, table, code, paragraph.' },
                    note: { type: 'string', description: 'What the part holds.' },
                },
                required: ['name', 'kind', 'note'],
                additionalProperties: false,
            },
        },
        claims: {
            type: 'array',
            description: 'The claims the document makes.',
            items: { type: 'string' },
        },
        missing: {
            type: 'array',
            description: 'What the document leaves out and a reader would want.',
            items: { type: 'string' },
        },
    },
    required: ['kind', 'title', 'summary', 'structure', 'claims', 'missing'],
    additionalProperties: false,
});

/**
 * The prompt of the analyzer.
 * @param {{ task?: string, contextText?: string, language?: string|null }} [options]
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function analyzerPrompt({ task = '', contextText = '', language = null } = {}) {
    const lines = [
        'Read the document and say what it is.',
        'Name the parts of it in the order they come, and say what each of them holds.',
        'Name the claims it makes, and what it leaves out that a reader would want.',
        'Do not rewrite the document and do not fix it: read it.',
    ];
    if (language && language !== 'auto') lines.push(`Answer in ${language}.`);
    if (String(task ?? '').trim()) lines.push('', `Task: ${String(task).trim()}`);
    if (String(contextText ?? '').trim()) lines.push('', 'Context:', String(contextText).trim());
    return lines.join('\n');
}

/**
 * The shape of the answer of the analyzer.
 * @param {object|null} data
 * @returns {object}
 * @exports
 * @ai.hint pure
 */
export function shapeAnalysis(data) {
    const source = data && typeof data === 'object' ? data : {};
    const structure = [];
    for (const item of Array.isArray(source.structure) ? source.structure : []) {
        if (!item || typeof item !== 'object') continue;
        const name = typeof item.name === 'string' ? item.name : '';
        if (!name.trim()) continue;
        structure.push({
            name,
            kind: typeof item.kind === 'string' ? item.kind : '',
            note: typeof item.note === 'string' ? item.note : '',
        });
    }
    const list = (value) => (Array.isArray(value) ? value.map(String).filter(Boolean) : []);
    return {
        kind: typeof source.kind === 'string' ? source.kind : '',
        title: typeof source.title === 'string' ? source.title : '',
        summary: typeof source.summary === 'string' ? source.summary : '',
        structure,
        claims: list(source.claims),
        missing: list(source.missing),
    };
}

/**
 * Run the analyzer over a document.
 * @param {{ ask: Function, task?: string, contextText?: string, language?: string|null }} request
 * @returns {Promise<object>}
 * @exports
 * @ai.hint io
 */
export async function analyzeDocument({ ask, task = '', contextText = '', language = null } = {}) {
    const answer = await ask({
        prompt: analyzerPrompt({ task, contextText, language }),
        schema: ANALYZER_SCHEMA,
        schemaName: 'analysis',
    });
    return { ...answer, analysis: shapeAnalysis(answer?.data) };
}
