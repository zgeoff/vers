# The envelope

Each command prints one JSON envelope as its last line, or text with `--human`. A streaming command,
such as `doctor`, prints JSON event lines before the envelope.

Read these fields:

- `ok`, then `data` on success, or `error.code`, `error.message` and `error.hint` on failure;
- `warnings`: what the command saw that may make its result mean less, such as a doctor that has not
  passed. Each has a `code`, a `message` and a `hint`. A warning never changes `ok` or the exit
  code;
- `evidence`: the files the command kept, under `.wringer/`;
- `truncatedPath`: the file that holds `data` when it was too large to print.

Add `--brief` to print one short line and no event lines. Use it when you only need to know whether
the command passed. The line holds:

- `<command> ok=<true|false>`;
- `error.code` and `error.message` on failure, or `data` on success, each cut at 200 characters;
- `truncatedPath`, when the data was too large;
- `evidence=<count>`;
- `warning.<code>` and its message, cut at 200 characters, once for each warning;
- `warning.<check>` with its place and its problem, whole, once for each warning in the
  `data.warnings` of `lint`.

A cut field ends with `…[truncated: …]`. To read the whole of a value that `--brief` cut from a
read, run the read again without `--brief`, or with `--get` and the value's path, such as
`terminal screen --get text`. Never run a write again to read its output: read what it wrote with a
read command. `--brief` leaves out `error.hint`, so run a write without `--brief`, and run a read
again without it to read the hint.
