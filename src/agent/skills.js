/**
 * @file src/agent/skills.js
 * @module agent/skills
 * @purpose The Agent Skills of the run: the packs of the instructions that a role reads
 *          before it works.
 *
 *   A skill is a markdown file with the instructions of one kind of work. The solver
 *   reads the skills of the home directory and the skills of the project, and the
 *   role gets the ones that are named for it.
 *
 *   The skills of the house live in `~/.ai-solve/skills` and in the `.agents/skills`
 *   of the project, so a skill that is written once works everywhere.
 *
 * @depends node:path, node:fs/promises
 * @usedBy agent/tools, cli
 * @exports discoverSkills, readSkill, skillsDirectory, skillNames
 * @ai.tags skills, agent
 * @ai.hint io
 */

import path from 'node:path';
import { readFile, readdir } from 'node:fs/promises';

const textOf = (value) => (typeof value === 'string' ? value : '');

/**
 * The directory of the skill packs of the home.
 * @param {object|null} config
 * @returns {string|null}
 * @exports
 * @ai.hint pure
 */
export function skillsDirectory(config = null) {
    const dir = textOf(config?.skills?.dir).trim();
    return dir || null;
}

/**
 * The directories the skills are looked for in: the home of the house, the extra
 * directory of the config and the project of the run.
 *
 * @param {string} root the working directory of the run
 * @param {object|null} config
 * @returns {string[]}
 * @exports
 * @ai.hint pure
 */
export function skillDirectories(root = process.cwd(), config = null) {
    const out = [];
    const extra = skillsDirectory(config);
    if (extra) out.push(path.resolve(extra));
    out.push(path.join(path.resolve(root), '.agents', 'skills'));
    out.push(path.join(path.resolve(root), '.claude', 'skills'));
    return [...new Set(out)];
}

/**
 * Find the skills of the run.
 *
 * A skill is a directory with a `SKILL.md` in it, or a markdown file with a name
 * and a description in its front matter.
 *
 * @param {string} root the working directory of the run
 * @param {{ config?: object|null, extraDirs?: string[] }} [options]
 * @returns {Promise<Array<{ name: string, description: string, path: string, source: string }>>}
 * @exports
 * @ai.hint io
 */
export async function discoverSkills(root = process.cwd(), { config = null, extraDirs = [] } = {}) {
    const dirs = [...extraDirs.map((dir) => path.resolve(dir)), ...skillDirectories(root, config)];
    const found = [];
    const seen = new Set();
    for (const dir of dirs) {
        const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
        for (const entry of entries) {
            if (!entry.isDirectory()) continue;
            const file = path.join(dir, entry.name, 'SKILL.md');
            const text = await readFile(file, 'utf8').catch(() => null);
            if (text === null) continue;
            const name = textOf(/^name:\s*(.+)$/m.exec(text)?.[1]).trim() || entry.name;
            if (seen.has(name)) continue;
            seen.add(name);
            found.push({
                name,
                description: textOf(/^description:\s*(.+)$/m.exec(text)?.[1]).trim(),
                path: file,
                source: dir,
            });
        }
    }
    return found;
}

/**
 * The names of the skills of the run.
 * @param {string} root
 * @param {{ config?: object|null, extraDirs?: string[] }} [options]
 * @returns {Promise<string[]>}
 * @exports
 * @ai.hint io
 */
export async function skillNames(root = process.cwd(), options = {}) {
    return (await discoverSkills(root, options)).map((skill) => skill.name);
}

/**
 * Read the text of one skill.
 * @param {string} root the working directory of the run
 * @param {string} name the name of the skill
 * @param {{ config?: object|null, extraDirs?: string[] }} [options]
 * @returns {Promise<string|null>} the text of the skill, or null when there is none
 * @exports
 * @ai.hint io
 */
export async function readSkill(root = process.cwd(), name = '', { config = null, extraDirs = [] } = {}) {
    const wanted = textOf(name).trim();
    if (!wanted) return null;
    const skills = await discoverSkills(root, { config, extraDirs });
    const skill = skills.find((item) => item.name === wanted);
    if (!skill) return null;
    return await readFile(skill.path, 'utf8').catch(() => null);
}
