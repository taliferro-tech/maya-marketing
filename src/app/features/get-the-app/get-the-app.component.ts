import { CommonModule } from '@angular/common';
import { Component, Input, OnInit, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Observable, firstValueFrom } from 'rxjs';
import {
  GET_THE_APP_PRODUCTS,
  GET_THE_APP_STEPS,
  TODD_SUITE,
  GetTheAppProduct,
  GetTheAppProductKey,
  appStoreUrl,
  getTheAppFaqs,
  isLiveOnAppStore,
} from '@taliferro/ui/platform/get-the-app.model';
import { WriteAccessService, WriteAccessState } from '../../services/write-access.service';
import { WebCheckoutService } from '../../shared/write-access/web-checkout.service';
import { WriteAccessPromptService } from '../../shared/write-access/write-access-prompt.service';
import { SiteFooterComponent } from '../../shared/site-footer/site-footer.component';

/**
 * /pricing - "Browse free, create with the app." Same page on every TODD
 * web app; all wording, prices and App Store ids come from
 * @taliferro/ui/platform/get-the-app.model.ts. The App Store button shows
 * "Coming soon" until Apple's lookup finds the app live, then links to it -
 * no code change on launch day.
 */
@Component( {
  selector: 'app-get-the-app',
  standalone: true,
  imports: [SiteFooterComponent, CommonModule, RouterModule],
  templateUrl: './get-the-app.component.html',
  styleUrl: './get-the-app.component.css',
} )
export class GetTheAppComponent implements OnInit {
  /** Set by the route's `data.product`, or directly. */
  @Input() productKey: GetTheAppProductKey = 'maya';

  private readonly route = inject( ActivatedRoute );
  private readonly title = inject( Title );
  private readonly writeAccess = inject( WriteAccessService );
  private readonly prompts = inject( WriteAccessPromptService );
  private readonly checkout = inject( WebCheckoutService );

  product!: GetTheAppProduct;
  readonly steps = GET_THE_APP_STEPS;
  faqs = getTheAppFaqs( GET_THE_APP_PRODUCTS.maya );
  state$!: Observable<WriteAccessState>;
  isLive = false;
  appStoreLink = '';
  readonly suite = TODD_SUITE;
  /** Already on TODD Suite (checked once signed in). */
  hasSuite = false;

  async ngOnInit (): Promise<void> {
    const key = ( this.route.snapshot.data['product'] as GetTheAppProductKey | undefined ) || this.productKey;
    this.product = GET_THE_APP_PRODUCTS[key];
    this.faqs = getTheAppFaqs( this.product );
    this.state$ = this.writeAccess.state( key );
    this.title.setTitle( `Pricing — ${this.product.shortName} | 16Ahead` );
    this.isLive = await isLiveOnAppStore( this.product );
    this.appStoreLink = this.isLive ? appStoreUrl( this.product ) : '';
    // Prerendered pages have no browser session; signed out there's nothing to check.
    if ( typeof window !== 'undefined' && ( await firstValueFrom( this.state$ ) ) !== 'signedOut' ) {
      this.hasSuite = await this.checkout.hasAccess( TODD_SUITE.key );
    }
  }

  /** TODD Suite through the shared prompt: sign in first, then Stripe in a new tab. */
  async getSuite (): Promise<void> {
    const state = await firstValueFrom( this.state$ );
    this.prompts.open( state === 'signedOut' ?
      { state: 'signedOut', action: `get ${ TODD_SUITE.name }` } :
      { state: 'browsing', action: `get ${ TODD_SUITE.name }`, plan: 'suite' } );
  }
}
