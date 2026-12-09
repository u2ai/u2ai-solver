/**
 * @file src/agent/memory.js
 * @module agent/memory
 * @purpose The memory of a run: the shared block, the RAM and the worker of it.
 *
 *   The memory of the house is three things, and they answer three questions.
 *
 *   - The **shared block** (`SharedArrayBuffer`) holds the big texts of a hand-over:
 *     the instructions of a role and the notes of the context. One buffer, one copy in
 *     the memory — the parent writes it and the thread reads it from there.
 *   - The **RAM-FS** is a file system in the memory: the files of the run that never
 *     touch the disk.
 *   - The **worker** is the thread that runs the cycle of the model. A program that
 *     hangs in it is stopped, and the parent lives.
 *
 * @depends @u2ai/shared/shared, @u2ai/shared/ramdisk, @u2ai/shared/worker
 * @usedBy cli, agent/session
 * @exports createRunMemory, sharedBlockOf, memoryAvailable
 * @ai.tags memory, shared, worker
 * @ai.hint io
 */

import { createSharedBlock, sharedAvailable } from '@u2ai/shared/shared';
import { createRamdisk, createRamdiskFileSystem, createSharedByteCache, allocateMemory } from '@u2ai/shared/ramdisk';

/**
 * Whether the shared memory of the house is available in this runtime.
 * @returns {boolean}
 * @exports
 * @ai.hint pure
 */
export function memoryAvailable() {
    return sharedAvailable();
}

/**
 * The shared block of a hand-over: the instructions of the role and the notes of the
 * context, in one buffer.
 *
 * The block is the hand-over of a thread, and only of a thread: a process gets the
 * texts inside the spec, because the memory does not cross processes.
 *
 * @param {{ instructions?: string, notes?: string, regions?: string[] }} [options]
 * @returns {{ buffer: SharedArrayBuffer, regions: string[] }|null}
 * @exports
 * @ai.hint io
 */
export function sharedBlockOf({ instructions = '', notes = '', regions = null } = {}) {
    if (!sharedAvailable()) return null;
    try {
        return createSharedBlock(
            { instructions: String(instructions ?? ''), notes: String(notes ?? '') },
            Array.isArray(regions) ? regions : undefined,
        );
    } catch {
        // The runtime has no shared memory: the texts travel inside the spec.
        return null;
    }
}

/**
 * Create the memory of a run: the RAM-FS, the byte cache and the shared block.
 *
 * @param {{ ramdiskBytes?: number, cacheBytes?: number, instructions?: string, notes?: string }} [options]
 * @returns {{ ramdisk: object, cache: object, shared: object|null, allocate: Function }}
 * @exports
 * @ai.hint io
 */
export function createRunMemory({
    ramdiskBytes = 64 * 1024 * 1024,
    cacheBytes = 32 * 1024 * 1024,
    instructions = '',
    notes = '',
} = {}) {
    const fs = createRamdiskFileSystem({ capacityBytes: ramdiskBytes });
    const cache = createSharedByteCache({ capacityBytes: cacheBytes });
    const shared = sharedBlockOf({ instructions, notes });
    return {
        ramdisk: fs,
        cache,
        shared,
        allocate: (bytes) => allocateMemory({ bytes }),
    };
}

export { createRamdisk };
