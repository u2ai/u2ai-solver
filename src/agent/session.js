/**
 * @file src/agent/session.js
 * @module agent/session
 * @purpose The sessions of the solver: the conversations that outlive one run.
 *
 *   A run answers one task and dies with it. A session outlives it: the conversation
 *   keeps its turns, so the next question of the user has the last answer of the
 *   session in front of it.
 *
 *   The sessions live in the home of the house (`~/.ai-solve/sessions`) and in the
 *   house of the project (`.ai/sessions`), so a session of a project is found from
 *   the project and a session of the house is found from anywhere.
 *
 * @depends node:path, node:fs/promises
 * @usedBy cli, server/mcp
 * @exports createSessionStore, sessionFile, listSessions
 * @ai.tags session, agent
 * @ai.hint io
 */

import path from 'node:path';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';

const textOf = (value) => (typeof value === 'string' ? value : '');

/**
 * The file of one session.
 *
 * The name of a session comes from the outside, and a file is not a place for a
 * strange name: the name is cleaned before it becomes a path.
 *
 * @param {string} dir the directory of the sessions
 * @param {string} id the name of the session
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function sessionFile(dir, id) {
    const name = textOf(id).trim().replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+/, '').slice(0, 64);
    return path.join(path.resolve(dir), `${name || 'session'}.json`);
}

/**
 * The directories the sessions live in.
 * @param {string} root the working directory of the run
 * @param {string|null} home the home of the house
 * @returns {string[]}
 * @exports
 * @ai.hint pure
 */
export function sessionDirectories(root = process.cwd(), home = null) {
    const out = [];
    if (home) out.push(path.join(path.resolve(home), 'sessions'));
    out.push(path.join(path.resolve(root), '.ai', 'sessions'));
    return [...new Set(out)];
}

/**
 * The sessions that are on the disk.
 * @param {string} root
 * @param {string|null} home
 * @returns {Promise<Array<{ id: string, path: string, turns: number }>>}
 * @exports
 * @ai.hint io
 */
export async function listSessions(root = process.cwd(), home = null) {
    const out = [];
    for (const dir of sessionDirectories(root, home)) {
        const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
        for (const entry of entries) {
            if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
            const file = path.join(dir, entry.name);
            const parsed = await readFile(file, 'utf8').then((text) => {
                try { return JSON.parse(text); } catch { return null; }
            }).catch(() => null);
            if (!parsed) continue;
            out.push({
                id: textOf(parsed.id) || entry.name.replace(/\.json$/, ''),
                path: file,
                turns: Array.isArray(parsed.turns) ? parsed.turns.length : 0,
            });
        }
    }
    return out;
}

/**
 * Create the store of the sessions.
 *
 * @param {{ root?: string, home?: string|null }} [options]
 * @returns {{
 *   load: Function, save: Function, remove: Function, list: Function, append: Function,
 * }}
 * @exports
 * @ai.hint io
 */
export function createSessionStore({ root = process.cwd(), home = null } = {}) {
    const dirs = sessionDirectories(root, home);

    /**
     * The file of one session: the first directory that can hold it.
     * @param {string} id
     * @returns {string}
     * @ai.hint pure
     */
    const fileOf = (id) => sessionFile(dirs[0], id);

    /**
     * Read a session.
     * @param {string} id
     * @returns {Promise<{ id: string, turns: object[], createdAt: string|null }>}
     * @ai.hint io
     */
    const load = async (id) => {
        for (const dir of dirs) {
            const file = sessionFile(dir, id);
            const parsed = await readFile(file, 'utf8').then((text) => {
                try { return JSON.parse(text); } catch { return null; }
            }).catch(() => null);
            if (parsed) {
                return {
                    id: textOf(parsed.id) || id,
                    turns: Array.isArray(parsed.turns) ? parsed.turns : [],
                    createdAt: textOf(parsed.createdAt) || null,
                };
            }
        }
        return { id, turns: [], createdAt: null };
    };

    /**
     * Write a session.
     * @param {string} id
     * @param {{ id?: string, turns?: object[], createdAt?: string|null }} session
     * @returns {Promise<string>} the path of the file
     * @ai.hint io
     */
    const save = async (id, session) => {
        const file = fileOf(id);
        await mkdir(path.dirname(file), { recursive: true });
        const payload = {
            id: textOf(session?.id) || id,
            createdAt: textOf(session?.createdAt) || new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            turns: Array.isArray(session?.turns) ? session.turns : [],
        };
        await writeFile(file, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
        return file;
    };

    /**
     * Add a turn to a session and write it.
     * @param {string} id
     * @param {object} turn
     * @returns {Promise<object>} the session
     * @ai.hint io
     */
    const append = async (id, turn) => {
        const session = await load(id);
        session.turns.push(turn);
        await save(id, session);
        return session;
    };

    /**
     * Remove a session.
     * @param {string} id
     * @returns {Promise<boolean>}
     * @ai.hint io
     */
    const remove = async (id) => {
        const { rm } = await import('node:fs/promises');
        let gone = false;
        for (const dir of dirs) {
            const file = sessionFile(dir, id);
            const removed = await rm(file, { force: true }).then(() => true).catch(() => false);
            if (removed) gone = true;
        }
        return gone;
    };

    return {
        load,
        save,
        append,
        remove,
        list: () => listSessions(root, home),
    };
}
