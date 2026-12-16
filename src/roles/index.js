/**
 * @file src/roles/index.js
 * @module roles/index
 * @purpose The roles of the solver and the loop that runs them.
 *
 *   A role is a request to the model with a schema of the answer, a set of tools
 *   and a limit of the turns. The loop of the role lives here:
 *
 *   1. the model is asked with the prompt of the role and the tools of the role;
 *   2. when the model asks for a tool, the tool runs and its answer goes back to
 *      the model as the output of the call;
 *   3. when the model submits the schema of the role, the role is done.
 *
 *   The loop stops at the limit of the turns (`limits.maxTurns`), so a model that
 *   keeps asking for tools does not run forever.
 *
 *   The solver's roles are the work of the solver: the recognizer reads a picture,
 *   the solver answers a task, the converter moves a document between the formats,
 *   the translator moves a text between the languages, the analyzer reads a document,
 *   the encoder and the decoder write and read the data of the house, and the writer
 *   writes the answer out.
 *
 * @depends openai/responses, openai/fallback, roles/recognizer, roles/solver,
 *          roles/converter, roles/translator, roles/analyzer, roles/encoder,
 *          roles/decoder, roles/writer, @u2ai/shared/data-urls, @u2ai/shared/model-refs
 * @usedBy cli, server/mcp
 * @exports ROLE_NAMES, ROLE_PROMPTS, ROLE_TOOLS, resolveRole, roleToolNames,
 *          createRoleAsk, runRole, runSolver
 * @ai.tags roles, agent
 * @ai.hint io
 */

import { assetPart, scrubDataUrls } from '@u2ai/shared/data-urls';
import { resolveModelRef, rankPath } from '@u2ai/shared/model-refs';
import { parseResponse, textPart } from '@u2ai/shared/openai-responses';
import { withModelFallback } from '@u2ai/shared/openai-fallback';
import { RECOGNIZER_SCHEMA, recognizerPrompt, shapeRecognition, recognizePicture } from './recognizer.js';
import { SOLVER_SCHEMA, solverPrompt, shapeSolution, solveTask } from './solver.js';
import { CONVERTER_SCHEMA, converterPrompt, shapeConversion, convertDocument } from './converter.js';
import { TRANSLATOR_SCHEMA, translatorPrompt, shapeTranslation, translateText } from './translator.js';
import { ANALYZER_SCHEMA, analyzerPrompt, shapeAnalysis, analyzeDocument } from './analyzer.js';
import { ENCODER_SCHEMA, encoderPrompt, shapeEncoding, encodeData } from './encoder.js';
import { DECODER_SCHEMA, decoderPrompt, shapeDecoding, decodeData } from './decoder.js';
import { WRITER_SCHEMA, writerPrompt, shapeWriting, writeAnswer } from './writer.js';

/** The roles of the solver. */
export const ROLE_NAMES = Object.freeze([
    'recognizer', 'solver', 'converter', 'translator', 'analyzer', 'encoder', 'decoder', 'writer',
]);

/** The instructions of the roles: the system prompt of each of them. */
export const ROLE_PROMPTS = Object.freeze({
    recognizer: 'You are a recognizer. You read a picture and say what it shows: the words on it, the objects in it, the formulas of it. You never guess a word you cannot read.',
    solver: 'You are a solver. You solve a task and show the work: the steps, the formulas, the check of the answer. You never give a number you have not checked.',
    converter: 'You are a converter. You move a document between the formats of the house and say what the conversion lost. You never drop a part of a document silently.',
    translator: 'You are a translator. You translate a text and nothing else. You keep the formatting of the original and you never invent a word.',
    analyzer: 'You are an analyzer. You read a document and name what it is, what it says and what it is missing. You never change anything.',
    encoder: 'You are an encoder. You write data in the format that is named, and you keep every value that the format can carry.',
    decoder: 'You are a decoder. You read data out of the format that is named and you say what the data says.',
    writer: 'You are a writer. You write the answer of the user in the format that is named, and you add nothing of your own.',
});

/**
 * The tools of every role: `read` is the reading part of the catalogue, `all` is the
 * whole catalogue, `none` is no tool at all.
 */
export const ROLE_TOOLS = Object.freeze({
    recognizer: 'read',
    solver: 'all',
    converter: 'read',
    translator: 'none',
    analyzer: 'read',
    encoder: 'none',
    decoder: 'read',
    writer: 'none',
});

/** The levels of the reasoning effort, from the smallest to the largest. */
const EFFORT_LEVELS = Object.freeze(['minimal', 'low', 'medium', 'high']);

/**
 * Clamp an effort to the ceiling of a role.
 * @param {string|null} effort
 * @param {string|null} maxEffort
 * @returns {string|null}
 * @ai.hint pure
 */
function clampEffort(effort, maxEffort) {
    if (!effort || !maxEffort) return effort ?? null;
    const level = EFFORT_LEVELS.indexOf(effort);
    const cap = EFFORT_LEVELS.indexOf(maxEffort);
    if (level < 0 || cap < 0) return effort;
    return level > cap ? maxEffort : effort;
}

/**
 * The settings of one role.
 *
 * The chain is the role, then `roles.default`, then the top level of the
 * configuration: the role wins, the default of the roles is the middle, and the
 * top level is the last.
 *
 * @param {object|null} config
 * @param {string} role
 * @returns {{ model: string|null, effort: string|null, summary: string|null,
 *            temperature: number|null, maxOutputTokens: number|null, instructions: string|null,
 *            tools: string[]|null, context: boolean, maxTurns: number }}
 * @exports
 * @ai.hint pure
 */
export function resolveRole(config = null, role = 'solver') {
    const roles = config?.roles && typeof config.roles === 'object' ? config.roles : {};
    const own = roles[role] && typeof roles[role] === 'object' ? roles[role] : {};
    const fallback = roles.default && typeof roles.default === 'object' ? roles.default : {};
    /**
     * @param {string} key
     * @returns {unknown}
     * @ai.hint pure
     */
    const pick = (key) => {
        if (own[key] !== undefined && own[key] !== null) return own[key];
        if (fallback[key] !== undefined && fallback[key] !== null) return fallback[key];
        return null;
    };
    const maxTurns = config?.limits?.maxTurns;
    const effort = clampEffort(pick('effort') ?? config?.reasoning?.effort ?? null, pick('maxEffort'));
    const context = pick('context');
    const budget = typeof context === 'string' || Number.isSafeInteger(context) ? context : null;
    // The place of the family the role answers on: the path of the role of the house.
    const rank = rankPath(config?.house?.ranks?.roles?.[role])?.[0] ?? null;
    const model = resolveModelRef(pick('model') ?? config?.model ?? null, config, { effort, context: budget, rank });
    return {
        model,
        effort,
        summary: pick('summary') ?? config?.reasoning?.summary ?? null,
        temperature: typeof pick('temperature') === 'number' ? pick('temperature') : null,
        maxOutputTokens: Number.isSafeInteger(pick('maxOutputTokens')) ? pick('maxOutputTokens') : null,
        instructions: typeof pick('instructions') === 'string' ? pick('instructions') : ROLE_PROMPTS[role] ?? null,
        tools: Array.isArray(pick('tools')) ? pick('tools').map(String) : null,
        context: pick('context') !== false,
        maxTurns: Number.isSafeInteger(maxTurns) && maxTurns > 0 ? maxTurns : 24,
    };
}

/**
 * The names of the tools of one role.
 *
 * The configuration decides which tools exist at all, and the role decides which
 * of them the model may call.
 *
 * @param {object|null} config
 * @param {string} role
 * @param {string[]} [available] the names of the tools that exist
 * @returns {string[]}
 * @exports
 * @ai.hint pure
 */
export function roleToolNames(config = null, role = 'solver', available = []) {
    const settings = resolveRole(config, role);
    const mode = ROLE_TOOLS[role] ?? 'read';
    const list = Array.isArray(available) ? available : [];
    const chosen = mode === 'none'
        ? []
        : mode === 'all'
            ? [...list]
            : list.filter((name) => READ_ONLY_TOOLS.has(name));
    if (!settings.tools) return chosen;
    const limit = new Set(settings.tools);
    return chosen.filter((name) => limit.has(name));
}

/** The tools that read without writing: the mode `read` of a role. */
const READ_ONLY_TOOLS = new Set([
    'read_file', 'list_files', 'search_files', 'view_image', 'convert_format', 'read_skill', 'picture_size',
]);

/**
 * Create the loop of a role: the function that asks the model and runs the tools.
 *
 * @param {{ client: object, config?: object|null, root: string, tools?: string[],
 *           execute?: Function|null, model?: string|null, effort?: string|null,
 *           summary?: string|null, temperature?: number|null, maxOutputTokens?: number|null,
 *           instructions?: string|null, maxTurns?: number|null, signal?: AbortSignal|null,
 *           onEvent?: Function|null }} options
 *   `execute` runs a tool of the parent: `async (name, args) => text`.
 * @returns {(request: object) => Promise<object>}
 * @exports
 * @ai.hint io
 */
export function createRoleAsk({
    client,
    config = null,
    root,
    tools = [],
    execute = null,
    model = null,
    effort = null,
    summary = null,
    temperature = null,
    maxOutputTokens = null,
    instructions = null,
    maxTurns = null,
    signal = null,
    onEvent = null,
} = {}) {
    if (!client?.responses?.create) throw new Error('The role needs an API client.');
    const limit = Number.isSafeInteger(maxTurns) && maxTurns > 0 ? maxTurns : 24;
    const definitions = (Array.isArray(tools) ? tools : [])
        .map((name) => (typeof name === 'string' ? { type: 'function', name } : name))
        .filter((tool) => tool && typeof tool.name === 'string');

    /**
     * One request of the role: the model, the tools, the schema.
     * @param {{ prompt: string, schema?: object|null, schemaName?: string, strict?: boolean,
     *           parts?: object[] }} request
     * @returns {Promise<{ text: string, data: object|null, toolCalls: object[], turns: number,
     *           usage: object|null, limitReached: boolean, raw: object|null }>}
     * @ai.hint io
     */
    return async function ask({ prompt, schema = null, schemaName = 'response', strict = true, parts = null } = {}) {
        const content = [textPart(String(prompt ?? ''))];
        // The pictures of the request travel as pictures: the model sees them, and the
        // text does not carry the base64 of them.
        for (const part of Array.isArray(parts) ? parts : []) {
            if (part) content.push(part);
        }
        const input = [{ role: 'user', content }];
        const calls = [];
        for (let turn = 1; turn <= limit; turn += 1) {
            const raw = await client.responses.create({
                model,
                instructions,
                input,
                tools: definitions.length ? definitions : null,
                schema,
                schemaName,
                schemaChannel: 'auto',
                strict,
                effort,
                summary,
                temperature,
                maxOutputTokens,
                signal,
                onEvent,
            });
            const parsed = parseResponse(raw, { schemaName });
            const realCalls = parsed.toolCalls.filter((call) => call.name !== schemaName);
            if (!realCalls.length) {
                return {
                    text: parsed.text,
                    data: parsed.data,
                    toolCalls: calls,
                    turns: turn,
                    usage: parsed.usage,
                    limitReached: false,
                    raw,
                };
            }
            for (const call of realCalls) {
                let output = '';
                let failure = null;
                try {
                    if (typeof execute !== 'function') {
                        throw new Error(`The tool ${call.name} is not available here.`);
                    }
                    output = await execute(call.name, call.arguments ?? {});
                } catch (error) {
                    failure = error?.message ?? String(error);
                    output = `The tool failed: ${failure}`;
                }
                calls.push({ name: call.name, arguments: call.arguments, ok: !failure, text: output });
                const callId = call.apiCallId ?? call.callId ?? call.id ?? `call_${turn}_${calls.length}`;
                input.push({ type: 'function_call', call_id: callId, name: call.name, arguments: call.raw ?? '{}' });
                const scrubbed = scrubDataUrls(String(output ?? ''));
                input.push({ type: 'function_call_output', call_id: callId, output: scrubbed.text });
                // A picture the tool has made goes back into the conversation as a
                // picture: the model has to see what it has just looked at.
                const assets = scrubbed.assets.map((asset) => assetPart(asset)).filter(Boolean);
                if (assets.length) {
                    input.push({
                        role: 'user',
                        content: [
                            textPart('The picture of the answer above is attached here: it travels as itself, not as text.'),
                            ...assets,
                        ],
                    });
                }
            }
        }
        return { text: '', data: null, toolCalls: calls, turns: limit, usage: null, limitReached: true, raw: null };
    };
}

/**
 * Run one role.
 *
 * @param {string} role the name of the role
 * @param {{ task?: string, from?: string|null, to?: string|null, language?: string|null,
 *           context?: object|null, config?: object|null, client: object, root: string,
 *           execute?: Function|null, tools?: string[], signal?: AbortSignal|null,
 *           onEvent?: Function|null, maxTurns?: number|null, model?: string|null }} options
 * @returns {Promise<object>} the answer of the role
 * @exports
 * @ai.hint io
 */
export async function runRole(role, {
    task = '',
    from = null,
    to = null,
    language = null,
    parts = null,
    context = null,
    config = null,
    client,
    root,
    execute = null,
    tools = [],
    signal = null,
    onEvent = null,
    maxTurns = null,
    model = null,
} = {}) {
    if (!ROLE_NAMES.includes(role)) throw new Error(`There is no role named ${role}.`);
    if (!client) throw new Error('The role needs an API client.');

    const settings = resolveRole(config, role);
    const available = Array.isArray(tools) ? tools : [];
    const chosen = roleToolNames(config, role, available);
    const ask = createRoleAsk({
        client,
        config,
        root,
        tools: chosen,
        execute,
        model: model ?? settings.model,
        effort: settings.effort,
        summary: settings.summary,
        temperature: settings.temperature,
        maxOutputTokens: settings.maxOutputTokens,
        instructions: settings.instructions,
        maxTurns: maxTurns ?? settings.maxTurns,
        signal,
        onEvent,
    });

    const contextText = typeof context?.brief === 'function' ? context.brief() : '';
    const common = { ask, task, contextText, language, parts };

    if (role === 'recognizer') return recognizePicture(common);
    if (role === 'solver') return solveTask(common);
    if (role === 'converter') return convertDocument({ ...common, from, to });
    if (role === 'translator') return translateText({ ...common, to, from });
    if (role === 'analyzer') return analyzeDocument(common);
    if (role === 'encoder') return encodeData(common);
    if (role === 'decoder') return decodeData(common);
    return writeAnswer({ ...common, to });
}

/**
 * The solver of the house: the role is named, and the model of the role answers.
 *
 * The model of the house may refuse the model of the run for a role, and then the
 * chain of the fallback takes the work: another model of the family answers it.
 *
 * @param {string} role the name of the role
 * @param {object} options the options of the role
 * @returns {Promise<object>}
 * @exports
 * @ai.hint io
 */
export async function runSolver(role, options = {}) {
    const settings = resolveRole(options.config ?? null, role);
    const outcome = await withModelFallback({
        config: options.config ?? {},
        model: options.model ?? settings.model,
        call: async (candidate) => await runRole(role, { ...options, model: candidate }),
        onTry: ({ model: candidate, attempt }) => {
            options.onEvent?.({ type: 'role.model', role, model: candidate, attempt });
        },
    });
    return { ...outcome.result, model: outcome.model };
}

export {
    RECOGNIZER_SCHEMA,
    recognizerPrompt,
    shapeRecognition,
    recognizePicture,
    SOLVER_SCHEMA,
    solverPrompt,
    shapeSolution,
    solveTask,
    CONVERTER_SCHEMA,
    converterPrompt,
    shapeConversion,
    convertDocument,
    TRANSLATOR_SCHEMA,
    translatorPrompt,
    shapeTranslation,
    translateText,
    ANALYZER_SCHEMA,
    analyzerPrompt,
    shapeAnalysis,
    analyzeDocument,
    ENCODER_SCHEMA,
    encoderPrompt,
    shapeEncoding,
    encodeData,
    DECODER_SCHEMA,
    decoderPrompt,
    shapeDecoding,
    decodeData,
    WRITER_SCHEMA,
    writerPrompt,
    shapeWriting,
    writeAnswer,
};
