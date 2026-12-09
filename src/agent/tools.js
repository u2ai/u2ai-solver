/**
 * @file src/agent/tools.js
 * @module agent/tools
 * @purpose The executor of the tools: it runs the calls the model asks for inside the
 *          working directory and answers with a short text the model can read.
 *
 *   The catalogue of the house is the one of `@u2ai/serve`: read a file, list a
 *   directory, run a command, open a picture, take a screenshot. The solver owns two
 *   tools — the conversion of the formats and the size of a picture — and they run
 *   here.
 *
 *   So the house has one executor of the tools of the house, and the solver adds its
 *   own two without a second implementation of the rest.
 *
 *   Two rules keep the executor honest. A path that leaves the working directory is
 *   refused — the rules of the paths are the ones of the shared package. And a tool
 *   that fails is a **result**, not a crash: the model reads the message and decides
 *   what to do.
 *
 * @depends node:path, node:fs/promises, @u2ai/shared/access, @u2ai/shared/agent-paths-words,
 *          @u2ai/shared/media-image-size, @u2ai/serve, formats/convert, agent/tool-specs
 * @usedBy roles/index, cli, server/mcp
 * @exports createToolset, toolSpecs, enabledToolNames, TOOL_NAMES, CONFIG_KEYS
 * @ai.tags tools, agent
 * @ai.hint io
 */

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createAccess } from '@u2ai/shared/access';
import { resolveInside } from '@u2ai/shared/agent-paths-words';
import { pictureSize } from '@u2ai/shared/media-image-size';
import { convert, detectFormat } from '../formats/convert.js';
import {
    TOOL_SPECS,
    TOOL_NAMES,
    CONFIG_KEYS,
    OWN_TOOL_NAMES,
    toolSpecs,
    enabledToolNames,
    toolEnabled,
} from './tool-specs.js';

export { toolSpecs, enabledToolNames, TOOL_NAMES, CONFIG_KEYS, TOOL_SPECS };

const textOf = (value) => (typeof value === 'string' ? value : '');

/**
 * The bytes of a picture of the project, and the type of it.
 *
 * The name of the type is a claim and the bytes are the fact: a file that is named
 * `.png` and holds a JPEG is a JPEG, and the model must see it as one.
 *
 * @param {string} abs the absolute path of the file
 * @returns {Promise<{ bytes: Buffer, mime: string }>}
 * @ai.hint io
 */
async function readPicture(abs) {
    const bytes = await readFile(abs);
    const head = bytes.subarray(0, 12).toString('hex');
    if (head.startsWith('89504e47')) return { bytes, mime: 'image/png' };
    if (head.startsWith('ffd8ff')) return { bytes, mime: 'image/jpeg' };
    if (head.startsWith('47494638')) return { bytes, mime: 'image/gif' };
    if (head.startsWith('52494646')) return { bytes, mime: 'image/webp' };
    return { bytes, mime: 'image/png' };
}

/**
 * Create the toolset of a run: the executor of the tools and the list of the tools
 * the model may call.
 *
 * @param {{ root?: string, config?: object|null, env?: object, signal?: AbortSignal|null,
 *           onEvent?: Function|null }} [options]
 * @returns {{ execute: Function, specs: object[], names: string[], access: object }}
 * @exports
 * @ai.hint io
 */
export function createToolset({ root = process.cwd(), config = null, env = process.env, signal = null, onEvent = null } = {}) {
    const base = path.resolve(String(root ?? process.cwd()));
    const access = createAccess({ root: base, env });

    /**
     * Resolve a path of the model to a path inside the working directory.
     * @param {string} relative
     * @param {{ forWrite?: boolean }} [options]
     * @returns {Promise<{ abs: string, rel: string }>}
     * @ai.hint io
     */
    const inside = (relative, options = {}) => resolveInside(base, relative, options);

    /**
     * The work of one tool of the solver.
     * @param {string} name
     * @param {object} args
     * @returns {Promise<{ ok: boolean, text: string, data: object|null }>}
     * @ai.hint io
     */
    async function runOwn(name, args) {
        if (name === 'convert_format') {
            const text = textOf(args.text);
            const to = textOf(args.to).trim().toLowerCase();
            const from = textOf(args.from).trim().toLowerCase();
            const answer = convert(text, from || 'auto', to);
            if (!answer.ok) return { ok: false, text: answer.error ?? 'The conversion failed.', data: null };
            const guessed = from || detectFormat(text) || 'text';
            return {
                ok: true,
                text: answer.text,
                data: { from: guessed, to: answer.format, bytes: Buffer.byteLength(answer.text, 'utf8') },
            };
        }

        if (name === 'picture_size') {
            const { abs, rel } = await inside(textOf(args.path), { forWrite: false });
            const info = await pictureSize(base, path.relative(base, abs));
            return {
                ok: true,
                text: `${info.path}: ${info.width}×${info.height}, ${info.bytes} bytes.`,
                data: { ...info, path: rel },
            };
        }

        return { ok: false, text: `There is no tool named ${name}.`, data: null };
    }

    /**
     * Run one tool and answer with the text the model reads.
     *
     * @param {string} name the name of the tool
     * @param {object} args the arguments of the call
     * @returns {Promise<{ ok: boolean, text: string, data: object|null }>}
     * @ai.hint io
     */
    async function execute(name, args = {}) {
        onEvent?.({ type: 'tool.call', name, arguments: args ?? {} });
        try {
            const answer = await run(name, args ?? {});
            onEvent?.({ type: 'tool.result', name, text: answer.text, ok: answer.ok });
            return answer;
        } catch (error) {
            const message = error?.message ?? String(error);
            onEvent?.({ type: 'tool.result', name, text: message, ok: false });
            // A tool that fails is a fact of the work, not the end of the run.
            return { ok: false, text: message, data: null };
        }
    }

    /**
     * The work of one tool: the tools of the solver run here, the tools of the house
     * run in the house.
     *
     * @param {string} name
     * @param {object} args
     * @returns {Promise<{ ok: boolean, text: string, data: object|null }>}
     * @ai.hint io
     */
    async function run(name, args) {
        if (OWN_TOOL_NAMES.includes(name)) return await runOwn(name, args);

        const { executeTool } = await import('@u2ai/serve');
        const out = await executeTool(name, args, { root: base, config, signal });
        return {
            ok: true,
            text: typeof out?.text === 'string' ? out.text : JSON.stringify(out?.data ?? null),
            data: out?.data ?? null,
        };
    }

    const names = TOOL_NAMES.filter((name) => toolEnabled(config?.tools, name));

    return {
        execute,
        specs: toolSpecs(config?.tools, { names }),
        names,
        access,
    };
}
