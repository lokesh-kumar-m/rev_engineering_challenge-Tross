import { VoyagerSectionKey, voyagerSectionKeys } from '../../../config/linkedin.config';
import { IVoyagerProfile, VoyagerProfile } from '../../domain/interfaces/IVoyagerProfile';
import { ValidationError } from '../../shared/errors/AppError';
import { toPublicIdentifier } from '../../shared/utils/linkedinUrl';
import { VoyagerProfileRequestDTO } from '../dtos/voyager.dto';

export class VoyagerProfileService {
  constructor(private readonly profile: IVoyagerProfile) {}

  private resolveHandle(dto: { url?: string; handle?: string }): string {
    const handle = toPublicIdentifier(dto.url ?? dto.handle ?? '');
    if (!handle) throw new ValidationError('Invalid LinkedIn profile url or handle');
    return handle;
  }

  /** `sections` comes pre-mapped from the projection; undefined means all. */
  async fetchProfile(
    dto: VoyagerProfileRequestDTO,
    sections?: VoyagerSectionKey[],
  ): Promise<VoyagerProfile> {
    return this.profile.getProfile(this.resolveHandle(dto), sections ?? voyagerSectionKeys);
  }
}
