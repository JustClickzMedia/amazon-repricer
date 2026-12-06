import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Accessibility statement (docs/ACCESSIBILITY.md §6). Public: no sign-in needed. */
@Component({
  selector: 'app-accessibility',
  imports: [RouterLink],
  template: `
    <main id="main-content" class="content statement">
      <h1>Accessibility at RepriceRight</h1>
      <p>RepriceRight is committed to being usable by everyone, including people with disabilities. We aim to meet the Web Content Accessibility Guidelines (WCAG) 2.2, Level AA.</p>
      <h2>What we do</h2>
      <p>We build with accessibility in mind and test with automated tools (axe-core in every build, in light and dark mode and on narrow screens), keyboard-only use and screen readers. We review the app regularly.</p>
      <h2>Known limitations</h2>
      <p>None known as of December 4, 2026. A manual screen-reader review is still scheduled.</p>
      <h2>Need help or found a problem?</h2>
      <p>Email <a href="mailto:kennethseller07@gmail.com?subject=RepriceRight%20accessibility">kennethseller07&#64;gmail.com</a>. Tell us the page and what happened. We reply within 2 business days and will provide the information another way while we fix it.</p>
      <p class="muted small">Last reviewed: December 4, 2026.</p>
      <p><a routerLink="/">Back to the app</a></p>
    </main>
  `,
})
export class AccessibilityPage {}
