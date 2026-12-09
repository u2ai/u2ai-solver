/**
 * @file src/cli/once.js
 * @module cli/once
 * @purpose One command, one action: the mode of the CLI that answers one task.
 *
 *   The mode of the once is the plainest one: the task comes in, the role answers,
 *   and the answer is printed. There is no session, no state and no service — the
 *   command does its work and the terminal is clean again.
 *
 *   The conversion is the exception: it needs neither a key nor a model, so it runs
 *   even when the house has no key at all. A conversion that asks the model for a
 *   result the harness knows exactly is a conversion that costs money for nothing.
 *
 * @depends cli/renderer, config, roles/index, agent/tools, formats/convert
 * @usedBy cli
 * @exports runOnce, convertOnce
 * @ai.tags cli, once
 * @ai.hint io
 */

import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { convert, detectFormat, normalizeFormat } from '../formats/convert.js';

/**
 * The format of a file, by its name.
 * @param {string} file
 * @returns {string|null}
 * @exports
 * @ai.hint pure
 */
export function formatOfFile(file) {
    const name = String(file ?? '').toLowerCase();
    if (name.endsWith('.md') || name.endsWith('.markdown')) return 'md';
    if (name.endsWith('.html') || name.endsWith('.htm')) return 'html';
    if (name.endsWith('.latex') || name.endsWith('.tex')) return 'latex';
    if (name.endsWith('.mathml') || name.endsWith('.mml')) return 'mathml';
    if (name.endsWith('.katex')) return 'katex';
    return null;
}

/**
 * The bytes of a picture of the project, and the type of it.
 *
 * The name of the type is a claim and the bytes are the fact: a file that is named
 * `.png` and holds a JPEG is a JPEG, and the model must see it as one.
 *
 * @param {string} abs the absolute path of the file
 * @returns {Promise<{ bytes: Buffer, mime: string }|null>} null when the file is not a picture
 * @exports
 * @ai.hint io
 */
export async function readPicture(abs) {
    const bytes = await readFile(abs);
    const head = bytes.subarray(0, 12).toString('hex');
    if (head.startsWith('89504e47')) return { bytes, mime: 'image/png' };
    if (head.startsWith('ffd8ff')) return { bytes, mime: 'image/jpeg' };
    if (head.startsWith('47494638')) return { bytes, mime: 'image/gif' };
    if (head.startsWith('52494646')) return { bytes, mime: 'image/webp' };
    return null;
}

/**
 * Read the input of a run: the file, the text of the task, or the standard input.
 *
 * A task that names a file on the disk is that file: the user typed a path, and the
 * path is the input. Everything else is the text of the task.
 *
 * A **picture** is not read as text: the bytes of a picture are not text, and a
 * model that receives them as letters sees a broken file instead of a picture. So a
 * picture comes back as itself, and the model sees it.
 *
 * @param {{ file?: string|null, text?: string|null, cwd?: string|null,
 *           stdin?: NodeJS.ReadableStream|null, maxBytes?: number }} [options]
 * @returns {Promise<{ text: string, from: string|null, source: string, image: object|null }>}
 * @exports
 * @ai.hint io
 */
export async function readInput({ file = null, text = null, cwd = null, stdin = process.stdin, maxBytes = 4 * 1024 * 1024 } = {}) {
    const base = path.resolve(String(cwd ?? process.cwd()));

    // The file of the task: the flag first, then a task that names a file on the disk.
    let target = file ? path.resolve(base, file) : null;
    if (!target && text !== null && String(text).trim()) {
        const candidate = path.resolve(base, String(text).trim());
        const exists = await stat(candidate).then((info) => info.isFile()).catch(() => false);
        if (exists) target = candidate;
    }

    if (target) {
        // A picture travels as a picture.
        const picture = await readPicture(target).catch(() => null);
        if (picture) {
            return { text: '', from: 'image', source: target, image: { ...picture, path: target } };
        }
        const body = await readFile(target, 'utf8');
        return { text: body, from: formatOfFile(target), source: target, image: null };
    }
    if (text !== null && String(text).trim()) {
        return { text: String(text), from: detectFormat(String(text)), source: 'the task', image: null };
    }
    if (!stdin || stdin.isTTY) return { text: '', from: null, source: 'nothing', image: null };
    const chunks = [];
    let total = 0;
    for await (const chunk of stdin) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buffer.length;
        if (total > maxBytes) throw new Error(`The input is larger than ${maxBytes} bytes.`);
        chunks.push(buffer);
    }
    const body = Buffer.concat(chunks).toString('utf8');
    return { text: body, from: detectFormat(body), source: 'the input', image: null };
}

/**
 * The format that the task of the user asks for.
 *
 * The task of a person is written in the words of a person: «преобразовать в ASCII»
 * is a request for the plain text of the formula, and the house reads it. So the
 * format is looked for in the task, and the flag of the command has the last word.
 *
 * @param {string} task the task of the user
 * @returns {string|null} the name of the format, or null when the task names none
 * @exports
 * @ai.hint pure
 */
export function formatOfTask(task) {
    const text = String(task ?? '').toLowerCase();
    if (!text.trim()) return null;
    // The words of the task, in the order the house looks for them: the more specific
    // name of a format wins over the general one.
    const words = [
        ['mathml', /\bmathml\b|математическ\w* разметк\w*|math\s?ml/i],
        ['katex', /\bkatex\b/i],
        ['latex', /\blatex\b|\btex\b|текс/i],
        ['html', /\bhtml\b|хтмл/i],
        ['md', /\bmarkdown\b|\bmd\b|маркдаун/i],
        ['text', /\bascii\b|\bplain\s?text\b|текст\w*|обычн\w* текст/i],
    ];
    for (const [name, pattern] of words) {
        if (pattern.test(text)) return name;
    }
    return null;
}

/**
 * Run one conversion: the mode of the CLI that needs no key and no model.
 *
 * @param {{ text: string, from?: string|null, to: string }} request
 * @returns {{ ok: boolean, text: string, format: string|null, error: string|null }}
 * @exports
 * @ai.hint pure
 */
export function convertOnce({ text, from = null, to = 'md' }) {
    const answer = convert(text, from || 'auto', to);
    return {
        ok: answer.ok,
        text: answer.text,
        format: answer.format,
        error: answer.error,
    };
}

/**
 * The mathematics of an answer, when the answer holds it.
 *
 * A model that reads a formula answers in LaTeX, because LaTeX is the language of the
 * mathematics. But the caller may have asked for another spelling of it — KaTeX or
 * MathML — and the house knows those spellings exactly. So the answer is converted
 * here, and the model is not asked a second time for a thing the harness does
 * exactly.
 *
 * The answer of the model comes in a fence, and the fence is taken off: the caller
 * asked for a format, not for a markdown block that holds it.
 *
 * @param {string} text the answer of the model
 * @param {string|null} to the format the caller asked for
 * @returns {{ text: string, converted: boolean }}
 * @exports
 * @ai.hint pure
 */
/**
 * The spelling of a text: the mathematics it holds, or nothing.
 *
 * @param {string} text
 * @returns {'latex'|'mathml'|'katex'|'text'}
 * @ai.hint pure
 */
function spellingOf(text) {
    const body = String(text ?? '').trim();
    if (!body) return 'text';
    if (/<math[\s>]/i.test(body)) return 'mathml';
    if (/class="katex/.test(body)) return 'katex';
    // A formula of LaTeX is a command of LaTeX, or a fraction, or a power.
    if (/\\[a-zA-Z]+|\\[a-zA-Z]+\{|\\frac|\\sum|\\int/.test(body)) return 'latex';
    return 'text';
}

/**
 * The mathematics of an answer, in the spelling that was asked for.
 *
 * A model answers a formula in the spelling the user asked for, and it may flatten it
 * on the way: `∫` becomes the word `int`, and the mark is gone. So the house does not
 * take the answer of the model as it is — the house looks for the source of the
 * formula and converts it itself:
 *
 *   1. the answer of the model is read, and the spelling of it is found;
 *   2. the answer is used when it holds the mathematics itself — a formula in LaTeX,
 *      in MathML or in the markup of KaTeX loses nothing, and the house converts it
 *      exactly;
 *   3. when the answer is already flat text, the field `formula` is used instead:
 *      it holds the source of the formula, and the source is the one thing that has
 *      not lost a mark;
 *   4. when there is no source either, the answer of the model is used as it is.
 *
 * @param {{ answer?: string|null, formula?: string|null }} answer the answer of the model
 * @param {string|null} to the format the caller asked for
 * @returns {{ text: string, converted: boolean }}
 * @exports
 * @ai.hint pure
 */
export function applyMathFormat(answer, to = null) {
    const wanted = normalizeFormat(to);
    const body = typeof answer === 'string' ? answer : String(answer?.answer ?? '');
    if (!wanted) return { text: body, converted: false };

    // The fence of the answer and the formula inside it.
    const unfence = (value) => {
        const source = String(value ?? '').trim();
        if (!source) return '';
        const fenced = /```([a-z]*)[ \t]*\r?\n?([\s\S]*?)```/i.exec(source);
        return fenced ? fenced[2].trim() : source;
    };

    // The delimiters of the mathematics: `\(…\)` and `\[…\]` are the ways of LaTeX to
    // write a formula inside a text, and the house writes the formula without them.
    // The same goes for the commands of the presentation: they say how the formula is
    // drawn, and the house draws it itself.
    //
    // The delimiters are stripped wherever they are, and not only when they wrap the
    // whole text: the model writes `\(…\)` with a full stop after it, and a formula
    // that keeps the delimiters is a formula that KaTeX cannot read.
    const bare = (value) => value
        .replace(/\\\(|\\\)|\\\[|\\\]/g, '')
        .replace(/\\(?:displaystyle|textstyle|scriptstyle|scriptscriptstyle|limits|nolimits)\b\s*/g, '')
        .trim();

    const text = unfence(body);
    if (!text) return { text: body, converted: false };

    // The source of the formula. The answer of the model and the field `formula` of the
    // answer are two spellings of the same thing, and the model may have flattened one of
    // them: the answer may be the plain text of the formula, or the formula may hold only
    // the result of the task.
    //
    // So the house takes the one that carries more of the mathematics: the one that is
    // written in a spelling of the house (LaTeX, MathML, the markup of KaTeX) and not
    // in the flat plain text. The plain text of a formula is the last resort — it is the
    // one that has already lost its marks.
    //
    // The answer wins when both are written in a spelling of the house: it is the whole
    // formula, and the field `formula` may hold only the result of the task. The field
    // `formula` wins when the answer is flat text: it is the source of the formula that
    // the prose has flattened.
    const formula = unfence(answer?.formula ?? '');
    const spelled = (value) => {
        const body = String(value ?? '');
        if (!body) return null;
        if (/<math[\s>]/i.test(body)) return 'mathml';
        if (/class="katex/.test(body)) return 'katex-html';
        if (/\\[a-zA-Z]+|\\frac|\\sum|\\int/.test(body)) return 'latex';
        return null;
    };
    const spelling = spelled(text);
    const formulaSpelling = spelled(formula);
    let source = text;
    if (!spelling && formulaSpelling) {
        source = formula;
    } else if (spelling && formulaSpelling) {
        // Both are written in a spelling of the house: the answer is the whole formula
        // and the field `formula` may be only the result of the task. So the answer
        // wins — and the house reads the answer of the model as it is, because it is
        // already in a spelling it knows.
        source = text;
    } else if (!spelling && !formulaSpelling) {
        source = formula || text;
    }

    // The spelling the formula came in. The mathematics of the house is LaTeX, so
    // every other spelling goes through it and comes back exact.
    const from = /<math[\s>]/i.test(source)
        ? 'mathml'
        : (/class="katex/.test(source) ? 'katex-html' : 'latex');

    // A formula that is already in the spelling that was asked for is left alone: the
    // way through LaTeX would rebuild the markup of it, and the markup of a formula
    // that is already right is right.
    if (from === wanted) {
        return { text: bare(source), converted: bare(source) !== body };
    }

    // The source of the formula is the LaTeX of it, and every spelling is made of it.
    const latex = from === 'latex' ? bare(source) : bare(convert(source, from, 'latex').text);
    if (wanted === 'latex' || wanted === 'katex') {
        // The source of KaTeX is the source of LaTeX: the renderer is what turns it into
        // the markup, and the caller that wants the markup asks for `katex-html`.
        return { text: latex, converted: latex !== body };
    }
    const answer2 = convert(latex, 'latex', wanted);
    if (!answer2.ok) return { text: body, converted: false };
    return { text: answer2.text, converted: true };
}

/**
 * Run one action of the solver.
 *
 * @param {{ role: string, task: string, config: object, root: string, client: object,
 *           tools: string[], execute: Function, language?: string|null, from?: string|null,
 *           to?: string|null, signal?: AbortSignal|null, onEvent?: Function|null,
 *           model?: string|null }} request
 * @returns {Promise<object>} the answer of the role
 * @exports
 * @ai.hint io
 */
export async function runOnce({
    role,
    task = '',
    parts = null,
    config,
    root,
    client,
    tools = [],
    execute = null,
    language = null,
    from = null,
    to = null,
    signal = null,
    onEvent = null,
    model = null,
} = {}) {
    const { runSolver } = await import('../roles/index.js');
    return await runSolver(role, {
        task,
        parts,
        from,
        to,
        language,
        config,
        client,
        root,
        tools,
        execute,
        signal,
        onEvent,
        model,
    });
}
