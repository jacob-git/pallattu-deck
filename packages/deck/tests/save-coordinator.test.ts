import { describe, expect, it } from 'vitest';
import { SaveCoordinator } from '../src/core/save-coordinator.js';
import { PallattuDeck, createDefaultConfig } from '../src/index.js';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Studio save race reconciliation (SaveCoordinator)', () => {
  it('stays dirty when newer edits occur while a save is pending', async () => {
    const firstSave = deferred<{ revision: number }>();
    let calls = 0;

    const deck = new PallattuDeck({
      config: createDefaultConfig({ title: 'V1' }),
      onSave: async () => {
        calls += 1;
        if (calls === 1) return firstSave.promise;
        return { revision: 3 };
      },
    });

    // Edit 1 -> start save 1
    deck.addWidget({
      id: 'w1',
      type: 'text',
      title: 'Note 1',
      position: { x: 0, y: 0, w: 4, h: 2 },
    });
    expect(deck.getSaveStatus().status).toBe('dirty');

    const save1Promise = deck.save();
    expect(deck.getSaveStatus().status).toBe('saving');

    // Edit 2 while save 1 is still in flight
    deck.addWidget({
      id: 'w2',
      type: 'text',
      title: 'Note 2 (unpersisted)',
      position: { x: 4, y: 0, w: 4, h: 2 },
    });

    // Complete save 1 -> status MUST be dirty (not saved) because w2 was not in save 1
    firstSave.resolve({ revision: 2 });
    await save1Promise;
    expect(deck.getSaveStatus().status).toBe('dirty');
    expect(deck.getSaveStatus().revision).toBe(2);

    // Now save 2 persists w2 -> status transitions cleanly to saved
    await deck.save();
    expect(deck.getSaveStatus().status).toBe('saved');
    expect(deck.getSaveStatus().revision).toBe(3);
  });

  it('never moves revision backward when overlapping saves resolve out of order', async () => {
    const save1 = deferred<{ revision: number }>();
    const save2 = deferred<{ revision: number }>();
    let calls = 0;

    const deck = new PallattuDeck({
      config: createDefaultConfig({ title: 'Initial' }),
      onSave: async () => {
        calls += 1;
        return calls === 1 ? save1.promise : save2.promise;
      },
    });

    deck.addWidget({
      id: 'w1',
      type: 'text',
      title: 'A',
      position: { x: 0, y: 0, w: 4, h: 2 },
    });
    const p1 = deck.save();

    deck.addWidget({
      id: 'w2',
      type: 'text',
      title: 'B',
      position: { x: 4, y: 0, w: 4, h: 2 },
    });
    const p2 = deck.save();

    // Resolve save 2 FIRST with revision 5
    save2.resolve({ revision: 5 });
    await p2;
    expect(deck.getSaveStatus().revision).toBe(5);
    expect(deck.getSaveStatus().status).toBe('saving'); // save 1 still in flight

    // Resolve save 1 SECOND with stale revision 2 -> revision MUST stay 5
    save1.resolve({ revision: 2 });
    await p1;
    expect(deck.getSaveStatus().revision).toBe(5);
  });
});


it('ignores pre-destroy saves after resuming without settling a new save early', async () => {
  const old = deferred<{ revision: number }>();
  const current = deferred<{ revision: number }>();
  const saved: number[] = [];
  let calls = 0;
  const coordinator = new SaveCoordinator({
    initialRevision: 1,
    autosaveDelayMs: 0,
    getConfig: () => createDefaultConfig(),
    onSave: () => ++calls === 1 ? old.promise : current.promise,
    onStatusChange: () => {},
    onSaved: (config) => saved.push(config.revision!),
  });
  coordinator.markDirty();
  const beforeDestroy = coordinator.save();
  coordinator.destroy();
  await expect(coordinator.save()).rejects.toThrow('destroyed');
  expect(calls).toBe(1);
  coordinator.resume();
  const afterResume = coordinator.save();
  old.resolve({ revision: 99 });
  await beforeDestroy;
  expect(coordinator.getStatus()).toMatchObject({ status: 'saving', revision: 1 });
  expect(saved).toEqual([]);
  current.resolve({ revision: 2 });
  await afterResume;
  expect(coordinator.getStatus()).toMatchObject({ status: 'saved', revision: 2 });
  expect(saved).toEqual([2]);
  coordinator.destroy();
});
