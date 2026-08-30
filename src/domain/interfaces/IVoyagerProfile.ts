import { VoyagerSectionKey } from '../../../config/linkedin.config';

export interface VoyagerTopCard {
  firstName: string | null;
  lastName: string | null;
  headline: string | null;
  publicIdentifier: string | null;
  url: string;
  /** the `urn:li:fsd_profile:<id>` value every other section is keyed on */
  authorProfileId: string | null;
  profilePicture: string | null;
}

export interface VoyagerExperience {
  title: string | null;
  subtitle: string | null;
  duration: string | null;
  description: string | null;
  skills: string[];
  image: string | null;
  certificates: { name: string | null; url: string | null }[];
}

export interface VoyagerEducation {
  title: string | null;
  image: string | null;
  degree: string | null;
  duration: string | null;
  grade: string | null;
  description: string | null;
}

export interface VoyagerCertification {
  title: string | null;
  credentialID: string | null;
  image: string | null;
  issueDate: string | null;
  certificate: string | null;
  skills: string[];
}

export interface VoyagerSkill {
  title: string | null;
  appliedIn: { name: string | null; image: string | null }[];
}

export interface VoyagerSkills {
  totalCount: number;
  skills: VoyagerSkill[];
}

export interface VoyagerProject {
  title: string | null;
  duration: string | null;
  project_link: string | null;
  description: string | null;
}

/**
 * The profile response. Every section is optional: `projection` decides which
 * ones are fetched and returned. The identity fields (name, headline, picture,
 * authorProfileId) ride along with the `about`/`profile` projection. `failed`
 * lists sections that threw - the rest still come back.
 */
export interface VoyagerProfile {
  firstName?: string | null;
  lastName?: string | null;
  headline?: string | null;
  publicIdentifier?: string | null;
  url?: string;
  authorProfileId?: string | null;
  profilePicture?: string | null;
  about?: string | null;
  experiences?: VoyagerExperience[];
  education?: VoyagerEducation[];
  certifications?: VoyagerCertification[];
  skills?: VoyagerSkills;
  projects?: VoyagerProject[];
  failed: { section: VoyagerSectionKey; message: string }[];
}

export interface IVoyagerProfile {
  getProfile(handle: string, sections: VoyagerSectionKey[]): Promise<VoyagerProfile>;
}
