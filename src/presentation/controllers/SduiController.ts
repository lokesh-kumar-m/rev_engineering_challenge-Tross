import { Context } from 'hono';
import { StatusCodes } from 'http-status-codes';
import { sduiScreens, sduiSectionKeys } from '../../../config/linkedin.config';
import { SduiFetchRequestDTO, SduiProfileRequestDTO } from '../../application/dtos/sdui.dto';
import { SduiProbeService } from '../../application/services/SduiProbeService';
import { SduiProbe } from '../../infrastructure/linkedin/sdui/SduiProbe';
import { parseProjection, toSduiSections } from '../../shared/utils/projection';

const sduiProbeService = new SduiProbeService(new SduiProbe());

export class SduiController {
  /** What screens we know about, and which ones are confirmed from DevTools. */
  static listSections(c: Context) {
    const sections = sduiSectionKeys.map((key) => ({ section: key, ...sduiScreens[key] }));
    return c.json({ success: true, sections }, StatusCodes.OK as never);
  }

  /** Fetch a screen and return the parsed flight: text, images, urns. */
  static async fetchScreen(c: Context) {
    const dto = c.get('validatedBody') as SduiFetchRequestDTO;
    const analysis = await sduiProbeService.analyse(dto);
    return c.json({ success: true, ...analysis }, StatusCodes.OK as never);
  }

  /**
   * Fan out across the detail screens: one request per section. `?projection=`
   * (profile, experience, skills, certificates, education, projects) selects the
   * sections and takes precedence over a `sections` body field; omit it for the
   * default set.
   */
  static async fetchProfile(c: Context) {
    const dto = c.get('validatedBody') as SduiProfileRequestDTO;
    const projections = parseProjection(c.req.queries('projection'));
    if (projections) dto.sections = toSduiSections(projections);
    const profile = await sduiProbeService.fetchProfile(dto);
    return c.json({ success: true, ...profile }, StatusCodes.OK as never);
  }

  /** Same fetch, but returns the untouched RSC flight stream for eyeballing. */
  static async fetchRaw(c: Context) {
    const dto = c.get('validatedBody') as SduiFetchRequestDTO;
    const { meta, body } = await sduiProbeService.raw(dto);
    c.header('X-Sdui-Url', meta.url);
    c.header('X-Sdui-Status', String(meta.status));
    c.header('X-Sdui-Content-Type', meta.contentType);
    c.header('X-Sdui-Bytes', String(meta.bytes));
    return c.text(body, StatusCodes.OK as never);
  }
}
