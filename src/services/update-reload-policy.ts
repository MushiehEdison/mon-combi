export const MINIMUM_BACKGROUND_DURATION_MS = 10_000;

export function hasMinimumBackgroundDuration(
  backgroundedAt: number | null,
  resumedAt: number,
): boolean {
  return backgroundedAt !== null
    && resumedAt - backgroundedAt >= MINIMUM_BACKGROUND_DURATION_MS;
}
