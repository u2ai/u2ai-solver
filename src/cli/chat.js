/**
 * @file src/cli/chat.js
 * @module cli/chat
 * @purpose The chat mode: a conversation that outlives the run.
 *
 *   The chat is the middle mode of the solver: one command does one action, and the
 *   chat keeps the thread. The turns of the session are written to the disk, so the
 *   next question of the user has the last answer in front of it — and so a session
 *   that was closed in the evening is there in the morning.
 *
 *   The session is the memory of the conversation, and the context of the run is its
 *   brief: the facts the roles have found, and the answers they have got.
 *
 * @depends node:readline, config, @u2ai/shared/openai-client, roles/index, agent/tools,
 *          agent/context, agent/session, cli/renderer, cli/once
 * @usedBy cli
 * @exports startChat, readPipedInput
 * @ai.tags cli, chat, session
 * @ai.hint io
 */

import { createInterface } from 'node:readline';
import { loadConfig } from '../config.js';
import { createClient } from '@u2ai/shared/openai-client';
import { createToolset } from '../agent/tools.js';
import { createContext } from '../agent/context.js';
import { createSessionStore } from '../agent/session.js';
import { createPlainRenderer, createRenderer, detectMode } from './renderer.js';
import { runOnce } from './once.js';

/**
 * Read the whole of the standard input, but not more than the limit.
 *
 * A terminal is never read: a person at a terminal types the question, and reading
 * the keyboard would hang the run.
 *
 * @param {{ stdin?: NodeJS.ReadableStream|null, maxBytes?: number, firstChunkMs?: number }} [options]
 * @returns {Promise<string>}
 * @exports
 * @ai.hint io
 */
export async function readPipedInput({ stdin = process.stdin, maxBytes = 4 * 1024 * 1024, firstChunkMs = 100 } = {}) {
    if (!stdin || stdin.isTTY) return '';
    return await new Promise((resolve, reject) => {
        const chunks = [];
        let bytes = 0;
        let settled = false;
        let timer = null;
        const clean = () => {
            if (timer) clearTimeout(timer);
            stdin.off('data', onData);
            stdin.off('end', onEnd);
            stdin.off('error', onError);
            stdin.pause?.();
        };
        const finish = (error = null) => {
            if (settled) return;
            settled = true;
            clean();
            if (error) reject(error);
            else resolve(Buffer.concat(chunks).toString('utf8').trim());
        };
        const onData = (chunk) => {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            bytes += buffer.length;
            if (bytes > maxBytes) {
                finish(new Error(`The input is larger than ${maxBytes} bytes.`));
                return;
            }
            chunks.push(buffer);
        };
        const onEnd = () => finish();
        const onError = (error) => finish(error);
        stdin.on('data', onData);
        stdin.once('end', onEnd);
        stdin.once('error', onError);
        // A CLI launched with no input can inherit an open pipe that never closes.
        timer = setTimeout(() => finish(), firstChunkMs);
        timer.unref?.();
        stdin.resume?.();
    });
}

/**
 * Start the chat mode.
 * @param {object} opts the options of the command
 * @returns {Promise<number>}
 * @exports
 * @ai.hint io
 */
export async function startChat(opts = {}) {
    const cwd = opts.cwd ?? process.cwd();
    let config;
    try {
        config = await loadConfig({ configPath: opts.configPath, cwd });
    } catch (error) {
        console.error(error?.message ?? String(error));
        return 1;
    }

    const renderer = detectMode() === 'tty'
        ? createRenderer({ verbose: opts.verbose, mode: opts.flags?.json ? 'json' : 'plain' })
        : createPlainRenderer({ verbose: opts.verbose, mode: opts.flags?.json ? 'json' : 'plain' });

    const toolset = createToolset({ root: cwd, config, onEvent: (event) => renderer.event(event) });
    let client;
    try {
        client = await createClient({ config, env: process.env, root: cwd, onEvent: (event) => renderer.event(event) });
    } catch (error) {
        console.error(error?.message ?? String(error));
        return 1;
    }

    const sessions = createSessionStore({ root: cwd, home: config.home });
    const sessionId = opts.session ?? 'chat';
    const session = await sessions.load(sessionId);
    const context = createContext();
    for (const turn of session.turns) {
        if (turn?.fact) context.fact(turn.fact, turn.value ?? '');
        if (turn?.note) context.note(turn.note);
    }

    const role = opts.role ?? 'solver';
    const ask = async (question) => {
        const answer = await runOnce({
            role,
            task: question,
            config,
            root: cwd,
            client,
            tools: toolset.names,
            execute: toolset.execute,
            language: opts.language ?? config.language ?? null,
            model: opts.model ?? null,
            onEvent: (event) => renderer.event(event),
        });
        const body = answer?.solution ?? answer?.recognition ?? answer?.translation ?? answer?.analysis ?? null;
        const text = body?.answer ?? body?.text ?? answer?.text ?? '';
        await sessions.append(sessionId, { role: 'user', text: question, at: new Date().toISOString() });
        await sessions.append(sessionId, { role: 'assistant', text, at: new Date().toISOString() });
        return { answer, text };
    };

    // The piped input is one question, and the run ends after it.
    if (!process.stdin.isTTY) {
        const piped = await readPipedInput();
        if (!piped) {
            console.error('The chat needs a question on the standard input.');
            client.close?.();
            return 1;
        }
        const { answer, text } = await ask(piped);
        renderer.line(text);
        client.close?.();
        return answer?.error ? 1 : 0;
    }

    const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: true });
    renderer.line('The chat of the solver. Type /quit to leave, /help for the commands.');

    await new Promise((resolve) => {
        rl.on('line', async (raw) => {
            const question = String(raw ?? '').trim();
            if (!question) return;
            if (question === '/quit' || question === '/exit') {
                rl.close();
                resolve();
                return;
            }
            if (question === '/help') {
                renderer.line('The commands: /quit to leave, /help for this text.');
                return;
            }
            try {
                const { text } = await ask(question);
                renderer.line(text);
            } catch (error) {
                renderer.error(`Error: ${error?.message ?? error}`);
            }
        });
        rl.on('close', () => resolve());
    });

    client.close?.();
    return 0;
}
