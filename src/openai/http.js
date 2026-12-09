/**
 * @file src/openai/http.js
 * @module openai/http
 * @purpose The error of the API and the helpers of the HTTP layer.
 *
 *   The error belongs to the package: the shared package has no class of its own for
 *   the failures of a host, and every package of the house names them the same way.
 *
 * @depends none
 * @usedBy openai/client, openai/fetch, openai/fallback
 * @exports ApiError, isAbortError, normalizeBaseURL, normalizeHeaders, retryDelayMs
 * @ai.tags openai, http
 * @ai.hint pure
 */

/** Error raised for any failure while talking to the API. */
export class ApiError extends Error {
    /**
     * Copy status, request ids and retry metadata onto the error.
     * @param {string} message
     * @param {{ code?: string, status?: number|null, requestId?: string|null,
     *           clientRequestId?: string|null, responseId?: string|null,
     *           retryAfter?: string|number|null, apiCode?: string|null, apiType?: string|null,
     *           param?: string|null, retryable?: boolean, cause?: unknown, details?: unknown }} [options]
     */
    constructor(message, {
        code = 'API_ERROR',
        status = null,
        requestId = null,
        clientRequestId = null,
        responseId = null,
        retryAfter = null,
        apiCode = null,
        apiType = null,
        param = null,
        retryable = false,
        cause,
        details = null,
    } = {}) {
        super(message, cause === undefined ? undefined : { cause });
        this.name = 'ApiError';
        Object.assign(this, {
            code,
            status,
            requestId,
            clientRequestId,
            responseId,
            retryAfter,
            apiCode,
            apiType,
            param,
            retryable,
            details,
        });
    }
}

/**
 * Whether the failure is the cancel of the caller.
 * @param {unknown} error
 * @returns {boolean}
 * @exports
 * @ai.hint pure
 */
export function isAbortError(error) {
    return Boolean(error) && (error?.name === 'AbortError' || error?.code === 'ABORTED');
}

/**
 * Normalize a base URL and require a path that ends with `/`.
 * @param {string} value
 * @returns {URL}
 * @exports
 * @ai.hint pure
 */
export function normalizeBaseURL(value) {
    const url = new URL(String(value ?? ''));
    if (url.username || url.password || url.search || url.hash) {
        throw new TypeError('The base URL must not contain credentials, a query or a fragment.');
    }
    if (!url.pathname.endsWith('/')) url.pathname += '/';
    return url;
}

/** Headers the client sets itself; a backend header must not replace them. */
const RESERVED_HEADERS = new Set(['authorization', 'content-type', 'accept', 'x-client-request-id']);

/** RFC 7230 token characters for header names. */
const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

/**
 * Stringify and check per-backend headers. Reserved names are ignored: auth and
 * content headers belong to the client.
 * @param {object|null|undefined} headers
 * @returns {Record<string, string>}
 * @exports
 * @ai.hint pure
 */
export function normalizeHeaders(headers) {
    if (!headers || typeof headers !== 'object' || Array.isArray(headers)) return {};
    const out = {};
    for (const [name, value] of Object.entries(headers)) {
        if (!HEADER_NAME.test(name) || RESERVED_HEADERS.has(name.toLowerCase()) || value == null) continue;
        const text = String(value);
        if (/[\r\n]/.test(text)) throw new TypeError(`Header ${name} contains a line break.`);
        out[name] = text;
    }
    return out;
}

/**
 * Delay before a retry. A positive Retry-After wins, capped at 60 seconds; otherwise
 * backoff with jitter. HTTP 429 waits at least 3 seconds so a repeat does not look like
 * a burst.
 * @param {number} attempt
 * @param {string|number|null} retryAfter
 * @param {number|null} [status]
 * @returns {number}
 * @exports
 * @ai.hint pure
 */
export function retryDelayMs(attempt, retryAfter, status = null) {
    const header = Number(retryAfter);
    const fromHeader = Number.isFinite(header) && header > 0 ? Math.min(header * 1000, 60_000) : 0;
    const backoff = Math.min(500 * 2 ** attempt + Math.random() * 250, 20_000);
    const delay = Math.max(fromHeader, backoff);
    if (status === 429) return Math.max(delay, 3000);
    return fromHeader > 0 ? fromHeader : backoff;
}
