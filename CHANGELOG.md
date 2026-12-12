# Changelog

## 0.1.0 (unreleased)

- Formats Perl files with perlier, on save or on demand, with minimal edits
  so cursors and selections stay where they are.
- Formats selected ranges and, with `"editor.formatOnSaveMode": "modifications"`,
  only the changed lines, with perlier 1.2.0 or later.
- Uses the project's Carton install in `local/` before `perlier` on `PATH`.
- Commands to format a document or selection with perlier even when another
  formatter is the default.
