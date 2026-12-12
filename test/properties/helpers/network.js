import { createHash } from 'node:crypto';

// Replaces globalThis.fetch with a scripted sequence; each step is { status, body, json, throws }.
// Records every request. Restores fetch and console.warn when done.
export async function withScriptedFetch(steps, body) {
  const calls = [];
  const realFetch = globalThis.fetch;
  const realWarn = console.warn;
  console.warn = () => {};
  globalThis.fetch = async (url, init) => {
    const step = steps[Math.min(calls.length, steps.length - 1)];
    calls.push({ url: String(url), init });
    if (step.throws) throw step.throws;
    const status = step.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      arrayBuffer: async () => { const bytes = step.body ?? new Uint8Array(0); return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength); },
      json: async () => { if (step.badJson) throw new SyntaxError('Unexpected end of JSON input'); return step.json ?? {}; }
    };
  };
  try {
    return await body(calls);
  } finally {
    globalThis.fetch = realFetch;
    console.warn = realWarn;
  }
}

export const md5 = (bytes) => createHash('md5').update(bytes).digest('hex');
