/**
 * @file test/tools.test.js
 * @module test/tools
 * @purpose The tests of the tools of the solver.
 *
 *   The catalogue of the solver is the catalogue of the house plus the two tools the
 *   solver owns. So the test names the tools of the house and the tools of the
 *   solver: a package that has its own tool keeps it, and the common one is not
 *   read twice.
 *
 * @depends node:test, node:assert/strict, agent/tool-specs, agent/tools
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    TOOL_NAMES,
    OWN_TOOL_NAMES,
    toolSpecs,
    enabledToolNames,
    toolEnabled,
    configKeyFor,
} from '../src/agent/tool-specs.js';
import { createToolset } from '../src/agent/tools.js';

test('the catalogue of the solver holds the tools of the house and its own two', () => {
    assert.ok(TOOL_NAMES.includes('read_file'), 'a tool of the house is missing');
    assert.ok(TOOL_NAMES.includes('convert_format'), 'a tool of the solver is missing');
    assert.deepEqual([...OWN_TOOL_NAMES], ['convert_format', 'picture_size']);
});

test('the names of the catalogue are unique', () => {
    const names = TOOL_NAMES.map((name) => name);
    assert.equal(new Set(names).size, names.length, 'a name of the catalogue is twice');
});

test('a tool that the config does not mention is on', () => {
    assert.equal(toolEnabled({}, 'convert_format'), true);
    assert.equal(toolEnabled({ format_convert: false }, 'convert_format'), false);
    assert.equal(configKeyFor('convert_format'), 'format_convert');
});

test('the specs of the tools are the shape of the Responses API', () => {
    const specs = toolSpecs({}, { names: ['convert_format'] });
    assert.equal(specs.length, 1);
    assert.equal(specs[0].type, 'function');
    assert.equal(specs[0].name, 'convert_format');
    assert.equal(specs[0].parameters.type, 'object');
    assert.deepEqual(specs[0].parameters.required, ['text', 'to']);
});

test('a tool that is switched off is not in the list', () => {
    assert.equal(enabledToolNames({ format_convert: false }, { names: ['convert_format'] }).length, 0);
});

test('the conversion of the formats is a tool of the run, and it costs no model', async () => {
    const toolset = createToolset({ root: process.cwd() });
    const answer = await toolset.execute('convert_format', { text: 'Value $x^2$ here.', to: 'latex' });
    assert.equal(answer.ok, true);
    assert.equal(answer.text.trim(), 'x^2');
    assert.equal(answer.data.to, 'latex');
});

test('a tool that fails is a result, not a crash', async () => {
    const toolset = createToolset({ root: process.cwd() });
    const answer = await toolset.execute('convert_format', { text: 'x', to: 'pdf' });
    assert.equal(answer.ok, false);
    assert.match(answer.text, /does not write pdf/);
});

test('a path that leaves the working directory is refused', async () => {
    const toolset = createToolset({ root: process.cwd() });
    const answer = await toolset.execute('picture_size', { path: '../../etc/passwd' });
    assert.equal(answer.ok, false);
    assert.match(answer.text, /outside the working directory|forbidden/i);
});
