import { describe, expect, it } from 'vitest';
import { jobKey } from './index';

describe('jobKey', () => {
  it('is deterministic per (version, step, format)', () => {
    expect(jobKey('cv1', 'render', 'story')).toBe('cv1.render.story');
    expect(jobKey('cv1', 'publish')).toBe('cv1.publish.default');
  });
  it('rejects unsafe parts', () => {
    expect(() => jobKey('a:b', 'render')).toThrow();
    expect(() => jobKey('a', 'render', 'x.y')).toThrow();
  });
});
