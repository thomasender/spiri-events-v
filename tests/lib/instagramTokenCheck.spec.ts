import { describe, it, expect, vi } from 'vitest';
import {
  checkInstagramTokens,
  TOKEN_INVALID_MESSAGE,
} from '../../functions/src/instagram/instagramTokenCheck';

const response = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

function setup(reply: () => Response, storedError: string | null = null) {
  const notifyAdmins = vi.fn(async () => undefined);
  const writeError = vi.fn(async () => undefined);
  const run = () =>
    checkInstagramTokens({ fetch: vi.fn(async () => reply()), notifyAdmins }, [
      {
        regionId: 'bodensee',
        accessToken: 'secret-token',
        howToFix: 'Neu speichern.',
        readError: async () => storedError,
        writeError,
      },
    ]);
  return { run, notifyAdmins, writeError };
}

describe('checkInstagramTokens', () => {
  it('mails the admins when Instagram rejects the token', async () => {
    const { run, notifyAdmins, writeError } = setup(() => response(400, { error: { code: 190 } }));
    expect(await run()).toEqual({ bodensee: 'invalid' });
    expect(notifyAdmins).toHaveBeenCalledWith(
      'Instagram: Zugang ungültig (Region bodensee)',
      expect.stringContaining('Neu speichern.')
    );
    expect(writeError).toHaveBeenCalledWith(TOKEN_INVALID_MESSAGE);
  });

  it('stays quiet on outages and rate limits', async () => {
    const { run, notifyAdmins, writeError } = setup(() => response(500, { error: { code: 2 } }));
    expect(await run()).toEqual({ bodensee: 'unknown' });
    expect(notifyAdmins).not.toHaveBeenCalled();
    expect(writeError).not.toHaveBeenCalled();
  });

  it('clears only its own error once the token works again', async () => {
    const own = setup(() => response(200, { user_id: '1' }), TOKEN_INVALID_MESSAGE);
    await own.run();
    expect(own.writeError).toHaveBeenCalledWith(null);

    const other = setup(() => response(200, { user_id: '1' }), 'refresh failed');
    await other.run();
    expect(other.writeError).not.toHaveBeenCalled();
  });
});
