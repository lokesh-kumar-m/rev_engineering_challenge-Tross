import { hasLinkedInSession, linkedinConfig } from '../../../../config/linkedin.config';
import { AppError, NotFoundError } from '../../../shared/errors/AppError';

export interface VoyagerRequestOptions {
  /** absolute Voyager URL (already query-encoded) */
  url: string;
  /** the profile handle, used only to build the Referer header */
  handle: string;
  /** path suffix under /in/<handle>/ for the Referer; '' for the base profile */
  refererPath?: string;
  /** extra headers a few endpoints need (x-li-track, x-li-page-instance, ...) */
  extraHeaders?: Record<string, string>;
}

/**
 * Voyager answers with `application/vnd.linkedin.normalized+json+2.1`, a graph
 * of `included[]` records the callers dereference by urn. The header set below
 * is the minimum it accepts; the sec-ch-* and x-li-track values the browser
 * also sends are telemetry and are only added where a section historically
 * needed them (passed in via extraHeaders).
 */
export const buildVoyagerHeaders = (options: VoyagerRequestOptions): Record<string, string> => ({
  accept: 'application/vnd.linkedin.normalized+json+2.1',
  'accept-language': 'en-US,en;q=0.9',
  'csrf-token': linkedinConfig.csrfToken,
  cookie: linkedinConfig.cookie,
  'x-restli-protocol-version': '2.0.0',
  referer: `https://www.linkedin.com/in/${options.handle}/${options.refererPath ?? ''}`,
  ...options.extraHeaders,
});

/**
 * GET a Voyager resource and return the parsed normalized JSON. Errors are
 * mapped to the app's error types so the shared errorHandler renders them:
 * a redirect or 401/403 means the session (LINKEDIN_COOKIE / LINKEDIN_CSRF_TOKEN)
 * is dead, a 400 almost always means a stale `queryId`/`decorationId`.
 */
export const voyagerFetch = async <T = VoyagerNormalizedJson>(
  options: VoyagerRequestOptions,
): Promise<T> => {
  if (!hasLinkedInSession()) {
    throw new AppError(
      'LinkedIn session not configured: set LINKEDIN_COOKIE and LINKEDIN_CSRF_TOKEN',
    );
  }

  let response: Response;
  try {
    response = await fetch(options.url, {
      method: 'GET',
      headers: buildVoyagerHeaders(options),
      redirect: 'manual',
    });
  } catch (error) {
    const cause = (error as Error & { cause?: Error }).cause;
    throw new AppError(`Voyager request failed: ${cause?.message ?? (error as Error).message}`);
  }

  if (response.status >= 300 && response.status < 400) {
    throw new AppError(
      'LinkedIn session expired: Voyager redirected to login. ' +
        'Refresh LINKEDIN_COOKIE and LINKEDIN_CSRF_TOKEN.',
    );
  }
  if (response.status === 404) throw new NotFoundError('LinkedIn profile not found');
  if (response.status === 401 || response.status === 403) {
    throw new AppError('LinkedIn session rejected: refresh LINKEDIN_COOKIE and LINKEDIN_CSRF_TOKEN');
  }
  if (response.status === 400) {
    throw new AppError(
      'Voyager rejected the request (400). The queryId/decorationId is most likely stale - ' +
        'recapture it from DevTools and set the matching LINKEDIN_VOYAGER_QID_* env var.',
    );
  }
  if (response.status !== 200) {
    throw new AppError(`Voyager returned HTTP ${response.status}`);
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new AppError('Voyager returned a non-JSON body (session or endpoint problem)');
  }
};

/** Shape of the normalized+json envelope we actually read into. */
export interface VoyagerNormalizedJson {
  data?: Record<string, unknown>;
  included?: VoyagerIncluded[];
}

export type VoyagerIncluded = Record<string, unknown>;

export const encodeProfileUrn = (authorProfileId: string): string =>
  encodeURIComponent(`urn:li:fsd_profile:${authorProfileId}`);
