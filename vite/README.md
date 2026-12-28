# Templates for projects with `@neon/vite`

These templates use the sign-in, the database and the allowed origins of the project they are added to. They import its files, such as `@/server/auth` and `@/server/db`.

```sh
neon functions add hello --template basic
neon functions add --template file-upload
```

`registry.json` here has the same format as the one at the root. The CLI reads it only in a project that depends on `@neon/vite`, and only while `NEON_EXPERIMENTAL=1` is set. Everywhere else the ID in the root `registry.json` counts, and earlier CLI versions never read this folder. A template without a version here is installed from the root.

## One function

`<id>/template.json` and `<id>/functions/` have the format that [CONTRIBUTING.md](../CONTRIBUTING.md) describes. Leave out dependencies that the project already has. A variable that its `neon.ts` already reads, such as `APP_ORIGIN`, is declared without asking for a value.

## Files in several places

`<id>/feature.json` lists what to copy and install:

| Field | What it is |
| --- | --- |
| `id`, `title`, `description` | As in `registry.json` |
| `files` | Paths in this folder, and the same paths in the project |
| `dependencies` | Exact `name@version` pins. A package that the project already has keeps its version. |
| `buckets` | Private buckets to declare in `neon.ts` |
| `steps` | Edits to the user's own files, one line each. The CLI prints them. |
| `scripts` | `package.json` scripts to run after the edits, each as a list of words |
| `plain` | The template that the CLI names in a project without `@neon/vite` |

All fields are required. The CLI refuses to install a feature when one of its files exists. When the packages can't be installed, it removes the new files and restores `neon.ts`, `package.json` and the lockfile. A field that it doesn't know makes it ask for an update of the CLI.

## Test a change

Create an app, add the template from your checkout, make the printed edits, and run the tests and a deploy on a throwaway Neon project:

```sh
export NEON_EXPERIMENTAL=1 NEON_FUNCTION_REGISTRY_DIR=/path/to/registry
neon functions add --template file-upload
npm run typecheck && npm test && npm run deploy
```
