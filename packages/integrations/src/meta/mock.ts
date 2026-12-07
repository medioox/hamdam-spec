import type { Redis } from 'ioredis';
import { ContainerStatus, IgMedia, MetaApiError, MetaClient } from './types';

export type MetaFault = 'http500' | 'token_expired' | 'crash_after_publish' | 'rate_limit';

interface Container {
  id: string;
  igUserId: string;
  imageUrl?: string;
  caption?: string;
  children?: string[];
  status: ContainerStatus;
  polls: number;
}

export interface MockPost extends IgMedia {
  igUserId: string;
  media_type: 'IMAGE' | 'CAROUSEL_ALBUM';
  /** image URLs (signed) in display order */
  images: string[];
}

/** Valid mock token prefix. Anything else behaves like an invalid token (code 190). */
export const MOCK_TOKEN_PREFIX = 'mock-';

/**
 * Behaves like the Content Publishing flow (container → status → publish) with state in Redis,
 * so API and workers share it. Faults can be queued to simulate 5xx, expired tokens and a crash
 * right after Meta accepted the publish call.
 */
export class MockMetaClient implements MetaClient {
  constructor(
    private readonly redis: Redis,
    private readonly permalinkBase: string,
  ) {}

  static async injectFault(redis: Redis, fault: MetaFault, op: 'publish' | 'any' = 'publish') {
    await redis.rpush('mock:meta:faults', JSON.stringify({ fault, op }));
  }

  private async fault(op: string): Promise<MetaFault | undefined> {
    const raw = await this.redis.lindex('mock:meta:faults', 0);
    if (!raw) return undefined;
    const f = JSON.parse(raw) as { fault: MetaFault; op: string };
    if (f.op !== 'any' && f.op !== op) return undefined;
    await this.redis.lpop('mock:meta:faults');
    return f.fault;
  }

  private async guard(token: string, op: string) {
    await this.redis.incr(`mock:meta:calls:${op}`);
    if (!token.startsWith(MOCK_TOKEN_PREFIX)) {
      throw new MetaApiError(
        400,
        190,
        463,
        'Error validating access token: Session has expired',
        'OAuthException',
      );
    }
    const f = await this.fault(op);
    if (f === 'http500')
      throw new MetaApiError(
        500,
        2,
        undefined,
        'An unexpected error has occurred. Please retry your request later.',
      );
    if (f === 'rate_limit')
      throw new MetaApiError(400, 4, undefined, 'Application request limit reached');
    if (f === 'token_expired') {
      throw new MetaApiError(
        400,
        190,
        463,
        'Error validating access token: Session has expired',
        'OAuthException',
      );
    }
    return f;
  }

  private async getC(id: string): Promise<Container> {
    const raw = await this.redis.hget('mock:meta:containers', id);
    if (!raw)
      throw new MetaApiError(
        400,
        100,
        33,
        `Unsupported get request. Object with ID '${id}' does not exist`,
      );
    return JSON.parse(raw) as Container;
  }
  private saveC(c: Container) {
    return this.redis.hset('mock:meta:containers', c.id, JSON.stringify(c));
  }
  private async newId(prefix: string) {
    return `${prefix}${17_900_000_000_000_000 + (await this.redis.incr('mock:meta:seq'))}`;
  }

  async getAccount(token: string, igUserId: string) {
    await this.guard(token, 'account');
    return {
      id: igUserId,
      username: (await this.redis.get(`mock:meta:username:${igUserId}`)) ?? 'hamdam.demo',
    };
  }

  async getPermissions(token: string) {
    await this.guard(token, 'permissions');
    return ['instagram_basic', 'instagram_content_publish', 'pages_show_list'];
  }

  async createImageContainer(
    token: string,
    igUserId: string,
    a: { imageUrl: string; caption?: string; isCarouselItem?: boolean },
  ) {
    await this.guard(token, 'container');
    const c: Container = {
      id: await this.newId('c'),
      igUserId,
      imageUrl: a.imageUrl,
      caption: a.caption,
      status: 'IN_PROGRESS',
      polls: 0,
    };
    await this.saveC(c);
    return c.id;
  }

  async createCarouselContainer(
    token: string,
    igUserId: string,
    a: { children: string[]; caption: string },
  ) {
    await this.guard(token, 'container');
    if (a.children.length < 2 || a.children.length > 10)
      throw new MetaApiError(400, 100, undefined, 'carousel needs 2–10 children');
    const c: Container = {
      id: await this.newId('c'),
      igUserId,
      children: a.children,
      caption: a.caption,
      status: 'IN_PROGRESS',
      polls: 0,
    };
    await this.saveC(c);
    return c.id;
  }

  async getContainerStatus(token: string, id: string): Promise<ContainerStatus> {
    await this.guard(token, 'status');
    const c = await this.getC(id);
    if (c.status === 'IN_PROGRESS' && ++c.polls >= 1) c.status = 'FINISHED'; // ready on first poll
    await this.saveC(c);
    return c.status;
  }

  async publish(token: string, igUserId: string, creationId: string): Promise<string> {
    const f = await this.guard(token, 'publish');
    const c = await this.getC(creationId);
    if (c.status === 'PUBLISHED')
      throw new MetaApiError(400, 9007, 2207006, 'The media has already been published');
    if (c.status !== 'FINISHED')
      throw new MetaApiError(400, 9007, 2207027, 'Media ID is not available');
    const images = c.children
      ? await Promise.all(c.children.map(async (id) => (await this.getC(id)).imageUrl!))
      : [c.imageUrl!];
    const id = await this.newId('m');
    const post: MockPost = {
      id,
      igUserId,
      caption: c.caption,
      timestamp: new Date().toISOString(),
      permalink: `${this.permalinkBase.replace(/\/$/, '')}/demo/instagram/p/${id}`,
      media_type: c.children ? 'CAROUSEL_ALBUM' : 'IMAGE',
      images,
    };
    c.status = 'PUBLISHED';
    await this.saveC(c);
    await this.redis.hset('mock:meta:media', id, JSON.stringify(post));
    await this.redis.lpush(`mock:meta:feed:${igUserId}`, id);
    if (f === 'crash_after_publish') {
      throw new MetaApiError(
        0,
        undefined,
        undefined,
        'network error: socket hang up (after Meta accepted the publish)',
      );
    }
    return id;
  }

  async getMedia(token: string, mediaId: string): Promise<IgMedia> {
    await this.guard(token, 'media');
    const raw = await this.redis.hget('mock:meta:media', mediaId);
    if (!raw) throw new MetaApiError(400, 100, 33, 'media not found');
    const p = JSON.parse(raw) as MockPost;
    return { id: p.id, permalink: p.permalink, caption: p.caption, timestamp: p.timestamp };
  }

  async listRecentMedia(token: string, igUserId: string, limit = 10): Promise<IgMedia[]> {
    await this.guard(token, 'media');
    return (await this.feed(igUserId))
      .slice(0, limit)
      .map(({ id, permalink, caption, timestamp }) => ({ id, permalink, caption, timestamp }));
  }

  /** Demo/test helper: posts on the mock profile, newest first. */
  async feed(igUserId: string): Promise<MockPost[]> {
    const ids = await this.redis.lrange(`mock:meta:feed:${igUserId}`, 0, -1);
    const out: MockPost[] = [];
    for (const id of ids) {
      const raw = await this.redis.hget('mock:meta:media', id);
      if (raw) out.push(JSON.parse(raw) as MockPost);
    }
    return out;
  }
}
