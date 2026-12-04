import { inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { type CanActivateFn, Router } from '@angular/router';
import { filter, map, take } from 'rxjs';
import { AuthService } from './auth.service';

/** Waits for the stored session to load before deciding. */
function whenReady() {
  const auth = inject(AuthService);
  return toObservable(auth.ready).pipe(filter(Boolean), take(1), map(() => auth));
}

/** Signed in AND passed two-step verification (MFA is required for the owner). */
export const authGuard: CanActivateFn = () => {
  const router = inject(Router);
  return whenReady().pipe(
    map((auth) => {
      if (!auth.session()) return router.createUrlTree(['/login']);
      if (auth.mfa() !== 'verified') return router.createUrlTree(['/two-step']);
      return true;
    }),
  );
};

/** Signed in, but still needs to set up or enter a two-step code. */
export const mfaGuard: CanActivateFn = () => {
  const router = inject(Router);
  return whenReady().pipe(
    map((auth) => {
      if (!auth.session()) return router.createUrlTree(['/login']);
      if (auth.mfa() === 'verified') return router.createUrlTree(['/']);
      return true;
    }),
  );
};

export const guestGuard: CanActivateFn = () => {
  const router = inject(Router);
  return whenReady().pipe(map((auth) => (auth.session() ? router.createUrlTree(['/']) : true)));
};
