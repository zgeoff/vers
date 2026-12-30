export function checkStatement(sql: string) {
  if (sql.includes('\0')) {
    throw new TypeError('Unexpected NUL in SQLite statement');
  }

  // SQLite allows quotes and comment markers inside a Tcl-style parameter suffix.
  const tokens =
    /\uFEFF|--[^\n]*|\/\*.*?(?:\*\/|$)|'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|\[[^\]]*\]|[:@$#](?:[\w$\u0080-\u{10FFFF}]|::)+\([^ \t\r\n\f)]*\)|[a-zA-Z_\u0080-\u{10FFFF}][\w$\u0080-\u{10FFFF}]*|[^ \t\r\n\f]/gsu;

  const prefix: Array<string> = [];
  let ended = false;
  let trigger = false;
  let afterSeparator = false;

  for (const [token] of sql.matchAll(tokens)) {
    if (token.startsWith('--') || token.startsWith('/*') || token === '\uFEFF') {
      continue;
    }

    if (token === ';') {
      if (prefix.length > 0) {
        ended = !trigger;
        afterSeparator = true;
      }

      continue;
    }

    if (ended) {
      throw new TypeError('Expected one SQLite statement');
    }

    // SQLite ends a trigger with a semicolon followed by END, even for a one-step body.
    if (trigger && afterSeparator && /^end$/iu.test(token)) {
      trigger = false;
      ended = true;
    }

    if (prefix.length < 6 && !trigger) {
      prefix.push(token);

      trigger = /^(?:explain (?:query plan )?)?create (?:temp(?:orary)? )?trigger$/iu.test(
        prefix.join(' '),
      );
    }

    afterSeparator = false;
  }

  if (prefix.length === 0) {
    throw new TypeError('Expected one SQLite statement');
  }
}
