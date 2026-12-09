/**
 * @file src/openai/client.js
 * @module openai/client
 * @purpose The client of the API: the Responses API first, Chat Completions as the
 *          transport fallback, and the rotation between the hosts of the backends.
 *
 *   The transport comes from the shared package: the house has one `fetch` and one
 *   parser of the server-sent events, and this module only says what a request means.
 *
 * @depends node:crypto, node:timers/promises, openai/http, openai/responses,
 *          @u2ai/shared/openai-http, @u2ai/shared/openai-sse, @u2ai/shared/openai-chat,
 *          @u2ai/shared/openai-log
 * @usedBy cli, roles/index, server/mcp
 * @exports createClient, resolveBackends, ApiError, retryDelayMs
 * @ai.tags openai, client, api
 * @ai.hint io
 */

import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { createHttp, readBody } from '@u2ai/shared/openai-http';
import { parseSSE } from '@u2ai/shared/openai-sse';
import {
    CHAT_PATH,
    chatGaps,
    normalizeChatResult,
    responsesRouteUnsupported,
    stripRejectedFields,
    toChatBody,
} from '@u2ai/shared/openai-chat';
import { createApiLogger, redactBody } from '@u2ai/shared/openai-log';
import { ApiError, normalizeBaseURL, normalizeHeaders, retryDelayMs } from './http.js';
import { buildResponsesBody } from './responses.js';

/** Statuses worth another try on the same backend. */
const RETRYABLE_STATUS = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

const limits = Object.freeze({
    maxErrorBytes: 64 * 1024,
    maxResponseBytes: 256 * 1024 * 1024,
    maxEventBytes: 32 * 1024 * 1024,
});

const textOf = (value) => (typeof value === 'string' ? value : '');
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * The key of a backend entry: the inline key, then the named environment variable.
 * @param {object} entry
 * @param {Record<string, string|undefined>} env
 * @returns {string|null}
 * @ai.hint pure
 */
function keyOf(entry, env) {
    if (typeof entry?.apiKey === 'string' && entry.apiKey.trim()) return entry.apiKey.trim();
    if (typeof entry?.env === 'string' && entry.env) {
        const value = env?.[entry.env];
        if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return null;
}

/**
 * The ordered backends of one route kind.
 *
 * This CLI talks to text models: `backends` is the list, and a per-model list in
 * `modelsBackends` wins over the general one.
 *
 * @param {object} config
 * @param {{ kind?: 'text', model?: string|null, env?: object }} [options]
 * @returns {Array<{ baseURL: string, apiKey: string|null, headers: object, body: object, supports: object }>}
 * @exports
 * @ai.hint pure
 */
export function resolveBackends(config, { kind = 'text', model = null, env = process.env } = {}) {
    const general = config?.backends;
    const perModel = model ? config?.modelsBackends?.[model] : null;
    const entries = Array.isArray(perModel) && perModel.length ? perModel : (Array.isArray(general) ? general : []);

    const chain = [];
    for (const entry of entries) {
        if (!isRecord(entry)) continue;
        const baseURL = textOf(entry.baseURL ?? entry.baseUrl).trim();
        if (!baseURL) continue;
        chain.push({
            baseURL,
            apiKey: keyOf(entry, env),
            headers: normalizeHeaders(entry.headers),
            body: isRecord(entry.body) ? { ...entry.body } : {},
            supports: isRecord(entry.supports) ? { ...entry.supports } : {},
        });
    }
    if (chain.some((item) => item.apiKey)) return chain.filter((item) => item.apiKey);

    // No keyed backend: the primary URL and key of the config are the only option left.
    const baseURL = textOf(config?.baseURL).trim();
    if (!baseURL) return chain;
    return [{
        baseURL,
        apiKey: textOf(config?.apiKey).trim() || null,
        headers: {},
        body: {},
        supports: {},
    }, ...chain.filter((item) => item.baseURL !== baseURL)];
}

/**
 * Create an API client for the configured backends.
 *
 * The client owns the transport only: it knows the routes, the retries and the
 * rotation between hosts. What a request means is decided by the caller (the roles).
 *
 * @param {{ config: object, env?: object, signal?: AbortSignal|null, onEvent?: Function|null,
 *           root?: string }} opts
 * @returns {Promise<object>}
 * @exports
 * @ai.hint io
 */
export async function createClient({ config, env = process.env, signal = null, onEvent = null, root = process.cwd() } = {}) {
    const transport = createHttp({
        idleTimeoutMs: Number.isSafeInteger(config?.timeoutMs) ? config.timeoutMs : 900_000,
        connectTimeoutMs: 30_000,
    });
    const retries = Number.isSafeInteger(config?.limits?.requestRetries)
        ? config.limits.requestRetries
        : (Number.isSafeInteger(config?.retries) ? config.retries : 3);
    const announce = (event) => { try { onEvent?.(event); } catch { /* an observer never breaks a request */ } };

    // The log of the calls: one JSON record per request.
    const logger = createApiLogger({
        dir: config?.logging?.enabled ? (config?.logging?.dir ?? null) : null,
        cwd: root,
    });

    /**
     * Build an ApiError out of a failed response.
     * @param {number} status
     * @param {object} headers
     * @param {string} body
     * @param {string} clientRequestId
     * @returns {ApiError}
     * @ai.hint pure
     */
    function apiErrorFrom(status, headers, body, clientRequestId) {
        let parsed = null;
        try { parsed = JSON.parse(body); } catch { parsed = null; }
        const err = isRecord(parsed) ? (parsed.error ?? parsed) : null;
        const details = isRecord(err) ? err : {};
        const fromBody = typeof err === 'string' ? err : textOf(details.message);
        const message = (fromBody || body || '').slice(0, 2000) || `HTTP ${status}`;
        return new ApiError(message, {
            code: 'API_ERROR',
            status,
            requestId: headers?.['x-request-id'] ?? null,
            clientRequestId,
            retryAfter: headers?.['retry-after'] ?? null,
            apiCode: details.code ?? null,
            apiType: details.type ?? null,
            param: details.param ?? null,
            retryable: RETRYABLE_STATUS.has(status),
        });
    }

    /**
     * Send one request to one backend, with the configured number of retries.
     * @param {object} backend
     * @param {string} path route relative to the base URL
     * @param {{ method?: string, body?: object, rawBody?: Buffer|string, contentType?: string,
     *           signal?: AbortSignal|null, stream?: boolean|string }} options
     * @returns {Promise<{ status: number, headers: object, body: AsyncGenerator<Buffer> }>}
     * @ai.hint io
     */
    async function send(backend, path, {
        method = 'POST', body = null, rawBody = null, contentType = 'application/json',
        signal: callSignal = null, stream = false,
    } = {}) {
        const root = normalizeBaseURL(backend.baseURL);
        const url = new URL(path, root);
        let attempt = 0;
        for (;;) {
            const clientRequestId = randomUUID();
            const headers = {
                Authorization: `Bearer ${backend.apiKey ?? ''}`,
                'X-Client-Request-Id': clientRequestId,
                ...backend.headers,
            };
            if (rawBody !== null) headers['Content-Type'] = contentType;
            else if (body !== null) headers['Content-Type'] = 'application/json';
            if (stream) headers.Accept = 'text/event-stream';

            let res;
            try {
                res = await transport.request({
                    url,
                    method,
                    headers,
                    body: rawBody !== null ? rawBody : (body !== null ? JSON.stringify(body) : undefined),
                    signal: callSignal ?? signal,
                });
            } catch (error) {
                const wrapped = error instanceof ApiError
                    ? error
                    : new ApiError(`Network error: ${error.message}`, { code: 'NETWORK_ERROR', retryable: true, cause: error });
                if (wrapped.code === 'ABORTED' || error?.name === 'AbortError') throw wrapped;
                if (attempt < retries && wrapped.retryable !== false) {
                    const delay = retryDelayMs(attempt, null, null);
                    announce({ type: 'request.retry', attempt: attempt + 1, delayMs: delay, error: wrapped.message });
                    await sleep(delay);
                    attempt += 1;
                    continue;
                }
                throw wrapped;
            }

            if (res.status >= 400) {
                const raw = await readBody(res.body, limits.maxErrorBytes, { truncate: true }).catch(() => Buffer.alloc(0));
                const error = apiErrorFrom(res.status, res.headers, raw.toString('utf8'), clientRequestId);
                if (attempt < retries && RETRYABLE_STATUS.has(res.status)) {
                    const delay = retryDelayMs(attempt, error.retryAfter, res.status);
                    announce({ type: 'request.retry', attempt: attempt + 1, delayMs: delay, error: error.message });
                    await sleep(delay);
                    attempt += 1;
                    continue;
                }
                throw error;
            }

            return res;
        }
    }

    /**
     * Read a JSON answer.
     * @param {AsyncGenerator<Buffer>} body
     * @returns {Promise<object>}
     * @ai.hint io
     */
    async function readJson(body) {
        const raw = await readBody(body, limits.maxResponseBytes);
        const text = raw.toString('utf8');
        if (!text.trim()) return {};
        try { return JSON.parse(text); } catch { return { raw: text }; }
    }

    /**
     * Read a streamed answer and reduce it to the final response object.
     * @param {AsyncGenerator<Buffer>} body
     * @param {{ kind: 'responses'|'chat', model?: string|null, onEvent?: Function|null }} options
     * @returns {Promise<object>}
     * @ai.hint io
     */
    async function readStream(body, { kind, model = null, onEvent = null }) {
        const answers = [];
        let text = '';
        let usage = null;
        let status = 'completed';
        for await (const event of parseSSE(body, {
            maxEventBytes: limits.maxEventBytes,
            requireType: kind !== 'chat',
        })) {
            if (event?.type === '__done') break;
            if (kind === 'chat') {
                // The chat route carries the text in the choices.
                const choice = event?.choices?.[0];
                const piece = choice?.delta?.content;
                if (typeof piece === 'string' && piece) {
                    text += piece;
                    announce({ type: 'text.delta', text: piece });
                }
                if (event?.usage) usage = event.usage;
                if (choice?.finish_reason) status = choice.finish_reason === 'length' ? 'incomplete' : 'completed';
                continue;
            }
            if (event?.type === 'response.output_text.delta' && typeof event.delta === 'string') {
                text += event.delta;
                announce({ type: 'text.delta', text: event.delta });
            }
            if (event?.type === 'response.completed' && event.response) {
                answers.push(event.response);
                usage = event.response.usage ?? usage;
            }
            if (event?.type === 'response.output_item.added' && event.item?.type === 'function_call') {
                answers.push(event.item);
            }
            if (event?.type === 'error') {
                throw new ApiError(textOf(event.message) || 'The stream of the model failed.', { code: 'STREAM_ERROR' });
            }
        }
        const completed = answers.find((item) => item?.type === 'response') ?? null;
        if (completed) return { ...completed, output_text: completed.output_text ?? text };
        return {
            id: null,
            object: 'response',
            status,
            model,
            output: [],
            output_text: text,
            usage,
        };
    }

    /**
     * Call one route on one backend, without the rotation.
     * @param {object} backend
     * @param {string} path
     * @param {object} options
     * @returns {Promise<object>}
     * @ai.hint io
     */
    async function callBackend(backend, path, {
        method = 'POST', body = null, rawBody = null, contentType = 'application/json',
        signal: callSignal = null, stream = false, onEvent: callEvent = null, model = null,
    } = {}) {
        announce({ type: 'request.start', backend: backend.baseURL, path, model });
        const res = await send(backend, path, { method, body, rawBody, contentType, signal: callSignal, stream });
        return stream
            ? await readStream(res.body, { kind: stream === 'chat' ? 'chat' : 'responses', model, onEvent: callEvent })
            : await readJson(res.body);
    }

    /**
     * Call a route, rotating over the backends of the kind.
     * @param {string} path
     * @param {object} options
     * @returns {Promise<object>}
     * @ai.hint io
     */
    async function call(path, {
        method = 'POST', body = null, rawBody = null, contentType = 'application/json',
        kind = 'text', model = null, signal: callSignal = null, stream = false,
        onEvent: callEvent = null, supports = null,
    } = {}) {
        const chain = resolveBackends(config, { kind, model, env });
        if (!chain.length) {
            throw new ApiError('No backend is configured for this request.', { code: 'NO_BACKEND' });
        }
        // A thinking model may work for minutes without a word: the heartbeat says that
        // the run is alive.
        const waitStarted = Date.now();
        const waitTimer = setInterval(() => {
            announce({ type: 'request.wait', path, model, elapsedMs: Date.now() - waitStarted });
        }, 20_000);
        if (typeof waitTimer.unref === 'function') waitTimer.unref();

        const record = {
            path,
            model: model ?? null,
            kind,
            stream: !!stream,
            request: redactBody(body),
            attempts: [],
        };
        let lastError = null;
        try {
            for (const backend of chain) {
                if (supports && backend.supports?.[supports] === false) {
                    announce({ type: 'request.skip', backend: backend.baseURL, reason: `no ${supports} route` });
                    record.attempts.push({ backend: backend.baseURL, skipped: true, reason: `no ${supports} route` });
                    continue;
                }
                const attemptStarted = Date.now();
                try {
                    const answer = await callBackend(backend, path, {
                        method, body, rawBody, contentType, signal: callSignal, stream, onEvent: callEvent, model,
                    });
                    record.attempts.push({ backend: backend.baseURL, ok: true, durationMs: Date.now() - attemptStarted });
                    record.response = redactBody(answer);
                    record.durationMs = Date.now() - waitStarted;
                    await writeRecord(record);
                    return answer;
                } catch (error) {
                    lastError = error;
                    announce({ type: 'request.error', backend: backend.baseURL, status: error?.status ?? null, error: error.message });
                    record.attempts.push({
                        backend: backend.baseURL,
                        ok: false,
                        status: error?.status ?? null,
                        error: error.message,
                        durationMs: Date.now() - attemptStarted,
                    });
                    if (error?.name === 'AbortError' || error?.code === 'ABORTED') throw error;
                    // A host without the route is not a host to retry: the caller picks another transport.
                    if (supports === 'responses' && responsesRouteUnsupported(error)) break;
                }
            }
        } finally {
            clearInterval(waitTimer);
        }
        record.durationMs = Date.now() - waitStarted;
        record.error = lastError?.message ?? 'No backend answered the request.';
        await writeRecord(record);
        throw lastError ?? new ApiError('No backend answered the request.', { code: 'NO_BACKEND' });
    }

    /**
     * Write the record of a call to the log.
     * @param {object} record
     * @returns {Promise<void>}
     * @ai.hint io
     */
    async function writeRecord(record) {
        if (!logger) return;
        try {
            await logger.write(record);
        } catch (error) {
            announce({ type: 'warning', message: `The log of the API was not written: ${error?.message ?? error}` });
        }
    }

    /**
     * The Responses API with a Chat Completions fallback for hosts without the route.
     * @param {object} params
     * @returns {Promise<object>} the answer in the Responses shape
     * @ai.hint io
     */
    async function responsesCreate({
        model = null, instructions = null, input = null, parts = null, tools = null,
        schema = null, schemaName = 'response', schemaChannel = 'auto', strict = true, effort = null,
        summary = null, mode = null, maxOutputTokens = null, temperature = null, store = false,
        truncation = null, verbosity = null, stream = false, signal: callSignal = null,
        onEvent: callEvent = null, previousResponseId = null, toolChoice = null,
        parallelToolCalls = null,
    } = {}) {
        const body = buildResponsesBody({
            model, instructions, input, parts, tools, schema, schemaName, schemaChannel, strict,
            effort, summary, mode, maxOutputTokens, temperature, store, truncation, verbosity, stream,
            previousResponseId, toolChoice, parallelToolCalls,
        });
        const wantedModel = model ?? config?.model ?? null;

        try {
            return await call('responses', {
                method: 'POST',
                body,
                kind: 'text',
                model: wantedModel,
                signal: callSignal,
                stream: stream ? 'responses' : false,
                onEvent: callEvent,
                supports: 'responses',
            });
        } catch (error) {
            if (!responsesRouteUnsupported(error)) throw error;
            const gaps = chatGaps(body);
            if (gaps.length) {
                announce({ type: 'transport.fallback', reason: `the host has no Responses API; dropped: ${gaps.join(', ')}` });
            }
            const chatBody = toChatBody(body);
            try {
                const answer = await call(CHAT_PATH, {
                    method: 'POST',
                    body: chatBody,
                    kind: 'text',
                    model: wantedModel,
                    signal: callSignal,
                    stream: stream ? 'chat' : false,
                    onEvent: callEvent,
                    supports: 'chat',
                });
                return normalizeChatResult(answer, { model: wantedModel });
            } catch (chatError) {
                // A strict gateway may refuse one optional field: drop it and repeat once.
                const { body: stripped, removed } = stripRejectedFields(chatBody, chatError);
                if (!removed.length) throw chatError;
                announce({ type: 'request.adjust', removed });
                const answer = await call(CHAT_PATH, {
                    method: 'POST',
                    body: stripped,
                    kind: 'text',
                    model: wantedModel,
                    signal: callSignal,
                    stream: stream ? 'chat' : false,
                    onEvent: callEvent,
                    supports: 'chat',
                });
                return normalizeChatResult(answer, { model: wantedModel });
            }
        }
    }

    return {
        /** The Responses API. */
        responses: { create: responsesCreate },

        /** The Chat Completions API, for hosts that serve only that route. */
        chat: {
            /**
             * @param {{ model?: string|null, messages?: object[], stream?: boolean,
             *           signal?: AbortSignal|null, onEvent?: Function|null }} params
             * @returns {Promise<object>}
             * @ai.hint io
             */
            async create({ model = null, messages = [], stream = false, signal: callSignal = null, onEvent: callEvent = null } = {}) {
                const body = { model: model ?? config?.model ?? null, messages };
                const answer = await call(CHAT_PATH, {
                    method: 'POST',
                    body,
                    kind: 'text',
                    model: body.model,
                    signal: callSignal,
                    stream: stream ? 'chat' : false,
                    onEvent: callEvent,
                    supports: 'chat',
                });
                return normalizeChatResult(answer, { model: body.model });
            },
        },

        /** The models route, for diagnostics. */
        models: {
            /**
             * @param {{ signal?: AbortSignal|null }} [params]
             * @returns {Promise<object>}
             * @ai.hint io
             */
            async list({ signal: callSignal = null } = {}) {
                return call('models', { method: 'GET', kind: 'text', signal: callSignal });
            },
        },

        /**
         * The backends of one route kind as sticky channels.
         * @param {'text'} kind
         * @param {string|null} model
         * @returns {Array<{ label: string, baseURL: string, call: Function }>}
         * @exports
         * @ai.hint pure
         */
        channels(kind = 'text', model = null) {
            return resolveBackends(config, { kind, model, env }).map((backend) => ({
                label: backend.baseURL,
                baseURL: backend.baseURL,
                call: (path, options = {}) => callBackend(backend, path, options),
            }));
        },

        /**
         * The backends in use, for diagnostics and dry runs.
         * @param {{ kind?: 'text', model?: string|null }} [options]
         * @returns {Array<{ baseURL: string, apiKey: string|null, supports: object }>}
         * @exports
         * @ai.hint pure
         */
        backends({ kind = 'text', model = null } = {}) {
            return resolveBackends(config, { kind, model, env });
        },

        /**
         * Close the transport.
         * @returns {void}
         * @ai.hint io
         */
        close() {
            transport.close();
        },
    };
}

export { ApiError, retryDelayMs };
