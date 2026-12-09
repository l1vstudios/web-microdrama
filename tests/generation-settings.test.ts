import { expect, test } from 'bun:test';
import { defaultAspectRatioForPrompt, resolveAspectRatio } from '../src/generation-settings';

test('shot image and video controls default to 9:16 even when a legacy prompt mentions 16:9 first', () => {
  const legacy = 'Character master uses 16:9. Storyboard sheet uses 16:9. Video is 9:16.';
  expect(defaultAspectRatioForPrompt('shot:3', legacy)).toBe('9:16');
  expect(resolveAspectRatio({ aspectRatio: '16:9' }, '9:16', false, true)).toBe('9:16');
  expect(resolveAspectRatio({ aspectRatio: '16:9', ratioSelected: true }, '9:16', false, true)).toBe('16:9');
});

test('character master sheet keeps its stated 16:9 default', () => {
  const ratio = defaultAspectRatioForPrompt('asset:CHAR_DIAN_01:0', 'Five-view master sheet 16:9');
  expect(ratio).toBe('16:9');
  expect(resolveAspectRatio({}, ratio, true, false)).toBe('16:9');
});
