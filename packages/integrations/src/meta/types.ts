export type ContainerStatus = 'IN_PROGRESS' | 'FINISHED' | 'ERROR' | 'EXPIRED' | 'PUBLISHED';

export interface IgMedia {
  id: string;
  permalink?: string;
  caption?: string;
  timestamp?: string;
}

/** The Instagram Graph API calls used for Content Publishing (verify against Meta docs — ADR-003). */
export interface MetaClient {
  getAccount(token: string, igUserId: string): Promise<{ id: string; username: string }>;
  getPermissions(token: string): Promise<string[]>;
  createImageContainer(
    token: string,
    igUserId: string,
    args: { imageUrl: string; caption?: string; isCarouselItem?: boolean },
  ): Promise<string>;
  createCarouselContainer(
    token: string,
    igUserId: string,
    args: { children: string[]; caption: string },
  ): Promise<string>;
  getContainerStatus(token: string, containerId: string): Promise<ContainerStatus>;
  publish(token: string, igUserId: string, creationId: string): Promise<string>;
  getMedia(token: string, mediaId: string): Promise<IgMedia>;
  listRecentMedia(token: string, igUserId: string, limit?: number): Promise<IgMedia[]>;
}

/** Error returned by Graph API (`error.code`, `error_subcode`) or a transport failure (status 0). */
export class MetaApiError extends Error {
  constructor(
    readonly httpStatus: number,
    readonly code: number | undefined,
    readonly subcode: number | undefined,
    message: string,
    readonly type?: string,
    readonly fbtraceId?: string,
  ) {
    super(message);
    this.name = 'MetaApiError';
  }
}

const TRANSIENT_CODES = new Set([1, 2, 4, 17, 32, 341, 368, 613, 80002, 9007]);
const PERMANENT_CODES = new Set([10, 100, 190, 24, 25, 36000, 36001, 36003, 36004, 9004]);

/**
 * Part 3.5: permanent errors stop publishing and alert the editor; transient ones retry with backoff.
 * - 190 (expired/invalid token), 10 & 200–299 (permissions), 100 (bad parameter), media format errors → permanent
 * - network errors, HTTP 5xx, 1/2 (temporary), 4/17/32/613 (rate limits) → transient
 */
export function classifyMetaError(e: unknown): 'permanent' | 'transient' {
  if (!(e instanceof MetaApiError)) return 'transient';
  if (e.code !== undefined) {
    if (e.code === 190 || (e.code >= 200 && e.code <= 299) || PERMANENT_CODES.has(e.code))
      return 'permanent';
    if (TRANSIENT_CODES.has(e.code)) return 'transient';
  }
  if (e.httpStatus === 0 || e.httpStatus >= 500 || e.httpStatus === 429) return 'transient';
  if (e.httpStatus === 401 || e.httpStatus === 403) return 'permanent';
  return e.httpStatus >= 400 ? 'permanent' : 'transient';
}

export const isTokenError = (e: unknown) => e instanceof MetaApiError && e.code === 190;

/** Required scopes: Facebook Login (`instagram_*`) or Instagram Login (`instagram_business_*`). */
export const REQUIRED_SCOPE_SETS = [
  ['instagram_basic', 'instagram_content_publish'],
  ['instagram_business_basic', 'instagram_business_content_publish'],
];

export function missingScopes(granted: string[]): string[] {
  const best = REQUIRED_SCOPE_SETS.map((set) => set.filter((s) => !granted.includes(s))).sort(
    (a, b) => a.length - b.length,
  )[0];
  return best ?? [];
}
