import './config';

const env = (key: string): string => process.env[key] ?? '';

export const linkedinConfig = {
  profileUrlPrefix: env('LINKEDIN_PROFILE_URL'),
  sduiBaseUrl: env('LINKEDIN_SDUI_BASE_URL'),
  sduiAppVersion: env('LINKEDIN_SDUI_APP_VERSION'),
  sduiPaginationUrl: env('LINKEDIN_SDUI_PAGINATION_URL'),
  voyagerBaseUrl: env('LINKEDIN_VOYAGER_BASE_URL') || 'https://www.linkedin.com/voyager/api',
  cookie: env('LINKEDIN_COOKIE'),
  csrfToken: env('LINKEDIN_CSRF_TOKEN'),
};

/**
 * The legacy `voyager-web` client keys every profile section on a `queryId`
 * (a hash of the GraphQL query the browser shipped) or a `decorationId`. These
 * ROTATE whenever LinkedIn redeploys the web client, so a 400/"unknown queryId"
 * here means the id is stale, not that the code is wrong - recapture it from
 * DevTools (Network -> the graphql/dash request -> its `queryId=` param) and
 * override via the matching env var. This is exactly the fragility the SDUI
 * module was written to escape; Voyager is kept as a fallback / comparison path.
 */
export const voyagerQueryIds = {
  /** decorationId for identity/dash/profiles?q=memberIdentity (top card). */
  topCardDecoration:
    env('LINKEDIN_VOYAGER_TOPCARD_DECO') ||
    'com.linkedin.voyager.dash.deco.identity.profile.TopCardSupplementary-131',
  /** about / summary card. */
  profileCards:
    env('LINKEDIN_VOYAGER_QID_CARDS') ||
    'voyagerIdentityDashProfileCards.a87416a0da58ce5c65ef0d291e34f8ac',
  /** experience / education / certifications / projects - one query, sectionType switches. */
  profileComponents:
    env('LINKEDIN_VOYAGER_QID_COMPONENTS') ||
    'voyagerIdentityDashProfileComponents.5a1bb3fa1a6ecd38a0334ee28284805a',
  /** paged skills list. */
  skills:
    env('LINKEDIN_VOYAGER_QID_SKILLS') ||
    'voyagerIdentityDashProfileComponents.81f25ac6665af0e2616daf610d2af1b7',
};

export type VoyagerSectionKey =
  | 'about'
  | 'experiences'
  | 'education'
  | 'certifications'
  | 'skills'
  | 'projects';

export const voyagerSectionKeys: VoyagerSectionKey[] = [
  'about',
  'experiences',
  'education',
  'certifications',
  'skills',
  'projects',
];

const REQUIRED_KEYS = [
  'LINKEDIN_PROFILE_URL',
  'LINKEDIN_SDUI_BASE_URL',
  'LINKEDIN_SDUI_APP_VERSION',
  'LINKEDIN_SDUI_PAGINATION_URL',
];

export const assertLinkedInConfig = (): void => {
  const missing = REQUIRED_KEYS.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing LinkedIn configuration: ${missing.join(', ')}`);
  }
};

export const hasLinkedInSession = (): boolean =>
  Boolean(linkedinConfig.cookie && linkedinConfig.csrfToken);

/**
 * SDUI screens. LinkedIn's web client now renders the profile through
 * server-driven UI: POST <sduiBaseUrl>/<url> with a NavigateToScreen body.
 * `screenId` + `pageKey` select the screen; the only real input is vanityName.
 */
export type SduiSectionKey =
  | 'profile'
  | 'experience'
  | 'education'
  | 'skills'
  | 'certifications'
  | 'projects'
  | 'courses'
  | 'honors'
  | 'languages'
  | 'volunteering'
  | 'publications'
  | 'organizations'
  | 'recommendations';

export interface SduiScreen {
  screenId: string;
  pageKey: string;
  /** path suffix under /in/<handle>/ ; empty for the main profile screen */
  path: string;
  /** false when the screenId/pageKey pair has not been observed in DevTools yet */
  confirmed: boolean;
  /**
   * Only pagers whose id starts with this may be followed. A screen's flight
   * stream also carries the global nav shell, which embeds the *main feed*
   * pager - following that walks the viewer's feed instead of the profile.
   * `null` means the screen must never be paginated.
   */
  pagerPrefix: string | null;
}

/** Every detail list pages through its own pager under this namespace. */
const DETAIL_PAGER = 'com.linkedin.sdui.pagers.profile.details.';

const SDUI = 'com.linkedin.sdui.flagshipnav.profile';

export const sduiScreens: Record<SduiSectionKey, SduiScreen> = {
  profile: {
    screenId: `${SDUI}.Profile`,
    pageKey: 'profile_view_base',
    path: '',
    confirmed: true,
    pagerPrefix: null,
  },
  experience: {
    screenId: `${SDUI}.ProfileExperienceDetails`,
    pageKey: 'profile_view_base_position_details',
    path: 'details/experience/',
    confirmed: true,
    pagerPrefix: DETAIL_PAGER,
  },
  education: {
    screenId: `${SDUI}.ProfileEducationDetails`,
    pageKey: 'profile_view_base_education_details',
    path: 'details/education/',
    confirmed: true,
    pagerPrefix: DETAIL_PAGER,
  },
  skills: {
    screenId: `${SDUI}.ProfileSkillDetails`,
    pageKey: 'profile_view_base_skills_details',
    path: 'details/skills/',
    confirmed: true,
    pagerPrefix: DETAIL_PAGER,
  },
  certifications: {
    screenId: `${SDUI}.ProfileCertificationDetails`,
    pageKey: 'profile_view_base_certifications_details',
    path: 'details/certifications/',
    confirmed: true,
    pagerPrefix: DETAIL_PAGER,
  },
  projects: {
    screenId: `${SDUI}.ProfileProjectDetails`,
    pageKey: 'profile_view_base_projects_details',
    path: 'details/projects/',
    confirmed: false,
    pagerPrefix: DETAIL_PAGER,
  },
  courses: {
    screenId: `${SDUI}.ProfileCourseDetails`,
    pageKey: 'profile_view_base_courses_details',
    path: 'details/courses/',
    confirmed: false,
    pagerPrefix: DETAIL_PAGER,
  },
  honors: {
    screenId: `${SDUI}.ProfileHonorDetails`,
    pageKey: 'profile_view_base_honors_details',
    path: 'details/honors/',
    confirmed: false,
    pagerPrefix: DETAIL_PAGER,
  },
  languages: {
    screenId: `${SDUI}.ProfileLanguageDetails`,
    pageKey: 'profile_view_base_languages_details',
    path: 'details/languages/',
    confirmed: false,
    pagerPrefix: DETAIL_PAGER,
  },
  volunteering: {
    screenId: `${SDUI}.ProfileVolunteerExperienceDetails`,
    pageKey: 'profile_view_base_volunteering_experiences_details',
    path: 'details/volunteering-experiences/',
    confirmed: false,
    pagerPrefix: DETAIL_PAGER,
  },
  publications: {
    screenId: `${SDUI}.ProfilePublicationDetails`,
    pageKey: 'profile_view_base_publications_details',
    path: 'details/publications/',
    confirmed: false,
    pagerPrefix: DETAIL_PAGER,
  },
  organizations: {
    screenId: `${SDUI}.ProfileOrganizationDetails`,
    pageKey: 'profile_view_base_organizations_details',
    path: 'details/organizations/',
    confirmed: false,
    pagerPrefix: DETAIL_PAGER,
  },
  recommendations: {
    screenId: `${SDUI}.ProfileRecommendationDetails`,
    pageKey: 'profile_view_base_recommendations_details',
    path: 'details/recommendations/',
    confirmed: false,
    pagerPrefix: DETAIL_PAGER,
  },
};

export const sduiSectionKeys = Object.keys(sduiScreens) as SduiSectionKey[];
