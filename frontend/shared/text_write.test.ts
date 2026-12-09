import { describe, expect, it } from 'vitest';
import type { Snapshot } from './engine_contract';
import { isConflict, MAX_TEXT_REBASES, rebaseRevision, TEXT_CONFLICT_MESSAGE, userMessage, writeTextRebasing } from './text_write';

const latest = (text: string) => ({ revision: 9, notes: [{ id: 'n', text }] }) as unknown as Snapshot;

describe('text_write', () => {
  it('rebases when only non-text fields changed', () => expect(rebaseRevision(latest('a'), 'n', 'a')).toBe(9));
  it('keeps conflict when text changed elsewhere', () => expect(rebaseRevision(latest('b'), 'n', 'a')).toBeUndefined());
  it('detects conflict code only', () => expect([isConflict({ code: 'CONFLICT' }), isConflict(new Error('x'))]).toEqual([true, false]));
  it('maps the engine conflict message', () => expect(userMessage('This note changed in another window.')).toBe(TEXT_CONFLICT_MESSAGE));
});

describe('writeTextRebasing', () => {
  const conflict = Object.assign(new Error('c'), { code: 'CONFLICT' });
  it('keeps rebasing while only non-text fields keep changing between retries', async () => {
    const bases: Array<number | undefined> = [];
    const result = await writeTextRebasing(async (base) => { bases.push(base); if (bases.length < 3) throw conflict; return 'ok'; }, async () => latest('a'), 'n', 'a', 1);
    expect([result, bases]).toEqual(['ok', [1, 9, 9]]);
  });
  it('stops at once on a real text conflict', async () => {
    let writes = 0;
    await expect(writeTextRebasing(async () => { writes += 1; throw conflict; }, async () => latest('b'), 'n', 'a', 1)).rejects.toBe(conflict);
    expect(writes).toBe(1);
  });
  it('is bounded', async () => {
    let writes = 0;
    await expect(writeTextRebasing(async () => { writes += 1; throw conflict; }, async () => latest('a'), 'n', 'a', 1)).rejects.toBe(conflict);
    expect(writes).toBe(1 + MAX_TEXT_REBASES);
  });
});
