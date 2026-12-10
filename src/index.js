/**
 * @file src/index.js
 * @module index
 * @purpose Barrel re-export: everything the CLI and the public API use.
 * @ai.hint keep
 */

export { main, EXIT, COMMAND_NAMES } from './cli.js';
export { parseArgv } from './cli/parser.js';
export { HELP } from './help.js';
export { COLORS, paint } from './cli/colors.js';
export { createPlainRenderer, createRenderer, detectMode, eventLine } from './cli/renderer.js';
export { checkNodeVersion, REQUIRED_NODE } from './cli/compatibility.js';
export { runOnce, convertOnce, readInput, formatOfFile } from './cli/once.js';
export { readPipedInput, startChat } from './cli/chat.js';
export { startServe, startMcp, createSolverMcp, serveRoutes } from './cli/serve.js';

export * from './config.js';

export {
    ROLE_NAMES,
    ROLE_PROMPTS,
    ROLE_TOOLS,
    resolveRole,
    roleToolNames,
    createRoleAsk,
    runRole,
    runSolver,
} from './roles/index.js';

export {
    TOOL_SPECS,
    TOOL_NAMES,
    CONFIG_KEYS,
    toolSpecs,
    enabledToolNames,
    configKeyFor,
    toolEnabled,
} from './agent/tool-specs.js';
export { createToolset } from './agent/tools.js';
export { createContext, formatBrief } from './agent/context.js';
export { discoverSkills, readSkill, skillsDirectory, skillNames } from './agent/skills.js';
export { createRunMemory, sharedBlockOf, memoryAvailable } from './agent/memory.js';
export { createSessionStore, sessionFile, listSessions } from './agent/session.js';

export {
    FORMATS,
    FORMAT_ALIASES,
    detectFormat,
    convert,
    normalizeFormat,
    toMarkdown,
    toHtml,
    toLatex,
    toMathMl,
    toKatex,
    extractMath,
    restoreMath,
    katexMarkup,
    latexOfKatex,
    latexToText,
    htmlToText,
    stripMarkdown,
} from './formats/index.js';

export { createClient, resolveBackends } from '@u2ai/shared/openai-client';
export { ApiError, isAbortError } from '@u2ai/shared/openai-errors';
export { retryDelayMs } from '@u2ai/shared/openai-http';
export {
    buildResponsesBody,
    parseResponse,
    extractToolCalls,
    imagePart,
    textPart,
    functionTool,
    parseJsonText,
} from '@u2ai/shared/openai-responses';
export {
    fallbackChain,
    withModelFallback,
    fallbackModels,
    fallbackWorthy,
    modelRefusal,
} from '@u2ai/shared/openai-fallback';

export {
    MODEL_PROFILES,
    DEFAULT_PROFILE,
    getModelProfile,
    snapEffort,
    capEffort,
    maxOutputFor,
} from '@u2ai/shared/model';
export { resolveModelRef, familyName, groupName, rankPath } from '@u2ai/shared/model-refs';
export { scrubDataUrls, assetPart } from '@u2ai/shared/data-urls';
export { VISION_INSTRUCTIONS, VISION_NOTE } from '@u2ai/shared/media-vision';
export { parseData, encodeData, bestFormat } from '@u2ai/shared/formats';
