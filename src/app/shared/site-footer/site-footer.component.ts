// SYNCED FROM taliferro-ui/site-footer-component - edit it there, then run
// taliferro-ui/site-footer-component/sync.sh.
import { CommonModule } from '@angular/common';
import { Component, Input, ViewEncapsulation } from '@angular/core';

import { FOOTER_CONTENT, FOOTER_GROUPS } from './site-footer.model';

/**
 * The 16Ahead footer, the same in every web product except Find (Ty,
 * 2026-11-22; design_handoff_16ahead_footer). Desktop: the brand column and
 * four columns (Intelligence, Grow, Create, Company), then the legal bar.
 * Phones: the brand, Book a consultation, the four groups as accordions (one
 * open at a time), Email support / Call us, the address, legal pills.
 * Plain links, always in the page, so search engines can follow them.
 *
 * Anything between the tags (an app's own Help, About, Pricing links) goes in
 * the Company column. [build] shows a build string in the bottom bar.
 * Its styles are site-footer.component.css and its content site-footer.model.ts,
 * shared with the static sites (static/site-footer.static.ts); synced, so no package release is needed;
 * it uses the app's light/dark switch (html.dark / data-theme / the OS).
 */
@Component( {
  selector: 'app-site-footer',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './site-footer.component.html',
  encapsulation: ViewEncapsulation.None,
  styleUrl: './site-footer.component.css',
} )
export class SiteFooterComponent {
  /** A build string for the bottom bar (e.g. "v2026.11.22-build.1 · 999b4ab"); hidden when empty. */
  @Input() build = '';

  readonly company = FOOTER_CONTENT.company;
  readonly groups = FOOTER_GROUPS;
  readonly phoneHref = FOOTER_CONTENT.phoneHref;
  readonly mapsHref = FOOTER_CONTENT.mapsHref;
  readonly consultHref = FOOTER_CONTENT.consultHref;
  readonly careers = FOOTER_CONTENT.careers;
  readonly legal = FOOTER_CONTENT.legal;
  readonly year = new Date().getFullYear();
  readonly street = FOOTER_CONTENT.street;
  readonly city = FOOTER_CONTENT.city;

  /** Phones: the one open group ('' = all closed). Ignored on wider screens, where every column shows. */
  open = '';

  toggle ( id: string ): void {
    this.open = this.open === id ? '' : id;
  }
}
