import { Context } from 'hono';
import { StatusCodes } from 'http-status-codes';
import { VoyagerProfileRequestDTO } from '../../application/dtos/voyager.dto';
import { VoyagerProfileService } from '../../application/services/VoyagerProfileService';
import { VoyagerProfile } from '../../infrastructure/linkedin/voyager/VoyagerProfile';
import { parseProjection, toVoyagerSections } from '../../shared/utils/projection';

const voyagerService = new VoyagerProfileService(new VoyagerProfile());

export class VoyagerController {
  /**
   * The full profile, fanning out over Voyager per section. `?projection=` picks
   * the sections (profile, experience, skills, certificates, education, projects);
   * omit it for everything.
   */
  static async fetchProfile(c: Context) {
    const dto = c.get('validatedBody') as VoyagerProfileRequestDTO;
    const projections = parseProjection(c.req.queries('projection'));
    const sections = projections ? toVoyagerSections(projections) : undefined;
    const profile = await voyagerService.fetchProfile(dto, sections);
    return c.json({ success: true, profile }, StatusCodes.OK as never);
  }
}
