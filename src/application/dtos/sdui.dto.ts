export interface SduiFetchRequestDTO {
  url?: string;
  handle?: string;
  section?: string;
  vieweeProfileId?: string;
  includeRows?: boolean;
  maxPages?: number;
}

export interface SduiProfileRequestDTO {
  url?: string;
  handle?: string;
  /** defaults to the confirmed screens */
  sections?: string[];
  vieweeProfileId?: string;
  maxPages?: number;
}

export interface SduiSectionResult {
  section: string;
  confirmed: boolean;
  bytes: number;
  pages: number;
  /** empty for flattened sections; see `items` */
  groups: { container: string; lines: { value: string; role: string }[] }[];
  /** flat entity list, for sections whose entities are single values (skills) */
  items?: string[];
  text: string[];
  images: { url: string; assetUrn?: string; width?: number; height?: number }[];
}

export interface SduiProfileResponseDTO {
  handle: string;
  sections: SduiSectionResult[];
  failed: { section: string; message: string }[];
}
