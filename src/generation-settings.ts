import { useEffect, useState } from 'react';

export function imageResolutionOptions(aspectRatio: string): { value: string; label: string }[] {
  switch (aspectRatio) {
    case '1:1':
      return [
        { value: '1024x1024', label: '1024×1024 · 1K Standard' },
        { value: '512x512', label: '512×512 · Cepat' },
        { value: '768x768', label: '768×768 · Medium' },
      ];
    case '9:16':
      return [
        { value: '1024x1792', label: '1024×1792 · Vertikal HD' },
        { value: '768x1344', label: '768×1344 · Vertikal SD' },
        { value: '1024x1024', label: '1024×1024 · Square' },
      ];
    case '16:9':
      return [
        { value: '1792x1024', label: '1792×1024 · Horizontal HD' },
        { value: '1344x768', label: '1344×768 · Horizontal SD' },
        { value: '1024x1024', label: '1024×1024 · Square' },
      ];
    case '4:3':
      return [
        { value: '1024x768', label: '1024×768 · Standard' },
        { value: '1536x1152', label: '1536×1152 · HD' },
      ];
    case '3:4':
      return [
        { value: '768x1024', label: '768×1024 · Standard' },
        { value: '1152x1536', label: '1152×1536 · HD' },
      ];
    default:
      return [{ value: '1024x1024', label: '1024×1024' }];
  }
}

export type GenerationSettings = {
  aspectRatio: string;
  ratioSelected?: boolean;
  resolution: '720p' | '1080p';
  h3Crf: 18 | 20 | 23;
  h3Seed: string;
  imageSize: '1K';
  imageResolution: string;
  manualFlowMasters: boolean;
};

const eventName = 'drado:generation-settings';

export function defaultAspectRatioForPrompt(targetId: string, prompt: string): string {
  return targetId.startsWith('shot:') ? '9:16' : prompt.match(/\b(?:9:16|16:9|1:1|4:3|3:4)\b/)?.[0] || '9:16';
}

export function resolveAspectRatio(value: { aspectRatio?: string; ratioSelected?: boolean }, fallback: string, master: boolean, shot: boolean): string {
  const allowed = master ? ['1:1', '9:16', '16:9', '4:3', '3:4'] : ['9:16', '16:9'];
  if (shot && !value.ratioSelected) return '9:16';
  return value.aspectRatio && allowed.includes(value.aspectRatio) ? value.aspectRatio : allowed.includes(fallback) ? fallback : '9:16';
}

function read(key: string, fallback: string, master: boolean, shot: boolean): GenerationSettings {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}');
    const aspectRatio = resolveAspectRatio(value, fallback, master, shot);
    const resolution = value.resolution === '1080p' ? '1080p' : '720p';
    const validSizes = imageResolutionOptions(aspectRatio).map(o => o.value);
    const imageResolution = typeof value.imageResolution === 'string' && validSizes.includes(value.imageResolution)
      ? value.imageResolution
      : validSizes[0] || '1024x1024';
    return { aspectRatio, ratioSelected: Boolean(value.ratioSelected), resolution, h3Crf: [18, 20, 23].includes(value.h3Crf) ? value.h3Crf : 18, h3Seed: typeof value.h3Seed === 'string' ? value.h3Seed : '', imageSize: '1K', imageResolution, manualFlowMasters: value.manualFlowMasters === true };
  } catch {
    const aspectRatio = (master ? ['1:1', '9:16', '16:9', '4:3', '3:4'] : ['9:16', '16:9']).includes(fallback) ? fallback : '9:16';
    const imageResolution = imageResolutionOptions(aspectRatio)[0]?.value || '1024x1024';
    return { aspectRatio, resolution: '720p', h3Crf: 18, h3Seed: '', imageSize: '1K', imageResolution, manualFlowMasters: false };
  }
}

export function useGenerationSettings(sessionId: string, messageId: string, targetId: string, fallback: string, master: boolean) {
  const key = `drado.generate.${sessionId}.${messageId}.${targetId}`;
  const shot = targetId.startsWith('shot:');
  const [settings, setSettings] = useState(() => read(key, fallback, master, shot));

  useEffect(() => {
    const refresh = () => setSettings(read(key, fallback, master, shot));
    const changed = (event: Event) => { if ((event as CustomEvent<string>).detail === key) refresh(); };
    const stored = (event: StorageEvent) => { if (event.key === key || event.key === null) refresh(); };
    refresh();
    window.addEventListener(eventName, changed);
    window.addEventListener('storage', stored);
    return () => {
      window.removeEventListener(eventName, changed);
      window.removeEventListener('storage', stored);
    };
  }, [key, fallback, master, shot]);

  function update(patch: Partial<GenerationSettings>) {
    let next = { ...settings, ...patch, ...(patch.aspectRatio ? { ratioSelected: true } : {}) };
    if (patch.aspectRatio && patch.aspectRatio !== settings.aspectRatio) {
      const validSizes = imageResolutionOptions(patch.aspectRatio).map(o => o.value);
      if (!validSizes.includes(next.imageResolution)) {
        next.imageResolution = validSizes[0] || '1024x1024';
      }
    }
    setSettings(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(eventName, { detail: key }));
    } catch {
      /* Controls still work when browser storage is unavailable. */
    }
  }

  return { settings, update };
}
