/**
 * Daily validity check for the stored Instagram tokens. The refresh logic only
 * looks at the expiry date, but Instagram can invalidate a token much earlier
 * (password change, security check). Pure logic: all I/O is injected.
 */

import { GRAPH_BASE, sanitizeError } from './instagramPublish';

/** Stored as tokenRefreshError; also used to recognise (and clear) our own entry. */
export const TOKEN_INVALID_MESSAGE =
  'Instagram akzeptiert den Token nicht mehr (z. B. nach Passwortänderung oder Sicherheitsprüfung).';

export type TokenCheckResult = 'ok' | 'invalid' | 'unknown';

export interface TokenCheckTarget {
  regionId: string;
  accessToken: string;
  /** How to replace the token; ends up in the admin mail. */
  howToFix: string;
  readError(): Promise<string | null>;
  writeError(error: string | null): Promise<void>;
}

export interface TokenCheckDeps {
  fetch: typeof fetch;
  notifyAdmins(subject: string, text: string): Promise<void>;
  log?(message: string, data?: Record<string, unknown>): void;
}

/** 'invalid' only on Meta's token error (code 190); outages and limits are 'unknown'. */
async function probeToken(deps: TokenCheckDeps, token: string): Promise<TokenCheckResult> {
  const query = new URLSearchParams({ fields: 'user_id', access_token: token });
  const response = await deps.fetch(`${GRAPH_BASE}/me?${query.toString()}`);
  if (response.ok) return 'ok';
  const body = (await response.json().catch(() => null)) as { error?: { code?: unknown } } | null;
  return body?.error?.code === 190 ? 'invalid' : 'unknown';
}

/** Checks every target; mails the admins (daily) as long as a token is invalid. */
export async function checkInstagramTokens(
  deps: TokenCheckDeps,
  targets: TokenCheckTarget[]
): Promise<Record<string, TokenCheckResult>> {
  const log = deps.log ?? (() => undefined);
  const results: Record<string, TokenCheckResult> = {};

  for (const target of targets) {
    const { regionId, accessToken } = target;
    try {
      const result = await probeToken(deps, accessToken);
      results[regionId] = result;
      if (result === 'invalid') {
        await deps.notifyAdmins(
          `Instagram: Zugang ungültig (Region ${regionId})`,
          `Region: ${regionId}\n\n${TOKEN_INVALID_MESSAGE}\nBis ein neuer Token hinterlegt ist, wird für diese Region nichts auf Instagram veröffentlicht.\n\n${target.howToFix}`
        );
        await target.writeError(TOKEN_INVALID_MESSAGE);
      } else if (result === 'ok' && (await target.readError()) === TOKEN_INVALID_MESSAGE) {
        await target.writeError(null);
      }
    } catch (err) {
      results[regionId] ??= 'unknown';
      log('Instagram token check failed', { regionId, error: sanitizeError(err, [accessToken]) });
    }
  }
  return results;
}
