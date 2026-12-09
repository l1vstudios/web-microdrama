const FAST_H3_STEPS = 8;

/** The video status API exposes job progress, not the GPU's exact denoising step. */
export function minimaxSamplingProgress(status?: 'queued' | 'in_progress' | 'completed', progress?: number, actualStep?: number, actualTotal?: number) {
  if (status === 'completed') return { step: FAST_H3_STEPS, total: FAST_H3_STEPS, percent: 100, estimated: false };
  if (status === 'in_progress' && Number.isInteger(actualStep) && Number.isInteger(actualTotal) && actualTotal! > 0 && actualStep! >= 0 && actualStep! <= actualTotal!) {
    return { step: actualStep!, total: actualTotal!, percent: actualStep! / actualTotal! * 100, estimated: false };
  }
  if (status !== 'in_progress' || !Number.isFinite(progress) || (progress ?? 0) <= 0) {
    return { step: 0, total: FAST_H3_STEPS, percent: 0, estimated: false };
  }
  const percent = Math.max(0, Math.min(100, progress!));
  return { step: Math.floor(percent * FAST_H3_STEPS / 100), total: FAST_H3_STEPS, percent, estimated: true };
}
