import { Component, DestroyRef, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { AuthService } from '../core/auth.service';

/**
 * Warns before idle sign-out (WCAG 2.2.1). Opens as an alert dialog with focus on
 * "Stay signed in"; Escape also keeps the session. The countdown is shown but not
 * re-announced every second.
 */
@Component({
  selector: 'app-idle-warning',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title id="idle-title">Still there?</h2>
    <mat-dialog-content>
      <p id="idle-desc">For your security you'll be signed out soon because of inactivity.</p>
      <p aria-hidden="true"><strong>{{ minutes() }}:{{ seconds() }}</strong> remaining</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button (click)="signOut()">Sign out now</button>
      <button mat-flat-button cdkFocusInitial (click)="stay()">Stay signed in</button>
    </mat-dialog-actions>
  `,
})
export class IdleWarningDialog {
  private readonly auth = inject(AuthService);
  private readonly ref = inject(MatDialogRef<IdleWarningDialog>);
  private readonly left = signal(this.auth.warningSeconds);
  protected readonly minutes = () => Math.floor(this.left() / 60).toString();
  protected readonly seconds = () => (this.left() % 60).toString().padStart(2, '0');

  constructor() {
    const timer = setInterval(() => this.left.update((s) => Math.max(0, s - 1)), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected stay(): void {
    this.ref.close('stay');
  }

  protected signOut(): void {
    this.ref.close('signout');
  }
}
