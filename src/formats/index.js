/**
 * @file src/formats/index.js
 * @module formats/index
 * @purpose Barrel re-export: everything the CLI, the roles and the tools use.
 * @exports FORMATS, detectFormat, convert, toMarkdown, toHtml, toLatex, toMathMl, toKatex,
 *          extractMath, restoreMath, katexMarkup, latexOfKatex, stripMarkdown
 * @ai.tags formats
 * @ai.hint keep
 */

export {
    FORMATS,
    detectFormat,
    convert,
    toMarkdown,
    toHtml,
    toLatex,
    toMathMl,
    toKatex,
    extractMath,
    restoreMath,
    katexMarkup,
    latexOfKatex,
    stripMarkdown,
} from './convert.js';
