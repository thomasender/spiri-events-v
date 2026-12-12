import { describe, expect, it } from 'vitest';
import {
  CHRISTMAS_CHECKLIST_ITEMS,
  CHRISTMAS_CHECKLIST_END_MS,
  christmasChecklistHtml,
} from '../../functions/src/christmasChecklistNotify';
import { sanitizeBroadcastHtml, broadcastHtmlVisibleText } from '../../functions/src/broadcastHtml';
import { BROADCAST_TEXT_MAX } from '../../functions/src/adminBroadcastLogic';
import { CHECKLIST_END_MS } from '../../src/lib/christmasChecklist';

describe('christmasChecklistHtml', () => {
  it('survives the sanitiser with every item and fits the message limit', () => {
    const html = sanitizeBroadcastHtml(christmasChecklistHtml());
    const text = broadcastHtmlVisibleText(html);
    for (const item of CHRISTMAS_CHECKLIST_ITEMS) expect(text).toContain(item);
    expect(html).toContain('<ul>');
    expect(Array.from(text).length).toBeLessThanOrEqual(BROADCAST_TEXT_MAX);
  });

  it('ends at the same moment as the popup', () => {
    expect(CHRISTMAS_CHECKLIST_END_MS).toBe(CHECKLIST_END_MS);
  });
});
