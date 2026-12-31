<p align="center">
  <a href="https://neon.com"><img width="250px" alt="Neon logo" src="./assets/neon-logo.svg"></a>
</p>

<p align="center">
  <a href="https://neon.com">Website</a> | <a href="https://neon.com/functions/templates">Browse templates</a>
</p>

# Neon Function Registry

Templates for `neon functions new`. Each folder here is one template: a `template.json` and the
function modules it ships. Those files are the source of truth. The repo does not contain generated
archives.

```bash
neon functions templates list   # what's available
neon functions new basic        # scaffold one into the current project
```

## Who reads this repo

This repo is where templates are added and edited. The `registry/` folder in
[neondatabase/examples](https://github.com/neondatabase/examples/tree/main/registry) is an older
copy that stays for the older CLI versions that still need it:

| Reader | Reads |
| --- | --- |
| `neon` 9.4.0 and later | this repo first, then the `examples` copy for ids that aren't here |
| `neon` 8.11.0 to 9.3.2 | the `examples` copy |
| [neon.com/functions/templates](https://neon.com/functions/templates) | this repo |

A merge to `main` reaches `neon` 9.4.0 and later in about five minutes, without a CLI release. The
CLI reads `registry.json` from `raw.githubusercontent.com` and takes the template's files from the
repo's tarball. neon.com shows the change within about an hour.

Every `neon` version from 8.11.2 validates `registry.json` and each `template.json` against the
schemas at `https://neon.com/functions/registry/schemas/`, so `$schema` must point there. neon.com
serves them from `schemas/` here. See [Changing the schema](CONTRIBUTING.md#changing-the-schema).

`https://neon.com/functions/registry/registry.json` serves the index of the `examples` copy, for
`neon` 8.11.0 to 9.3.2. To read the current index, use
`https://raw.githubusercontent.com/neondatabase/registry/main/registry.json`.

## Categories

Categories are split across the two files, and neither repeats the other. Listings such as the
templates page on neon.com combine them to filter and group; the CLI ignores both.

The index entry in `registry.json` has exactly one source label that says who wrote the template:

| Category | Meaning |
| --- | --- |
| `first-party` | Written and maintained by Neon (`provider` is `Neon`), even when it wraps a third-party SDK. |
| `partner` | Written by a company Neon works with closely, such as Mastra, TanStack, Context.dev, or WorkOS. |
| `community` | Written by someone outside Neon who is not a partner. |

Each `template.json` has at least one topical label, and more when several fit. Reuse a label from
this table before adding a new one:

| Category | Meaning |
| --- | --- |
| `agents` | Multi-turn agent framework or agent runtime. |
| `ai` | Uses AI Gateway or an AI framework. |
| `ai-infrastructure` | Third-party AI data or tooling provider. |
| `api` | HTTP API, with or without Postgres. |
| `auth` | Authentication or access control. |
| `bots` | Chat or messaging bot. |
| `email` | Transactional or marketing email. |
| `mcp` | Model Context Protocol server. |
| `observability` | Logging, tracing, or error reporting. |
| `payments` | Charges for requests through x402 or another payment rail. |
| `storage` | Uses Neon Object Storage. |
| `websocket` | Live updates over a WebSocket connection. |
| `workflow` | Durable or background job orchestration. |

Topical labels are lowercase hyphenated strings, not a fixed list. Add one only when no existing
label fits: use it in a `template.json` and add a row here.

## Trying a change

Point the CLI at your checkout, then run it from another folder:

```bash
export NEON_FUNCTION_REGISTRY_DIR=/path/to/registry
neon functions templates list
neon functions new <id>
```

To add or change a template, see [CONTRIBUTING.md](CONTRIBUTING.md).
