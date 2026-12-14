#!/usr/bin/env node
/**
 * One-time: creates the public copies `public_stories/{storyId}` (ticker on the start page,
 * Trello 6b1fe046) for "Tribe verbindet." reports that were approved before the Cloud
 * Function onCommunityStoryWrittenMirrorPublic existed. Run it ONCE, after the function and
 * the rules are deployed. Logic: buildPublicStory in functions/src/communityStoryLogic.ts
 * (same mapping as the trigger: no uid, no photo, no consents; only approved reports with
 * platform consent). Copies of reports that must not be public (any more) are removed.
 *
 * Safe to re-run: every copy is rebuilt from its source report.
 *
 * Dry run by default. Pass --write to write. Needs the compiled functions:
 *   npm --prefix functions run build
 *   node scripts/backfill-public-stories.mjs            # dry run
 *   node scripts/backfill-public-stories.mjs --write
 * Authentication: GOOGLE_APPLICATION_CREDENTIALS or FIREBASE_SERVICE_ACCOUNT_JSON;
 * PROJECT_ID (default spirieventsvbg). Against the emulator set FIRESTORE_EMULATOR_HOST.
 */

import { createRequire } from 'node:module';
import { initializeApp, applicationDefault, cert, getApps } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const require = createRequire(import.meta.url);
const {
  buildPublicStory,
  PUBLIC_STORIES_COLLECTION,
} = require('../functions/lib/communityStoryLogic');

const PROJECT_ID = process.env.PROJECT_ID || 'spirieventsvbg';
const WRITE = process.argv.includes('--write');

if (getApps().length === 0) {
  const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  initializeApp({
    projectId: PROJECT_ID,
    credential: json ? cert(JSON.parse(json)) : applicationDefault(),
  });
}

const db = getFirestore();
const [storiesSnap, publicSnap] = await Promise.all([
  db.collection('community_stories').get(),
  db.collection(PUBLIC_STORIES_COLLECTION).get(),
]);

const sets = [];
const keep = new Set();
for (const storyDoc of storiesSnap.docs) {
  const copy = buildPublicStory(storyDoc.data());
  if (!copy) continue;
  keep.add(storyDoc.id);
  sets.push({ id: storyDoc.id, copy });
}
const deletes = publicSnap.docs.map((d) => d.id).filter((id) => !keep.has(id));

console.log(`Reports: ${storiesSnap.size}, public copies today: ${publicSnap.size}`);
console.log(`Copies to write: ${sets.length}, copies to remove: ${deletes.length}`);
for (const { id, copy } of sets) {
  console.log(`  set    ${id} (${copy.regionId}, ${copy.displayMode})`);
}
for (const id of deletes) console.log(`  delete ${id}`);

if (!WRITE) {
  console.log('Dry run, nothing written. Pass --write to write.');
} else {
  let batch = db.batch();
  let n = 0;
  const flush = async () => {
    if (n === 0) return;
    await batch.commit();
    batch = db.batch();
    n = 0;
  };
  for (const { id, copy } of sets) {
    batch.set(db.collection(PUBLIC_STORIES_COLLECTION).doc(id), {
      ...copy,
      approvedAt: copy.approvedAt ?? FieldValue.serverTimestamp(),
    });
    if (++n >= 400) await flush();
  }
  for (const id of deletes) {
    batch.delete(db.collection(PUBLIC_STORIES_COLLECTION).doc(id));
    if (++n >= 400) await flush();
  }
  await flush();
  console.log('Done.');
}
