/**
 * @file src/config/paths.js
 * @module config/paths
 * @purpose Home directory and config file locations.
 *
 *   The CLI keeps its state in ~/.ai-solve (override with AI_SOLVE_HOME); the home
 *   config is config.json there and the skill packs live in ~/.ai-solve/skills.
 *
 *   The home of the service is not the house of a project: the house of a project is
 *   `.ai/` inside the project, and its law lives in `shared/house`.
 *
 * @ai.tags config, paths
 * @ai.hint keep
 */

import os from 'node:os';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';

/**
 * Agent home directory: AI_SOLVE_HOME, or ~/.ai-solve.
 * @param {object} [env]
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function defaultHome(env = process.env) {
    return env.AI_SOLVE_HOME ? path.resolve(env.AI_SOLVE_HOME) : path.join(os.homedir(), '.ai-solve');
}

/**
 * Absolute path of the home config file.
 * @param {string} home
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function homeConfigFile(home) {
    return path.join(home, 'config.json');
}

/**
 * Absolute path of the home skill directory.
 * @param {string} home
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function homeSkillsDir(home) {
    return path.join(home, 'skills');
}

/**
 * The directory of the state of the runs.
 * @param {string} home
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function homeTmpDir(home) {
    return path.join(home, 'tmp');
}

/**
 * The directory of the state of one run.
 * @param {string} home
 * @param {string} [runId]
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function homeRunDir(home, runId = '') {
    const id = String(runId ?? '').trim().replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+/, '').slice(0, 64);
    const base = homeTmpDir(home);
    return id ? path.join(base, id) : base;
}

/**
 * Every path of the home at once.
 * @param {string} home
 * @returns {{ root: string, config: string, skills: string, tmp: string }}
 * @exports
 * @ai.hint pure
 */
export function homeLayout(home) {
    const root = path.resolve(String(home ?? '.'));
    return {
        root,
        config: homeConfigFile(root),
        skills: homeSkillsDir(root),
        tmp: homeTmpDir(root),
    };
}

/**
 * Resolve a --config argument to an absolute path.
 * @param {string|null|undefined} configPath
 * @param {string} [cwd]
 * @returns {string|null}
 * @exports
 * @ai.hint pure
 */
export function resolveConfigPath(configPath, cwd = process.cwd()) {
    if (!configPath || typeof configPath !== 'string' || !configPath.trim()) return null;
    return path.resolve(cwd, configPath.trim());
}

/**
 * Create the home directory when missing (best effort: a read-only home
 * must not break a run that works entirely from flags).
 * @param {string} home
 * @returns {Promise<void>}
 * @exports
 * @ai.hint io
 */
export async function ensureHomeDir(home) {
    try {
        await mkdir(home, { recursive: true });
    } catch { /* ignore */ }
}
