#!/usr/bin/env node
/**
 * @file bin/ai-solve.js
 * @module bin/ai-solve
 * @purpose Process entry of the ai-solve command.
 * @depends cli
 * @usedBy package bin
 * @ai.tags cli
 * @ai.hint io
 */
import { main } from '../src/cli.js';

// A crash that happened outside the command keeps its own exit code: the command may
// have returned 0 before the process fell over.
process.exitCode = (await main(process.argv.slice(2))) || process.exitCode || 0;
