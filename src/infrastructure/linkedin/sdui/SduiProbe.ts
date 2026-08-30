import { SduiSectionKey, sduiScreens } from '../../../../config/linkedin.config';
import {
  ISduiProbe,
  SduiAnalysis,
  SduiHttpResult,
  SduiProbeRequest,
  SduiRowSummary,
} from '../../../domain/interfaces/ISduiProbe';
import { ValidationError } from '../../../shared/errors/AppError';
import { parseFlight, ParsedFlight } from './flightParser';
import { findPaginationRequest, PaginationRequest, startOf } from './pagination';
import { sduiFetch, sduiPaginate, SduiRequestOptions } from './sduiClient';
import { extractFromFlight, mergeExtracts, SduiExtract } from './sduiExtract';

/** A runaway pager must not turn one API call into hundreds of requests. */
const DEFAULT_MAX_PAGES = 10;
const PAGE_SPACING_MS = 400;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const toOptions = (request: SduiProbeRequest): SduiRequestOptions => {
  const section = request.section as SduiSectionKey;
  if (!sduiScreens[section]) {
    throw new ValidationError(`Unknown SDUI section '${request.section}'`);
  }
  return { handle: request.handle, section, vieweeProfileId: request.vieweeProfileId };
};

const preview = (value: unknown): string => {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > 160 ? `${text.slice(0, 160)}…` : text;
};

export class SduiProbe implements ISduiProbe {
  async analyse(request: SduiProbeRequest, includeRows = false): Promise<SduiAnalysis> {
    const options = toOptions(request);
    const screen = sduiScreens[options.section];
    const maxPages = request.maxPages ?? DEFAULT_MAX_PAGES;

    const response = await sduiFetch(options);
    const flight = parseFlight(response.body);

    const extracts: SduiExtract[] = [extractFromFlight(flight)];
    const flights: ParsedFlight[] = [flight];
    let bytes = response.bytes;
    let pages = 1;

    // A detail screen ships its first rows inline and the rest behind a pager.
    // Each response hands back the request for the page after it, so follow the
    // chain rather than computing offsets ourselves.
    let next: PaginationRequest | null = findPaginationRequest(flight, screen.pagerPrefix);
    let lastStart = -1;

    while (next && pages < maxPages) {
      const start = startOf(next);
      if (start !== null && start <= lastStart) break;
      if (start !== null) lastStart = start;

      await sleep(PAGE_SPACING_MS);
      const page = await sduiPaginate(options, next);
      if (page.body.length === 0) break;

      const pageFlight = parseFlight(page.body);
      extracts.push(extractFromFlight(pageFlight));
      flights.push(pageFlight);
      bytes += page.bytes;
      pages += 1;

      next = findPaginationRequest(pageFlight, screen.pagerPrefix);
    }

    const extract = mergeExtracts(extracts);

    const rows: SduiRowSummary[] | undefined = includeRows
      ? flights.flatMap((parsed, index) =>
          parsed.rows.map((row) => ({
            id: pages > 1 ? `p${index}:${row.id}` : row.id,
            kind: row.kind,
            preview: preview(row.value),
          })),
        )
      : undefined;

    return {
      request: {
        url: response.url,
        screenId: screen.screenId,
        pageKey: screen.pageKey,
        section: options.section,
        handle: options.handle,
        confirmed: screen.confirmed,
        body: response.requestBody,
      },
      response: {
        url: response.url,
        status: response.status,
        contentType: response.contentType,
        bytes,
      },
      pages,
      stats: extract.stats,
      text: extract.text,
      groups: extract.groups,
      labels: extract.labels,
      images: extract.images,
      entities: extract.entities as unknown as Record<string, string[]>,
      rows,
    };
  }

  async raw(request: SduiProbeRequest): Promise<{ meta: SduiHttpResult; body: string }> {
    const response = await sduiFetch(toOptions(request), true);
    return {
      meta: {
        url: response.url,
        status: response.status,
        contentType: response.contentType,
        bytes: response.bytes,
      },
      body: response.body,
    };
  }
}
