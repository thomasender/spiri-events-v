/**
 * The Instagram token jobs belong to production only. Staging has no real token (the
 * `IG_ACCESS_TOKEN` secret there is a placeholder), so the daily job would fail and mail the
 * admins every morning ("Zugang ungültig", Trello: Staging-Mails).
 */
export const PROD_PROJECT_ID = 'spirieventsvbg';
export const STAGING_PROJECT_ID = 'tribe-vbg-staging';

export function runsInstagramTokenJobs(env: { GCLOUD_PROJECT?: string }): boolean {
  // Unknown project (local emulator, tests): keep the old behaviour.
  return !env.GCLOUD_PROJECT || env.GCLOUD_PROJECT === PROD_PROJECT_ID;
}

/** Admin mail subjects name the environment when it is not production. */
export function withEnvironmentLabel(subject: string, env: { GCLOUD_PROJECT?: string }): string {
  return env.GCLOUD_PROJECT === STAGING_PROJECT_ID ? `[STAGING] ${subject}` : subject;
}
