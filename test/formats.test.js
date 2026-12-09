/**
 * @file test/formats.test.js
 * @module test/formats
 * @purpose The tests of the conversion between the formats of the house.
 *
 *   The conversion is the part of the solver that must be exact: it is the answer
 *   the house gives without a model, and an answer that costs no tokens must not
 *   cost correctness.
 *
 * @depends node:test, node:assert/strict, formats/convert
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    convert,
    detectFormat,
    extractMath,
    katexMarkup,
    latexOfKatex,
    toHtml,
    toMarkdown,
    toMathMl,
} from '../src/formats/convert.js';

test('the house reads the format of a document', () => {
    assert.equal(detectFormat('# Title'), 'md');
    assert.equal(detectFormat('<p>text</p>'), 'html');
    assert.equal(detectFormat('<math><mi>x</mi></math>'), 'mathml');
    assert.equal(detectFormat('<span class="katex"><span></span></span>'), 'katex');
    assert.equal(detectFormat('just a sentence'), null);
});

test('markdown becomes html and the words survive', () => {
    const html = toHtml('# Title\n\nSome **bold** text.\n');
    assert.match(html, /<h1>Title<\/h1>/);
    assert.match(html, /<strong>bold<\/strong>/);
});

test('html becomes markdown and the words survive', () => {
    const markdown = toMarkdown('<h1>Title</h1><p>Some <strong>bold</strong> text.</p>');
    assert.match(markdown, /# Title/);
    assert.match(markdown, /\*\*bold\*\*/);
});

test('the mathematics of a document keeps its spelling', () => {
    const html = toHtml('Value $E=mc^2$ here.\n');
    assert.match(html, /E=mc\^2/, 'the source of the formula travels in the annotation');
    assert.match(html, /annotation encoding="application\/x-tex"/);
});

test('an inline formula stays inline and a display formula stays a display one', () => {
    assert.doesNotMatch(toHtml('Value $x^2$ here.\n'), /katex-display/);
    assert.match(toHtml('Text\n\n$$\na^2\n$$\n'), /katex-display/);
});

test('latex becomes mathml and the tree is the tree of the formula', () => {
    const mathml = toMathMl('E=mc^2', 'latex');
    assert.match(mathml, /<math/);
    assert.match(mathml, /<mi>E<\/mi>/);
});

test('mathml becomes latex', () => {
    const latex = convert(toMathMl('E=mc^2', 'latex'), 'mathml', 'latex').text;
    assert.match(latex, /E\s*=\s*m/);
});

test('the way back from katex is exact', () => {
    const markup = katexMarkup('E=mc^2', false);
    assert.equal(latexOfKatex(markup), 'E=mc^2');
});

test('the round trip through mathml keeps the formula', () => {
    const markup = katexMarkup('E=mc^2', false);
    const mathml = convert(markup, 'katex', 'mathml').text;
    const back = convert(mathml, 'mathml', 'katex').text;
    assert.equal(latexOfKatex(back), 'E = m c^{2}');
});

test('a document becomes the mathematics of the document', () => {
    const latex = convert('# Title\n\nValue $E=mc^2$ here.\n', 'md', 'latex').text;
    assert.equal(latex.trim(), 'E=mc^2');
});

test('a formula becomes a document', () => {
    assert.equal(convert('E=mc^2', 'latex', 'md').text, '$$E=mc^2$$');
});

test('the house refuses a format it does not know', () => {
    const answer = convert('x', 'md', 'pdf');
    assert.equal(answer.ok, false);
    assert.match(answer.error, /does not write pdf/);
});

test('a document without mathematics says so instead of guessing', () => {
    const answer = convert('# Title\n\nJust prose.\n', 'md', 'latex');
    assert.equal(answer.ok, false);
    assert.match(answer.error, /no mathematics/);
});

test('the formulas of a document are found where they are', () => {
    const { formulas } = extractMath('a $x$ b $$y$$ c \\(z\\)');
    assert.deepEqual(formulas.map((formula) => formula.source), ['x', 'y', 'z']);
    assert.deepEqual(formulas.map((formula) => formula.display), [false, true, false]);
});
