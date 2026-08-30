/* eslint-disable @typescript-eslint/no-explicit-any */
import { ParsedFlight } from './flightParser';

const PAGINATION_TYPE = 'proto.sdui.actions.requests.PaginationRequest';

export interface PaginationRequest {
  $type: string;
  pagerId: string;
  requestedArguments?: {
    payload?: Record<string, unknown>;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

const isPaginationRequest = (value: unknown): value is PaginationRequest =>
  Boolean(value) &&
  typeof value === 'object' &&
  (value as any).$type === PAGINATION_TYPE &&
  typeof (value as any).pagerId === 'string';

/**
 * A detail screen advertises its pager two different ways:
 *   - the first screen response embeds `nextPageRequest` as an object in props
 *   - a pagination response returns the *next* request as a JSON string in row 0
 * Either way the object is self-describing, so we hunt for the $type.
 */
const collect = (node: unknown, into: PaginationRequest[], depth = 0): void => {
  if (depth > 40 || node === null || node === undefined) return;

  if (typeof node === 'string') {
    if (!node.includes(PAGINATION_TYPE)) return;
    try {
      collect(JSON.parse(node), into, depth + 1);
    } catch {
      /* not JSON after all */
    }
    return;
  }

  if (isPaginationRequest(node)) {
    into.push(node);
    return;
  }

  if (Array.isArray(node)) {
    node.forEach((item) => collect(item, into, depth + 1));
    return;
  }

  if (typeof node === 'object') {
    Object.values(node).forEach((value) => collect(value, into, depth + 1));
  }
};

/** Every pager advertised anywhere in the stream, in encounter order. */
export const findPaginationRequests = (flight: ParsedFlight): PaginationRequest[] => {
  const found: PaginationRequest[] = [];
  for (const row of flight.rows) {
    if (row.kind === 'module') continue;
    collect(row.value, found);
  }
  return found;
};

/**
 * A screen's stream also carries the global nav shell, and that shell embeds the
 * viewer's main feed pager. Following it paginates the feed - other people's
 * posts, megabytes of them. So a pager is only followed when its id sits in the
 * namespace the requested section owns.
 */
export const findPaginationRequest = (
  flight: ParsedFlight,
  pagerPrefix: string | null,
): PaginationRequest | null => {
  if (!pagerPrefix) return null;
  return (
    findPaginationRequests(flight).find((request) => request.pagerId.startsWith(pagerPrefix)) ??
    null
  );
};

/** `start` is what actually advances; used to detect a pager that is looping. */
export const startOf = (request: PaginationRequest | null): number | null => {
  const start = request?.requestedArguments?.payload?.start;
  return typeof start === 'number' ? start : null;
};

/**
 * The browser sends `clientArguments` alongside the pagination request: the same
 * requestedArguments plus the screen it is paging within.
 */
export const buildClientArguments = (
  request: PaginationRequest,
  screenId: string,
): Record<string, unknown> => ({
  $type: 'proto.sdui.actions.requests.RequestedArguments',
  requestedStateKeys: [],
  payload: request.requestedArguments?.payload ?? {},
  requestMetadata: { $type: 'proto.sdui.common.RequestMetadata' },
  states: [],
  screenId,
  knownTemplateIds: [],
});
