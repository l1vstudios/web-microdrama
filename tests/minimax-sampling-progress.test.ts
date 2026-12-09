import { expect, test } from 'bun:test';
import { minimaxSamplingProgress } from '../src/minimax-sampling-progress';

test('sampling display starts at zero and never invents progress when the server omits it', () => {
  expect(minimaxSamplingProgress()).toEqual({ step: 0, total: 8, percent: 0, estimated: false });
  expect(minimaxSamplingProgress('queued', 60).step).toBe(0);
  expect(minimaxSamplingProgress('in_progress', undefined).step).toBe(0);
  expect(minimaxSamplingProgress('in_progress', 0).step).toBe(0);
});

test('sampling display marks percentage-based steps as estimates until completion', () => {
  expect(minimaxSamplingProgress('in_progress', 25)).toEqual({ step: 2, total: 8, percent: 25, estimated: true });
  expect(minimaxSamplingProgress('in_progress', 99).step).toBe(7);
  expect(minimaxSamplingProgress('completed', 0)).toEqual({ step: 8, total: 8, percent: 100, estimated: false });
});

test('actual GPU log steps take precedence over a stale API percentage', () => {
  expect(minimaxSamplingProgress('in_progress', 0, 2, 8)).toEqual({ step: 2, total: 8, percent: 25, estimated: false });
});
