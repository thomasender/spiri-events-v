import { describe, it, expect } from 'vitest';
import {
  runsInstagramTokenJobs,
  withEnvironmentLabel,
} from '../../functions/src/instagram/instagramEnvironment';

describe('instagram environment guard', () => {
  it('runs the token jobs on production and when the project is unknown', () => {
    expect(runsInstagramTokenJobs({ GCLOUD_PROJECT: 'spirieventsvbg' })).toBe(true);
    expect(runsInstagramTokenJobs({})).toBe(true);
  });

  it('skips the token jobs on staging and any other project', () => {
    expect(runsInstagramTokenJobs({ GCLOUD_PROJECT: 'tribe-vbg-staging' })).toBe(false);
    expect(runsInstagramTokenJobs({ GCLOUD_PROJECT: 'demo-x' })).toBe(false);
  });

  it('marks admin mail subjects from staging only', () => {
    expect(withEnvironmentLabel('Hallo', { GCLOUD_PROJECT: 'tribe-vbg-staging' })).toBe(
      '[STAGING] Hallo'
    );
    expect(withEnvironmentLabel('Hallo', { GCLOUD_PROJECT: 'spirieventsvbg' })).toBe('Hallo');
  });
});
