import { Component, input } from '@angular/core';

/**
 * RepriceRight logo (owner-supplied artwork, self-hosted in /brand). Two
 * versions: the dark one has light lettering. Only one is displayed (CSS by
 * data-theme / prefers-color-scheme), so a screen reader hears the name once.
 */
@Component({
  selector: 'app-brand-logo',
  template: `
    <img class="brand-logo logo-light" src="brand/logo-72.png" srcset="brand/logo-72.png 1x, brand/logo-112.png 2x"
      [attr.width]="width()" [attr.height]="height()" alt="RepriceRight" [style.height.px]="height()" [style.width]="'auto'" />
    <img class="brand-logo logo-dark" src="brand/logo-dark-72.png" srcset="brand/logo-dark-72.png 1x, brand/logo-dark-112.png 2x"
      [attr.width]="width()" [attr.height]="height()" alt="RepriceRight" [style.height.px]="height()" [style.width]="'auto'" />
  `,
})
export class BrandLogo {
  readonly height = input(44);
  /** Intrinsic aspect ratio of the artwork (2117 × 667) keeps layout stable while loading. */
  protected width(): number {
    return Math.round((this.height() * 2117) / 667);
  }
}
