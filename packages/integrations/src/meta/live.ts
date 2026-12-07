import { scrubString } from '@hamdam/logger';
import { ContainerStatus, IgMedia, MetaApiError, MetaClient } from './types';

/**
 * Instagram Graph API client. The token is sent in the Authorization header (never in URLs),
 * and error messages are scrubbed before they can reach logs.
 */
export class LiveMetaClient implements MetaClient {
  constructor(
    private readonly version: string,
    private readonly host = 'https://graph.facebook.com',
  ) {}

  private async call<T>(
    token: string,
    method: 'GET' | 'POST',
    path: string,
    params: Record<string, string> = {},
  ): Promise<T> {
    const url = new URL(`${this.host}/${this.version}/${path}`);
    let body: URLSearchParams | undefined;
    if (method === 'GET') Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    else body = new URLSearchParams(params);
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        body,
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(30_000),
      });
    } catch (e) {
      throw new MetaApiError(
        0,
        undefined,
        undefined,
        `network error: ${scrubString((e as Error).message)}`,
      );
    }
    const json = (await res.json().catch(() => ({}))) as T & {
      error?: {
        message?: string;
        code?: number;
        error_subcode?: number;
        type?: string;
        fbtrace_id?: string;
      };
    };
    if (!res.ok || json.error) {
      const er = json.error ?? {};
      throw new MetaApiError(
        res.status,
        er.code,
        er.error_subcode,
        scrubString(er.message ?? `HTTP ${res.status}`),
        er.type,
        er.fbtrace_id,
      );
    }
    return json;
  }

  async getAccount(token: string, igUserId: string) {
    const r = await this.call<{ id: string; username: string }>(token, 'GET', igUserId, {
      fields: 'id,username',
    });
    return { id: r.id, username: r.username };
  }

  async getPermissions(token: string): Promise<string[]> {
    const r = await this.call<{ data: Array<{ permission: string; status: string }> }>(
      token,
      'GET',
      'me/permissions',
    );
    return r.data.filter((p) => p.status === 'granted').map((p) => p.permission);
  }

  async createImageContainer(
    token: string,
    igUserId: string,
    a: { imageUrl: string; caption?: string; isCarouselItem?: boolean },
  ) {
    const params: Record<string, string> = { image_url: a.imageUrl };
    if (a.caption !== undefined) params.caption = a.caption;
    if (a.isCarouselItem) params.is_carousel_item = 'true';
    return (await this.call<{ id: string }>(token, 'POST', `${igUserId}/media`, params)).id;
  }

  async createCarouselContainer(
    token: string,
    igUserId: string,
    a: { children: string[]; caption: string },
  ) {
    return (
      await this.call<{ id: string }>(token, 'POST', `${igUserId}/media`, {
        media_type: 'CAROUSEL',
        children: a.children.join(','),
        caption: a.caption,
      })
    ).id;
  }

  async getContainerStatus(token: string, containerId: string): Promise<ContainerStatus> {
    return (
      await this.call<{ status_code: ContainerStatus }>(token, 'GET', containerId, {
        fields: 'status_code',
      })
    ).status_code;
  }

  async publish(token: string, igUserId: string, creationId: string): Promise<string> {
    return (
      await this.call<{ id: string }>(token, 'POST', `${igUserId}/media_publish`, {
        creation_id: creationId,
      })
    ).id;
  }

  getMedia(token: string, mediaId: string): Promise<IgMedia> {
    return this.call<IgMedia>(token, 'GET', mediaId, { fields: 'id,permalink,caption,timestamp' });
  }

  async listRecentMedia(token: string, igUserId: string, limit = 10): Promise<IgMedia[]> {
    const r = await this.call<{ data: IgMedia[] }>(token, 'GET', `${igUserId}/media`, {
      fields: 'id,permalink,caption,timestamp',
      limit: String(limit),
    });
    return r.data;
  }
}
