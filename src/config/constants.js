/**
 * @file src/config/constants.js
 * @module config/constants
 * @purpose Allowed values and shared literals of the configuration system.
 *
 *   These enums are the contract between the parser, the validator and the roles:
 *   a config value outside them is a user error and fails the load.
 *
 * @ai.tags config
 * @ai.hint keep
 */

export const KiB = 1024;
export const MiB = 1024 * KiB;

/** Env prefix of this CLI (the monolith uses AI_*, ours is namespaced). */
export const ENV_PREFIX = 'AI_SOLVE_';

/** The formats the solver converts between. */
export const ENUMS = Object.freeze({
    reasoningEfforts: Object.freeze(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']),
    reasoningSummaries: Object.freeze(['auto', 'concise', 'detailed']),
    reasoningModes: Object.freeze(['off', 'priority']),
    /** Word context levels; resolved to bytes by the model profile at load time. */
    contextLevels: Object.freeze({ small: 16 * KiB, normal: 96 * KiB, large: 512 * KiB, max: 8 * MiB }),
    contextWords: Object.freeze(['auto', 'small', 'normal', 'large', 'max']),
    /** Backend entries may declare which API routes the host serves. */
    backendRoutes: Object.freeze(['responses', 'chat']),
    /** The languages the translation works in. */
    languages: Object.freeze([
        'auto', 'en', 'ru', 'de', 'fr', 'es', 'it', 'pt', 'pl', 'uk', 'zh', 'ja', 'ko', 'ar', 'he', 'tr',
    ]),
    /** The formats the converter knows: the documents and the mathematics. */
    formats: Object.freeze(['md', 'html', 'latex', 'mathml', 'katex', 'katex-html', 'ascii', 'text']),
    /** The kinds of picture the recognizer reads. */
    imageKinds: Object.freeze(['auto', 'text', 'formula', 'diagram', 'photo', 'ui']),
    /** How a role may use the tools of the catalogue. */
    roleTools: Object.freeze(['read', 'all', 'none']),
});

/** Role names that always exist; user roles are validated against the schema only. */
export const BUILTIN_ROLE_NAMES = Object.freeze([
    'default', 'analyzer', 'recognizer', 'solver', 'translator', 'converter', 'encoder', 'decoder', 'writer',
]);

/** Alias spellings accepted in backend `supports` maps. */
export const SUPPORT_ALIASES = Object.freeze({
    responseapi: 'responses', responses: 'responses',
    chatapi: 'chat', chat: 'chat', chatcompletions: 'chat', completions: 'chat',
});

/** RFC 7230 token characters for header names in backend entries. */
export const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
