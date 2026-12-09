/**
 * @file src/cli/serve.js
 * @module cli/serve
 * @purpose The service of the solver: the MCP server and the HTTP part of it.
 *
 *   The service of the solver is the service of the house with the tools of the
 *   solver: the bus, the MCP server, the HTTP part and the file with the address
 *   are the ones of `@u2ai/serve`, and the solver brings its own tools.
 *
 *   So the house has one implementation of the bus and one of the protocol, and the
 *   solver adds the abilities it owns: the conversion of the formats, the reading of
 *   a picture, the solving of a task.
 *
 * @depends node:path, node:crypto, node:http, config, agent/tools, @u2ai/serve
 * @usedBy cli
 * @exports startServe, startMcp, createSolverMcp, serveRoutes
 * @ai.tags cli, serve, mcp
 * @ai.hint io
 */

import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { loadConfig } from '../config.js';
import { createToolset } from '../agent/tools.js';

/**
 * The routes of the HTTP part of the solver.
 * @type {ReadonlyArray<{ method: string, path: string, auth: boolean, name: string }>}
 * @exports
 * @ai.hint pure
 */
export const serveRoutes = Object.freeze([
    Object.freeze({ method: 'GET', path: '/health', auth: false, name: 'health' }),
    Object.freeze({ method: 'GET', path: '/v1/tools', auth: true, name: 'tools' }),
    Object.freeze({ method: 'POST', path: '/v1/solve', auth: true, name: 'solve' }),
    Object.freeze({ method: 'POST', path: '/v1/convert', auth: true, name: 'convert' }),
]);

/**
 * Build the MCP server of the solver.
 *
 * The tools of the solver are the ones of its catalogue, and the tools of the house
 * come with them: the model of the solver reads the files of the project and opens a
 * picture, so it needs the whole catalogue of the house.
 *
 * @param {{ config?: object|null, root?: string }} [options]
 * @returns {Promise<object>} the server of the protocol
 * @exports
 * @ai.hint io
 */
export async function createSolverMcp({ config = null, root = process.cwd() } = {}) {
    const { createMcpServer, executeTool } = await import('@u2ai/serve');
    const { OWN_TOOL_NAMES, toolSpecs } = await import('../agent/tool-specs.js');
    const toolset = createToolset({ root, config });

    /**
     * The tools of the solver are the tools of the client of the protocol: the
     * server of the house lists the tools of the package and the tools of the
     * clients beside each other, and the names do not collide.
     */
    const ownSpecs = toolSpecs(config?.tools, { names: [...OWN_TOOL_NAMES] }).map((spec) => ({
        name: spec.name,
        description: spec.description,
        parameters: spec.parameters,
    }));

    return createMcpServer({
        root,
        config,
        name: 'ai-solve',
        version: '0.3.0',
        callTool: async (name, args, { signal } = {}) => {
            // The tools of the house run in the house, with the rules of the house.
            const out = await executeTool(name, args, { root, config, signal });
            return { text: out?.text ?? '', summary: '', changes: [] };
        },
        listClientTools: () => ownSpecs,
        callClientTool: async (name, args) => {
            // The tools of the solver run here.
            const answer = await toolset.execute(name, args ?? {});
            return { ok: answer.ok, text: answer.text, output: answer.text, data: answer.data, changes: [] };
        },
    });
}

/**
 * Start the service of the solver.
 *
 * @param {object} opts the options of the command
 * @returns {Promise<number>}
 * @exports
 * @ai.hint io
 */
export async function startServe(opts = {}) {
    const cwd = opts.cwd ?? process.cwd();
    let config;
    try {
        config = await loadConfig({ configPath: opts.configPath, cwd });
    } catch (error) {
        console.error(error?.message ?? String(error));
        return 1;
    }

    const { startServe: startHouse } = await import('@u2ai/serve');
    const { toolSpecs } = await import('../agent/tool-specs.js');

    const home = config.home;
    const token = randomBytes(32).toString('hex');
    const mcp = await createSolverMcp({ config, root: cwd });

    const listener = await startHouse({
        home,
        config,
        port: Number(opts.port) || 0,
        host: opts.host ?? '127.0.0.1',
        token,
        mcp,
        tools: toolSpecs(config?.tools),
        writeFile: true,
    });

    console.log(`The solver listens on ${listener.httpURL}`);
    console.log(`The MCP endpoint is ${listener.mcp ?? '(none)'}`);
    console.log(`The record of the address is ${path.join(home, 'serve.json')}`);

    await new Promise((resolve) => {
        const stop = () => {
            process.off('SIGINT', stop);
            process.off('SIGTERM', stop);
            resolve();
        };
        process.on('SIGINT', stop);
        process.on('SIGTERM', stop);
    });

    await listener.close();
    return 0;
}

/**
 * Start the MCP server of the solver alone.
 *
 * @param {object} opts the options of the command
 * @returns {Promise<number>}
 * @exports
 * @ai.hint io
 */
export async function startMcp(opts = {}) {
    const cwd = opts.cwd ?? process.cwd();
    let config;
    try {
        config = await loadConfig({ configPath: opts.configPath, cwd });
    } catch (error) {
        console.error(error?.message ?? String(error));
        return 1;
    }

    const mcp = await createSolverMcp({ config, root: cwd });

    if (opts.http) {
        const { createMcpHttpHandler } = await import('@u2ai/serve');
        const { createServer } = await import('node:http');
        const handler = createMcpHttpHandler({ server: mcp, tokens: [] });
        const server = createServer(async (req, res) => {
            await handler(req, res);
        });
        const port = Number(opts.port) || 0;
        await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
        console.log(`The MCP server of the solver listens on http://127.0.0.1:${server.address().port}/mcp`);
        await new Promise((resolve) => {
            const stop = () => {
                process.off('SIGINT', stop);
                process.off('SIGTERM', stop);
                resolve();
            };
            process.on('SIGINT', stop);
            process.on('SIGTERM', stop);
        });
        server.close();
        return 0;
    }

    const { startStdioServer } = await import('@u2ai/serve');
    await startStdioServer({ server: mcp });
    return 0;
}
