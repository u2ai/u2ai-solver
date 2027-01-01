/**
 * @file src/config/env.js
 * @module config/env
 * @purpose Configuration fields taken from the environment.
 *
 *   Precedence inside the CLI: defaults < config.json < --config file < env <
 *   CLI overrides. This module only maps env names to config paths; merging is
 *   the loader's job. `AI_SOLVE_*` is the primary namespace; the plain
 *   `OPENAI_*` names are accepted for compatibility with the monolith's user setup.
 *
 * @ai.tags config, env
 * @ai.hint keep
 */

import { ENUMS } from './constants.js';
import { parseJson5 } from '@u2ai/shared/formats';

/**
 * Parse one env value as a bounded integer.
 * @param {string|undefined} raw
 * @param {number} min
 * @param {number} max
 * @returns {number|null}
 * @ai.hint pure
 */
function intInRange(raw, min, max) {
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < min || value > max) return null;
    return value;
}

/**
 * Parse one env value as a JSON5 array of backend entries; invalid input is ignored.
 * @param {string|undefined} raw
 * @returns {object[]|null}
 * @ai.hint pure
 */
function backendList(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    try {
        const parsed = parseJson5(raw);
        return Array.isArray(parsed) && parsed.length ? parsed : null;
    } catch {
        return null;
    }
}

/**
 * Build a partial config object from environment variables.
 * @param {object} [env]
 * @returns {object}
 * @exports
 * @ai.hint pure
 */
export function fromEnv(env = process.env) {
    const out = {};
    const set = (path, value) => {
        if (value === undefined || value === null || value === '') return;
        let owner = out;
        for (const step of path.slice(0, -1)) {
            owner[step] ??= {};
            owner = owner[step];
        }
        owner[path.at(-1)] = value;
    };

    // --- API -----------------------------------------------------------------
    set(['model'], env.AI_SOLVE_MODEL ?? env.AI_MODEL ?? env.OPENAI_MODEL);
    set(['baseURL'], env.AI_SOLVE_BASE_URL ?? env.OPENAI_BASE_URL);
    set(['apiKey'], env.AI_SOLVE_API_KEY ?? env.OPENAI_API_KEY);
    set(['organization'], env.OPENAI_ORG_ID);
    set(['project'], env.OPENAI_PROJECT_ID);

    // --- reasoning ------------------------------------------------------------
    if (ENUMS.reasoningEfforts.includes(env.AI_SOLVE_EFFORT)) set(['reasoning', 'effort'], env.AI_SOLVE_EFFORT);

    // --- HTTP plumbing --------------------------------------------------------
    const retries = intInRange(env.AI_SOLVE_RETRIES, 0, 10);
    if (retries != null) set(['retries'], retries);
    const timeoutMs = intInRange(env.AI_SOLVE_TIMEOUT_MS, 5_000, 1_800_000);
    if (timeoutMs != null) set(['timeoutMs'], timeoutMs);
    const maxTurns = intInRange(env.AI_SOLVE_MAX_TURNS, 1, 200);
    if (maxTurns != null) set(['limits', 'maxTurns'], maxTurns);

    // --- backends -------------------------------------------------------------
    const backends = backendList(env.AI_SOLVE_BACKENDS);
    if (backends) set(['backends'], backends);

    // --- logging --------------------------------------------------------------
    if (typeof env.AI_SOLVE_LOG_DIR === 'string' && env.AI_SOLVE_LOG_DIR.trim()) {
        set(['logging', 'enabled'], true);
        set(['logging', 'dir'], env.AI_SOLVE_LOG_DIR.trim());
    }

    // --- formats ---------------------------------------------------------------
    if (ENUMS.formats.includes(env.AI_SOLVE_FORMAT)) set(['formats', 'output'], env.AI_SOLVE_FORMAT);
    if (ENUMS.languages.includes(env.AI_SOLVE_LANGUAGE)) set(['language'], env.AI_SOLVE_LANGUAGE);

    // --- browser ----------------------------------------------------------------
    if (typeof env.AI_SOLVE_BROWSER === 'string' && env.AI_SOLVE_BROWSER.trim()) {
        set(['browser', 'command'], env.AI_SOLVE_BROWSER.trim());
    }

    return out;
}

/**
 * The config file named by the environment, if any.
 * @param {object} [env]
 * @returns {string|null}
 * @exports
 * @ai.hint pure
 */
export function envConfigPath(env = process.env) {
    return env.AI_SOLVE_CONFIG || null;
}
