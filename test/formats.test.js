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
    normalizeFormat,
    toHtml,
    toMarkdown,
    toMathMl,
} from '../src/formats/convert.js';
import { formatOfTask } from '../src/cli/once.js';

test('the house reads the format of a document', () => {
    assert.equal(detectFormat('# Title'), 'md');
    assert.equal(detectFormat('<p>text</p>'), 'html');
    assert.equal(detectFormat('<math><mi>x</mi></math>'), 'mathml');
    assert.equal(detectFormat('<span class="katex"><span></span></span>'), 'katex-html');
    assert.equal(detectFormat('just a sentence'), null);
});

test('markdown becomes html and the words survive', () => {
    const html = toHtml('# Title\n\nSome **bold** text.\n');
    assert.match(html, /<h1>Title<\/h1>/);
    assert.match(html, /<strong>bold<\/strong>/);
});

test('the plain text of a document is the text of it', () => {
    // The document is parsed and then the markup is taken off, so the heading keeps its
    // name and the marks of the text are not escaped.
    const text = convert('# Title\n\nValue $x^2$ here.\n', 'md', 'text').text;
    assert.match(text, /Title/);
    assert.doesNotMatch(text, /\\#/);
    assert.match(text, /x²/, 'the mathematics of the document keeps its marks');
});

test('the plain text of an html document is the text of it', () => {
    const text = convert('<h1>Title</h1><p>Value $x^2$ here.</p>', 'html', 'text').text;
    assert.match(text, /Title/);
    assert.doesNotMatch(text, /\\#/);
    assert.match(text, /x²/);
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

test('the way back from the markup of katex is exact', () => {
    const markup = katexMarkup('E=mc^2', false);
    assert.equal(latexOfKatex(markup), 'E=mc^2');
});

test('the katex of a formula is its source, and the markup is asked for by name', () => {
    // KaTeX is the renderer of the mathematics: the source is the concise spelling of
    // the formula, and the markup is the HTML of the renderer.
    assert.equal(convert('E=mc^2', 'latex', 'katex').text, 'E=mc^2');
    assert.match(convert('E=mc^2', 'latex', 'katex-html').text, /class="katex"/);
});

test('the plain text of a formula keeps the marks of the mathematics', () => {
    // The plain text is not the letters of the commands of LaTeX: it is the marks.
    assert.equal(convert('\\int f(x)\\,dx = F(x) + C', 'latex', 'text').text, '∫ f(x) dx = F(x) + C');
    assert.equal(convert('\\alpha + \\beta', 'latex', 'text').text, 'α + β');
    assert.equal(convert('x^2 + y^2 = z^2', 'latex', 'text').text, 'x² + y² = z²');
});

test('the round trip through mathml keeps the formula', () => {
    const markup = katexMarkup('E=mc^2', false);
    const mathml = convert(markup, 'katex-html', 'mathml').text;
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

test('the house reads the name of a format as a person writes it', () => {
    assert.equal(normalizeFormat('ascii'), 'text');
    assert.equal(normalizeFormat('tex'), 'latex');
    assert.equal(normalizeFormat('markdown'), 'md');
    assert.equal(normalizeFormat('katex'), 'katex');
    assert.equal(normalizeFormat('katex-html'), 'katex-html');
});

test('the format of a task is read from the words of the task', () => {
    assert.equal(formatOfTask('преобразовать в ASCII'), 'text');
    assert.equal(formatOfTask('преобразовать в KaTeX'), 'katex');
    assert.equal(formatOfTask('преобразовать в MathML'), 'mathml');
    assert.equal(formatOfTask('вывести в LaTeX'), 'latex');
    assert.equal(formatOfTask('перевести в html'), 'html');
    assert.equal(formatOfTask('реши задачу'), null);
});
