/**
 * @file src/cli.js
 * @module cli
 * @purpose Parse argv, dispatch the commands, and map the failures to the exit codes.
 *
 *   The solver has three modes of work, and they are three commands:
 *
 *   - **once** — one command, one action: the task comes in and the answer goes out;
 *   - **chat** — a conversation that outlives the run: the turns of the session are
 *     kept, so the next question has the last answer in front of it;
 *   - **serve** — the service: the MCP server and the HTTP part of it, for the
 *     editors and the tools that talk to it.
 *
 * @depends node:util, node:path, node:fs/promises, config, @u2ai/shared/openai-client, roles/index,
 *          agent/tools, agent/context, agent/session, cli/parser, cli/renderer,
 *          cli/compatibility, cli/once, help
 * @exports HELP, parseArgv, main, EXIT
 * @ai.tags cli, dispatch
 * @ai.hint keep
 */

import { createRequire } from 'node:module';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { loadConfig, redactConfig } from './config.js';
import { createClient } from '@u2ai/shared/openai-client';
import { imagePart } from '@u2ai/shared/openai-responses';
import { createToolset } from './agent/tools.js';
import { createContext } from './agent/context.js';
import { createSessionStore } from './agent/session.js';
import { createPlainRenderer, createRenderer, detectMode } from './cli/renderer.js';
import { checkNodeVersion } from './cli/compatibility.js';
import { convertOnce, applyMathFormat, formatOfTask, formatOfFile, readInput, runOnce } from './cli/once.js';
import { HELP, COMMAND_NAMES } from './help.js';

const require = createRequire(import.meta.url);
const pkg = require('../package.json');

/** The exit codes of the CLI. */
export const EXIT = Object.freeze({ ok: 0, failure: 1, usage: 2, aborted: 130 });

/** The roles of the solver, and the role each command runs by default. */
const COMMAND_ROLES = Object.freeze({
    solve: 'solver',
    recognize: 'recognizer',
    convert: 'converter',
    translate: 'translator',
    analyze: 'analyzer',
    encode: 'encoder',
    decode: 'decoder',
    write: 'writer',
});

/**
 * A usage error: the message goes to stderr and the exit code is 2.
 * @param {string} message
 * @returns {number}
 * @ai.hint io
 */
function usage(message) {
    console.error(message);
    console.error('Run `ai-solve --help` for the commands and the options.');
    return EXIT.usage;
}

/**
 * Print the answer of a run.
 * @param {object} answer
 * @param {object} opts
 * @returns {void}
 * @ai.hint io
 */
/**
 * Print the answer of a run.
 *
 * The mathematics of the answer is put into the spelling that was asked for: a model
 * answers a formula in LaTeX, and the house knows the other spellings exactly.
 *
 * And the **formula** of the answer wins over its prose: a model that reads a formula
 * from a picture keeps the exact source of it in the field `formula`, while the prose
 * of the answer may spell it in its own words — and the words lose the marks that
 * have no letters, the integral sign among them. So the house asks for the spelling
 * of the formula, and not for the spelling of the prose.
 *
 * @param {object} answer
 * @param {object} opts
 * @returns {void}
 * @ai.hint io
 */
function printAnswer(answer, opts) {
    const wanted = opts.to ?? opts.format ?? null;
    const body = answer?.solution
        ?? answer?.recognition
        ?? answer?.conversion
        ?? answer?.translation
        ?? answer?.analysis
        ?? answer?.encoding
        ?? answer?.decoding
        ?? answer?.writing
        ?? null;

    // The mathematics of the answer is put into the spelling that was asked for. The
    // house reads the source of the formula, and not the prose of the model: the prose
    // may have flattened a mark that the source kept.
    if (body && wanted) {
        const formatted = applyMathFormat({ answer: body.answer, formula: body.formula }, wanted);
        if (formatted.text) {
            // The source of the formula is the one that is printed, and the house puts
            // it in the field `formula`: the field of the source of the formula. The
            // prose of the answer is left as the model wrote it.
            body.formula = formatted.text;
        }
    }

    if (opts.json) {
        console.log(JSON.stringify(answer, null, 2));
        return;
    }
    // The formula of the answer is the answer of a run about a formula: the prose
    // around it may have lost a mark that the formula kept.
    if (wanted && body && typeof body.formula === 'string' && body.formula.trim()) {
        console.log(body.formula);
        return;
    }
    if (body?.answer !== undefined) console.log(body.answer);
    else if (body?.text !== undefined) console.log(body.text);
    else if (body?.content !== undefined) console.log(body.content);
    else if (body?.data !== undefined) console.log(typeof body.data === 'string' ? body.data : JSON.stringify(body.data, null, 2));
    else if (answer?.text) console.log(answer.text);
    else console.log(JSON.stringify(answer, null, 2));
}

/**
 * The command of the once: one action, one answer.
 * @param {object} opts
 * @returns {Promise<number>}
 * @ai.hint io
 */
async function commandOnce(opts) {
    const cwd = opts.cwd ?? process.cwd();
    const role = opts.role ?? COMMAND_ROLES[opts.command] ?? 'solver';
    const { ROLE_NAMES } = await import('./roles/index.js');
    if (!ROLE_NAMES.includes(role)) {
        return usage(`There is no role named ${role}. The roles are: ${ROLE_NAMES.join(', ')}.`);
    }

    // The conversion is the exception: it is exact and it needs no key, so it runs
    // before the config is even loaded.
    if (opts.command === 'convert') {
        const input = await readInput({ file: opts.file, text: opts.task, cwd });
        if (!input.text.trim()) return usage('The command `convert` needs a file or a text.');
        const answer = convertOnce({
            text: input.text,
            from: opts.from ?? input.from,
            to: opts.to ?? opts.format ?? 'md',
        });
        if (!answer.ok) return usage(answer.error ?? 'The conversion failed.');
        if (opts.out) {
            await writeFile(path.resolve(opts.out), answer.text, 'utf8');
            console.log(`Wrote ${opts.out}`);
            return EXIT.ok;
        }
        if (opts.json) {
            console.log(JSON.stringify({ format: answer.format, text: answer.text }, null, 2));
            return EXIT.ok;
        }
        process.stdout.write(answer.text.endsWith('\n') ? answer.text : `${answer.text}\n`);
        return EXIT.ok;
    }

    let config;
    try {
        config = await loadConfig({ configPath: opts.configPath, cwd });
    } catch (error) {
        console.error(error?.message ?? String(error));
        return EXIT.failure;
    }

    const input = await readInput({ file: opts.file, text: opts.task, cwd });

    // The task of the run is the words of the user, and the input of the run is the
    // file they named. The two are apart: a file that holds a picture has no words in
    // it, and the words that ask for the format of the answer are in the task.
    const task = String(opts.task ?? '').trim();

    // The picture of the input travels as a picture: the bytes of a picture are not
    // text, and a model that receives them as letters sees a broken file.
    const parts = input.image
        ? [imagePart(input.image.bytes, input.image.mime)]
        : [];
    if (!task && !parts.length) return usage(`The command \`${opts.command}\` needs a task or a file.`);

    // The format that was asked for: the flag of the command, and then the words of
    // the task — «преобразовать в ASCII» is a request for the plain text.
    const wanted = opts.to ?? opts.format ?? formatOfTask(task);

    const renderer = detectMode() === 'tty'
        ? createRenderer({ verbose: opts.verbose, mode: opts.flags.json ? 'json' : (opts.flags.quiet ? 'quiet' : 'plain') })
        : createPlainRenderer({ verbose: opts.verbose, mode: opts.flags.json ? 'json' : (opts.flags.quiet ? 'quiet' : 'plain') });

    const toolset = createToolset({ root: cwd, config, onEvent: (event) => renderer.event(event) });
    let client;
    try {
        client = await createClient({
            config,
            env: process.env,
            root: cwd,
            onEvent: (event) => renderer.event(event),
        });
    } catch (error) {
        console.error(error?.message ?? String(error));
        return EXIT.failure;
    }

    const context = createContext();
    if (input.from) context.fact('the format of the input', input.from);

    // The document of the input is the task when the task named no file: the words of
    // the user and the text of the document are one thing then.
    const subject = task || input.text.trim();

    try {
        const answer = await runOnce({
            role,
            task: subject,
            parts,
            from: opts.from ?? input.from,
            to: wanted,
            language: opts.language ?? config.language ?? null,
            config,
            root: cwd,
            client,
            tools: toolset.names,
            execute: toolset.execute,
            model: opts.model ?? null,
            onEvent: (event) => renderer.event(event),
        });
        if (opts.out) {
            const body = answer?.solution?.answer ?? answer?.recognition?.text ?? answer?.text ?? '';
            await writeFile(path.resolve(opts.out), String(body), 'utf8');
            console.log(`Wrote ${opts.out}`);
            return EXIT.ok;
        }
        printAnswer(answer, { ...opts, to: wanted });
        return EXIT.ok;
    } catch (error) {
        if (error?.name === 'AbortError') {
            console.error('Aborted.');
            return EXIT.aborted;
        }
        console.error(`Error: ${error?.message ?? error}`);
        return EXIT.failure;
    } finally {
        client.close?.();
    }
}

/**
 * The command of the chat: a conversation that keeps its turns.
 * @param {object} opts
 * @returns {Promise<number>}
 * @ai.hint io
 */
async function commandChat(opts) {
    const { startChat } = await import('./cli/chat.js');
    return await startChat(opts);
}

/**
 * The command of the service: the MCP server and the HTTP part of it.
 * @param {object} opts
 * @returns {Promise<number>}
 * @ai.hint io
 */
async function commandServe(opts) {
    const { startServe } = await import('./cli/serve.js');
    return await startServe(opts);
}

/**
 * The command of the MCP server alone.
 * @param {object} opts
 * @returns {Promise<number>}
 * @ai.hint io
 */
async function commandMcp(opts) {
    const { startMcp } = await import('./cli/serve.js');
    return await startMcp(opts);
}

/**
 * The command of the tools: the list of them.
 * @returns {Promise<number>}
 * @ai.hint io
 */
async function commandTools() {
    const { TOOL_NAMES, TOOL_SPECS } = await import('./agent/tool-specs.js');
    console.log('The tools of the solver:');
    for (const name of TOOL_NAMES) {
        console.log(`  ${name} — ${TOOL_SPECS[name]?.description ?? ''}`);
    }
    return EXIT.ok;
}

/**
 * The command of the skills: the installed Agent Skills.
 * @returns {Promise<number>}
 * @ai.hint io
 */
async function commandSkills(opts) {
    const { discoverSkills } = await import('./agent/skills.js');
    const skills = await discoverSkills(process.cwd());
    if (!skills.length) {
        console.log('No skills found. Put markdown files into ~/.ai-solve/skills or .agents/skills.');
        return EXIT.ok;
    }
    for (const skill of skills) {
        console.log(`  ${skill.name} — ${skill.description || 'no description'}`);
    }
    return EXIT.ok;
}

/**
 * The command of the config: the resolved configuration.
 * @param {object} opts
 * @returns {Promise<number>}
 * @ai.hint io
 */
async function commandConfig(opts) {
    try {
        const config = await loadConfig({ configPath: opts.configPath, cwd: opts.cwd ?? process.cwd() });
        console.log(JSON.stringify(redactConfig(config), null, 2));
        return EXIT.ok;
    } catch (error) {
        console.error(error?.message ?? String(error));
        return EXIT.failure;
    }
}

/**
 * Main entry point: parse the arguments and dispatch the command.
 * @param {string[]} argv
 * @param {{ renderer?: object|null }} [options]
 * @returns {Promise<number>} the exit code
 * @exports
 * @ai.hint io
 */
export async function main(argv = process.argv.slice(2), { renderer: given = null } = {}) {
    const { parseArgv } = await import('./cli/parser.js');
    const opts = parseArgv(argv);
    if (opts.help) {
        console.log(HELP);
        return EXIT.ok;
    }
    if (opts.version) {
        console.log(pkg.version);
        return EXIT.ok;
    }

    const runtime = checkNodeVersion();
    if (!runtime.ok) {
        console.error(`Node.js ${runtime.required} is required, this is ${runtime.version}.`);
        return EXIT.failure;
    }

    if (opts.command === 'config') return await commandConfig(opts);
    if (opts.command === 'tools') return await commandTools(opts);
    if (opts.command === 'skills') return await commandSkills(opts);
    if (opts.command === 'mcp') return await commandMcp(opts);
    if (opts.command === 'serve') return await commandServe(opts);
    if (opts.command === 'chat') return await commandChat(opts);
    if (COMMAND_ROLES[opts.command]) return await commandOnce(opts);

    return usage(`Unknown command: ${opts.command}.`);
}

export { COMMAND_NAMES, HELP };
