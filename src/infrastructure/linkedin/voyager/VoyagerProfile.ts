import { linkedinConfig, VoyagerSectionKey, voyagerQueryIds } from '../../../../config/linkedin.config';
import {
  IVoyagerProfile,
  VoyagerProfile as VoyagerProfileResult,
  VoyagerSkill,
  VoyagerSkills,
  VoyagerTopCard,
} from '../../../domain/interfaces/IVoyagerProfile';
import { AppError } from '../../../shared/errors/AppError';
import { logger } from '../../../shared/utils/logger';
import {
  extractAbout,
  extractCertifications,
  extractEducation,
  extractExperiences,
  extractProjects,
  extractSkills,
  extractSkillsTotal,
  extractTopCard,
} from './voyagerExtract';
import { voyagerFetch } from './voyagerClient';

const SKILL_PAGE_SIZE = 20;
const SKILL_PAGE_CAP = 20; // safety: never chase more than this many pages
/** Space out the fan-out; a burst of back-to-back calls gets throttled to login. */
const REQUEST_SPACING_MS = 800;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const base = () => linkedinConfig.voyagerBaseUrl;
const profileUrn = (id: string) => `urn%3Ali%3Afsd_profile%3A${id}`;

export class VoyagerProfile implements IVoyagerProfile {
  private async getTopCard(handle: string): Promise<VoyagerTopCard> {
    const url =
      `${base()}/identity/dash/profiles?q=memberIdentity&memberIdentity=${encodeURIComponent(handle)}` +
      `&decorationId=${voyagerQueryIds.topCardDecoration}`;
    return extractTopCard(await voyagerFetch({ url, handle }), handle);
  }

  /** experience / education / certifications / projects share one query. */
  private async getComponentSection(
    handle: string,
    authorProfileId: string,
    sectionType: string,
    refererPath: string,
  ) {
    const url =
      `${base()}/graphql?includeWebMetadata=true&variables=(profileUrn:${profileUrn(authorProfileId)},` +
      `sectionType:${sectionType},locale:en_US)&&queryId=${voyagerQueryIds.profileComponents}`;
    return voyagerFetch({ url, handle, refererPath, extraHeaders: { 'x-li-lang': 'en_US' } });
  }

  private async getAbout(handle: string, authorProfileId: string): Promise<string | null> {
    const url =
      `${base()}/graphql?includeWebMetadata=true&variables=(profileUrn:${profileUrn(authorProfileId)})` +
      `&&queryId=${voyagerQueryIds.profileCards}`;
    return extractAbout(await voyagerFetch({ url, handle }));
  }

  private async getSkills(handle: string, authorProfileId: string): Promise<VoyagerSkills> {
    const pageUrl = (start: number, count: number) =>
      `${base()}/graphql?includeWebMetadata=true&variables=(start:${start},count:${count},` +
      `paginationToken:null,pagedListComponent:urn%3Ali%3Afsd_profilePagedListComponent%3A%28` +
      `${authorProfileId}%2CSKILLS_VIEW_DETAILS%2Curn%3Ali%3Afsd_profileTabSection%3AALL_SKILLS` +
      `%2CNONE%2Cen_US%29)&&queryId=${voyagerQueryIds.skills}`;

    const first = await voyagerFetch({
      url: pageUrl(0, SKILL_PAGE_SIZE),
      handle,
      refererPath: 'details/skills/',
    });
    const totalCount = extractSkillsTotal(first);
    const skills: VoyagerSkill[] = extractSkills(first);

    // Page through the rest, capped so a bad `total` can't loop forever.
    for (let page = 1; skills.length < totalCount && page < SKILL_PAGE_CAP; page += 1) {
      const next = await voyagerFetch({
        url: pageUrl(page * SKILL_PAGE_SIZE, SKILL_PAGE_SIZE),
        handle,
        refererPath: 'details/skills/',
      });
      const batch = extractSkills(next);
      if (batch.length === 0) break;
      skills.push(...batch);
    }

    return { totalCount, skills };
  }

  async getProfile(
    handle: string,
    sections: VoyagerSectionKey[],
  ): Promise<VoyagerProfileResult> {
    // Every section is keyed on the top card's authorProfileId, so it is always
    // fetched - but the identity fields are only surfaced when `about` (i.e. the
    // `profile` projection) is requested.
    const topCard = await this.getTopCard(handle);
    const authorProfileId = topCard.authorProfileId;
    if (!authorProfileId) {
      throw new AppError('Voyager: could not resolve authorProfileId from the top card');
    }

    const result: VoyagerProfileResult = { failed: [] };

    const runners: Record<VoyagerSectionKey, () => Promise<void>> = {
      about: async () => {
        result.firstName = topCard.firstName;
        result.lastName = topCard.lastName;
        result.headline = topCard.headline;
        result.publicIdentifier = topCard.publicIdentifier;
        result.url = topCard.url;
        result.authorProfileId = topCard.authorProfileId;
        result.profilePicture = topCard.profilePicture;
        result.about = await this.getAbout(handle, authorProfileId);
      },
      experiences: async () => {
        result.experiences = extractExperiences(
          await this.getComponentSection(handle, authorProfileId, 'experience', 'details/experience/'),
        );
      },
      education: async () => {
        result.education = extractEducation(
          await this.getComponentSection(handle, authorProfileId, 'education', 'details/education/'),
        );
      },
      certifications: async () => {
        result.certifications = extractCertifications(
          await this.getComponentSection(
            handle,
            authorProfileId,
            'certifications',
            'details/certifications/',
          ),
        );
      },
      projects: async () => {
        result.projects = extractProjects(
          await this.getComponentSection(handle, authorProfileId, 'projects', 'details/projects/'),
        );
      },
      skills: async () => {
        result.skills = await this.getSkills(handle, authorProfileId);
      },
    };

    for (const [index, section] of sections.entries()) {
      if (index > 0) await sleep(REQUEST_SPACING_MS);
      try {
        await runners[section]();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`voyager: section "${section}" failed:`, message);
        result.failed.push({ section, message });
      }
    }

    return result;
  }
}
