/**
 * @file test/roles.test.js
 * @module test/roles
 * @purpose The tests of the roles of the solver.
 *
 *   A role is a request to the model with a schema of the answer. The schema is
 *   the contract: the answer of the model is held to it, and a broken answer is
 *   named rather than passed on as if it were whole.
 *
 * @depends node:test, node:assert/strict, roles/index
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ROLE_NAMES,
    ROLE_PROMPTS,
    ROLE_TOOLS,
    resolveRole,
    roleToolNames,
} from '../src/roles/index.js';
import { shapeRecognition } from '../src/roles/recognizer.js';
import { shapeSolution } from '../src/roles/solver.js';
import { shapeConversion } from '../src/roles/converter.js';
import { shapeTranslation } from '../src/roles/translator.js';

test('the roles of the solver are the eight of them', () => {
    assert.deepEqual([...ROLE_NAMES], [
        'recognizer', 'solver', 'converter', 'translator', 'analyzer', 'encoder', 'decoder', 'writer',
    ]);
    for (const name of ROLE_NAMES) {
        assert.ok(ROLE_PROMPTS[name], `the role ${name} has no instructions`);
        assert.ok(ROLE_TOOLS[name], `the role ${name} has no mode of the tools`);
    }
});

test('the chain of the settings of a role is the role, then the default, then the top', () => {
    const config = {
        model: 'top/model',
        reasoning: { effort: 'medium' },
        roles: {
            default: { model: 'default/model', effort: 'low' },
            solver: { model: 'solver/model' },
        },
    };
    const settings = resolveRole(config, 'solver');
    assert.equal(settings.model, 'solver/model');
    assert.equal(settings.effort, 'low');
    // A role that names nothing takes the default of the roles.
    assert.equal(resolveRole(config, 'writer').model, 'default/model');
    // A role that is not in the config takes the top of the config.
    assert.equal(resolveRole({ model: 'top/model' }, 'writer').model, 'top/model');
});

test('the mode of the tools decides what a role may call', () => {
    const names = ['read_file', 'write_file', 'view_image', 'convert_format'];
    // The translator writes nothing: it has no tools at all.
    assert.deepEqual(roleToolNames({}, 'translator', names), []);
    // The recognizer reads: it does not write.
    assert.deepEqual(roleToolNames({}, 'recognizer', names), ['read_file', 'view_image', 'convert_format']);
    // The solver writes: it has the whole catalogue.
    assert.deepEqual(roleToolNames({}, 'solver', names), names);
});

test('the config may narrow the tools of a role', () => {
    const config = { roles: { solver: { tools: ['read_file'] } } };
    assert.deepEqual(roleToolNames(config, 'solver', ['read_file', 'write_file']), ['read_file']);
});

test('a broken answer of the recognizer becomes a whole one', () => {
    const shape = shapeRecognition(null);
    assert.equal(shape.kind, 'other');
    assert.equal(shape.text, '');
    assert.deepEqual(shape.objects, []);
    assert.equal(shape.confidence, 'unknown');
});

test('the answer of the recognizer keeps what it read', () => {
    const shape = shapeRecognition({
        kind: 'text',
        text: 'Hello',
        objects: ['a button'],
        math: ['x^2'],
        summary: 'A greeting.',
        confidence: 'high',
        notes: [],
    });
    assert.equal(shape.kind, 'text');
    assert.equal(shape.text, 'Hello');
    assert.deepEqual(shape.math, ['x^2']);
    assert.equal(shape.confidence, 'high');
});

test('the answer of the solver keeps its steps and its check', () => {
    const shape = shapeSolution({
        answer: '4',
        steps: [{ step: 'add', detail: '2 + 2' }, { step: '', detail: 'a step without a name' }],
        formula: '',
        check: '2 + 2 = 4',
        confidence: 'high',
        notes: [],
    });
    assert.equal(shape.answer, '4');
    assert.equal(shape.steps.length, 1, 'a step without a name is not a step');
    assert.equal(shape.check, '2 + 2 = 4');
});

test('the answer of the converter keeps what was lost', () => {
    const shape = shapeConversion({
        format: 'html',
        content: '<p>x</p>',
        kept: ['the heading'],
        changed: [],
        lost: ['the footnote'],
    });
    assert.equal(shape.format, 'html');
    assert.deepEqual(shape.lost, ['the footnote']);
});

test('the answer of the translator keeps the words it could not translate', () => {
    const shape = shapeTranslation({
        text: 'Привет',
        language: 'ru',
        sourceLanguage: 'en',
        untranslated: [{ term: 'Kubernetes', reason: 'a name of a product' }, { term: '', reason: 'no term' }],
        notes: [],
    });
    assert.equal(shape.text, 'Привет');
    assert.equal(shape.untranslated.length, 1);
    assert.equal(shape.untranslated[0].term, 'Kubernetes');
});
