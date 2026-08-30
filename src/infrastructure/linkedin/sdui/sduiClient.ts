import {
  hasLinkedInSession,
  linkedinConfig,
  SduiSectionKey,
  sduiScreens,
} from '../../../../config/linkedin.config';
import { AppError, NotFoundError } from '../../../shared/errors/AppError';
import { buildClientArguments, PaginationRequest } from './pagination';

export interface SduiRequestOptions {
  handle: string;
  section: SduiSectionKey;
  /** sent for non-self profiles; the web client includes it once it knows the urn */
  vieweeProfileId?: string;
}

export interface SduiResponse {
  url: string;
  status: number;
  contentType: string;
  bytes: number;
  body: string;
  requestBody: unknown;
}

const screenHash = (screenId: string, suffix: string): string => `${screenId}#${suffix}`;

export const buildSduiUrl = ({ handle, section }: SduiRequestOptions): string => {
  const { path } = sduiScreens[section];
  return `${linkedinConfig.sduiBaseUrl}/in/${handle}/${path}`;
};

export const buildSduiBody = ({
  handle,
  section,
  vieweeProfileId,
}: SduiRequestOptions): Record<string, unknown> => {
  const { screenId, pageKey, path } = sduiScreens[section];

  return {
    $type: 'proto.sdui.actions.core.NavigateToScreen',
    screenId,
    pageKey,
    presentationStyle: 'PresentationStyle_FULL_PAGE',
    presentation: {
      $case: 'fullPage',
      fullPage: { $type: 'proto.sdui.actions.core.presentation.FullPagePresentation' },
    },
    title: '',
    url: `/in/${handle}/${path}`,
    inheritActor: false,
    colorScheme: 'ColorScheme_UNKNOWN',
    disableScreenGutters: false,
    shouldHideMobileTopNavBar: false,
    shouldHideLoadingSpinner: false,
    replaceCurrentScreen: false,
    shouldHideMobileTopNavBarDivider: false,
    clearBackStack: false,
    newHierarchy: {
      $type: 'proto.sdui.navigation.ScreenHierarchy',
      screenHash: 'com.linkedin.sdui.flagshipnav.home.Home#0',
      screenId: 'com.linkedin.sdui.flagshipnav.home.Home',
      pageKey: '',
      isAnchorPage: true,
      url: '',
      childHierarchy: {
        $type: 'proto.sdui.navigation.ScreenHierarchy',
        screenHash: screenHash(screenId, '19c9fb46'),
        screenId,
        pageKey: '',
        isAnchorPage: true,
        url: '',
      },
    },
    screenTitle: '',
    requestedArguments: {
      // Mirrors the web client: viewing your own profile sends the vanity name
      // alone; the resolved flag and urn only appear once it knows the viewee.
      payload: {
        vanityName: handle,
        ...(vieweeProfileId ? { isVanityNameResolved: true, vieweeProfileId } : {}),
      },
      states: [],
      requestMetadata: { $type: 'proto.sdui.common.RequestMetadata' },
      screenId: '',
      knownTemplateIds: [],
    },
  };
};

/**
 * The minimum header set the SDUI endpoint accepts. Everything the browser also
 * sends (x-li-page-instance, x-li-traceparent, sec-ch-*, x-li-track ...) is
 * telemetry; `x-li-rsc-stream` is what selects the flight stream over HTML.
 */
export const buildSduiHeaders = (options: SduiRequestOptions): Record<string, string> => ({
  accept: '*/*',
  'content-type': 'application/json',
  'csrf-token': linkedinConfig.csrfToken,
  cookie: linkedinConfig.cookie,
  'x-li-rsc-stream': 'true',
  'x-li-application-version': linkedinConfig.sduiAppVersion,
  referer: `https://www.linkedin.com/in/${options.handle}/${sduiScreens[options.section].path}`,
});

export const sduiFetch = async (
  options: SduiRequestOptions,
  allowEmpty = false,
): Promise<SduiResponse> => {
  if (!hasLinkedInSession()) {
    throw new AppError(
      'LinkedIn session not configured: set LINKEDIN_COOKIE and LINKEDIN_CSRF_TOKEN',
    );
  }

  const url = buildSduiUrl(options);
  const requestBody = buildSduiBody(options);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: buildSduiHeaders(options),
      body: JSON.stringify(requestBody),
      redirect: 'manual',
    });
  } catch (error) {
    const cause = (error as Error & { cause?: Error }).cause;
    throw new AppError(`SDUI request failed: ${cause?.message ?? (error as Error).message}`);
  }

  if (response.status >= 300 && response.status < 400) {
    throw new AppError(
      'LinkedIn session expired: request was redirected to login. ' +
        'Refresh LINKEDIN_COOKIE and LINKEDIN_CSRF_TOKEN.',
    );
  }
  if (response.status === 404) throw new NotFoundError('LinkedIn profile or screen not found');
  if (response.status === 401 || response.status === 403) {
    throw new AppError(
      'LinkedIn session rejected: refresh LINKEDIN_COOKIE and LINKEDIN_CSRF_TOKEN',
    );
  }

  const body = await response.text();
  const contentType = response.headers.get('content-type')?.split(';')[0] ?? 'unknown';

  // Unlike Voyager, SDUI does not redirect or 403 an unauthenticated request:
  // it answers 200 with an empty text/plain body. Treat that as a dead session.
  if (!allowEmpty && body.length === 0) {
    throw new AppError(
      `LinkedIn returned an empty ${response.status} (${contentType}). The SDUI endpoint ` +
        'answers this way when the session is missing or expired - refresh LINKEDIN_COOKIE ' +
        'and LINKEDIN_CSRF_TOKEN (csrf-token must equal the JSESSIONID cookie value).',
    );
  }

  return {
    url,
    status: response.status,
    contentType,
    bytes: Buffer.byteLength(body, 'utf8'),
    body,
    requestBody,
  };
};

/**
 * Replay a pager. Detail screens deliver their first rows inside the screen
 * response and the rest through a separate endpoint, keyed by `pagerId`; the
 * previous response hands us the exact request to send, so nothing is guessed.
 */
export const sduiPaginate = async (
  options: SduiRequestOptions,
  request: PaginationRequest,
): Promise<SduiResponse> => {
  const screenId = sduiScreens[options.section].screenId;
  const url = `${linkedinConfig.sduiPaginationUrl}?sduiid=${encodeURIComponent(request.pagerId)}`;
  const requestBody = {
    pagerId: request.pagerId,
    clientArguments: buildClientArguments(request, screenId),
    paginationRequest: request,
  };

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: buildSduiHeaders(options),
      body: JSON.stringify(requestBody),
      redirect: 'manual',
    });
  } catch (error) {
    const cause = (error as Error & { cause?: Error }).cause;
    throw new AppError(`SDUI pagination failed: ${cause?.message ?? (error as Error).message}`);
  }

  const body = await response.text();

  return {
    url,
    status: response.status,
    contentType: response.headers.get('content-type')?.split(';')[0] ?? 'unknown',
    bytes: Buffer.byteLength(body, 'utf8'),
    body,
    requestBody,
  };
};
