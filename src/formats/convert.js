/**
 * @file src/formats/convert.js
 * @module formats/convert
 * @purpose The conversion between the formats of the house: markdown, html, latex,
 *          mathml and katex.
 *
 *   A document and its mathematics have many spellings, and the spelling is not the
 *   document. Markdown writes `$$E=mc^2$$`, HTML writes `<math>…</math>`, LaTeX writes
 *   `E=mc^2`, KaTeX writes the whole markup of the formula, and MathML writes the
 *   tree of the formula. They are one document, and the house converts them without
 *   the model: the conversion is exact, and an exact answer costs no tokens.
 *
 *   The house converts through the two canonical forms:
 *
 *   - **markdown** is the canonical *document*: it is what the user writes and what the
 *     answer of the solver is written in;
 *   - **latex** is the canonical *mathematics*: it is what every other spelling of a
 *     formula is derived from, and it is the only one both `temml` and `katex` read.
 *
 *   So `mathml → latex → katex` and `katex → latex → mathml` go through LaTeX, and
 *   `markdown → html` goes through the parser of markdown. Nothing is guessed: a
 *   document that does not parse comes back with the reason, and the original text
 *   is never lost.
 *
 * @depends none
 * @usedBy formats/index, agent/tools, roles/converter
 * @exports FORMATS, detectFormat, convert, toMarkdown, toHtml, toLatex, toMathMl, toKatex
 * @ai.tags formats, markdown, html, latex, mathml, katex
 * @ai.hint pure
 */

import { marked } from 'marked';
import TurndownService from 'turndown';
import temml from 'temml';
import { MathMLToLaTeX } from 'mathml-to-latex';
import katex from 'katex';

/**
 * The formats the house converts between.
 *
 * The formats are of two kinds. The **documents** hold prose and formulas together:
 * markdown, html and the plain text. The **mathematics** hold a formula alone: latex,
 * mathml and katex.
 *
 * KaTeX is the renderer of the mathematics, and it has two faces: the **source**,
 * which is the concise LaTeX-like spelling of a formula, and the **markup**, which is
 * the verbose HTML that the renderer produces. The house writes the source when the
 * caller asks for katex, and the markup only when the caller asks for html — the
 * markup is what a page needs, and the source is what a person reads.
 *
 * @type {ReadonlyArray<string>}
 * @exports
 */
export const FORMATS = Object.freeze(['md', 'html', 'latex', 'mathml', 'katex', 'katex-html', 'text']);

/**
 * The names of the formats of the house, with the spellings a person may use.
 * @type {Readonly<Record<string, string>>}
 * @exports
 */
export const FORMAT_ALIASES = Object.freeze({
    ascii: 'text',
    tex: 'latex',
    markdown: 'md',
    plain: 'text',
    'text/plain': 'text',
    'text/markdown': 'md',
    'text/html': 'html',
    'application/mathml+xml': 'mathml',
});

/** The turndown service of the house: one service for every conversion to markdown. */
const turndown = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '*',
});

turndown.addRule('mathml', {
    filter: (node) => node.nodeName === 'MATH',
    replacement: (content, node) => {
        const latex = node.getAttribute('data-latex');
        if (latex) return `$$${latex}$$`;
        const annotation = node.querySelector?.('annotation[encoding="application/x-tex"]');
        const source = annotation?.textContent ?? '';
        return source ? `$$${source}$$` : content;
    },
});

turndown.addRule('katex', {
    filter: (node) => node.classList?.contains?.('katex') && !node.querySelector?.('annotation'),
    replacement: (content, node) => {
        const annotation = node.querySelector?.('annotation[encoding="application/x-tex"]');
        const source = annotation?.textContent ?? '';
        return source ? `$$${source}$$` : content;
    },
});

/**
 * The placeholders of the mathematics, in the words of the markdown.
 *
 * The parser of markdown does not know LaTeX and would eat the dollars of a formula,
 * so the formulas are cut out before the document is parsed and put back after it.
 * The placeholder is a word of the markdown — not a mark of the control characters —
 * so the parser of markdown keeps it as it is.
 */
const MATH_PLACEHOLDER = 'u2aimathplaceholder';

turndown.addRule('math-placeholder', {
    filter: (node) => node.nodeType === 3 && /u2aimathplaceholder\d+/u.test(node.nodeValue ?? ''),
    replacement: (content) => content,
});

/**
 * The mathematics of a markdown document: the pieces that are formulas.
 *
 * The formulas are cut out before the document is parsed, because a parser of markdown
 * does not know LaTeX and would eat the dollars of a formula. Every formula goes back
 * to its place after the document is parsed.
 *
 * The kind of the formula travels with it: an inline formula stays inline and a display
 * formula stays a display one. A document that shows `$x$` in the middle of a sentence
 * must not come back with the formula on a line of its own.
 *
 * @param {string} text
 * @returns {{ text: string, formulas: { source: string, display: boolean }[] }}
 * @exports
 * @ai.hint pure
 */
export function extractMath(text) {
    const body = String(text ?? '');
    const formulas = [];
    const pattern = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|(?<!\$)\$([^$\n]+?)\$(?!\$)|\\\(([\s\S]+?)\\\)/g;
    const masked = body.replace(pattern, (match, display, displayAlt, inline, inlineAlt) => {
        const source = display ?? displayAlt ?? inline ?? inlineAlt ?? '';
        // `$$` and `\[` are the display forms, `$` and `\(` are the inline ones.
        const isDisplay = Boolean(display ?? displayAlt);
        formulas.push({ source: source.trim(), display: isDisplay });
        return `${MATH_PLACEHOLDER}${formulas.length - 1}END`;
    });
    return { text: masked, formulas };
}

/**
 * Put the mathematics back into a document that was parsed without it.
 * @param {string} text
 * @param {{ source: string, display: boolean }[]} formulas
 * @param {(formula: { source: string, display: boolean }) => string} render the renderer of one formula
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function restoreMath(text, formulas, render) {
    return String(text ?? '').replace(
        new RegExp(`${MATH_PLACEHOLDER}(\\d+)END`, 'g'),
        (match, index) => {
            const formula = formulas[Number(index)];
            return formula === undefined ? match : render(formula);
        },
    );
}

/**
 * The name of the format of the text.
 *
 * The name of the file says nothing here: the content says. A document that starts
 * with a tag is HTML, a document that holds a `<math>` tree is MathML, a document that
 * holds the markup of KaTeX is KaTeX, and a document with the fences and the bullets
 * of markdown is markdown.
 *
 * @param {string} text
 * @returns {string|null} the name of the format, or null when the text is not a document
 * @exports
 * @ai.hint pure
 */
export function detectFormat(text) {
    const body = String(text ?? '').trim();
    if (!body) return null;
    // The markup of KaTeX holds a tree of MathML inside it, and the tree is seen
    // first: so the markup of the renderer is looked for before the tree.
    if (/<span[^>]*class="[^"]*katex/i.test(body)) return 'katex-html';
    if (/<math[\s>]/i.test(body)) return 'mathml';
    if (/^\s*<!doctype html/i.test(body) || /^\s*<html[\s>]/i.test(body)) return 'html';
    if (/^\s*<[a-z][^>]*>/i.test(body)) return 'html';
    if (/^#{1,6}\s|\n#{1,6}\s|\n\s*[-*+]\s|\n\s*\d+\.\s|\[[^\]]+\]\([^)]+\)/.test(body)) return 'md';
    return null;
}

/**
 * Convert a document from one format of the house to another.
 *
 * The answer of the conversion carries the text of the result, the name of the format
 * it is in, and the reason of the failure when there is one. A failed conversion never
 * throws and never loses the text of the caller.
 *
 * @param {string} text the text to convert
 * @param {string} from the format of the text: `md`, `html`, `latex`, `mathml`, `katex`, `text` or `auto`
 * @param {string} to the format of the answer
 * @param {{ keepMath?: boolean }} [options]
 *   `keepMath` keeps the mathematics of the document as it is (the default). Without it
 *   the mathematics is dropped: a document of plain text has no formulas.
 * @returns {{ ok: boolean, text: string, format: string|null, error: string|null }}
 * @exports
 * @ai.hint pure
 */
export function convert(text, from = 'auto', to = 'md', { keepMath = true } = {}) {
    const source = String(text ?? '');
    // The name of the format is normalized: the house writes `text`, and a caller that
    // asks for `ascii` means the same thing — the plain text of the formula.
    const wanted = normalizeFormat(to);
    if (!FORMATS.includes(wanted)) {
        return { ok: false, text: source, format: null, error: `The house does not write ${wanted}.` };
    }
    const named = normalizeFormat(from);
    const guess = named && named !== 'auto' ? named : (detectFormat(source) ?? 'text');
    if (!FORMATS.includes(guess)) {
        return { ok: false, text: source, format: null, error: `The house does not read ${guess}.` };
    }
    if (guess === wanted) return { ok: true, text: source, format: wanted, error: null };

    try {
        const result = convertNamed(source, guess, wanted, { keepMath });
        return { ok: true, text: result.text, format: wanted, error: null };
    } catch (error) {
        return { ok: false, text: source, format: null, error: error?.message ?? String(error) };
    }
}

/**
 * The name of a format, in the words of the house.
 *
 * `ascii` and `text` are the same spelling: the plain text of a formula, written
 * with the marks of the Unicode. And `tex` is the name of `latex`.
 *
 * @param {string} name the name of the format
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function normalizeFormat(name) {
    const text = String(name ?? '').trim().toLowerCase();
    if (Object.hasOwn(FORMAT_ALIASES, text)) return FORMAT_ALIASES[text];
    if (text === 'katex-html' || text === 'katexhtml' || text === 'katex_html') return 'katex-html';
    return text;
}

/**
 * The conversion of two named formats.
 * @param {string} text
 * @param {string} from
 * @param {string} to
 * @param {{ keepMath?: boolean }} options
 * @returns {{ text: string }}
 * @ai.hint pure
 */
function convertNamed(text, from, to, { keepMath }) {
    // The formats of the house are of two kinds: the **documents** (markdown, html,
    // plain text) and the **mathematics** (latex, mathml, katex). A document holds
    // prose and formulas, and a formula holds a formula. So a conversion from a
    // document to a formula gives the formulas of the document, and a conversion from
    // a formula to a document wraps the formula into it.
    const isDocument = (name) => name === 'md' || name === 'html' || name === 'text';
    const isMath = (name) => name === 'latex' || name === 'mathml' || name === 'katex' || name === 'katex-html';

    if (from === 'md') {
        if (to === 'html') return { text: markdownToHtml(text, { keepMath }) };
        if (to === 'text') {
            // The plain text of a document is the text of it without the markup, and
            // the mathematics of it becomes the marks of the Unicode.
            const { text: masked, formulas } = extractMath(text);
            const plain = stripMarkdown(masked);
            return { text: restoreMath(plain, formulas, (formula) => latexToText(formula.source)) };
        }
        if (isMath(to)) {
            // A markdown document holds its mathematics in `$…` and `$$…$$`: the
            // formulas are cut out and converted one by one.
            const { formulas } = extractMath(text);
            if (!formulas.length) throw new Error('The document has no mathematics to convert.');
            return { text: formulas.map((formula) => convertFormula(formula, to)).join('\n') };
        }
    }

    if (from === 'html') {
        if (to === 'md') return { text: turndown.turndown(text) };
        if (to === 'text') {
            // The plain text of an HTML document is the text of it without the markup,
            // and the mathematics of it becomes the marks of the Unicode.
            const { text: masked, formulas } = extractMath(text);
            const plain = htmlToText(masked);
            return { text: restoreMath(plain, formulas, (formula) => latexToText(formula.source)) };
        }
        if (isMath(to)) {
            const { formulas } = extractMath(text);
            if (!formulas.length) throw new Error('The document has no mathematics to convert.');
            return { text: formulas.map((formula) => convertFormula(formula, to)).join('\n') };
        }
    }

    if (from === 'latex') {
        if (to === 'mathml') return { text: temml.renderToString(text, { displayMode: false, throwOnError: false, xml: true }) };
        if (to === 'katex') return { text: text };
        if (to === 'katex-html') return { text: katexMarkup(text, false) };
        if (to === 'md') return { text: `$$${text}$$` };
        if (to === 'html') return { text: katexMarkup(text, false) };
        if (to === 'text') return { text: latexToText(text) };
    }

    if (from === 'mathml') {
        const latex = MathMLToLaTeX.convert(text);
        if (to === 'latex') return { text: latex };
        if (to === 'katex') return { text: latex };
        if (to === 'katex-html') return { text: katexMarkup(latex, false) };
        if (to === 'md') return { text: `$$${latex}$$` };
        if (to === 'html') return { text: katexMarkup(latex, false) };
        if (to === 'text') return { text: latexToText(latex) };
    }

    if (from === 'katex') {
        // The markup of KaTeX is read back into its source: the annotation of the MathML
        // carries the exact text that was written.
        const latex = latexOfKatex(text);
        if (to === 'latex') return { text: latex };
        if (to === 'katex') return { text: latex };
        if (to === 'katex-html') return { text: text };
        if (to === 'mathml') return { text: temml.renderToString(latex, { displayMode: false, throwOnError: false, xml: true }) };
        if (to === 'md') return { text: `$$${latex}$$` };
        if (to === 'html') return { text: text };
        if (to === 'text') return { text: latexToText(latex) };
    }

    if (from === 'katex-html') {
        const latex = latexOfKatex(text);
        if (to === 'latex' || to === 'katex') return { text: latex };
        if (to === 'katex-html') return { text: text };
        if (to === 'mathml') return { text: temml.renderToString(latex, { displayMode: false, throwOnError: false, xml: true }) };
        if (to === 'md') return { text: `$$${latex}$$` };
        if (to === 'html') return { text: text };
        if (to === 'text') return { text: latexToText(latex) };
    }

    if (from === 'text') {
        // A plain text is a formula or a document, and the house cannot tell them
        // apart by looking: a text with a newline in it is a document, and a text
        // without one is a formula. So the question is asked of the caller.
        if (to === 'md' || to === 'html') return { text };
        if (to === 'latex' || to === 'mathml' || to === 'katex' || to === 'katex-html') {
            const formulas = extractMath(text).formulas;
            const source = formulas.length ? formulas.map((formula) => formula.source).join('\n') : text;
            return { text: convertFormula(source, to) };
        }
    }

    throw new Error(`The house does not convert ${from} into ${to}.`);
}

/**
 * The Unicode of the symbols of the mathematics.
 *
 * The plain text of a formula is not the letters of the commands of LaTeX: it is the
 * marks themselves. `∫` is one character, and a formula that is written with it is
 * read by every terminal and by every chat.
 *
 * @type {Readonly<Record<string, string>>}
 */
const UNICODE_SYMBOLS = Object.freeze({
    // The integrals and the sums.
    int: '∫', iint: '∬', iiint: '∭', oint: '∮',
    sum: '∑', prod: '∏', coprod: '∐',
    // The roots and the differentials.
    sqrt: '√', partial: '∂', nabla: '∇', infty: '∞', aleph: 'ℵ',
    // The relations.
    leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠',
    approx: '≈', equiv: '≡', sim: '∼', simeq: '≃', cong: '≅', propto: '∝',
    ll: '≪', gg: '≫', prec: '≺', succ: '≻',
    // The arrows.
    to: '→', rightarrow: '→', leftarrow: '←', gets: '←',
    Rightarrow: '⇒', Leftarrow: '⇐', leftrightarrow: '↔', Leftrightarrow: '⇔',
    mapsto: '↦', longrightarrow: '⟶', longleftarrow: '⟵',
    // The sets.
    in: '∈', notin: '∉', ni: '∋', subset: '⊂', supset: '⊃',
    subseteq: '⊆', supseteq: '⊇', cup: '∪', cap: '∩',
    emptyset: '∅', varnothing: '∅',
    // The operators.
    pm: '±', mp: '±', times: '×', div: '÷', cdot: '·', ast: '∗',
    star: '⋆', circ: '∘', bullet: '∙', oplus: '⊕', otimes: '⊗',
    perp: '⊥', parallel: '∥', angle: '∠', triangle: '△',
    // The logic.
    forall: '∀', exists: '∃', nexists: '∄', neg: '¬', lnot: '¬',
    land: '∧', wedge: '∧', lor: '∨', vee: '∨',
    // The brackets and the marks.
    langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋',
    lceil: '⌈', rceil: '⌉', lbrace: '{', rbrace: '}',
    prime: '′', degree: '°', hbar: 'ℏ', ell: 'ℓ', Re: 'ℜ', Im: 'ℑ',
    // The letters of the greek.
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε',
    zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ',
    lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', varpi: 'ϖ', rho: 'ρ',
    varrho: 'ϱ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'ϕ',
    varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
    Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
});

/** The superscripts of the ASCII that a formula may use. */
const SUPERSCRIPTS = Object.freeze({
    0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷',
    8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
    n: 'ⁿ', i: 'ⁱ', a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', k: 'ᵏ',
    m: 'ᵐ', n2: 'ⁿ', p: 'ᵖ', r: 'ʳ', s: 'ˢ', t: 'ᵗ', u: 'ᵘ', v: 'ᵛ',
    w: 'ʷ', x: 'ˣ', y: 'ʸ', z: 'ᶻ',
});

/** The subscripts of the ASCII that a formula may use. */
const SUBSCRIPTS = Object.freeze({
    0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇',
    8: '₈', 9: '₉', '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎',
    a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', l: 'ₗ', m: 'ₘ',
    n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ', u: 'ᵤ', v: 'ᵥ',
    x: 'ₓ', i2: 'ᵢ',
});

/**
 * The plain text of a formula: the marks of the mathematics, and no command of LaTeX.
 *
 * The formula is not rebuilt from its tree: the source of it is read, so a formula
 * that the house cannot name keeps its own text. And the marks that have no letter
 * in the ASCII are the marks of the Unicode — `∫` is `∫`, not `int`.
 *
 * @param {string} source the LaTeX of the formula
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function latexToText(source) {
    let text = String(source ?? '').trim();
    if (!text) return '';

    // The groups of LaTeX become the groups of the plain text: the braces go, and
    // the brackets of the arguments stay, so the grouping of the formula survives.
    text = text.replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '($1)/($2)');
    text = text.replace(/\\sqrt\s*\{([^{}]*)\}/g, '√($1)');
    text = text.replace(/\\(?:text|mathrm|mathbf|mathit|mathsf|mathcal|operatorname)\s*\{([^{}]*)\}/g, '$1');
    text = text.replace(/\\(?:left|right|big|Big|bigg|Bigg)\b/g, '');

    // The commands become the marks they name.
    text = text.replace(/\\([a-zA-Z]+)/g, (match, name) => {
        if (Object.hasOwn(UNICODE_SYMBOLS, name)) return UNICODE_SYMBOLS[name];
        // An unknown command keeps its name: the formula stays readable, and nothing
        // of it is lost silently.
        return name;
    });

    // The marks of the LaTeX that are written in their own way.
    text = text
        .replace(/\\%/g, '%')
        .replace(/\\&/g, '&')
        .replace(/\\\$/g, '$')
        .replace(/\\#/g, '#')
        .replace(/\\\{/g, '{')
        .replace(/\\\}/g, '}')
        .replace(/\\\\_/g, '_')
        .replace(/\\\\/g, '\\')
        // The spaces of LaTeX: `\,` is a thin space, `\:` and `\;` are the wider ones
        // and `\!` is a negative one. The plain text has one space, so they all become
        // it — and a space that is not there stays not there.
        .replace(/\\[,;:!]/g, ' ')
        .replace(/\\!/g, '');

    // The powers and the indexes: the marks of the Unicode when they exist, and the
    // brackets of the plain text when they do not.
    text = text.replace(/\^\{([^{}]*)\}|\^(\S)/g, (match, braced, single) => {
        const body = braced ?? single ?? '';
        const raised = [...body].every((char) => Object.hasOwn(SUPERSCRIPTS, char))
            ? [...body].map((char) => SUPERSCRIPTS[char]).join('')
            : `^(${body})`;
        return raised;
    });
    text = text.replace(/_\{([^{}]*)\}|_(\S)/g, (match, braced, single) => {
        const body = braced ?? single ?? '';
        const lowered = [...body].every((char) => Object.hasOwn(SUBSCRIPTS, char))
            ? [...body].map((char) => SUBSCRIPTS[char]).join('')
            : `_(${body})`;
        return lowered;
    });

    // The braces of a group go, and the spaces of the LaTeX are the spaces of the
    // plain text.
    text = text.replace(/[{}]/g, '');

    // The spacing of the operators. LaTeX puts a space around a binary operator even
    // when the source has none: `dx=F(x)` is written with the space of the
    // mathematics, not with the space of the source. The plain text keeps that space,
    // so `dx = F(x)` reads as it should.
    text = text.replace(/([+\-=<>≤≥≠≈≡,;:])(?=[^\s])/g, '$1 ');
    text = text.replace(/(?<=[^\s])([+\-=<>≤≥≠≈≡,;:])/g, ' $1');

    text = text.replace(/[ \t]{2,}/g, ' ').trim();
    return text;
}

/**
 * The LaTeX of a formula, whatever the spelling of it was.
 * @param {{ source: string, display: boolean }|string} formula the formula
 * @param {string} to
 * @returns {string}
 * @ai.hint pure
 */
function convertFormula(formula, to) {
    const isRecord = typeof formula === 'object' && formula !== null;
    const source = String(isRecord ? formula.source : formula ?? '').trim();
    const display = isRecord ? Boolean(formula.display) : false;
    if (!source) return '';
    if (to === 'latex' || to === 'katex') return source;
    if (to === 'text') return latexToText(source);
    if (to === 'mathml') return temml.renderToString(source, { displayMode: display, throwOnError: false, xml: true });
    if (to === 'katex-html') return katexMarkup(source, display);
    if (to === 'html') return katexMarkup(source, display);
    if (to === 'md') return display ? `$$${source}$$` : `$${source}$`;
    return source;
}

/**
 * The LaTeX of the markup of KaTeX.
 *
 * KaTeX keeps the source of the formula inside itself: the `annotation` of the MathML
 * carries the exact text that was written. So the way back is exact, and not a guess
 * of the tree of the formula.
 *
 * @param {string} text the markup of KaTeX
 * @returns {string}
 * @ai.hint pure
 */
export function katexMarkup(source, display = false) {
    return katex.renderToString(String(source ?? ''), {
        output: 'htmlAndMathml',
        throwOnError: false,
        displayMode: display,
    });
}

/**
 * The LaTeX of the markup of KaTeX.
 *
 * KaTeX keeps the source of the formula inside itself: the `annotation` of the MathML
 * carries the exact text that was written. So the way back is exact, and not a guess
 * of the tree of the formula.
 *
 * @param {string} text the markup of KaTeX
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function latexOfKatex(text) {
    const body = String(text ?? '');
    const annotation = /<annotation[^>]*encoding="application\/x-tex"[^>]*>([\s\S]*?)<\/annotation>/i.exec(body);
    if (annotation) return decodeEntities(annotation[1].trim());
    // No annotation: the tree of the formula is the only thing left, and it is read
    // through MathML.
    const math = /<math[\s\S]*?<\/math>/i.exec(body);
    if (math) {
        try {
            return MathMLToLaTeX.convert(math[0]).trim();
        } catch {
            return body;
        }
    }
    return body;
}

/**
 * The plain text of an HTML document.
 *
 * The house has no DOM here — the CLI runs in Node.js — so the text is read out of
 * the markup by the rules of the markup itself: the blocks become lines, the inline
 * marks go, and the entities are decoded.
 *
 * @param {string} text the HTML of the document
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function htmlToText(text) {
    let body = String(text ?? '');
    body = body.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
    body = body.replace(/<\s*br\s*\/?\s*>/gi, '\n');
    body = body.replace(/<\s*\/?\s*(p|div|section|article|header|footer|main|aside|nav|ul|ol|table|tr|blockquote|pre|figure|figcaption|dl|dt|dd|form|fieldset|h[1-6])\b[^>]*>/gi, '\n');
    body = body.replace(/<[^>]+>/g, '');
    body = decodeEntities(body);
    body = body.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n');
    return body.trim();
}

/**
 * The text of a markdown document without its markup.
 *
 * The document is parsed first — the parser is the one that knows what a heading is
 * — and the markup of the result is taken off after that. So the text of a document
 * is the text of it, and not the escape of its marks.
 *
 * @param {string} text
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function stripMarkdown(text) {
    const { text: masked, formulas } = extractMath(text);
    const html = String(marked.parse(masked) ?? '');
    const plain = htmlToText(html);
    return restoreMath(plain, formulas, (formula) => latexToText(formula.source));
}

/**
 * The HTML of a markdown document.
 *
 * The mathematics is cut out before the document is parsed: a parser of markdown does
 * not know LaTeX and would eat the dollars of a formula. The formulas go back into the
 * HTML as the markup of KaTeX.
 *
 * @param {string} text
 * @param {{ keepMath?: boolean }} [options]
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function markdownToHtml(text, { keepMath = true } = {}) {
    const { text: masked, formulas } = extractMath(text);
    const html = String(marked.parse(masked) ?? '');
    if (!keepMath || !formulas.length) return html;
    return restoreMath(html, formulas, (formula) => katexMarkup(formula.source, formula.display));
}

/**
 * The markdown of an HTML document.
 * @param {string} text
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function toMarkdown(text) {
    return turndown.turndown(String(text ?? ''));
}

/**
 * The HTML of a markdown document.
 * @param {string} text
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function toHtml(text) {
    return markdownToHtml(text);
}

/**
 * The LaTeX of a formula in any spelling of it.
 * @param {string} text
 * @param {string} [from] the spelling of the input: `md`, `html`, `mathml`, `katex` or `auto`
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function toLatex(text, from = 'auto') {
    const guess = String(from).trim().toLowerCase();
    const body = String(text ?? '');
    if (guess === 'mathml') return MathMLToLaTeX.convert(body);
    if (guess === 'katex') return latexOfKatex(body);
    if (guess === 'latex') return body;
    const { formulas } = extractMath(body);
    if (formulas.length) return formulas.map((formula) => formula.source).join('\n');
    return latexOfKatex(body);
}

/**
 * The MathML of a formula in any spelling of it.
 * @param {string} text
 * @param {string} [from]
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function toMathMl(text, from = 'auto') {
    return convert(text, from, 'mathml').text;
}

/**
 * The markup of KaTeX of a formula in any spelling of it.
 * @param {string} text
 * @param {string} [from]
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function toKatex(text, from = 'auto') {
    return convert(text, from, 'katex').text;
}

/**
 * The entities of the text, decoded.
 * @param {string} text
 * @returns {string}
 * @ai.hint pure
 */
function decodeEntities(text) {
    return String(text ?? '')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#0?39;/g, "'")
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&');
}
