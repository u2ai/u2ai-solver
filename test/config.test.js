/**
 * @file test/config.test.js
 * @module test/config
 * @purpose The tests of the configuration of the solver.
 *
 *   The config is the part of the CLI a user edits by hand, so every failure of it
 *   must name the exact path of the value that is wrong.
 *
 * @depends node:test, node:assert/strict, node:fs/promises, node:path, node:os,
 *          config
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { loadConfig, redactConfig, defaults } from '../src/config.js';

const HOME = await mkdtemp(path.join(os.tmpdir(), 'ai-solve-config-'));

/**
 * The environment of a test: the home of the house points into the temporary
 * directory, so the test never touches the home of the user.
 * @param {object} extra
 * @returns {object}
 */
function envOf(extra = {}) {
    return { AI_SOLVE_HOME: HOME, ...extra };
}

test.after(async () => {
    await rm(HOME, { recursive: true, force: true });
});

test('the config of the house loads with the defaults', async () => {
    const config = await loadConfig({ env: envOf(), cwd: HOME });
    // The model of the house is a family, and the family is resolved into the
    // member that takes the effort of the run.
    assert.ok(config.model.startsWith('openai/') || config.model.startsWith('anthropic/'));
    assert.equal(config.home, HOME);
    assert.ok(Array.isArray(config.backends));
});

test('the env of the house overrides the defaults', async () => {
    const config = await loadConfig({ env: envOf({ AI_SOLVE_MODEL: 'openai/gpt-6-luna' }), cwd: HOME });
    assert.equal(config.model, 'openai/gpt-6-luna');
});

test('a broken env value is ignored, not fatal', async () => {
    const config = await loadConfig({ env: envOf({ AI_SOLVE_EFFORT: 'nonsense' }), cwd: HOME });
    assert.equal(config.reasoning.effort, defaults.reasoning.effort);
});

test('an unknown section of a config file is a user error', async () => {
    const file = path.join(HOME, 'broken.json');
    await writeFile(file, JSON.stringify({ nonsense: true }), 'utf8');
    await assert.rejects(
        () => loadConfig({ configPath: file, env: envOf(), cwd: HOME }),
        /неизвестный раздел/,
    );
});

test('a broken JSON is a user error', async () => {
    const file = path.join(HOME, 'broken-json.json');
    await writeFile(file, '{ not json', 'utf8');
    await assert.rejects(
        () => loadConfig({ configPath: file, env: envOf(), cwd: HOME }),
        /некорректный JSON/,
    );
});

test('a value outside the enum is a user error that names the path', async () => {
    const file = path.join(HOME, 'bad-format.json');
    await writeFile(file, JSON.stringify({ formats: { output: 'pdf' } }), 'utf8');
    await assert.rejects(
        () => loadConfig({ configPath: file, env: envOf(), cwd: HOME }),
        /formats\.output/,
    );
});

test('the placeholders of the config are expanded', async () => {
    const file = path.join(HOME, 'placeholder.json');
    await writeFile(file, JSON.stringify({ model: '{{env:AI_SOLVE_MODEL}}' }), 'utf8');
    const config = await loadConfig({
        configPath: file,
        env: envOf({ AI_SOLVE_MODEL: 'openai/gpt-6-luna' }),
        cwd: HOME,
    });
    assert.equal(config.model, 'openai/gpt-6-luna');
});

test('the secrets of the config are shortened before they are printed', () => {
    const safe = redactConfig({ apiKey: 'sk-secret-value', backends: [{ baseURL: 'x', apiKey: 'sk-other' }] });
    assert.notEqual(safe.apiKey, 'sk-secret-value');
    assert.match(safe.apiKey, /…/);
    assert.notEqual(safe.backends[0].apiKey, 'sk-other');
});
