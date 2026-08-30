/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  VoyagerCertification,
  VoyagerEducation,
  VoyagerExperience,
  VoyagerProject,
  VoyagerSkill,
  VoyagerTopCard,
} from '../../../domain/interfaces/IVoyagerProfile';

/**
 * Pure extraction over the Voyager `normalized+json` graph. Ported from the
 * original scrapper's per-section modules: the profile's content lives in
 * `included[]` records that reference each other by urn, so most fields are
 * reached by walking `components` trees and dereferencing image urns.
 *
 * `any` is deliberate here - these are deep, loosely-typed vendor payloads and
 * every access is defensively optional-chained, exactly as the source did.
 */

type Json = any;

/** Resolve a `*companyLogo` entity urn to its largest image URL. */
export const getImageUrlByEntityUrn = (json: Json, entityUrn?: string): string | null => {
  if (!entityUrn) return null;
  const entity = json?.included?.find((o: Json) => o.entityUrn === entityUrn);
  const vectorImage = entity?.logoResolutionResult?.vectorImage;
  const rootUrl = vectorImage?.rootUrl;
  const segment = vectorImage?.artifacts?.[0]?.fileIdentifyingUrlPathSegment;
  return rootUrl && segment ? rootUrl + segment : null;
};

const largestRendition = (vectorImage: Json): string | null => {
  const rootUrl = vectorImage?.rootUrl;
  const artifacts = vectorImage?.artifacts;
  const segment = artifacts?.[artifacts.length - 1]?.fileIdentifyingUrlPathSegment;
  return rootUrl && segment ? rootUrl + segment : null;
};

export const extractTopCard = (json: Json, handle: string): VoyagerTopCard => {
  const profiles: Json[] = (json?.included ?? []).filter(
    (item: Json) => item?.['$type'] === 'com.linkedin.voyager.dash.identity.profile.Profile',
  );
  // The memberIdentity query returns the target profile (and sometimes the
  // viewer's). Match on the requested handle; fall back to the first profile
  // that carries a name, rather than the source's hard-coded viewer exclusion.
  const profile =
    profiles.find((p) => p?.publicIdentifier?.toLowerCase() === handle.toLowerCase()) ??
    profiles.find((p) => p?.firstName) ??
    profiles[0];

  if (!profile) {
    throw new Error('Voyager top card: no Profile record in response (handle or session invalid)');
  }

  const reportAction = profile?.profileStatefulProfileActions?.overflowActions?.find(
    (item: Json) => item?.report != null,
  );
  // authorProfileId is the `fsd_profile` id the other sections key on. Prefer
  // the report action's copy, fall back to parsing the record's own urn.
  const authorProfileId =
    reportAction?.report?.authorProfileId ??
    (typeof profile?.entityUrn === 'string'
      ? profile.entityUrn.split(':').pop() ?? null
      : null);

  const pic =
    profile?.profilePicture?.displayImageReference ??
    profile?.profilePicture?.displayImageWithFrameReferenceUnion;
  const profilePicture = largestRendition(pic?.vectorImage);

  return {
    firstName: profile?.firstName ?? null,
    lastName: profile?.lastName ?? null,
    headline: profile?.headline ?? null,
    publicIdentifier: profile?.publicIdentifier ?? null,
    url: `https://www.linkedin.com/in/${profile?.publicIdentifier ?? handle}/`,
    authorProfileId,
    profilePicture,
  };
};

export const extractAbout = (json: Json): string | null => {
  const about = json?.included?.find((item: Json) => item?.entityUrn?.includes('ABOUT'));
  return about?.topComponents?.[1]?.components?.textComponent?.text?.text ?? null;
};

export const extractExperiences = (json: Json): VoyagerExperience[] => {
  const elements = json?.included?.[0]?.components?.elements ?? [];
  return elements.map((element: Json): VoyagerExperience => {
    const entity = element?.components?.entityComponent;
    const certificates: { name: string | null; url: string | null }[] = [];
    let skills: string[] = [];
    let description = '';
    const image = entity?.image?.attributes?.[0]?.detailData?.['*companyLogo'];

    entity?.subComponents?.components?.forEach((item: Json) => {
      item?.components?.fixedListComponent?.components?.forEach((fixed: Json) => {
        const text = fixed?.components?.textComponent?.text?.text;
        if (text?.toLowerCase().includes('skills')) {
          skills = text.split('Skills: ')?.[1]?.split(' · ') ?? [];
        } else if (text) {
          description = text;
        }
        const media = fixed?.components?.mediaComponent;
        const entityImage = media?.thumbnail?.entityImage;
        const segment = entityImage?.artifacts?.[0]?.fileIdentifyingUrlPathSegment;
        const rootUrl = entityImage?.rootUrl;
        if (segment && rootUrl) {
          certificates.push({ name: media?.titleV2?.text?.text ?? null, url: rootUrl + segment });
        }
      });
    });

    return {
      title: entity?.titleV2?.text?.text ?? null,
      subtitle: entity?.subtitle?.text ?? null,
      duration: entity?.caption?.text ?? null,
      description: description || null,
      skills,
      image: getImageUrlByEntityUrn(json, image),
      certificates,
    };
  });
};

export const extractEducation = (json: Json): VoyagerEducation[] => {
  const elements = json?.included?.[0]?.components?.elements ?? [];
  return elements.map((element: Json): VoyagerEducation => {
    const entity = element?.components?.entityComponent;
    const image = entity?.image?.attributes?.[0]?.detailData?.['*companyLogo'];
    let grade = '';
    let description = '';

    entity?.subComponents?.components?.forEach((sub: Json) => {
      const text = sub?.components?.insightComponent?.text?.text?.text;
      if (text) {
        if (text.toLowerCase().includes('grade:')) grade = text.split('Grade: ')[1] ?? '';
        else description = text;
      }
    });

    return {
      title: entity?.titleV2?.text?.text ?? null,
      image: getImageUrlByEntityUrn(json, image),
      degree: entity?.subtitle?.text ?? null,
      duration: entity?.caption?.text ?? null,
      grade: grade || null,
      description: description || null,
    };
  });
};

export const extractCertifications = (json: Json): VoyagerCertification[] => {
  const elements = json?.included?.[0]?.components?.elements ?? [];
  return elements.map((element: Json): VoyagerCertification => {
    const entity = element?.components?.entityComponent;
    const image = entity?.image?.attributes?.[0]?.detailData?.['*companyLogo'];
    let skills: string[] = [];

    entity?.subComponents?.components?.forEach((sub: Json) => {
      const text =
        sub?.components?.fixedListComponent?.components?.[0]?.components?.textComponent?.text?.text;
      if (text?.toLowerCase().includes('skills: ')) {
        skills = text.split('Skills: ')?.[1]?.split(' · ') ?? [];
      }
    });

    return {
      title: entity?.titleV2?.text?.text ?? null,
      credentialID: entity?.metadata?.text?.split('Credential ID ')?.[1] ?? null,
      image: getImageUrlByEntityUrn(json, image),
      issueDate: entity?.caption?.text?.split('Issued ')?.[1] ?? null,
      certificate: entity?.textActionTarget ?? null,
      skills,
    };
  });
};

export const extractProjects = (json: Json): VoyagerProject[] => {
  const elements = json?.included?.[0]?.components?.elements ?? [];
  return elements.map((element: Json): VoyagerProject => {
    const entity = element?.components?.entityComponent;
    const subComponents = entity?.subComponents?.components;

    const linkComponent = subComponents?.find(
      (c: Json) =>
        c?.components?.actionComponent?.action?.navigationAction?.actionControlName ===
        'see_project_link',
    );
    const descriptionComponent = subComponents?.find(
      (c: Json) =>
        !!c?.components?.fixedListComponent?.components?.[0]?.components?.textComponent?.text?.text,
    );

    return {
      title: entity?.titleV2?.text?.text ?? null,
      duration: entity?.subtitle?.text ?? null,
      project_link:
        linkComponent?.components?.actionComponent?.action?.navigationAction?.actionTarget ?? null,
      description:
        descriptionComponent?.components?.fixedListComponent?.components?.[0]?.components
          ?.textComponent?.text?.text ?? null,
    };
  });
};

export const extractSkills = (json: Json): VoyagerSkill[] => {
  const elements =
    json?.data?.data?.identityDashProfileComponentsByPagedListComponent?.elements ?? [];
  return elements.map((element: Json): VoyagerSkill => {
    const entity = element?.components?.entityComponent;
    const appliedIn: { name: string | null; image: string | null }[] = [];

    entity?.subComponents?.components?.forEach((sub: Json) => {
      const insight = sub?.components?.insightComponent;
      const name = insight?.text?.text?.text;
      if (name) {
        const image = insight?.image?.attributes?.[0]?.detailData?.['*companyLogo'];
        appliedIn.push({ name, image: getImageUrlByEntityUrn(json, image) });
      }
    });

    return { title: entity?.titleV2?.text?.text ?? null, appliedIn };
  });
};

export const extractSkillsTotal = (json: Json): number =>
  json?.data?.data?.identityDashProfileComponentsByPagedListComponent?.paging?.total ?? 0;
