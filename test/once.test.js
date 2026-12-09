/**
 * @file test/once.test.js
 * @module test/once
 * @purpose The tests of the mode of the once: the input of a run and the spelling of
 *          the answer.
 *
 *   Two rules are tested here. A **picture** is not read as text: the bytes of a
 *   picture are not text, and a model that receives them as letters sees a broken
 *   file. And the **mathematics** of the answer is put into the spelling that was
 *   asked for, because the house knows the spellings exactly and the model does not.
 *
 * @depends node:test, node:assert/strict, node:fs/promises, node:os, node:path,
 *          cli/once
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { applyMathFormat, formatOfFile, readInput } from '../src/cli/once.js';

const HOME = await mkdtemp(path.join(os.tmpdir(), 'ai-solve-once-'));

test.after(async () => {
    await rm(HOME, { recursive: true, force: true });
});

test('the format of a file is named by its name', () => {
    assert.equal(formatOfFile('a.md'), 'md');
    assert.equal(formatOfFile('a.html'), 'html');
    assert.equal(formatOfFile('a.tex'), 'latex');
    assert.equal(formatOfFile('a.mathml'), 'mathml');
    assert.equal(formatOfFile('a.png'), null);
});

test('a task that names a file on the disk is that file', async () => {
    const file = path.join(HOME, 'note.md');
    await writeFile(file, '# Title\n', 'utf8');
    const input = await readInput({ text: file, cwd: HOME });
    assert.equal(input.text, '# Title\n');
    assert.equal(input.from, 'md');
    assert.equal(input.image, null);
});

test('a task that names nothing is the text of the task', async () => {
    const input = await readInput({ text: 'just a question', cwd: HOME });
    assert.equal(input.text, 'just a question');
    assert.equal(input.image, null);
});

test('a picture travels as a picture, and not as text', async () => {
    // A PNG of one pixel: the magic of it is what the house looks at.
    const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
    );
    const file = path.join(HOME, 'dot.png');
    await writeFile(file, png);
    const input = await readInput({ text: file, cwd: HOME });
    assert.equal(input.text, '', 'the picture is not read as text');
    assert.equal(input.from, 'image');
    assert.equal(input.image.mime, 'image/png');
    assert.equal(input.image.bytes.length, png.length);
});

test('the mathematics of the answer is put into the spelling that was asked for', () => {
    const latex = '```latex\n\\int f(x)\\,dx = F(x) + C\n```';
    // The katex of a formula is its source: the renderer is what turns it into the
    // markup, and the caller that wants the markup asks for katex-html.
    const katex = applyMathFormat(latex, 'katex');
    assert.equal(katex.converted, true);
    assert.equal(katex.text, '\\int f(x)\\,dx = F(x) + C');

    const markup = applyMathFormat(latex, 'katex-html');
    assert.equal(markup.converted, true);
    assert.match(markup.text, /class="katex"/);
    // The source of the formula survives the way back: the house reads it out of the
    // annotation of the MathML and never rebuilds it from the tree.
    assert.match(markup.text, /<annotation encoding="application\/x-tex">/);

    const mathml = applyMathFormat(latex, 'mathml');
    assert.equal(mathml.converted, true);
    assert.match(mathml.text, /<math/);
    assert.match(mathml.text, /∫|int/);
});

test('an answer that came in mathml is put into the spelling that was asked for', () => {
    const mathml = '```xml\n<math xmlns="http://www.w3.org/1998/Math/MathML"><mrow><mi>E</mi></mrow></math>\n```';
    const katex = applyMathFormat(mathml, 'katex');
    assert.equal(katex.converted, true);
    assert.equal(katex.text, 'E');
});

test('the fence of the answer is taken off', () => {
    const latex = '```latex\nE=mc^2\n```';
    const answer = applyMathFormat(latex, 'katex');
    assert.doesNotMatch(answer.text, /```/);
});

test('a formula in latex is left alone when latex is what was asked for', () => {
    const answer = applyMathFormat('E=mc^2', 'latex');
    assert.equal(answer.converted, false);
    assert.equal(answer.text, 'E=mc^2');
});

test('the whole formula is kept, and not only the result of the task', () => {
    // The model may put the whole formula in the answer and only the result in the
    // field `formula`: the house takes the one that carries the mathematics.
    const answer = {
        answer: '<math xmlns="http://www.w3.org/1998/Math/MathML"><mrow><msubsup><mo>∫</mo>'
            + '<mn>2</mn><mn>4</mn></msubsup><mo>(</mo><msup><mi>y</mi><mn>2</mn></msup>'
            + '<mo>−</mo><mn>3</mn><mi>y</mi><mo>+</mo><mn>5</mn><mo>)</mo><mi>d</mi><mi>y</mi>'
            + '<mo>=</mo><mfrac><mn>32</mn><mn>3</mn></mfrac></mrow></math>',
        formula: '\\frac{32}{3}',
    };
    const text = applyMathFormat(answer, 'text');
    assert.match(text.text, /∫/, 'the integral sign survives');
    assert.match(text.text, /32/, 'the value of the integral survives');
});

test('the answer of the model is used when it is flat text', () => {
    // The prose of the model has flattened the formula, and the field `formula` holds
    // the source of it: the house reads the source.
    const answer = { answer: 'int f(x) dx = F(x) + C', formula: '\\int f(x)\\,dx = F(x) + C' };
    assert.equal(applyMathFormat(answer, 'text').text, '∫ f(x) dx = F(x) + C');
});

test('a formula that is already in the spelling is left alone', () => {
    const katex = '<span class="katex">...</span>';
    const answer = applyMathFormat(katex, 'katex-html');
    assert.equal(answer.converted, false);
    assert.equal(answer.text, katex);
});
