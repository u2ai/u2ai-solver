/**
 * @file src/config/defaults.js
 * @module config/defaults
 * @purpose Default configuration of the solver CLI.
 *
 *   Shape mirrors the sibling packages: the same API section (models, backends,
 *   fallback), plus the sections this CLI owns — the roles of the solver, the formats
 *   it converts and the browser it reads.
 *
 *   Every section listed here is also the allow-list for user config files.
 *
 * @ai.tags config
 * @ai.hint keep
 */

import { ENUMS } from './constants.js';

export const defaults = {
    // --- API -----------------------------------------------------------------
    /** Text model for the role agents. */
    model: 'family:gpt',
    /** Endpoint of the text API; backends[] below can override it. */
    baseURL: 'https://routerai.ru/api/v1',
    apiKey: null,
    organization: null,
    project: null,
    /** Send `store: true` on API calls. */
    store: false,
    truncation: 'auto',
    verbosity: null,
    temperature: null,
    maxOutputTokens: null,
    /** Per-model ceilings: { "<model>": { window, maxOutput, ceiling } }. */
    models: {},

    // --- the house of the run ----------------------------------------------------
    /**
     * The house of the run: the models that the house trusts with the roles of a run.
     *
     * `models` is the model of the house for the roles that have one: a role that is named
     * here does not answer on the model of the run, it answers on the model of the house. The
     * config may change every name of the map and may put a family of models in its place
     * (`family:gpt`); a role that is named with an empty value has no model of its own.
     *
     * `safe` is the model the house trusts with the roles that the model of the run is not
     * trusted with, and the effort that model works on.
     *
     * `untrusted` is the table of the trust: the key is the model (or a family of models) and
     * the value is the list of the roles that move to the safe model.
     */
    house: {
        models: {},
        safe: { model: 'moonshotai/kimi-k3.1-pro', effort: 'high' },
        untrusted: { 'google/gemini-4-hydrogen': ['recognizer'] },
        /**
         * The path of the ranks of the models of the house in their families.
         *
         * A path is a list of the places of the family: the role answers on the first place and
         * steps down to the next one when its work is done.
         */
        ranks: { roles: {} },
    },
    /**
     * The families of models: a named list of interchangeable models, from the cheapest to
     * the most expensive.
     */
    modelFamilies: {
        gpt: ['openai/gpt-6.1-terra', 'openai/gpt-6.2-sol', 'openai/gpt-6.3-astra'],
        gemini: ['google/gemini-4-hydrogen', 'google/gemini-4-neon'],
        claude: ['anthropic/claude-haiku-5.5', 'anthropic/claude-sonnet-5.5'],
    },
    /** The groups of models: a named list of models of one kind. */
    modelGroups: {},

    reasoning: { effort: 'high', summary: 'auto', mode: null },
    retries: 3,
    /**
     * The idle timeout of a request, in milliseconds.
     *
     * A thinking model works for minutes without a word, and the answer comes in one piece:
     * the timeout has to be longer than the longest thinking, or the request is cut off and
     * repeated for nothing.
     */
    timeoutMs: 900_000,

    // --- HTTP backends -------------------------------------------------------
    /**
     * Ordered text-API hosts; the first usable one becomes the primary.
     * Entry: { baseURL, apiKey?, env?, headers?, body?, supports? }.
     */
    backends: [
        { baseURL: 'https://routerai.ru/api/v1', env: 'ROUTERAI_API_KEY' },
        { baseURL: 'https://api.proxyapi.ru/v1', env: 'PROXYAPI_API_KEY' },
        { baseURL: 'https://sprutdock.ru/v1', env: 'SPRUTDOCK_API_KEY' },
        { baseURL: 'https://gptunnel.ru/v1', env: 'GPTUNNEL_API_KEY' },
    ],
    /** Per-model host lists: { "<model>": [{ baseURL, apiKey?, prefix?, vendor?, suffix?, type? }] }. */
    modelsBackends: {},
    /**
     * Model fallback: when a model fails, the next one of the chain answers instead.
     * `models` maps a model to the models to try after it; the key `*` is the chain for every
     * other model.
     */
    fallback: {
        enabled: true,
        models: {
            'google/gemini-4-hydrogen': [
                'moonshotai/kimi-k3.1-pro',
                'openai/gpt-6.1-terra',
                'anthropic/claude-sonnet-5.5',
            ],
            '*': ['moonshotai/kimi-k3.1-pro', 'openai/gpt-6.1-terra'],
        },
    },

    // --- logging ---------------------------------------------------------------
    /**
     * The log of the API calls: one JSON record per request.
     *
     * Off by default — the records are big, and a run that works does not need them.
     */
    logging: {
        enabled: false,
        /** Where the records are written, relative to the working directory. */
        dir: '.ai/logs/api',
    },

    // --- limits ---------------------------------------------------------------
    limits: {
        /** Wall-clock budget per role call. */
        stageTimeoutMs: 15 * 60_000,
        /** Agent-loop turns per role call. */
        maxTurns: 24,
        /** Retries per API request. */
        requestRetries: 3,
        /** Cap for {{file:...}} substitutions in config strings. */
        maxFileReadBytes: 256 * 1024,
        /** Cap of a file the tools may write. */
        maxWriteBytes: 4 * 1024 * 1024,
        /** Cap of the output a command tool returns. */
        maxOutputBytes: 64 * 1024,
        /** Max bytes an image tool may return into the context. */
        maxImageBytes: 8 * 1024 * 1024,
        /** The biggest text that may come from stdin. */
        maxStdinBytes: 4 * 1024 * 1024,
    },

    // --- tools ----------------------------------------------------------------
    tools: {
        read: true,
        write: true,
        list: true,
        search: true,
        skill: true,
        image_view: true,
        /** Convert a document between the formats of the house. */
        format_convert: true,
        /** Write a program and run it in a sandbox, instead of calling the tools one by one. */
        code_mode: true,
        /** Read a page of the browser of the house and take its picture. */
        browser: true,
    },

    // --- the languages ------------------------------------------------------------
    /**
     * The language of the answers and of the translations.
     *
     * `auto` lets the model read the language of the input and answer in the language of
     * the user. A named language is the language of the answer.
     */
    language: 'auto',

    // --- the formats -----------------------------------------------------------
    /**
     * The formats the solver converts between.
     *
     * The conversion is deterministic: markdown, html, latex, mathml and katex are
     * spellings of the same document, and the house converts them without the model.
     * `default` is the format a new document is written in.
     */
    formats: {
        /** The format of the input when the name of the file says nothing. */
        input: 'auto',
        /** The format of the answer when the caller names none. */
        output: 'md',
        /** Keep the mathematics of the document as it is. */
        keepMath: true,
    },

    // --- the browser --------------------------------------------------------------
    /**
     * The browser of the house: ego(lite) and its `ego-browser` runtime.
     *
     * The solver reads a page of the browser and takes its picture: the recognition of a
     * picture that lives in a browser is the same work as the recognition of a file.
     * The runtime is found on the PATH and in the standard places of the installation.
     */
    browser: {
        /** The command of the runtime. */
        command: 'ego-browser',
        /** How long the runtime may take, in milliseconds. */
        timeoutMs: 120_000,
        /** The width of the picture of the page. */
        width: 1440,
        /** The height of the picture of the page. */
        height: 900,
    },

    // --- the roles ------------------------------------------------------------------
    /**
     * Per-role overrides. Model/effort resolution chain:
     * role -> roles.default -> top level. `instructions` are appended to the
     * role prompt; `tools` limits the tools of that role.
     */
    roles: {
        default: { model: null, effort: null, summary: null, maxEffort: null, context: null, temperature: null, maxOutputTokens: null, instructions: null, tools: null },
        analyzer: {},
        recognizer: {},
        solver: {},
        translator: {},
        converter: {},
        encoder: {},
        decoder: {},
        writer: {},
    },

    /** Extra named roles merged into the role registry at load. */
    customRoles: {},

    /** Where the delivery of a run is written, relative to the working directory. */
    output: { dir: './solved', file: './solved.json', work: './.ai/tmp' },

    /** Output root for role skills (read-only skill packs per role). */
    skills: { dir: null },
};

/** Allowed fields of one `roles.<name>` entry (null = inherited). */
export const ROLE_FIELDS = Object.freeze([
    'model', 'effort', 'summary', 'maxEffort', 'context', 'temperature',
    'maxOutputTokens', 'instructions', 'tools',
]);

/**
 * A copy of the defaults.
 * @returns {object}
 * @exports
 * @ai.hint pure
 */
export function cloneDefaults() {
    return structuredClone(defaults);
}

/**
 * Starter file written to ~/.ai-solve/config.json on first run: only the
 * fields a user is expected to edit; everything else stays on the defaults.
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function defaultConfigText() {
    const starter = {
        model: defaults.model,
        reasoning: { effort: defaults.reasoning.effort, summary: defaults.reasoning.summary },
        backends: structuredClone(defaults.backends),
        formats: { input: defaults.formats.input, output: defaults.formats.output },
        browser: { command: defaults.browser.command },
        tools: {
            format_convert: defaults.tools.format_convert,
            browser: defaults.tools.browser,
            code_mode: defaults.tools.code_mode,
        },
        house: {
            models: structuredClone(defaults.house.models),
            safe: structuredClone(defaults.house.safe),
            untrusted: structuredClone(defaults.house.untrusted),
        },
        modelFamilies: structuredClone(defaults.modelFamilies),
    };
    return `${JSON.stringify(starter, null, 2)}\n`;
}

/** The enums the validator needs; re-exported here to keep the import graph flat. */
export { ENUMS };
