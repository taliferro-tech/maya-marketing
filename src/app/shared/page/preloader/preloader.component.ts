// SYNCED FROM taliferro-ui/preloader-component - edit it there, then run
// taliferro-ui/preloader-component/sync.sh.
//
// The app's existing <app-preloader> (same selector and inputs as before), now
// drawn with the one 16Ahead loading animation (<sa-preloader>, Claude Design
// "design_handoff_16ahead_preloader", 2026-12-05). Full screen by default,
// the on-page card with [inline]="true".
import { Component, Input, OnChanges, OnDestroy } from '@angular/core';

import { SaPreloaderComponent } from '../../sa-preloader/sa-preloader.component';

@Component( {
  selector: 'app-preloader',
  standalone: true,
  imports: [SaPreloaderComponent],
  template: `
    @if ( inline ) {
      @if ( isLoading && !autoHidden ) { <sa-preloader mode="inline" [status]="message || 'Loading…'" /> }
    } @else {
      <sa-preloader mode="overlay" [active]="isLoading && !autoHidden" [status]="message" />
    }
  `,
} )
export class PreloaderComponent implements OnChanges, OnDestroy {
  @Input() isLoading = false;
  @Input() message = '';
  /** Stops showing after this long even if the page never says it's done (null = never). */
  @Input() autoHideAfterMs: number | null = 15000;
  /** Kept so existing templates still compile; the 16Ahead mark replaces per-app branding. */
  @Input() brandName = '';
  @Input() brandSubtext = '';
  @Input() inline = false;

  autoHidden = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  ngOnChanges(): void {
    if ( this.timer ) { clearTimeout( this.timer ); this.timer = null; }
    this.autoHidden = false;
    // No timer while prerendering: it would hold the build-time render open.
    if ( this.isLoading && this.autoHideAfterMs && this.autoHideAfterMs > 0 && typeof window !== 'undefined' ) {
      this.timer = setTimeout( () => { this.autoHidden = true; }, this.autoHideAfterMs );
    }
  }

  ngOnDestroy(): void {
    if ( this.timer ) clearTimeout( this.timer );
  }
}
