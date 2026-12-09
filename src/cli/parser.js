/**
 * @file src/cli/parser.js
 * @module cli/parser
 * @purpose Parse the arguments of the CLI into the options the commands read.
 * @depends node:util, help
 * @exports parseArgv
 * @ai.tags cli
 * @ai.hint keep
 */

import { parseArgs } from 'node:util';
import { COMMAND_NAMES } from '../help.js';

/**
 * Parse the arguments of the CLI.
 *
 * The first positional is the command when it names one; anything else is an input of
 * the command, so `ai-solve solve "what is 2+2"` means the solve command with that
 * task.
 *
 * @param {string[]} argv
 * @returns {object}
 * @exports
 * @ai.hint pure
 */
export function parseArgv(argv) {
    const parsed = parseArgs({
        options: {
            config: { type: 'string', short: 'c' },
            model: { type: 'string', short: 'm' },
            effort: { type: 'string' },
            role: { type: 'string', short: 'r' },
            language: { type: 'string', short: 'l' },
            format: { type: 'string', short: 'f' },
            from: { type: 'string' },
            to: { type: 'string' },
            file: { type: 'string' },
            out: { type: 'string', short: 'o' },
            task: { type: 'string', short: 't' },
            url: { type: 'string', short: 'u' },
            port: { type: 'string' },
            host: { type: 'string' },
            json: { type: 'boolean', default: false },
            quiet: { type: 'boolean', default: false },
            verbose: { type: 'boolean', default: false },
            stdio: { type: 'boolean', default: false },
            http: { type: 'boolean', default: false },
            help: { type: 'boolean', short: 'h', default: false },
            version: { type: 'boolean', short: 'v', default: false },
        },
        strict: false,
        allowPositionals: true,
        args: argv,
    });

    const positionals = [...parsed.positionals];
    let command = 'solve';
    if (positionals.length) {
        // The first positional is the command when it names one; an unknown name is
        // kept, so the dispatcher answers with a clear error instead of starting
        // the default command.
        command = COMMAND_NAMES.includes(positionals[0]) ? positionals.shift() : positionals[0];
    }

    return {
        command,
        positionals,
        configPath: parsed.values.config ?? null,
        model: parsed.values.model ?? null,
        effort: parsed.values.effort ?? null,
        role: parsed.values.role ?? null,
        language: parsed.values.language ?? null,
        format: parsed.values.format ?? null,
        from: parsed.values.from ?? null,
        to: parsed.values.to ?? null,
        file: parsed.values.file ?? null,
        out: parsed.values.out ?? null,
        task: parsed.values.task ?? positionals[0] ?? null,
        url: parsed.values.url ?? null,
        port: parsed.values.port ?? null,
        host: parsed.values.host ?? null,
        json: parsed.values.json === true,
        quiet: parsed.values.quiet === true,
        verbose: parsed.values.verbose === true,
        stdio: parsed.values.stdio === true,
        http: parsed.values.http === true,
        help: parsed.values.help === true,
        version: parsed.values.version === true,
        flags: {
            json: parsed.values.json === true,
            quiet: parsed.values.quiet === true,
            verbose: parsed.values.verbose === true,
            help: parsed.values.help === true,
            version: parsed.values.version === true,
        },
    };
}
