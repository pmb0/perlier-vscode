# perlier for VS Code

Formats Perl with [perlier](https://github.com/pmb0/perlier), an opinionated
formatter in the spirit of Prettier. perlier proves every change before it
writes it; when it cannot, the file stays as it is and the extension tells
you why.

## Install

1. Install perlier 1.2.0 or newer: `cpanm Perlier`, or add it to your
   project's `cpanfile` and run `carton install`.
2. Install this extension.
3. Make it the formatter for Perl in your settings:

```json
"[perl]": {
  "editor.defaultFormatter": "perlier.perlier",
  "editor.formatOnSave": true
}
```

## Which perlier

The extension runs the first of these that exists:

1. the `perlier.path` setting,
2. `local/bin/perlier` in the workspace folder (a Carton install),
3. `perlier` on `PATH`.

perlier runs in the workspace folder. Its one option is the line width:
`max_line_length` from the `.editorconfig` for the file, or the environment
variable `PERLIER_PRINT_WIDTH`, else 80. It skips files listed in
`.perlierignore` and `.gitignore`. Editor settings such as the tab size do
not change the result: perlier indents with two spaces, and keeps the line
endings a file has.

## Format only what you changed

With perlier 1.2.0 or later, the extension also formats a selection, and with

```json
"editor.formatOnSaveMode": "modifications"
```

only the lines you changed, as source control sees them. perlier widens each
range to whole statements.

## Commands

| Command                      | What it does                                                    |
| ---------------------------- | --------------------------------------------------------------- |
| **perlier: Format Document**  | Formats the file with perlier, whatever the default formatter. |
| **perlier: Format Selection** | Formats the statements the selections touch; an empty selection stands for its line. |
| **perlier: Show Output**      | Shows perlier's messages, and how long each run took, refused or not. |
| **perlier: Find perlier Again** | Looks for perlier again, e.g. after an upgrade.               |

## Settings

| Setting           | Default | Description                                                   |
| ----------------- | ------- | ------------------------------------------------------------- |
| `perlier.path`    | `""`    | The perlier executable. Relative paths start at the workspace folder. |
| `perlier.timeout` | `10000` | How long one run may take, in milliseconds.                   |

## When formatting fails

The status item next to the language mode shows the last result; click it,
or run **perlier: Show Output**, for perlier's messages. A failure never
blocks saving: the file is saved as it is.

## Trust

perlier compiles the code to prove its changes, which runs the code's
`BEGIN` blocks and `use` statements. So the extension is off in untrusted
workspaces.

## License

Same terms as Perl itself: the Artistic License or the GNU General Public
License. See [LICENSE](LICENSE).
