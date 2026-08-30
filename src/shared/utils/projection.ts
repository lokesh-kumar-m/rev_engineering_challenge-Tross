import { VoyagerSectionKey } from '../../../config/linkedin.config';
import { ValidationError } from '../errors/AppError';

/**
 * `?projection=` selects which profile sections a /profile endpoint returns.
 * Absent → every section. The values are a stable public vocabulary; each
 * module maps them onto its own internal section keys (which differ in spelling,
 * e.g. `certificates` → `certifications`).
 */
export const PROJECTION_VALUES = [
  'profile',
  'experience',
  'skills',
  'certificates',
  'education',
  'projects',
] as const;

export type Projection = (typeof PROJECTION_VALUES)[number];

const isProjection = (value: string): value is Projection =>
  (PROJECTION_VALUES as readonly string[]).includes(value);

/**
 * Parse the raw `projection` query values (repeated and/or comma-separated) into
 * a deduped list. Returns `null` when none were supplied, which callers read as
 * "all sections". Throws ValidationError on any unknown value.
 */
export const parseProjection = (raw: string[] | undefined): Projection[] | null => {
  if (!raw || raw.length === 0) return null;

  const parts = raw
    .flatMap((value) => value.split(','))
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  if (parts.length === 0) return null;

  const invalid = parts.filter((value) => !isProjection(value));
  if (invalid.length > 0) {
    throw new ValidationError(
      `Invalid projection value(s): ${invalid.join(', ')}. Allowed: ${PROJECTION_VALUES.join(', ')}`,
    );
  }

  return [...new Set(parts as Projection[])];
};

/** projection value → SDUI screen key (config/linkedin.config.ts sduiScreens). */
const SDUI_SECTION: Record<Projection, string> = {
  profile: 'profile',
  experience: 'experience',
  skills: 'skills',
  certificates: 'certifications',
  education: 'education',
  projects: 'projects',
};

/** projection value → Voyager section key. `profile` carries the about card. */
const VOYAGER_SECTION: Record<Projection, VoyagerSectionKey> = {
  profile: 'about',
  experience: 'experiences',
  skills: 'skills',
  certificates: 'certifications',
  education: 'education',
  projects: 'projects',
};

export const toSduiSections = (projections: Projection[]): string[] =>
  projections.map((value) => SDUI_SECTION[value]);

export const toVoyagerSections = (projections: Projection[]): VoyagerSectionKey[] =>
  projections.map((value) => VOYAGER_SECTION[value]);
