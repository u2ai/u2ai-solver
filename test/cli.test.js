/**
 * @file test/cli.test.js
 * @module test/cli
 * @purpose The tests of the command line of the solver.
 *
 *   The CLI is the face of the package: the arguments it takes, the commands it
 *   answers to and the exit codes it gives.
 *
 * @depends node:test, node:assert/strict, cli/parser, cli, help
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArgv } from '../src/cli/parser.js';
import { COMMAND_NAMES, HELP } from '../src/help.js';
import { EXIT } from '../src/cli.js';

test('the command of the CLI is the first positional when it names one', () => {
    assert.equal(parseArgv(['solve', 'what is 2+2']).command, 'solve');
    assert.equal(parseArgv(['convert']).command, 'convert');
});

test('an unknown command is kept, so the dispatcher can answer with it', () => {
    assert.equal(parseArgv(['nonsense']).command, 'nonsense');
});

test('the task of a command is its first positional', () => {
    assert.equal(parseArgv(['solve', 'what is 2+2']).task, 'what is 2+2');
    assert.equal(parseArgv(['solve', '--task', 'what is 2+2']).task, 'what is 2+2');
});

test('the flags of the CLI are read', () => {
    const opts = parseArgv(['solve', '--model', 'openai/gpt-6-luna', '--role', 'solver', '--json']);
    assert.equal(opts.model, 'openai/gpt-6-luna');
    assert.equal(opts.role, 'solver');
    assert.equal(opts.json, true);
    assert.equal(opts.flags.json, true);
});

test('an unknown flag does not break the CLI', () => {
    const opts = parseArgv(['solve', '--nonsense', 'task']);
    assert.equal(opts.command, 'solve');
    assert.equal(opts.task, 'task');
});

test('the help of the CLI names the three modes of the work', () => {
    assert.match(HELP, /ai-solve/);
    assert.match(HELP, /solve <task>/);
    assert.match(HELP, /convert <file>/);
    assert.match(HELP, /mcp/);
    assert.match(HELP, /serve/);
    assert.match(HELP, /~\/\.ai-solve/);
});

test('the commands of the CLI are the ones of the house', () => {
    for (const name of ['solve', 'recognize', 'convert', 'translate', 'mcp', 'serve', 'config']) {
        assert.ok(COMMAND_NAMES.includes(name), `the command ${name} is missing`);
    }
});

test('the exit codes of the CLI are the ones of the house', () => {
    assert.equal(EXIT.ok, 0);
    assert.equal(EXIT.failure, 1);
    assert.equal(EXIT.usage, 2);
    assert.equal(EXIT.aborted, 130);
});
