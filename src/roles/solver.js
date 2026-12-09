/**
 * @file src/roles/solver.js
 * @module roles/solver
 * @purpose The prompt of the solver: the answer of a task, with the work that led to it.
 *
 *   The solver answers a task: a mathematical question, a puzzle, a formula, a
 *   piece of code, a question about a picture.
 *
 *   The work is shown and not only the answer: the steps, the formula that was used
 *   and the check that the answer is right. A number without a check is a guess.
 *
 * @depends none
 * @usedBy roles/index
 * @exports SOLVER_SCHEMA, solverPrompt, shapeSolution, solveTask
 * @ai.tags roles, solver, mathematics
 * @ai.hint pure
 */

/** The schema of the answer of the solver. */
export const SOLVER_SCHEMA = Object.freeze({
    type: 'object',
    properties: {
        answer: {
            type: 'string',
            description: 'The answer of the task, as it is written.',
        },
        steps: {
            type: 'array',
            description: 'The work that led to the answer, one step per item.',
            items: {
                type: 'object',
                properties: {
                    step: { type: 'string', description: 'What is done in this step.' },
                    detail: { type: 'string', description: 'The detail of the step: the formula, the computation, the reasoning.' },
                },
                required: ['step', 'detail'],
                additionalProperties: false,
            },
        },
        formula: {
            type: 'string',
            description: 'The whole formula of the task in LaTeX, exactly as it is written in the picture, '
                + 'with every sign of it and with its limits: the integral with its integrand, not only the '
                + 'value it comes to. The house converts this field into the spelling the user asked for, so it '
                + 'must be the exact source of the formula. Empty when the answer is not a formula.',
        },
        check: {
            type: 'string',
            description: 'How the answer was checked: the substitution, the recomputation, the counterexample.',
        },
        confidence: {
            type: 'string',
            enum: ['high', 'medium', 'low', 'unknown'],
            description: 'How sure the answer is.',
        },
        notes: {
            type: 'array',
            description: 'What was assumed, and what would change the answer.',
            items: { type: 'string' },
        },
    },
    required: ['answer', 'steps', 'formula', 'check', 'confidence', 'notes'],
    additionalProperties: false,
});

/**
 * The prompt of the solver.
 * @param {{ task?: string, contextText?: string, language?: string|null }} [options]
 * @returns {string}
 * @exports
 * @ai.hint pure
 */
export function solverPrompt({ task = '', contextText = '', language = null } = {}) {
    const lines = [
        'Solve the task. Show the work, not only the answer.',
        'Give the steps one by one, with the formulas and the computations in them.',
        'Check the answer before you give it: substitute it back, recompute it, or try a counterexample.',
        'When the task cannot be solved, say what is missing and stop there — a guess with steps is worse than a refusal.',
        'You may write a program to compute the answer when the work is arithmetic: the house computes it for you, and the numbers are exact.',
        'When the answer is a formula, put the **exact** formula in the field `formula`, in LaTeX, with every '
        + 'sign of it — the integral sign stays an integral sign, and the fraction stays a fraction. The house '
        + 'converts that field into the spelling the user asked for, so a formula written in words there is '
        + 'a formula that lost its marks.',
        'The field `formula` always holds the **whole** formula of the task, in LaTeX — the integral with '
        + 'its limits and its integrand, not only the value it comes to. The house reads that field and '
        + 'converts it, so a formula that is only the result leaves the reader without the question.',
    ];
    if (language && language !== 'auto') lines.push(`Answer in ${language}.`);
    if (String(task ?? '').trim()) lines.push('', `Task: ${String(task).trim()}`);
    if (String(contextText ?? '').trim()) lines.push('', 'Context:', String(contextText).trim());
    return lines.join('\n');
}

/**
 * The shape of the answer of the solver.
 * @param {object|null} data
 * @returns {object}
 * @exports
 * @ai.hint pure
 */
export function shapeSolution(data) {
    const source = data && typeof data === 'object' ? data : {};
    const steps = [];
    for (const item of Array.isArray(source.steps) ? source.steps : []) {
        if (!item || typeof item !== 'object') continue;
        const step = typeof item.step === 'string' ? item.step : '';
        if (!step.trim()) continue;
        steps.push({ step, detail: typeof item.detail === 'string' ? item.detail : '' });
    }
    const notes = Array.isArray(source.notes) ? source.notes.map(String).filter(Boolean) : [];
    const confidence = ['high', 'medium', 'low', 'unknown'].includes(source.confidence)
        ? source.confidence
        : 'unknown';
    return {
        answer: typeof source.answer === 'string' ? source.answer : '',
        steps,
        formula: typeof source.formula === 'string' ? source.formula : '',
        check: typeof source.check === 'string' ? source.check : '',
        confidence,
        notes,
    };
}

/**
 * Run the solver over a task.
 * @param {{ ask: Function, task?: string, contextText?: string, language?: string|null }} request
 * @returns {Promise<object>}
 * @exports
 * @ai.hint io
 */
export async function solveTask({ ask, task = '', contextText = '', language = null, parts = null } = {}) {
    const answer = await ask({
        prompt: solverPrompt({ task, contextText, language }),
        parts,
        schema: SOLVER_SCHEMA,
        schemaName: 'solution',
    });
    return { ...answer, solution: shapeSolution(answer?.data) };
}
