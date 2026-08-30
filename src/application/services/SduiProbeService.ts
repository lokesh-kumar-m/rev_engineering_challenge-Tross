import { ISduiProbe, SduiAnalysis, SduiHttpResult } from '../../domain/interfaces/ISduiProbe';
import { ValidationError } from '../../shared/errors/AppError';
import { toPublicIdentifier } from '../../shared/utils/linkedinUrl';
import {
  SduiFetchRequestDTO,
  SduiProfileRequestDTO,
  SduiProfileResponseDTO,
  SduiSectionResult,
} from '../dtos/sdui.dto';
import {DEFAULT_SECTIONS,REQUEST_SPACING_MS,FLATTENED_SECTIONS,ENTITY_CONTAINER } from '../../shared/constants/scrape.constant'
import { logger } from '../../shared/utils/logger'


const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export class SduiProbeService {
  constructor(private readonly probe: ISduiProbe) {}

  private resolveHandle(dto: { url?: string; handle?: string }): string {
    const handle = toPublicIdentifier(dto.url ?? dto.handle ?? '');
    if (!handle) throw new ValidationError('Invalid LinkedIn profile url or handle');
    return handle;
  }

  async analyse(dto: SduiFetchRequestDTO): Promise<SduiAnalysis> {
    logger.info("Analysing raw data of profile..");
    return this.probe.analyse(
      {
        handle: this.resolveHandle(dto),
        section: dto.section ?? 'profile',
        vieweeProfileId: dto.vieweeProfileId,
        maxPages: dto.maxPages,
      },
      dto.includeRows ?? false,
    );
  }

  async raw(dto: SduiFetchRequestDTO): Promise<{ meta: SduiHttpResult; body: string }> {
    return this.probe.raw({
      handle: this.resolveHandle(dto),
      section: dto.section ?? 'profile',
      vieweeProfileId: dto.vieweeProfileId,
    });
  }

  /**
   * One screen carries one section: the main profile screen renders everything
   * below the top card as a scroll-triggered skeleton. So a whole profile means
   * fanning out over the detail screens, one request each.
   */
  async fetchProfile(dto: SduiProfileRequestDTO): Promise<SduiProfileResponseDTO> {
    const handle = this.resolveHandle(dto);
    const sections = dto.sections?.length ? dto.sections : DEFAULT_SECTIONS;

    const results: SduiSectionResult[] = [];
    const failed: { section: string; message: string }[] = [];

    for (const [index, section] of sections.entries()) {
      if (index > 0) await sleep(REQUEST_SPACING_MS);

      try {
        const analysis = await this.probe.analyse({
          handle,
          section,
          vieweeProfileId: dto.vieweeProfileId,
          maxPages: dto.maxPages,
        });

        const flatten = FLATTENED_SECTIONS.has(section);
        const items = flatten
          ? analysis.groups
              .filter((group) => ENTITY_CONTAINER.test(group.container))
              .map((group) => group.lines[0]?.value)
              .filter((value): value is string => Boolean(value))
          : undefined;

        results.push({
          section,
          confirmed: analysis.request.confirmed,
          bytes: analysis.response.bytes,
          pages: analysis.pages,
          groups: flatten ? [] : analysis.groups,
          items,
          text: analysis.text,
          images: analysis.images,
        });
      } catch (error) {
        failed.push({ section, message: (error as Error).message });
      }
    }

    return { handle, sections: results, failed };
  }
}
