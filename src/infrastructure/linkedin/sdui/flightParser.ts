/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Minimal parser for the React Server Components "flight" stream that LinkedIn's
 * SDUI endpoint returns (content-type: text/x-component).
 *
 * The stream is a sequence of rows, one per line:
 *
 *   <hexId>:<payload>
 *
 * Payload forms we care about:
 *   I["<moduleHash>",[],"Name"]  client component reference
 *   T<hexByteLength>,<text>      raw text chunk (MAY contain newlines)
 *   [...] / {...} / "..."        JSON value (never contains a raw newline)
 *
 * Inside JSON, strings beginning with `$` are references:
 *   "$L2f" / "$Q19" / "$@7"      lazy reference to row 2f / 19 / 7
 *   "$2b:0:1:props:children"     reference to row 2b, then a property path
 *   "$undefined"                 undefined
 *   "$n900"                      numeric (BigInt) literal
 *   "$Sreact.fragment"           symbol
 *   "$$foo"                      the literal string "$foo"
 */

export type FlightRowKind = 'json' | 'text' | 'module' | 'other';

export interface FlightRow {
  id: string;
  kind: FlightRowKind;
  /** the single-letter tag for `other` rows */
  tag?: string;
  value: any;
}

export interface ParsedFlight {
  rows: FlightRow[];
  byId: Map<string, FlightRow>;
  /** rows the parser could not make sense of, kept for debugging */
  unparsed: string[];
}

const JSON_STARTERS = new Set(['[', '{', '"', 't', 'f', 'n', '-']);
const isJsonStart = (ch: string): boolean => JSON_STARTERS.has(ch) || (ch >= '0' && ch <= '9');

export const parseFlight = (raw: string): ParsedFlight => {
  const buffer = Buffer.from(raw, 'utf8');
  const rows: FlightRow[] = [];
  const unparsed: string[] = [];
  let cursor = 0;

  while (cursor < buffer.length) {
    const lineEnd = buffer.indexOf(0x0a, cursor);
    const colon = buffer.indexOf(0x3a, cursor);

    if (colon === -1 || (lineEnd !== -1 && colon > lineEnd)) {
      cursor = lineEnd === -1 ? buffer.length : lineEnd + 1;
      continue;
    }

    const id = buffer.toString('utf8', cursor, colon);
    const tag = String.fromCharCode(buffer[colon + 1]);

    if (tag === 'T') {
      // T<hexLength>,<text>  -- length is in BYTES, and text may span newlines.
      const comma = buffer.indexOf(0x2c, colon + 2);
      const length = Number.parseInt(buffer.toString('utf8', colon + 2, comma), 16);
      const start = comma + 1;
      const end = start + length;
      rows.push({ id, kind: 'text', value: buffer.toString('utf8', start, end) });
      cursor = end + 1;
      continue;
    }

    const end = lineEnd === -1 ? buffer.length : lineEnd;
    const payload = buffer.toString('utf8', colon + 1, end);
    cursor = end + 1;

    try {
      if (isJsonStart(tag)) {
        rows.push({ id, kind: 'json', value: JSON.parse(payload) });
      } else if (tag === 'I') {
        rows.push({ id, kind: 'module', value: JSON.parse(payload.slice(1)) });
      } else {
        rows.push({ id, kind: 'other', tag, value: JSON.parse(payload.slice(1)) });
      }
    } catch {
      unparsed.push(`${id}:${payload.slice(0, 120)}`);
    }
  }

  const byId = new Map(rows.map((row) => [row.id, row]));
  return { rows, byId, unparsed };
};

const REFERENCE = /^\$([LQ@])?([0-9a-f]+)((?::[^:]*)*)$/;

/**
 * Expands `$`-references into real values. Guards against the self-referential
 * paths LinkedIn emits (e.g. "$2b:0:1:props:viewTrackingSpecs" inside row 2b).
 */
export const resolveFlight = (
  flight: ParsedFlight,
  value: unknown,
  maxDepth = 12,
  seen: Set<string> = new Set(),
): any => {
  if (typeof value === 'string') {
    if (!value.startsWith('$')) return value;
    if (value === '$undefined') return undefined;
    if (value.startsWith('$$')) return value.slice(1);
    if (value.startsWith('$n')) return Number(value.slice(2));
    if (value.startsWith('$D')) return value.slice(2);
    if (value.startsWith('$S')) return value.slice(2);

    const match = REFERENCE.exec(value);
    if (!match) return value;
    if (maxDepth <= 0 || seen.has(value)) return `[ref ${value}]`;

    const row = flight.byId.get(match[2]);
    if (!row) return `[missing ${value}]`;

    let target: any = row.value;
    for (const step of match[3].split(':').filter(Boolean)) {
      target = target?.[step];
      if (target === undefined) return `[unresolved ${value}]`;
    }

    return resolveFlight(flight, target, maxDepth - 1, new Set([...seen, value]));
  }

  if (Array.isArray(value)) {
    return value.map((item) => resolveFlight(flight, item, maxDepth - 1, seen));
  }

  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = resolveFlight(flight, item, maxDepth - 1, seen);
    }
    return out;
  }

  return value;
};
