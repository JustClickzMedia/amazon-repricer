import { Injectable, effect, signal } from '@angular/core';

export type ThemeChoice = 'system' | 'light' | 'dark';
const KEY = 'repricer.theme';

function readStored(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

/** Light / dark / follow-system. Material 3 tokens switch via the CSS color-scheme. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly choice = signal<ThemeChoice>(readStored());

  constructor() {
    effect(() => {
      const choice = this.choice();
      document.documentElement.style.colorScheme = choice === 'system' ? 'light dark' : choice;
      // Lets CSS swap theme-specific images (the logo) for a manual choice as well as "system".
      document.documentElement.dataset['theme'] = choice;
      try {
        localStorage.setItem(KEY, choice);
      } catch {
        /* storage unavailable; the choice lasts for this visit only */
      }
    });
  }

  cycle(): void {
    const order: ThemeChoice[] = ['system', 'light', 'dark'];
    this.choice.set(order[(order.indexOf(this.choice()) + 1) % order.length] ?? 'system');
  }
}
