import type { Prisma, PrismaClient } from '@hamdam/db';
import { MetaApiError, MetaClient, missingScopes, TokenCipher } from '@hamdam/integrations';
import { audit } from './audit';
import { DomainError } from './errors';

/** Public view of an account: the token never leaves this service (Part 3.3). */
export interface SocialAccountView {
  id: string;
  page: string;
  platform: string;
  igUserId: string;
  username: string | null;
  scopes: string[];
  status: string;
  lastCheckedAt: Date | null;
}

const view = (
  a: Prisma.SocialAccountGetPayload<{ include: { page: true } }>,
): SocialAccountView => ({
  id: a.id,
  page: a.page.code,
  platform: a.platform,
  igUserId: a.igUserId,
  username: a.username,
  scopes: a.scopes,
  status: a.status,
  lastCheckedAt: a.lastCheckedAt,
});

export class SocialAccountsService {
  constructor(
    private readonly db: PrismaClient,
    private readonly meta: MetaClient,
    private readonly cipher: TokenCipher,
  ) {}

  /** Verify the token with Meta (account + permissions), then store it encrypted. */
  async connect(input: {
    page: string;
    igUserId: string;
    accessToken: string;
  }): Promise<SocialAccountView> {
    const page = await this.db.page.findUnique({ where: { code: input.page } });
    if (!page) throw new DomainError('UNKNOWN_PAGE', `page "${input.page}" not found`, 422);
    const { username, scopes } = await this.verify(input.accessToken, input.igUserId);
    const enc = this.cipher.encrypt(input.accessToken);
    const a = await this.db.socialAccount.upsert({
      where: {
        pageId_platform_igUserId: {
          pageId: page.id,
          platform: 'instagram',
          igUserId: input.igUserId,
        },
      },
      create: {
        pageId: page.id,
        igUserId: input.igUserId,
        username,
        scopes,
        accessTokenEnc: enc,
        lastCheckedAt: new Date(),
      },
      update: {
        username,
        scopes,
        accessTokenEnc: enc,
        status: 'active',
        lastCheckedAt: new Date(),
      },
      include: { page: true },
    });
    await audit(this.db, 'admin', 'social_account.connected', 'social_account', a.id, {
      igUserId: a.igUserId,
      username,
      scopes,
    });
    return view(a);
  }

  async check(id: string): Promise<SocialAccountView> {
    const a = await this.db.socialAccount.findUnique({ where: { id } });
    if (!a) throw new DomainError('NOT_FOUND', 'account not found', 404);
    let status = 'active';
    let scopes = a.scopes;
    try {
      ({ scopes } = await this.verify(this.cipher.decrypt(a.accessTokenEnc), a.igUserId));
    } catch (e) {
      if (!(e instanceof DomainError)) throw e;
      status = 'token_invalid';
    }
    const u = await this.db.socialAccount.update({
      where: { id },
      data: { status, scopes, lastCheckedAt: new Date() },
      include: { page: true },
    });
    return view(u);
  }

  async list(): Promise<SocialAccountView[]> {
    return (
      await this.db.socialAccount.findMany({
        include: { page: true },
        orderBy: { createdAt: 'asc' },
      })
    ).map(view);
  }

  /** For the Publishing Worker only. */
  async activeAccountWithToken(pageId: string) {
    const a = await this.db.socialAccount.findFirst({
      where: { pageId, platform: 'instagram', status: 'active' },
    });
    return a ? { account: a, token: this.cipher.decrypt(a.accessTokenEnc) } : null;
  }

  async markTokenInvalid(id: string) {
    await this.db.socialAccount.update({ where: { id }, data: { status: 'token_invalid' } });
    await audit(this.db, 'system', 'social_account.token_invalid', 'social_account', id);
  }

  private async verify(token: string, igUserId: string) {
    try {
      const acc = await this.meta.getAccount(token, igUserId);
      const scopes = await this.meta.getPermissions(token);
      const missing = missingScopes(scopes);
      if (missing.length)
        throw new DomainError(
          'MISSING_PERMISSIONS',
          `missing permissions: ${missing.join(', ')}`,
          422,
          { missing },
        );
      return { username: acc.username, scopes };
    } catch (e) {
      if (e instanceof MetaApiError) {
        throw new DomainError(
          'META_VERIFY_FAILED',
          `Meta rejected the account: ${e.message}`,
          422,
          { code: e.code, subcode: e.subcode },
        );
      }
      throw e;
    }
  }
}
