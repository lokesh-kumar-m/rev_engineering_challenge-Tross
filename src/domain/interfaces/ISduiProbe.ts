export interface SduiProbeRequest {
  handle: string;
  section: string;
  vieweeProfileId?: string;
  /** cap on pager follow-ups; a section can page indefinitely */
  maxPages?: number;
}

export interface SduiHttpResult {
  url: string;
  status: number;
  contentType: string;
  bytes: number;
}

export interface SduiRowSummary {
  id: string;
  kind: string;
  preview: string;
}

export interface SduiAnalysis {
  request: {
    url: string;
    screenId: string;
    pageKey: string;
    section: string;
    handle: string;
    confirmed: boolean;
    body: unknown;
  };
  response: SduiHttpResult;
  /** how many requests it took: 1 screen + n pager replays */
  pages: number;
  stats: Record<string, number>;
  text: string[];
  groups: { container: string; lines: { value: string; role: string }[] }[];
  labels: string[];
  images: { url: string; assetUrn?: string; width?: number; height?: number }[];
  entities: Record<string, string[]>;
  rows?: SduiRowSummary[];
}

export interface ISduiProbe {
  analyse(request: SduiProbeRequest, includeRows?: boolean): Promise<SduiAnalysis>;
  raw(request: SduiProbeRequest): Promise<{ meta: SduiHttpResult; body: string }>;
}
