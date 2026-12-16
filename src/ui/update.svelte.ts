// Aktualizace PWA: zjištění nové verze, ruční kontrola a přepnutí na novou verzi.
import { registerSW } from 'virtual:pwa-register';

export const APP_VERSION = __APP_VERSION__;

class Updater {
  /** Stažená nová verze čeká na přepnutí. */
  ready = $state(false);
  checking = $state(false);
  private reg: ServiceWorkerRegistration | undefined;
  private apply: ((reload?: boolean) => Promise<void>) | undefined;

  start() {
    this.apply = registerSW({
      immediate: true,
      onNeedRefresh: () => { this.ready = true; },
      onRegisteredSW: (_url, reg) => {
        this.reg = reg;
        // Kontrola při návratu do aplikace a pak jednou za hodinu.
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void reg?.update().catch(() => {}); });
        setInterval(() => void reg?.update().catch(() => {}), 60 * 60 * 1000);
      },
    });
  }

  /** Ručně zkontroluje novou verzi. Vrací true, když je nová verze připravená. */
  async check(): Promise<boolean> {
    this.checking = true;
    try {
      await this.reg?.update();
      // Nová verze se instaluje na pozadí, chvíli počkáme.
      for (let i = 0; i < 20 && !this.ready && (this.reg?.installing || i < 4); i++) await new Promise((r) => setTimeout(r, 300));
    } catch { /* offline */ }
    this.checking = false;
    return this.ready;
  }

  reload() { void this.apply?.(true); }
}

export const updater = new Updater();
