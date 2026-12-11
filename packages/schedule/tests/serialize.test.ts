import { describe, expect, it } from 'vitest';
import {
  SCHEDULE_SCHEMA_VERSION,
  ScheduleConfigError,
  cloneScheduleConfig,
  parseScheduleConfig,
  serializeScheduleConfig,
} from '../src/serialize.js';
import type { ScheduleConfig } from '../src/types.js';

describe('serialization, cloning, and security guards', () => {
  it('preserves functions in cloneScheduleConfig while stripping them cleanly in JSON persistence', () => {
    const formatter = (val: unknown) => `label:${String(val)}`;
    const config: ScheduleConfig = {
      schemaVersion: SCHEDULE_SCHEMA_VERSION,
      id: 'ops-schedule',
      title: 'Q1 Delivery',
      zoom: 'day',
      resources: [
        { id: 'r1', label: 'Platform', metadata: { format: formatter } },
      ],
      tasks: [
        {
          id: 't1',
          resourceId: 'r1',
          title: 'Milestone Kickoff',
          start: '2026-03-02T00:00:00Z',
          end: '2026-03-04T00:00:00Z',
          progress: 25,
        },
      ],
      dependencies: [],
    };

    const cloned = cloneScheduleConfig(config);
    expect(cloned).not.toBe(config);
    expect(cloned.resources[0]?.metadata?.format).toBe(formatter);

    const json = serializeScheduleConfig(config);
    const parsed = parseScheduleConfig(json);
    expect(parsed.id).toBe('ops-schedule');
    expect(parsed.resources[0]?.metadata?.format).toBeUndefined();
    expect(parsed.tasks[0]?.title).toBe('Milestone Kickoff');
  });

  it('rejects unsupported versions, malformed structures, and prototype pollution keys', () => {
    expect(() => parseScheduleConfig('not valid json')).toThrow(ScheduleConfigError);
    expect(() => parseScheduleConfig({ schemaVersion: 2, resources: [], tasks: [] })).toThrow(ScheduleConfigError);
    expect(() => parseScheduleConfig({ schemaVersion: 1, resources: 'bad', tasks: [] })).toThrow(ScheduleConfigError);
    expect(() =>
      parseScheduleConfig('{"schemaVersion":1,"resources":[],"tasks":[],"__proto__":{"polluted":true}}')
    ).toThrow(ScheduleConfigError);
    expect(() =>
      parseScheduleConfig({
        schemaVersion: 1,
        resources: [{ id: 'r1', label: 'Team' }],
        tasks: [{ id: 't1', resourceId: 'missing', title: 'Bad', start: '2026-03-01', end: '2026-03-02' }],
      })
    ).toThrow(ScheduleConfigError);
  });

  it('is safe to import in a Node SSR environment without DOM globals', async () => {
    const mod = await import('../src/index.js');
    expect(typeof mod.computeScheduleLayout).toBe('function');
    expect(typeof mod.computeCriticalPath).toBe('function');
    expect(typeof mod.generateTimeTicks).toBe('function');
    expect(typeof mod.PallattuSchedule).toBe('function');
    expect(typeof mod.ensureScheduleStyles).toBe('function');
    expect(typeof mod.ScheduleHistoryStack).toBe('function');
    expect(mod.defaultScheduleMessages.day).toBe('Day');
    expect(() => mod.ensureScheduleStyles()).not.toThrow();
  });
});
