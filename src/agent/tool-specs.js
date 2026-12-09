/**
 * @file src/agent/tool-specs.js
 * @module agent/tool-specs
 * @purpose The catalogue of the tools the roles may call: their names, their parameters
 *          and the config switch that turns each of them off.
 *
 *   The catalogue lives apart from the executor on purpose. The executor knows what
 *   a tool does; the catalogue knows what the model is told about it. The description
 *   the model reads is part of the behaviour of a tool: a vague description makes the
 *   model guess the arguments, and the guess is paid for in a failed call.
 *
 *   The catalogue of the house is the one of `@u2ai/serve`: read a file, list a
 *   directory, run a command, open a picture, take a screenshot. The solver adds the
 *   two tools it owns — the conversion of the formats and the size of a picture — and
 *   they win over the common ones, because a package that has its own tool keeps it.
 *
 * @depends @u2ai/serve, @u2ai/shared/tools
 * @usedBy agent/tools, roles/index, server/mcp
 * @exports TOOL_SPECS, TOOL_NAMES, CONFIG_KEYS, OWN_TOOL_NAMES, toolSpecs, enabledToolNames,
 *          configKeyFor, toolEnabled
 * @ai.tags tools, specs, config
 * @ai.hint keep
 */

import { mergeToolSpecs } from '@u2ai/shared/tools';
import { TOOL_SPECS as HOUSE_TOOL_SPECS, toolAllowed } from '@u2ai/serve';

const str = (description) => ({ type: 'string', description });
const int = (description) => ({ type: 'integer', description });

/**
 * The tools the solver owns.
 *
 * They are the abilities the idea names: the conversion of the formats of the
 * house and the size of a picture. The rest of the catalogue is the house's, and the
 * house knows how to run it.
 *
 * @type {Readonly<Record<string, {configKey: string, description: string, parameters: object, required: string[], roles: string[]}>>}
 */
const OWN_TOOL_SPECS = Object.freeze({
    convert_format: {
        configKey: 'format_convert',
        description: 'Convert a document between the formats of the house: markdown, html, latex, mathml, katex '
            + 'and plain text. The conversion is exact and costs no model: the mathematics keeps its spelling, '
            + 'and the answer says what the conversion lost. Use it before you translate or rewrite a document — '
            + 'a document that is already in the format you need does not need the model at all.',
        parameters: {
            type: 'object',
            properties: {
                text: str('The text of the document.'),
                from: str('The format of the text: md, html, latex, mathml, katex or text. Empty = the house guesses it.'),
                to: str('The format of the answer: md, html, latex, mathml, katex or text.'),
            },
            required: ['text', 'to'],
            additionalProperties: false,
        },
        required: ['text', 'to'],
        roles: [],
    },
    picture_size: {
        configKey: 'image_size',
        description: 'Read the size of a picture without opening it: the width, the height, the format and '
            + 'the number of the frames of an animation. Cheap, and it works on a picture that is too big to read.',
        parameters: {
            type: 'object',
            properties: {
                path: str('Path of the image file, relative to the working directory.'),
            },
            required: ['path'],
            additionalProperties: false,
        },
        required: ['path'],
        roles: [],
    },
});

/** The names of the tools the solver owns. */
export const OWN_TOOL_NAMES = Object.freeze(Object.keys(OWN_TOOL_SPECS));

/** The names of the tools of the house. */
const HOUSE_TOOL_NAMES = new Set(Object.keys(HOUSE_TOOL_SPECS));

/**
 * The catalogue of the solver: the tools of the house and the two of the solver.
 *
 * The tools of the solver win: a package that has its own tool keeps it, and the
 * common one is not read twice.
 */
export const TOOL_SPECS = mergeToolSpecs({ ...HOUSE_TOOL_SPECS, ...OWN_TOOL_SPECS });

/** The names of every tool, in catalogue order. */
export const TOOL_NAMES = Object.freeze(Object.keys(TOOL_SPECS));

/** The config switches of the tools, in catalogue order. */
export const CONFIG_KEYS = Object.freeze(TOOL_NAMES.map((name) => TOOL_SPECS[name].configKey));

/**
 * The config switch that belongs to a tool.
 *
 * The tools of the house have no switch of their own: they are switched by the
 * category and the group of the tool, and the house knows the rules. The tools of
 * the solver have a switch of their own, because they are not in the catalogue of
 * the house.
 *
 * @param {string} name tool name
 * @returns {string|null}
 * @exports
 * @ai.hint pure
 */
export function configKeyFor(name) {
    return TOOL_SPECS[name]?.configKey ?? null;
}

/**
 * Whether a tool is switched on in the config.
 *
 * A tool of the house is switched by the rules of the house: the category and the
 * group of the tool. A tool of the solver is switched by its own switch. A tool that
 * is not mentioned in `config.tools` is on: the config lists the exceptions, not the
 * permissions.
 *
 * @param {object} tools the `tools` section of the config
 * @param {string} name tool name
 * @returns {boolean}
 * @exports
 * @ai.hint pure
 */
export function toolEnabled(tools, name) {
    // A tool of the solver is switched by its own switch.
    if (OWN_TOOL_NAMES.includes(name)) {
        return tools?.[configKeyFor(name)] !== false;
    }
    // A tool of the house is switched by the rules of the house: the category and
    // the group of the tool.
    if (HOUSE_TOOL_NAMES.has(name)) {
        return toolAllowed(name, { tools });
    }
    // A tool of the common catalogue has a switch of its own.
    const key = configKeyFor(name);
    if (!key) return false;
    return tools?.[key] !== false;
}

/**
 * Build the tool definitions in the Responses API shape.
 * @param {object} [tools] the `tools` section of the config
 * @param {{ names?: string[]|null, role?: string|null }} [options]
 * @returns {object[]}
 * @exports
 * @ai.hint pure
 */
export function toolSpecs(tools = {}, { names = null, role = null } = {}) {
    const wanted = new Set(names ?? TOOL_NAMES);
    const out = [];
    for (const [name, spec] of Object.entries(TOOL_SPECS)) {
        if (!wanted.has(name)) continue;
        if (!toolEnabled(tools, name)) continue;
        // The tools of the house carry no list of roles: they are the tools of every
        // role. The tools of the solver carry one, and it narrows them.
        const roles = Array.isArray(spec.roles) ? spec.roles : [];
        if (roles.length && role && !roles.includes(role)) continue;
        out.push({
            type: 'function',
            name,
            description: spec.description,
            parameters: spec.parameters,
        });
    }
    return out;
}

/**
 * The names of the tools that are switched on for a role.
 * @param {object} tools the `tools` section of the config
 * @param {{ role?: string|null, names?: string[]|null }} [options]
 * @returns {string[]}
 * @exports
 * @ai.hint pure
 */
export function enabledToolNames(tools = {}, { role = null, names = null } = {}) {
    return toolSpecs(tools, { role, names }).map((spec) => spec.name);
}
