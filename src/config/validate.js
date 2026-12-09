/**
 * @file src/config/validate.js
 * @module config/validate
 * @purpose Validation of the merged configuration against the enums and the
 *          allow-lists of defaults. Every failure names the exact config path so the
 *          CLI can print one actionable line.
 *
 *   The messages are in Russian: the config is the part of the CLI a user edits
 *   by hand, and the sibling packages speak Russian there.
 *
 * @ai.tags config, validation
 * @ai.hint keep
 */

import { ENUMS, HEADER_NAME, SUPPORT_ALIASES } from './constants.js';
import { defaults, ROLE_FIELDS } from './defaults.js';
import { isRecord } from '@u2ai/shared/config-merge';
import { familyName, groupName } from '@u2ai/shared/model-refs';

/**
 * Check that a reference to a family or a group names one that exists.
 * @param {unknown} ref the reference: a model, `family:<name>` or `group:<name>`
 * @param {string} where the path of the reference
 * @param {(message: string) => never} fail
 * @param {object} config the merged config
 */
function checkModelRef(ref, where, fail, config) {
    const family = familyName(ref);
    if (family && !Object.hasOwn(config.modelFamilies ?? {}, family)) {
        fail(`${where}: семейство моделей "${family}" не найдено (modelFamilies)`);
    }
    const group = groupName(ref);
    if (group && !Object.hasOwn(config.modelGroups ?? {}, group)) {
        fail(`${where}: группа моделей "${group}" не найдена (modelGroups)`);
    }
}

/**
 * Validate the families of models: { "<name>": ["<model>", ...] }.
 * @param {unknown} families
 * @param {(message: string) => never} fail
 */
function validateModelFamilies(families, fail) {
    if (!isRecord(families)) fail('modelFamilies должен быть объектом');
    for (const [name, list] of Object.entries(families)) {
        if (!name.trim()) fail('modelFamilies: пустое имя семейства');
        if (!Array.isArray(list) || !list.length) fail(`modelFamilies.${name}: непустой массив моделей`);
        for (const item of list) {
            if (typeof item !== 'string' || !item.trim()) fail(`modelFamilies.${name}: непустая строка`);
        }
    }
}

/**
 * Validate the groups of models: { "<name>": ["<model>" | { model, maxContext }] }.
 * @param {unknown} groups
 * @param {(message: string) => never} fail
 */
function validateModelGroups(groups, fail) {
    if (!isRecord(groups)) fail('modelGroups должен быть объектом');
    for (const [name, list] of Object.entries(groups)) {
        if (!name.trim()) fail('modelGroups: пустое имя группы');
        if (!Array.isArray(list) || !list.length) fail(`modelGroups.${name}: непустой массив моделей`);
        for (const [index, item] of list.entries()) {
            const where = `modelGroups.${name}[${index}]`;
            if (typeof item === 'string') {
                if (!item.trim()) fail(`${where}: непустая строка`);
                continue;
            }
            if (!isRecord(item)) fail(`${where}: строка или объект`);
            for (const key of Object.keys(item)) {
                if (!['model', 'maxContext'].includes(key)) fail(`${where}.${key}: неизвестное поле`);
            }
            if (typeof item.model !== 'string' || !item.model.trim()) fail(`${where}.model: непустая строка`);
            if (item.maxContext != null && !(Number.isSafeInteger(item.maxContext) && item.maxContext > 0)) {
                fail(`${where}.maxContext: целое > 0`);
            }
        }
    }
}

/**
 * Validate the house of the run: the models that the house trusts with the roles.
 * @param {unknown} house
 * @param {(message: string) => never} fail
 * @param {object} config the merged config
 */
function validateHouse(house, fail, config) {
    const where = 'house';
    if (!isRecord(house)) fail(`${where} должен быть объектом`);
    for (const key of Object.keys(house)) {
        if (!['models', 'safe', 'untrusted', 'ranks'].includes(key)) {
            fail(`${where}.${key}: неизвестное поле (допустимо: models | safe | untrusted | ranks)`);
        }
    }
    const models = house.models;
    if (!isRecord(models)) fail(`${where}.models должен быть объектом`);
    for (const [role, model] of Object.entries(models)) {
        if (!role.trim()) fail(`${where}.models: пустое имя роли`);
        if (model === null) continue;
        if (typeof model !== 'string' || !model.trim()) fail(`${where}.models.${role}: непустая строка или null`);
        checkModelRef(model, `${where}.models.${role}`, fail, config);
    }
    const ranks = house.ranks;
    if (!isRecord(ranks)) fail(`${where}.ranks должен быть объектом`);
    for (const key of Object.keys(ranks)) {
        if (key !== 'roles') fail(`${where}.ranks.${key}: неизвестное поле (допустимо: roles)`);
    }
    for (const part of ['roles']) {
        const map = ranks[part];
        if (!isRecord(map)) fail(`${where}.ranks.${part} должен быть объектом`);
        for (const [name, path] of Object.entries(map)) {
            if (!name.trim()) fail(`${where}.ranks.${part}: пустое имя`);
            const list = Array.isArray(path) ? path : [path];
            if (!list.length) fail(`${where}.ranks.${part}.${name}: непустой список рангов`);
            for (const rank of list) {
                if (!(Number.isSafeInteger(rank) && rank >= 0)) fail(`${where}.ranks.${part}.${name}: целое >= 0 или список целых`);
            }
        }
    }
    const safe = house.safe;
    if (!isRecord(safe)) fail(`${where}.safe должен быть объектом`);
    for (const key of Object.keys(safe)) {
        if (!['model', 'effort'].includes(key)) fail(`${where}.safe.${key}: неизвестное поле`);
    }
    if (typeof safe.model !== 'string' || !safe.model.trim()) fail(`${where}.safe.model: непустая строка`);
    checkModelRef(safe.model, `${where}.safe.model`, fail, config);
    if (!ENUMS.reasoningEfforts.includes(safe.effort)) {
        fail(`${where}.safe.effort: ${ENUMS.reasoningEfforts.join(' | ')}`);
    }
    const untrusted = house.untrusted;
    if (!isRecord(untrusted)) fail(`${where}.untrusted должен быть объектом`);
    for (const [model, roles] of Object.entries(untrusted)) {
        if (!model.trim()) fail(`${where}.untrusted: пустое имя модели`);
        checkModelRef(model, `${where}.untrusted.${model}`, fail, config);
        if (!Array.isArray(roles)) fail(`${where}.untrusted.${model}: массив ролей`);
        for (const role of roles) {
            if (typeof role !== 'string' || !role.trim()) fail(`${where}.untrusted.${model}: непустая строка роли`);
        }
    }
}

/**
 * Validate an optional header map: token names, single-line string values.
 * @param {unknown} headers
 * @param {string} where
 * @param {(message: string) => never} fail
 */
function validateHeaders(headers, where, fail) {
    if (headers == null) return;
    if (!isRecord(headers)) fail(`${where} должен быть объектом`);
    for (const [name, value] of Object.entries(headers)) {
        if (!HEADER_NAME.test(name)) fail(`${where}.${name}: некорректное имя заголовка`);
        if (typeof value !== 'string' || /[\r\n]/.test(value)) fail(`${where}.${name}: строка без перевода строки`);
    }
}

/** Normalize + validate a backend `supports` map via the alias table. */
function validateSupports(supports, where, fail) {
    if (supports == null) return;
    if (!isRecord(supports)) fail(`${where} должен быть объектом`);
    for (const [rawKey, value] of Object.entries(supports)) {
        const key = SUPPORT_ALIASES[rawKey.toLowerCase()] ?? rawKey;
        if (!ENUMS.backendRoutes.includes(key)) fail(`${where}.${rawKey}: ${ENUMS.backendRoutes.join(' | ')}`);
        if (typeof value !== 'boolean') fail(`${where}.${rawKey}: true | false`);
    }
}

/**
 * Validate one backend list (backends).
 * @param {unknown} list
 * @param {string} where
 * @param {(message: string) => never} fail
 */
function validateBackendList(list, where, fail) {
    if (!Array.isArray(list)) fail(`${where} должен быть массивом`);
    for (const [index, item] of list.entries()) {
        if (!isRecord(item)) fail(`${where}[${index}] должен быть объектом`);
        const entry = `${where}[${index}]`;
        for (const key of Object.keys(item)) {
            if (!['baseURL', 'apiKey', 'env', 'headers', 'body', 'supports'].includes(key)) fail(`${entry}.${key}: неизвестное поле`);
        }
        if (typeof item.baseURL !== 'string' || !item.baseURL.trim()) fail(`${entry}.baseURL должен быть URL`);
        try { new URL(item.baseURL); } catch { fail(`${entry}.baseURL должен быть URL`); }
        if (item.apiKey != null && (typeof item.apiKey !== 'string' || /[\r\n]/.test(item.apiKey))) fail(`${entry}.apiKey: строка или null`);
        if (item.env != null && (typeof item.env !== 'string' || !/^[A-Z][A-Z0-9_]*$/.test(item.env))) fail(`${entry}.env: имя переменной или null`);
        validateHeaders(item.headers, `${entry}.headers`, fail);
        validateSupports(item.supports, `${entry}.supports`, fail);
    }
}

/** Validate per-model backend lists: { model: [{ baseURL, ... }] }. */
function validateModelBackends(map, fail) {
    if (!isRecord(map)) fail('modelsBackends должен быть объектом');
    for (const [model, list] of Object.entries(map)) {
        if (!model.trim()) fail('modelsBackends: ключ модели не должен быть пустым');
        if (!Array.isArray(list) || !list.length) fail(`modelsBackends.${model} должен быть непустым массивом`);
        for (const [index, item] of list.entries()) {
            const entry = `modelsBackends.${model}[${index}]`;
            if (!isRecord(item)) fail(`${entry} должен быть объектом`);
            for (const key of Object.keys(item)) {
                if (!['baseURL', 'apiKey', 'prefix', 'vendor', 'suffix', 'type'].includes(key)) fail(`${entry}.${key}: неизвестное поле`);
            }
            if (typeof item.baseURL !== 'string' || !item.baseURL.trim()) fail(`${entry}.baseURL должен быть URL`);
            try { new URL(item.baseURL); } catch { fail(`${entry}.baseURL должен быть URL`); }
            if (item.apiKey != null && (typeof item.apiKey !== 'string' || /[\r\n]/.test(item.apiKey))) fail(`${entry}.apiKey: строка или null`);
            if (item.type != null && !['auto', 'text'].includes(item.type)) fail(`${entry}.type: auto | text`);
        }
    }
}

/**
 * Throw when any merged value is outside the accepted enums and ranges.
 * @param {object} config
 * @returns {void}
 * @exports
 * @ai.hint pure
 */
export function validateConfig(config) {
    const fail = (message) => { throw new Error(`Конфигурация: ${message}`); };
    const c = config;

    if (typeof c.model !== 'string' || !c.model.trim()) fail('укажите model (или AI_SOLVE_MODEL / --model).');
    checkModelRef(c.model, 'model', fail, c);
    if (typeof c.baseURL !== 'string' || !c.baseURL.trim()) fail('baseURL должен быть URL.');
    try { new URL(c.baseURL); } catch { fail('baseURL должен быть URL.'); }
    if (c.apiKey !== null && (typeof c.apiKey !== 'string' || /[\r\n]/.test(c.apiKey))) fail('apiKey: строка или null.');

    if (!ENUMS.languages.includes(c.language)) fail(`language: ${ENUMS.languages.join(' | ')}`);

    if (!isRecord(c.models)) fail('models должен быть объектом');
    for (const [modelId, profile] of Object.entries(c.models)) {
        if (!isRecord(profile)) fail(`models.${modelId} должен быть объектом`);
        for (const key of Object.keys(profile)) {
            if (!['window', 'maxOutput', 'ceiling'].includes(key)) fail(`models.${modelId}.${key}: неизвестное поле`);
        }
        if (profile.window != null && !(Number.isSafeInteger(profile.window) && profile.window > 0)) fail(`models.${modelId}.window: целое > 0`);
        if (profile.maxOutput != null && !(Number.isSafeInteger(profile.maxOutput) && profile.maxOutput > 0)) fail(`models.${modelId}.maxOutput: целое > 0`);
        if (profile.ceiling != null && !ENUMS.reasoningEfforts.includes(profile.ceiling)) fail(`models.${modelId}.ceiling: ${ENUMS.reasoningEfforts.join(' | ')}`);
    }

    validateModelFamilies(c.modelFamilies, fail);
    validateModelGroups(c.modelGroups, fail);
    validateHouse(c.house, fail, c);

    if (!isRecord(c.reasoning)) fail('reasoning должен быть объектом');
    for (const key of Object.keys(c.reasoning)) if (!(key in defaults.reasoning)) fail(`reasoning.${key}: неизвестное поле`);
    if (c.reasoning.effort !== null && !ENUMS.reasoningEfforts.includes(c.reasoning.effort)) fail(`reasoning.effort: ${ENUMS.reasoningEfforts.join(' | ')}`);
    if (c.reasoning.summary !== null && !ENUMS.reasoningSummaries.includes(c.reasoning.summary)) fail(`reasoning.summary: ${ENUMS.reasoningSummaries.join(' | ')}`);
    if (c.reasoning.mode !== null && c.reasoning.mode !== undefined && !ENUMS.reasoningModes.includes(c.reasoning.mode)) fail(`reasoning.mode: ${ENUMS.reasoningModes.join(' | ')}`);
    if (c.verbosity !== null && !['low', 'medium', 'high'].includes(c.verbosity)) fail('verbosity: low | medium | high');
    if (c.temperature !== null && !(Number.isFinite(c.temperature) && c.temperature >= 0 && c.temperature <= 2)) fail('temperature: 0..2');
    if (c.maxOutputTokens !== null && !(Number.isSafeInteger(c.maxOutputTokens) && c.maxOutputTokens >= 16)) fail('maxOutputTokens ≥ 16');
    if (typeof c.store !== 'boolean') fail('store: true | false');
    if (!['auto', 'disabled'].includes(c.truncation)) fail('truncation: auto | disabled');
    if (!Number.isSafeInteger(c.retries) || c.retries < 0 || c.retries > 10) fail('retries: 0..10');
    if (!Number.isSafeInteger(c.timeoutMs) || c.timeoutMs < 5_000 || c.timeoutMs > 1_800_000) fail('timeoutMs: 5000..1800000');

    validateBackendList(c.backends, 'backends', fail);
    validateModelBackends(c.modelsBackends, fail);
    if (!isRecord(c.fallback)) fail('fallback должен быть объектом');
    if (typeof c.fallback.enabled !== 'boolean') fail('fallback.enabled: true | false');
    if (c.fallback.models !== undefined) {
        if (!isRecord(c.fallback.models)) fail('fallback.models должен быть объектом');
        for (const [modelId, chain] of Object.entries(c.fallback.models)) {
            if (!modelId.trim()) fail('fallback.models: пустое имя модели');
            if (!Array.isArray(chain)) fail(`fallback.models.${modelId}: массив моделей`);
            for (const item of chain) {
                const id = typeof item === 'string' ? item : item?.model;
                if (typeof id !== 'string' || !id.trim()) fail(`fallback.models.${modelId}: непустая строка или { model }`);
            }
        }
    }

    for (const [key, value] of Object.entries(c.limits)) {
        if (!(key in defaults.limits)) fail(`неизвестный лимит limits.${key}`);
        if (!(Number.isSafeInteger(value) && value > 0)) fail(`limits.${key}: положительное целое`);
    }

    if (!isRecord(c.logging)) fail('logging должен быть объектом');
    for (const key of Object.keys(c.logging)) if (!(key in defaults.logging)) fail(`logging.${key}: неизвестное поле`);
    if (typeof c.logging.enabled !== 'boolean') fail('logging.enabled: true | false');
    if (typeof c.logging.dir !== 'string' || !c.logging.dir.trim()) fail('logging.dir: непустая строка');

    for (const [key, value] of Object.entries(c.tools)) {
        if (!(key in defaults.tools) || typeof value !== 'boolean') fail(`tools.${key}: true | false (известные: ${Object.keys(defaults.tools).join(', ')})`);
    }

    if (!isRecord(c.formats)) fail('formats должен быть объектом');
    for (const key of Object.keys(c.formats)) if (!(key in defaults.formats)) fail(`formats.${key}: неизвестное поле`);
    if (c.formats.input !== 'auto' && !ENUMS.formats.includes(c.formats.input)) fail(`formats.input: auto | ${ENUMS.formats.join(' | ')}`);
    if (!ENUMS.formats.includes(c.formats.output)) fail(`formats.output: ${ENUMS.formats.join(' | ')}`);
    if (typeof c.formats.keepMath !== 'boolean') fail('formats.keepMath: true | false');

    if (!isRecord(c.browser)) fail('browser должен быть объектом');
    for (const key of Object.keys(c.browser)) if (!(key in defaults.browser)) fail(`browser.${key}: неизвестное поле`);
    if (typeof c.browser.command !== 'string' || !c.browser.command.trim()) fail('browser.command: непустая строка');
    if (!(Number.isSafeInteger(c.browser.timeoutMs) && c.browser.timeoutMs > 0)) fail('browser.timeoutMs: положительное целое');
    if (!(Number.isSafeInteger(c.browser.width) && c.browser.width >= 320)) fail('browser.width: целое ≥ 320');
    if (!(Number.isSafeInteger(c.browser.height) && c.browser.height >= 240)) fail('browser.height: целое ≥ 240');

    if (!isRecord(c.output)) fail('output должен быть объектом');
    for (const key of ['dir', 'file', 'work']) {
        if (typeof c.output[key] !== 'string' || !c.output[key].trim()) fail(`output.${key}: непустая строка`);
    }

    if (!isRecord(c.roles)) fail('roles должен быть объектом');
    for (const [name, role] of Object.entries(c.roles)) {
        if (!name.trim()) fail('roles: пустое имя роли');
        if (!isRecord(role)) fail(`roles.${name} должен быть объектом`);
        for (const key of Object.keys(role)) {
            if (!ROLE_FIELDS.includes(key)) fail(`roles.${name}.${key}: неизвестное поле`);
        }
        if (role.model != null && (typeof role.model !== 'string' || !role.model.trim())) fail(`roles.${name}.model: строка или null`);
        checkModelRef(role.model, `roles.${name}.model`, fail, c);
        if (role.effort != null && !ENUMS.reasoningEfforts.includes(role.effort)) fail(`roles.${name}.effort: ${ENUMS.reasoningEfforts.join(' | ')}`);
        if (role.maxEffort != null && !ENUMS.reasoningEfforts.includes(role.maxEffort)) fail(`roles.${name}.maxEffort: ${ENUMS.reasoningEfforts.join(' | ')}`);
        if (role.tools != null && !Array.isArray(role.tools)) fail(`roles.${name}.tools: массив имён или null`);
        if (role.instructions != null && typeof role.instructions !== 'string') fail(`roles.${name}.instructions: строка или null`);
    }

    if (!isRecord(c.customRoles)) fail('customRoles должен быть объектом');
    if (c.skills != null) {
        if (!isRecord(c.skills)) fail('skills должен быть объектом');
        if (c.skills.dir !== null && (typeof c.skills.dir !== 'string' || !c.skills.dir.trim())) fail('skills.dir: путь или null');
    }
}
