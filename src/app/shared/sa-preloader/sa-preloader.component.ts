// SYNCED FROM taliferro-ui/preloader-component - edit it there, then run
// taliferro-ui/preloader-component/sync.sh.
//
// The one 16Ahead loading animation (Claude Design handoff
// "design_handoff_16ahead_preloader", "One tick ahead", Ty 2026-12-05):
// 16 ticks, a wave of light sweeping clockwise, and the blue tick always one
// step ahead of it. Pure CSS (transform/opacity), honours reduced motion,
// follows the app's Light/Dark choice (data-theme / .dark) or the system.
//
//   <sa-preloader mode="overlay" [active]="loading" status="Loading your contacts…" />
//   <sa-preloader mode="inline" status="Working on it…" detail="Drafting your follow-ups" />
//   <sa-preloader mode="spinner" />            (buttons and small spots: 1.25em, text colour; inside a button the lead tick follows the text colour too)
//   <sa-preloader mode="skeleton" [lines]="3" />
//   <sa-preloader mode="overlay" [step]="3" [total]="7" status="Drafting your follow-ups" />
//
// Overlay timing: shows only after 300ms (no flash on quick loads), stays at
// least 600ms once shown, fades out over 0.4s.
import { NgTemplateOutlet } from '@angular/common';
import { Component, Input, OnDestroy, ViewEncapsulation, signal } from '@angular/core';

export type SaPreloaderMode = 'overlay' | 'inline' | 'spinner' | 'mark' | 'skeleton';

const TICKS = Array.from( { length: 16 }, ( _, i ) => i );

@Component( {
  selector: 'sa-preloader',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  host: { '[class.sa-host]': 'true', '[class.sa-host--block]': "mode === 'overlay' || mode === 'inline' || mode === 'skeleton'" },
  template: `
    @if ( mode === 'overlay' ) {
      @if ( rendered() ) {
        <div class="sa-overlay" [class.is-shown]="shown()" [class.is-done]="leaving()" [class.sa-overlay--contained]="contained" role="status" aria-live="polite" [attr.aria-label]="ariaLabel">
          <ng-container *ngTemplateOutlet="markTpl; context: { size: size || 170, number: true }" />
          <div class="sa-word">16Ahead</div>
          @if ( hasProgress ) { <div class="sa-step">Step {{ step }} of {{ total }}</div> }
          <div class="sa-status">{{ status || 'Loading…' }}</div>
        </div>
      }
    } @else if ( mode === 'inline' ) {
      <div class="sa-inline" role="status" aria-live="polite" [attr.aria-label]="ariaLabel">
        <ng-container *ngTemplateOutlet="markTpl; context: { size: size || 44, number: true }" />
        <div class="sa-inline__text">
          <b>{{ status || 'Working on it…' }}</b>
          @if ( hasProgress ) { <small>Step {{ step }} of {{ total }}{{ detail ? ' · ' + detail : '' }}</small> }
          @else if ( detail ) { <small>{{ detail }}</small> }
        </div>
      </div>
    } @else if ( mode === 'skeleton' ) {
      <div class="sa-skel-group" role="status" aria-label="Loading" aria-busy="true">
        @for ( w of skeletonWidths; track $index ) { <div class="sa-skel" [style.width.%]="w"></div> }
      </div>
    } @else if ( mode === 'mark' ) {
      <span role="img" [attr.aria-label]="ariaLabel"><ng-container *ngTemplateOutlet="markTpl; context: { size: size || 64, number: true }" /></span>
    } @else {
      <span class="sa-spinner" role="status" [attr.aria-label]="ariaLabel"><ng-container *ngTemplateOutlet="markTpl; context: { size: size || 0, number: false }" /></span>
    }

    <ng-template #markTpl let-size="size" let-number="number">
      <span class="sa-mark" [class.is-progress]="hasProgress" [class.sa-mark--plain]="!number"
        [style.--s]="size ? size + 'px' : null" [style.--done]="doneTicks" aria-hidden="true">
        @for ( i of ticks; track i ) { <i class="t" [class.on]="hasProgress && i < doneTicks" [style.--i]="i"></i> }
        <span class="lead"><i></i></span>
        @if ( number ) { <span class="n">16</span> }
      </span>
    </ng-template>
  `,
  imports: [NgTemplateOutlet],
  styles: [ `
:root{--sa-ink:#111318;--sa-blue:#2F6BFF;--sa-bg:#F3F4F7;--sa-sub:#5E6270;--sa-card:#fff;--sa-line:#E6E8EE;--sa-dur:1.6s}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]):not(.light){--sa-ink:#F4F5F8;--sa-blue:#5B8CFF;--sa-bg:#0E0F14;--sa-sub:#A3A7B3;--sa-card:#17181F;--sa-line:#262833}}
:root[data-theme="dark"],:root.dark{--sa-ink:#F4F5F8;--sa-blue:#5B8CFF;--sa-bg:#0E0F14;--sa-sub:#A3A7B3;--sa-card:#17181F;--sa-line:#262833}
.sa-host{display:inline-block;vertical-align:middle}
.sa-host--block{display:block}
.sa-mark{--s:160px;position:relative;display:inline-block;flex:0 0 auto;width:var(--s);height:var(--s);color:var(--sa-ink);vertical-align:middle}
.sa-mark .t{position:absolute;left:50%;top:50%;width:calc(var(--s)*.075);height:calc(var(--s)*.15);margin:calc(var(--s)*-.075) 0 0 calc(var(--s)*-.0375);border-radius:99px;background:currentColor;transform:rotate(calc(var(--i)*22.5deg)) translateY(calc(var(--s)*-.38));opacity:.16;animation:sa-wave var(--sa-dur) linear infinite;animation-delay:calc(var(--i)*var(--sa-dur)/16 - var(--sa-dur))}
@keyframes sa-wave{0%{opacity:1}55%{opacity:.16}100%{opacity:.16}}
.sa-mark .lead{position:absolute;inset:0;animation:sa-lead var(--sa-dur) steps(16) infinite;transform:rotate(22.5deg)}
.sa-mark .lead i{position:absolute;left:50%;top:50%;width:calc(var(--s)*.075);height:calc(var(--s)*.15);margin:calc(var(--s)*-.075) 0 0 calc(var(--s)*-.0375);border-radius:99px;background:var(--sa-blue);transform:translateY(calc(var(--s)*-.38));box-shadow:0 0 calc(var(--s)*.08) color-mix(in srgb,var(--sa-blue) 60%,transparent)}
@keyframes sa-lead{from{transform:rotate(22.5deg)}to{transform:rotate(382.5deg)}}
.sa-mark .n{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:800 calc(var(--s)*.27)/1 Inter,system-ui,sans-serif;letter-spacing:-.04em;animation:sa-breathe calc(var(--sa-dur)*2) ease-in-out infinite}
@keyframes sa-breathe{0%,100%{transform:scale(1)}50%{transform:scale(.94)}}
.sa-mark.is-progress .t{animation:none;opacity:.16;transition:opacity .3s}
.sa-mark.is-progress .lead{animation:none;transform:rotate(calc((var(--done,0) + 1)*22.5deg));transition:transform .45s cubic-bezier(.2,.8,.2,1)}
.sa-mark.is-progress .t.on{opacity:1}
.sa-overlay{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:34px;background:var(--sa-bg);color:var(--sa-ink);font-family:Inter,system-ui,sans-serif;opacity:0;transition:opacity .4s}
.sa-overlay.is-shown{opacity:1}
.sa-overlay.is-done{opacity:0;pointer-events:none}
.sa-overlay--contained{position:absolute;z-index:5}
.sa-overlay .sa-word{font-weight:700;font-size:20px;letter-spacing:-.01em;margin-top:-10px}
.sa-status{min-height:28px;line-height:28px;padding:0 24px;text-align:center;font-size:18px;color:var(--sa-sub)}
.sa-step{font-size:14px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--sa-blue);margin-bottom:-22px}
.sa-inline{display:flex;align-items:center;gap:16px;background:var(--sa-card);border:1px solid var(--sa-line);border-radius:22px;padding:18px 20px;color:var(--sa-ink);font-family:Inter,system-ui,sans-serif;text-align:left}
.sa-inline__text{min-width:0}
.sa-inline b{display:block;font-size:16px;font-weight:700}
.sa-inline small{display:block;font-size:14px;color:var(--sa-sub);margin-top:2px}
.sa-spinner{display:inline-flex;align-items:center;justify-content:center;line-height:0;vertical-align:middle}
.sa-spinner .sa-mark{--s:1.25em;color:currentColor}
button .sa-mark--plain .lead i,.btn .sa-mark--plain .lead i,[role="button"] .sa-mark--plain .lead i{background:currentColor;box-shadow:none}
.sa-skel-group{display:flex;flex-direction:column;gap:12px}
.sa-skel{height:14px;border-radius:8px;background:linear-gradient(90deg,var(--sa-line) 0%,color-mix(in srgb,var(--sa-line) 40%,var(--sa-card)) 50%,var(--sa-line) 100%);background-size:200% 100%;animation:sa-shim 1.4s linear infinite}
@keyframes sa-shim{to{background-position:-200% 0}}
@media (prefers-reduced-motion:reduce){
 .sa-mark .t{animation:none;opacity:.35}.sa-mark .lead{animation:none}.sa-mark .n{animation:none}
 .sa-skel{animation:none}.sa-overlay{transition:none}
}
  ` ],
} )
export class SaPreloaderComponent implements OnDestroy {
  @Input() mode: SaPreloaderMode = 'spinner';
  /** Main line (overlay status, inline bold line). */
  @Input() status = '';
  /** Inline only: the one-line detail under the main line. */
  @Input() detail = '';
  /** Known progress: step N of total. The ring fills round(step / total × 16) ticks. */
  @Input() step: number | null = null;
  @Input() total: number | null = null;
  /** Mark size in px (overlay 170, inline 44, mark 64, spinner 1.25em by default). */
  @Input() size: number | null = null;
  /** Skeleton only: how many lines. */
  @Input() lines = 3;
  /** Overlay only: cover the nearest positioned parent instead of the whole window. */
  @Input() contained = false;

  readonly ticks = TICKS;
  readonly rendered = signal( false );
  readonly shown = signal( false );
  readonly leaving = signal( false );

  private isActive = false;
  private shownAt = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];

  /** Overlay only: true while loading. Handles the 300ms delay, 600ms minimum and 0.4s fade. */
  @Input() set active( value: boolean | null | undefined ) {
    const next = value !== false;
    if ( next === this.isActive && this.rendered() === next ) return;
    this.isActive = next;
    this.clearTimers();
    if ( next ) {
      this.leaving.set( false );
      if ( this.shown() ) return;
      this.rendered.set( true );
      this.later( () => { this.shown.set( true ); this.shownAt = Date.now(); }, 300 );
    } else if ( this.shown() ) {
      const wait = Math.max( 0, 600 - ( Date.now() - this.shownAt ) );
      this.later( () => {
        this.leaving.set( true );
        this.later( () => { this.rendered.set( false ); this.shown.set( false ); this.leaving.set( false ); }, 400 );
      }, wait );
    } else {
      this.rendered.set( false );
    }
  }

  constructor() {
    // Default: active (so <sa-preloader mode="overlay" /> on its own just shows).
    this.active = true;
  }

  get hasProgress(): boolean {
    return !!this.total && this.total > 0 && this.step !== null && this.step !== undefined;
  }

  get doneTicks(): number {
    if ( !this.hasProgress ) return 0;
    return Math.max( 0, Math.min( 16, Math.round( ( Number( this.step ) / Number( this.total ) ) * 16 ) ) );
  }

  get ariaLabel(): string {
    return this.hasProgress ? `Step ${ this.step } of ${ this.total }` : ( this.status || 'Loading' );
  }

  get skeletonWidths(): number[] {
    const pattern = [60, 100, 85, 92, 70];
    return Array.from( { length: Math.max( 1, this.lines || 1 ) }, ( _, i ) => pattern[i % pattern.length] );
  }

  ngOnDestroy(): void {
    this.clearTimers();
  }

  private later( fn: () => void, ms: number ): void {
    this.timers.push( setTimeout( fn, ms ) );
  }

  private clearTimers(): void {
    this.timers.forEach( clearTimeout );
    this.timers = [];
  }
}
