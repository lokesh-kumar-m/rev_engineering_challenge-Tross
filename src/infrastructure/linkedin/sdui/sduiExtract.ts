/* eslint-disable @typescript-eslint/no-explicit-any */
import { ParsedFlight } from './flightParser';

export interface SduiImage {
  assetUrn?: string;
  url: string;
  width?: number;
  height?: number;
}

export interface SduiEntities {
  profileUrns: string[];
  memberIds: string[];
  companyIds: string[];
  positionIds: string[];
  vanityNames: string[];
}

/** What a line looks like it is, inferred from its shape. */
export type SduiLineRole =
  | 'dateRange'
  | 'duration'
  | 'location'
  | 'employmentType'
  | 'credential'
  | 'connections'
  | 'text';

export interface SduiLine {
  value: string;
  role: SduiLineRole;
}

export interface SduiGroup {
  /** the componentkey / tag that bounded this entity in the UI tree */
  container: string;
  lines: SduiLine[];
}

export interface SduiExtract {
  /** every content string in document order, deduped */
  text: string[];
  /** the same content, but grouped by the entity card it was rendered inside */
  groups: SduiGroup[];
  /** aria-labels; often spell out the entity a control belongs to */
  labels: string[];
  images: SduiImage[];
  entities: SduiEntities;
  stats: {
    rows: number;
    textRows: number;
    moduleRows: number;
    unparsedRows: number;
    groups: number;
    chromeFiltered: number;
  };
}

/* ------------------------------------------------------------------ chrome */

/** Global nav, footer, action buttons and toast copy - present on every screen. */
const CHROME_EXACT = new Set([
  'About',
  'Accessibility',
  'Talent Solutions',
  'Community Guidelines',
  'Careers',
  'Marketing Solutions ',
  'Marketing Solutions',
  'Privacy & Terms',
  'Ad Choices',
  'Advertising',
  'Sales Solutions',
  'Mobile',
  'Small Business',
  'Safety Center',
  'Questions?',
  'Visit our Help Center.',
  'Manage your account and privacy',
  'Go to your Settings.',
  'Recommendation transparency',
  'Learn more about Recommended Content.',
  'Privacy Policy',
  'User Agreement',
  'Pages Terms',
  'Cookie Policy',
  'Copyright Policy',
  'Send profile in a message',
  'Save to PDF',
  'Request a recommendation',
  'Recommend',
  'Follow',
  'Following',
  'Unfollow',
  'Cancel',
  'Connect',
  'Pending',
  'Message',
  'More',
  'Remove connection',
  'Connection removed',
  'Remove Connection',
  'Report / Block',
  'About this member',
  'Withdraw invitation',
  'Show more',
  'Show less',
  'Show details',
  'View settings',
  'View',
  'Unlock the full list',
  'See who viewed your profile',
  'Discover who else they viewed',
  'Enhance your profile to get up to 11x more views',
  'Cancel anytime. No hidden fees.',
  'Reactivate Premium: 50% Off',
  'Explore Premium profiles',
  'Who your viewers also viewed',
  'More profiles for you',
  'Private to you',
  'Add role',
  'Add career break',
  // global nav / business rail
  'My Apps',
  'Sell',
  'Groups',
  'Crosscheck',
  'Talent',
  'Hire with AI',
  'Talent Insights',
  'Sales',
  'Services Marketplace',
  'Explore more for business',
  'Hire on LinkedIn',
  'Find, attract and recruit talent',
  'Sell with LinkedIn',
  'Unlock sales opportunities',
  'Post a job for free',
  'Find quality candidates',
  'Advertise on LinkedIn',
  'Acquire customers and grow your business',
  'Get started with Premium',
  'Expand and leverage your network',
  'Learn with LinkedIn',
  'Courses to develop your employees',
  'Admin Center',
  'Manage Billing and Account Details',
  'Account',
  'Manage',
  'Settings & Privacy',
  'Help',
  'Language',
  'Posts & Activity',
  'Job Posting Account',
  'Sign out',
  'For Business',
]);

const CHROME_PREFIX = [
  'LinkedIn Corporation ©',
  'Sorry, unable to',
  'Are you sure you want to remove',
  'Stop seeing activity from',
  'Invitation not sent to',
  'Preparing PDF',
  'Something went wrong',
  'Control if other members',
  'won’t be notified',
  'on your feed.',
  'and millions of other members use Premium',
  'Try Premium for ',
  'Try 1 month of Premium for ',
];

const isChrome = (value: string): boolean =>
  CHROME_EXACT.has(value) || CHROME_PREFIX.some((prefix) => value.startsWith(prefix));

/**
 * Serialised protobuf payloads (pagination requests, action descriptors) ride
 * along in the stream as plain strings. They are machinery, never content.
 */
const isMachineString = (value: string): boolean =>
  value.includes('proto.sdui.') ||
  value.includes('com.linkedin.sdui.') ||
  (value.startsWith('{') && value.includes('"$type"'));

/* -------------------------------------------------------------- classifier */

const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)';
const DATE_RANGE = new RegExp(`^${MONTH} \\d{4} - (?:Present|${MONTH} \\d{4})`);
const YEAR_RANGE = /^\d{4} - (?:Present|\d{4})$/;
const DURATION = /^(?:·\s*)?\d+\s(?:yr|yrs|mo|mos)\b/;
const WORKPLACE = /·\s*(?:On-site|Hybrid|Remote)\s*$/;
const PLACE = /^[\p{L}][\p{L}\s.'-]*(?:,\s*[\p{L}][\p{L}\s.'-]*){1,2}$/u;
const CONNECTIONS = /^\d[\d,]*\+?$|^connections?$/;
const CREDENTIAL = /^(?:Issued|Expires|Credential ID|Grade:|Skills:|Activities and societies:)/;
const EMPLOYMENT_TYPES = new Set([
  'Full-time',
  'Part-time',
  'Internship',
  'Freelance',
  'Contract',
  'Self-employed',
  'Apprenticeship',
  'Seasonal',
]);

export const classifyLine = (value: string): SduiLineRole => {
  if (EMPLOYMENT_TYPES.has(value)) return 'employmentType';
  if (DATE_RANGE.test(value) || YEAR_RANGE.test(value)) return 'dateRange';
  if (DURATION.test(value)) return 'duration';
  if (CREDENTIAL.test(value)) return 'credential';
  if (CONNECTIONS.test(value)) return 'connections';
  if (WORKPLACE.test(value)) return 'location';
  // A short comma-separated phrase with no sentence punctuation reads as a place.
  if (value.length < 60 && PLACE.test(value) && !/[.!?|]/.test(value)) return 'location';
  return 'text';
};

/* ----------------------------------------------------------------- tokens */

type Token =
  | { t: 'open'; id: string }
  | { t: 'close' }
  | { t: 'text'; v: string }
  | { t: 'label'; v: string }
  | { t: 'image'; image: SduiImage }
  | { t: 'region'; enter: boolean }
  | { t: 'ref'; id: string };

/**
 * The screen wraps its real content in <section aria-label="Primary content">.
 * The sticky header (viewer's own name and headline) lives in `renderedToolbar`
 * and the "More profiles for you" rail in <aside aria-label="Aside"> - both sit
 * outside it, which is why they used to repeat in every single section.
 */
const CONTENT_REGION = 'Primary content';

/** A `$Lxx` / `$xx` pointer with no property path - those are safe to splice. */
const WHOLE_ROW_REF = /^\$[LQ@]?([0-9a-f]+)$/;

/** componentkeys that bound one logical entity in the rendered tree. */
const CONTAINER_KEY =
  /entity-collection-item|profile\.card\.ref|profile\.\w+\(|_position_|_education_|_certification_|_skill|DetailsSection|Topcard/i;

/** `...skill(urn, 8)-divider` wraps an <hr>; never an entity. */
const CONTAINER_IGNORE = /-divider$/;

const containerIdOf = (type: unknown, props: any): string | null => {
  const key = props?.componentkey ?? props?.componentKey;
  if (typeof key === 'string' && CONTAINER_KEY.test(key) && !CONTAINER_IGNORE.test(key)) {
    return key;
  }
  if (type === 'li') return 'li';
  return null;
};

const largestRendition = (payload: any): SduiImage | null => {
  const renditions = payload?.imageRenditions;
  if (!Array.isArray(renditions) || renditions.length === 0) return null;
  const best = renditions.reduce((a: any, b: any) => ((b?.width ?? 0) > (a?.width ?? 0) ? b : a));
  if (!best?.suffixUrl) return null;
  return {
    assetUrn: payload.assetUrn,
    url: `${payload.rootUrl ?? ''}${best.suffixUrl}`,
    width: best.width,
    height: best.height,
  };
};

/**
 * SDUI returns a rendered UI tree, not a data model: the profile's words sit in
 * `children` arrays next to CSS class names and tracking ids. So we harvest by
 * position, emitting a token stream that preserves the entity boundaries the
 * markup encodes - that is what lets us label a line later.
 */
const tokenise = (node: unknown, parentKey: string, out: Token[], depth = 0): void => {
  if (depth > 60) return;

  if (typeof node === 'string') {
    const ref = WHOLE_ROW_REF.exec(node);
    if (ref) {
      out.push({ t: 'ref', id: ref[1] });
      return;
    }
    if (parentKey === 'children' && node.trim() && !node.startsWith('$')) {
      out.push({ t: 'text', v: node });
    }
    return;
  }

  if (Array.isArray(node)) {
    // An RSC element is the tuple ["$", type, key, props].
    if (node[0] === '$') {
      const props = node[3] as Record<string, unknown> | undefined;
      const region = props?.['aria-label'] === CONTENT_REGION;
      const container = containerIdOf(node[1], props);
      if (region) out.push({ t: 'region', enter: true });
      if (container) out.push({ t: 'open', id: container });
      tokenise(props, '', out, depth + 1);
      if (container) out.push({ t: 'close' });
      if (region) out.push({ t: 'region', enter: false });
      return;
    }
    node.forEach((item) => tokenise(item, parentKey, out, depth + 1));
    return;
  }

  if (!node || typeof node !== 'object') return;

  const record = node as Record<string, unknown>;

  if (record.rootUrl && record.imageRenditions) {
    const image = largestRendition(record);
    if (image) out.push({ t: 'image', image });
  }

  for (const [key, value] of Object.entries(record)) {
    if (key === 'aria-label' && typeof value === 'string' && value.trim()) {
      out.push({ t: 'label', v: value });
      continue;
    }
    if (key === 'className' || key === 'componentkey' || key === 'componentKey') continue;
    tokenise(value, key, out, depth + 1);
  }
};

/* ---------------------------------------------------------------- assembly */

const PROFILE_URN = /\b(ACoAA[A-Za-z0-9_-]{15,})\b/g;
const MEMBER_URN = /urn:li:member:(\d+)/g;
const COMPANY_URL = /\/company\/(\d+)/g;
const VANITY_URL = /(?:\/in\/|"vanityName":")([A-Za-z0-9-]+)/g;
const POSITION_ID = /"positionId":"(\d+)"/g;

const collectMatches = (haystack: string, pattern: RegExp, into: Set<string>): void => {
  pattern.lastIndex = 0;
  let match = pattern.exec(haystack);
  while (match) {
    into.add(match[1]);
    match = pattern.exec(haystack);
  }
};

export const extractFromFlight = (flight: ParsedFlight): SduiExtract => {
  const images = new Map<string, SduiImage>();

  // Pass 1: tokenise every row independently. Text rows are a single token.
  const tokensByRow = new Map<string, Token[]>();
  for (const row of flight.rows) {
    if (row.kind === 'text') {
      tokensByRow.set(row.id, [{ t: 'text', v: String(row.value) }]);
    } else if (row.kind === 'json') {
      const tokens: Token[] = [];
      tokenise(row.value, '', tokens);
      tokensByRow.set(row.id, tokens);
    }
  }

  // Pagination responses carry no "Primary content" wrapper - they are already
  // just the rows. Only gate on the region when the screen actually declares one.
  let hasRegion = false;
  for (const tokens of tokensByRow.values()) {
    if (tokens.some((token) => token.t === 'region')) {
      hasRegion = true;
      break;
    }
  }
  let regionDepth = 0;
  const inContent = (): boolean => !hasRegion || regionDepth > 0;

  // Pass 2: replay from the root row, splicing whole-row references in place so
  // text that LinkedIn emitted in a separate row lands inside the right entity.
  const groups: SduiGroup[] = [];
  const text: string[] = [];
  const labels: string[] = [];
  const seenText = new Set<string>();
  const seenLabel = new Set<string>();
  const stack: SduiGroup[] = [];
  let chromeFiltered = 0;

  const emitText = (value: string): void => {
    if (!inContent()) return;
    const trimmed = value.trim();
    if (!trimmed || seenText.has(trimmed)) return;
    seenText.add(trimmed);
    if (isMachineString(trimmed)) return;
    if (isChrome(trimmed)) {
      chromeFiltered += 1;
      return;
    }
    text.push(trimmed);
    const group = stack[stack.length - 1];
    if (group) group.lines.push({ value: trimmed, role: classifyLine(trimmed) });
  };

  const emitLabel = (value: string): void => {
    if (!inContent()) return;
    const trimmed = value.trim();
    if (!trimmed || trimmed === '$undefined' || seenLabel.has(trimmed)) return;
    seenLabel.add(trimmed);
    labels.push(trimmed);
  };

  const visited = new Set<string>();

  const replay = (rowId: string): void => {
    if (visited.has(rowId)) return;
    visited.add(rowId);

    for (const token of tokensByRow.get(rowId) ?? []) {
      if (token.t === 'text') emitText(token.v);
      else if (token.t === 'label') emitLabel(token.v);
      else if (token.t === 'ref') replay(token.id);
      else if (token.t === 'region') regionDepth += token.enter ? 1 : -1;
      else if (token.t === 'image') {
        if (inContent() && !images.has(token.image.url)) images.set(token.image.url, token.image);
      } else if (token.t === 'open') {
        const group: SduiGroup = { container: token.id, lines: [] };
        groups.push(group);
        stack.push(group);
      } else if (stack.length > 0) stack.pop();
    }
  };

  if (tokensByRow.has('0')) replay('0');
  // Anything the root never reached still holds content; do not lose it.
  for (const row of flight.rows) replay(row.id);

  const profileUrns = new Set<string>();
  const memberIds = new Set<string>();
  const companyIds = new Set<string>();
  const vanityNames = new Set<string>();
  const positionIds = new Set<string>();

  for (const row of flight.rows) {
    if (row.kind === 'module') continue;
    const serialised = typeof row.value === 'string' ? row.value : JSON.stringify(row.value);
    collectMatches(serialised, PROFILE_URN, profileUrns);
    collectMatches(serialised, MEMBER_URN, memberIds);
    collectMatches(serialised, COMPANY_URL, companyIds);
    collectMatches(serialised, VANITY_URL, vanityNames);
    collectMatches(serialised, POSITION_ID, positionIds);
  }

  const populated = groups.filter((group) => group.lines.length > 0);

  return {
    text,
    groups: populated,
    labels,
    images: [...images.values()],
    entities: {
      profileUrns: [...profileUrns],
      memberIds: [...memberIds],
      companyIds: [...companyIds],
      positionIds: [...positionIds],
      vanityNames: [...vanityNames],
    },
    stats: {
      rows: flight.rows.length,
      textRows: flight.rows.filter((row) => row.kind === 'text').length,
      moduleRows: flight.rows.filter((row) => row.kind === 'module').length,
      unparsedRows: flight.unparsed.length,
      groups: populated.length,
      chromeFiltered,
    },
  };
};

/** Fold a paginated section's pages into one result, preserving page order. */
export const mergeExtracts = (pages: SduiExtract[]): SduiExtract => {
  if (pages.length === 1) return pages[0];

  const text: string[] = [];
  const labels: string[] = [];
  const seenText = new Set<string>();
  const seenLabel = new Set<string>();
  const images = new Map<string, SduiImage>();
  const groups: SduiGroup[] = [];
  const seenGroup = new Set<string>();
  const entities: SduiEntities = {
    profileUrns: [],
    memberIds: [],
    companyIds: [],
    positionIds: [],
    vanityNames: [],
  };
  const entitySets = {
    profileUrns: new Set<string>(),
    memberIds: new Set<string>(),
    companyIds: new Set<string>(),
    positionIds: new Set<string>(),
    vanityNames: new Set<string>(),
  };
  const stats = {
    rows: 0,
    textRows: 0,
    moduleRows: 0,
    unparsedRows: 0,
    groups: 0,
    chromeFiltered: 0,
  };

  for (const page of pages) {
    for (const value of page.text) {
      if (seenText.has(value)) continue;
      seenText.add(value);
      text.push(value);
    }
    for (const value of page.labels) {
      if (seenLabel.has(value)) continue;
      seenLabel.add(value);
      labels.push(value);
    }
    for (const image of page.images) {
      if (!images.has(image.url)) images.set(image.url, image);
    }
    for (const group of page.groups) {
      const fingerprint = `${group.container}::${group.lines.map((l) => l.value).join('|')}`;
      if (seenGroup.has(fingerprint)) continue;
      seenGroup.add(fingerprint);
      groups.push(group);
    }
    for (const key of Object.keys(entitySets) as (keyof SduiEntities)[]) {
      page.entities[key].forEach((value) => entitySets[key].add(value));
    }
    for (const key of Object.keys(stats) as (keyof typeof stats)[]) {
      stats[key] += page.stats[key] ?? 0;
    }
  }

  for (const key of Object.keys(entitySets) as (keyof SduiEntities)[]) {
    entities[key] = [...entitySets[key]];
  }
  stats.groups = groups.length;

  return { text, groups, labels, images: [...images.values()], entities, stats };
};
