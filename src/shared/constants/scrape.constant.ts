/** The screens observed in DevTools; the rest are inferred and may not exist. */
export const DEFAULT_SECTIONS = ['profile', 'experience', 'education', 'skills', 'certifications'];

/**
 * Sections whose entities are a single value each. A skill is just a name, so a
 * container-per-skill tree buys nothing over a flat list.
 */
export const FLATTENED_SECTIONS = new Set(['skills']);

/** Within a flattened section, only these containers are real entities. */
export const ENTITY_CONTAINER = /profile\.\w+\(/;

/** Space out the fan-out so one API call is not a burst against LinkedIn. */
export const REQUEST_SPACING_MS = 800;