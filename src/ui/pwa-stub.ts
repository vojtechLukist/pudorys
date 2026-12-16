// Náhrada za virtual:pwa-register v buildu pro artifact (bez service workeru).
export function registerSW(_opts?: unknown): (reload?: boolean) => Promise<void> {
  return async () => {};
}
