import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { APP_CONFIG, parseAppConfig } from './app/core/app-config';

async function start(): Promise<void> {
  try {
    const response = await fetch('/config.json', { cache: 'no-store' });
    const config = parseAppConfig(await response.json());
    await bootstrapApplication(App, {
      ...appConfig,
      providers: [...appConfig.providers, { provide: APP_CONFIG, useValue: config }],
    });
  } catch (error) {
    console.error(error);
    const box = document.createElement('div');
    box.className = 'boot-error';
    box.textContent =
      'The app is not configured. Run "npm run config -w apps/web" with SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY set.';
    document.body.appendChild(box);
  }
}

void start();
