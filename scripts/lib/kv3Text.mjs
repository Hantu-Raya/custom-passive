// A reader for KV3 text as GameTracking publishes decompiled vdata (game/citadel/pak01_dir/scripts/*.vdata):
// `<!-- kv3 ... -->`, then `{ key = value ... }`, arrays `[ a, b ]`, quoted strings, numbers, true/false/null and
// typed values such as `resource_name:"particles/x.vpcf"`, `soundevent:"..."` and `subclass: { ... }`.
// A typed value keeps its type in `flag` (strings become { flag, value } only through walkKv3Text).

class Kv3Flagged {
  constructor(flag, value) {
    this.flag = flag;
    this.value = value;
  }
}

export function parseKv3Text(text) {
  let at = 0;
  const fail = (message) => {
    const line = text.slice(0, at).split('\n').length;
    throw new Error(`KV3 text line ${line}: ${message}`);
  };
  const skip = () => {
    for (;;) {
      while (at < text.length && /\s/.test(text[at])) at += 1;
      if (text.startsWith('<!--', at)) {
        const end = text.indexOf('-->', at);
        if (end < 0) fail('unterminated header');
        at = end + 3;
      } else if (text.startsWith('//', at)) {
        while (at < text.length && text[at] !== '\n') at += 1;
      } else if (text.startsWith('/*', at)) {
        const end = text.indexOf('*/', at);
        if (end < 0) fail('unterminated comment');
        at = end + 2;
      } else {
        return;
      }
    }
  };
  const string = () => {
    if (text.startsWith('"""', at)) {
      const end = text.indexOf('"""', at + 3);
      if (end < 0) fail('unterminated multi-line string');
      const value = text.slice(at + 3, end).replace(/^\r?\n/, '').replace(/\r?\n$/, '');
      at = end + 3;
      return value;
    }
    at += 1;
    let out = '';
    while (at < text.length && text[at] !== '"') {
      if (text[at] === '\\') {
        const next = text[at + 1];
        out += next === 'n' ? '\n' : next === 't' ? '\t' : next;
        at += 2;
      } else {
        out += text[at];
        at += 1;
      }
    }
    if (text[at] !== '"') fail('unterminated string');
    at += 1;
    return out;
  };
  const word = () => {
    const match = /^[A-Za-z0-9_.+\-$]+/.exec(text.slice(at, at + 256));
    if (!match) fail(`unexpected ${JSON.stringify(text[at])}`);
    at += match[0].length;
    return match[0];
  };
  const value = () => {
    skip();
    const char = text[at];
    if (char === '{') return object();
    if (char === '[') return array();
    if (char === '"') return string();
    const token = word();
    skip();
    if (text[at] === ':' && !/^-?\d/.test(token)) {
      at += 1;
      return new Kv3Flagged(token, value());
    }
    if (token === 'true') return true;
    if (token === 'false') return false;
    if (token === 'null') return null;
    const number = Number(token);
    if (Number.isNaN(number)) fail(`not a value: ${token}`);
    return number;
  };
  const object = () => {
    at += 1;
    const out = {};
    for (;;) {
      skip();
      if (text[at] === '}') {
        at += 1;
        return out;
      }
      const key = text[at] === '"' ? string() : word();
      skip();
      if (text[at] !== '=') fail(`expected = after ${key}`);
      at += 1;
      out[key] = value();
    }
  };
  const array = () => {
    at += 1;
    const out = [];
    for (;;) {
      skip();
      if (text[at] === ']') {
        at += 1;
        return out;
      }
      out.push(value());
      skip();
      if (text[at] === ',') at += 1;
    }
  };
  const root = value();
  skip();
  if (at < text.length) fail('trailing text');
  return root;
}

// Calls visit({ path, type, value, flag }) for every scalar, with paths shaped like the binary walker's: object keys
// and array indexes, the typed wrapper (subclass:, resource_name:) transparent. `type` is 'string', 'number',
// 'boolean' or 'null'.
export function walkKv3Text(root, visit) {
  const walk = (node, path, flag) => {
    if (node instanceof Kv3Flagged) return walk(node.value, path, node.flag);
    if (Array.isArray(node)) return node.forEach((item, index) => walk(item, [...path, index]));
    if (node && typeof node === 'object') return Object.entries(node).forEach(([key, item]) => walk(item, [...path, key]));
    visit({ path, type: node === null ? 'null' : typeof node, value: node, flag: flag ?? null });
  };
  walk(root, []);
}
