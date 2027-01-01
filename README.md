# u2ai-solver

Recognizer and solver: it reads a picture, solves a task and converts the formats of
the house.

- CLI `ai-solve`
- Config `~/.ai-solve`
- GitHub <https://github.com/u2re-space/u2ai-solver>

## What it is

The solver is the system of the house that **sees** and **computes**.

It has three modes of work, and they are three commands:

| Mode | Command | What it does |
|---|---|---|
| once | `ai-solve solve <task>` | One command, one action: the task comes in and the answer goes out. |
| chat | `ai-solve chat` | A conversation that outlives the run: the turns of the session are kept on the disk. |
| serve | `ai-solve serve` | The service: the MCP server and the HTTP part of it, for the editors and the tools that talk to it. |

The roles of the solver are the work it does:

| Role | What it answers |
|---|---|
| `recognizer` | What a picture shows: the words on it, the objects in it, the formulas of it. |
| `solver` | A task: the steps, the formula, the check of the answer. |
| `converter` | A document in another format of the house. |
| `translator` | A text in another language. |
| `analyzer` | What a document is and what it says. |
| `encoder` | Data written in the format that is named. |
| `decoder` | Data read out of the format that is named. |
| `writer` | The answer of the user, written out. |

## The formats of the house

The solver is the system that converts the formats of the house, and the conversion
is **deterministic**: it costs no model and no tokens, and it loses nothing.

| Format | What it is |
|---|---|
| `md` | The canonical document. |
| `html` | The document for the browser. |
| `latex` | The canonical mathematics. |
| `mathml` | The tree of a formula. |
| `katex` | The concise source of a formula — the input of the renderer. |
| `katex-html` | The markup of the renderer — what a page needs. |
| `text` | The plain text of a formula, with the marks of the Unicode: `∫`, `√`, `α`. |

The house converts through the two canonical forms: **markdown** for the documents and
**LaTeX** for the mathematics. So `mathml → latex → katex` goes through LaTeX, and the
source of the formula survives the way — it is read out of the `annotation` of the
MathML and never rebuilt from the tree.

The conversion is exact in both directions:

```
md → html       the words and the mathematics keep their spelling
html → md       the links, the lists and the tables survive
latex → mathml  the tree of the formula
mathml → latex  the source of the formula
latex → text    ∫ f(x) dx = F(x) + C
```

## The pictures

A picture travels to the model **as a picture**: the bytes of a picture are not text,
and a model that receives them as letters sees a broken file. So the house cuts the
picture out of the text and gives it to the request as an image part.

```
ai-solve solve "преобразовать в KaTeX" --file formula.png
```

The answer of the model comes back in LaTeX — the language of the mathematics — and
the house converts it into the spelling that was asked for. The **source** of the
formula wins over the prose of the model: a model that reads a formula keeps the exact
source of it, while its prose may spell it in its own words, and the words lose the
marks that have no letters — the integral sign among them.

## The house around it

The solver is a package of the house, and it takes what the house already has:

- the **service** of `@u2ai/serve` — the bus, the MCP server, the HTTP part, the
  tools of the house. The solver adds its own two (`convert_format` and
  `picture_size`) and does not write a second implementation of the rest;
- the **Code Mode** of `@u2ai/shared` — the sandbox, the libraries of the mathematics,
  the shared memory, the workers;
- the **access** of `@u2ai/shared` — the rules of the paths: a path that leaves the
  working directory is refused, and the secret files are never accessible.

## The installation

```
npm install
npm link          # the command ai-solve lands on the PATH
```

The package needs Node.js 26 or newer.

## The configuration

The home of the solver is `~/.ai-solve` (override with `AI_SOLVE_HOME`):

```
~/.ai-solve/
  config.json     the configuration
  skills/         the skill packs of the roles
  sessions/       the conversations of the chat
  logs/           the logs of the service
  tmp/            the state of the runs
```

The configuration is read as JSON5/JSON6 through `lossless-json5` and `lossless-json6` —
comments, unquoted keys, trailing commas, JSON6 numbers and loose values are accepted, and
BigInt / LosslessNumber values keep their exact spelling — and every section of it is checked.
The
environment prefix is `AI_SOLVE_*`; `OPENAI_*` and `AI_MODEL` are read as well.

```
ai-solve config      # the resolved configuration, with the secrets shortened
```

## The commands

```
ai-solve solve <task>        Solve a task and show the work.
ai-solve recognize <file>    Read a picture and say what it shows.
ai-solve convert <file>      Convert a document between the formats of the house.
ai-solve translate <file>    Translate a text into another language.
ai-solve analyze <file>      Read a document and name what it is.
ai-solve encode <file>       Write the data of a file in the format that is named.
ai-solve decode <file>       Read the data of a file out of the format that is named.
ai-solve write <file>        Write the answer of the task out.
ai-solve mcp                 Run the MCP server alone: stdio by default.
ai-solve serve               Run the MCP server and the HTTP part of it.
ai-solve tools               List the tools of the package.
ai-solve skills              List the installed Agent Skills.
ai-solve config              Print the resolved configuration.
```

The flags that matter most:

```
-r, --role <name>    The role of the run.
-m, --model <id>     The model of the roles.
-l, --language <id>  The language of the answer.
-f, --format <id>    The format of the answer.
    --from <id>      The format of the input.
    --to <id>        The format of the answer.
    --file <path>    The file of the task.
-o, --out <path>     The file the answer is written to.
-c, --config <file>  The config file to use.
    --json           Print the result as JSON.
    --quiet          Only the result of the run.
```

The format is also read from the words of the task: «преобразовать в ASCII» is a
request for the plain text of the formula, and the house reads it.

## The examples

```
# The formula of a picture, in the markup of the renderer.
ai-solve solve "вывести в KaTeX" --file formula.png --to katex-html

# The same formula, in the plain text.
ai-solve solve "вывести в ASCII" --file formula.png --to text

# A conversion that needs no key and no model.
ai-solve convert notes.md --to html
ai-solve convert notes.md --from md --to latex

# The service of the solver.
ai-solve serve --port 8710
```

## The development

```
npm test           # the tests of the house: no key and no network
npm run check      # every file of the package is parsed
```

The tests run offline: `test/offline-guard.js` closes the sockets of Node.js before
the tests, and a test that reaches out fails.

## The house

The packages of the house:

- `@u2ai/shared` — the common base: Code Mode, the shared memory, the protocol, the
  ramdisk, the formats, the catalogue of the tools;
- `@u2ai/serve` — the service: the MCP server, the bus for the editors, the bridge of
  the completion;
- `@u2ai/solve` — this package: the recognizer and the solver;
- `@u2ai/measure`, `@u2ai/images`, `@u2ai/webdev`, `@u2ai/decomposer` — the other
  systems of the house.

The house of a project is `.ai/` inside it: `tmp/`, `assets/`, `logs/`,
`manifest.json`. The law of the house lives in `@u2ai/shared/house`.

## The licence

MIT.
