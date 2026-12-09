/**
 * @file src/help.js
 * @module help
 * @purpose The help text of the CLI. English, because the CLI speaks to every project.
 * @exports HELP, COMMAND_NAMES
 * @ai.tags cli, help
 * @ai.hint keep
 */

/** The commands the CLI answers to. */
export const COMMAND_NAMES = Object.freeze([
    'solve',
    'recognize',
    'convert',
    'translate',
    'analyze',
    'encode',
    'decode',
    'write',
    'mcp',
    'serve',
    'tools',
    'skills',
    'config',
]);

/**
 * The help text.
 * @type {string}
 * @exports
 * @ai.hint pure
 */
export const HELP = `ai-solve — a recognizer and a solver: it reads a picture, solves a task and converts formats.

Usage:
  ai-solve <command> [options]

Commands:
  solve <task>        Solve a task and show the work: the steps, the formula, the check.
  recognize <file>    Read a picture and say what it shows: the words, the objects, the formulas.
  convert <file>      Convert a document between the formats of the house.
                      Use --from and --to: md, html, latex, mathml, katex, text.
                      The conversion is exact and needs no key.
                      The katex of a formula is its concise source; the katex-html of
                      it is the markup of the renderer.
  translate <file>    Translate a text into another language. Use --language <code>.
  analyze <file>      Read a document and name what it is and what it says.
  encode <file>       Write the data of a file in the format that is named.
  decode <file>       Read the data of a file out of the format that is named.
  write <file>        Write the answer of the task out, in the format that is named.
  mcp                 Run the MCP server of the package: stdio by default, HTTP with --http.
  serve               Run the MCP server and the HTTP part of it, and write serve.json.
  tools               List the tools of the package.
  skills              List the installed Agent Skills of the project and the user.
  config              Print the resolved configuration.

Options:
  -r, --role <name>    The role of the run: recognizer, solver, converter, translator,
                        analyzer, encoder, decoder, writer.
  -m, --model <id>     The model of the roles. May be a family of models (family:<name>).
  -l, --language <id>  The language of the answer and of the translation.
  -f, --format <id>    The format of the answer: md, html, latex, mathml, katex, text.
      --from <id>      The format of the input.
      --to <id>        The format of the answer.
      --file <path>    The file of the task. The task may also be the text itself.
  -o, --out <path>     The file the answer is written to.
  -t, --task <text>    The task of the run.
  -u, --url <url>      The address of a page of the browser of the house.
      --port <n>       The port to listen on (default: a free port).
      --host <name>    The interface to listen on (default: 127.0.0.1).
  -c, --config <file>  The config file to use.
      --json           Print the result as JSON.
      --quiet          Only the result of the run.
      --verbose        Print the events of the run as they come.
      --stdio          The MCP server speaks stdio (default).
      --http           The MCP server speaks HTTP.
  -h, --help           Print this text.
  -v, --version        Print the version.

The home directory is ~/.ai-solve: config.json, skills/, sessions/, logs/, tmp/.
The house of a project is .ai/: tmp/, assets/, logs/, manifest.json.
The environment prefix is AI_SOLVE_*; OPENAI_* and AI_MODEL are read as well.
`;
