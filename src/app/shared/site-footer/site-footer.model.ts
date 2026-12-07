// SYNCED FROM taliferro-ui/site-footer-component - edit it there.
/**
 * What the 16Ahead footer shows: the app groups, contact details and legal
 * links. One file for both renderings: the Angular component
 * (site-footer.component.ts) and the static sites' tt/site-footer.js
 * (static/site-footer.static.ts), so a change here reaches every page.
 */
import { MENU_COMPANY, MENU_PRODUCTS, ProductKey } from '@taliferro/ui/platform/universal-menu.model';

/** One app in the footer: name and link from MENU_PRODUCTS, icon from the brand set. */
export interface FooterApp {
  key: ProductKey;
  label: string;
  url: string;
  icon: string;
}

export interface FooterGroup {
  id: string;
  title: string;
  description: string;
  apps: FooterApp[];
}

/** Brand icon file for each app (assets/brand/products/png/{light,dark}/<file>-64.png). */
const ICON_FILES: Partial<Record<ProductKey, string>> = {
  'ask-todd': '02-general-assistant', maya: '03-marketing-assistant', network: '04-network', outreach: '05-outreach',
  moves: '06-moves', docs: '07-docs', pulse: '08-pulse', social: '09-social', 'lead-vault': '10-lead-vault',
  find: '11-find', sayit: '12-sayit', 'email-creator': '13-email-creator', 'image-creator': '14-image-creator',
  'email-signature': '15-email-signature', market: '16-store',
};

/** The groups, in the apps page's order (design_handoff_16ahead_footer). */
const GROUPS: { id: string; title: string; description: string; keys: ProductKey[] }[] = [
  { id: 'intelligence', title: 'Intelligence', description: 'Ask, plan and decide', keys: ['ask-todd', 'maya', 'find', 'moves', 'pulse'] },
  { id: 'grow', title: 'Grow', description: 'Relationships, leads and outreach', keys: ['network', 'lead-vault', 'outreach', 'social', 'sayit', 'market'] },
  { id: 'create', title: 'Create', description: 'Documents, email and images', keys: ['docs', 'email-creator', 'email-signature', 'image-creator'] },
];

export const FOOTER_GROUPS: FooterGroup[] = GROUPS.map( ( group ) => ( {
  id: group.id,
  title: group.title,
  description: group.description,
  apps: group.keys
    .map( ( key ) => MENU_PRODUCTS.find( ( product ) => product.key === key ) )
    .filter( ( product ): product is NonNullable<typeof product> => !!product )
    .map( ( product ) => ( { key: product.key, label: product.label, url: product.url, icon: ICON_FILES[product.key] || '01-16ahead' } ) ),
} ) );

const CONSULT_BODY = 'Hi Taliferro Tech,\n\nOur business: \nWork we want off our plate: \nTools we use today: \n';

/**
 * The office line: the street (with any suite) over "City, ST ZIP".
 * "9030 35th Ave SW, Suite 100, Seattle, WA 98126" (the mailing address,
 * Ty 2026-12-06) shows "9030 35th Ave SW, Suite 100" over "Seattle, WA 98126".
 * A bare "Seattle, WA" shows as itself over "Office".
 */
function addressLines ( address: string ): { street: string; city: string; } {
  const parts = address.split( /,\s*/ );
  if ( parts.length < 3 ) return { street: address, city: 'Office' };
  return { street: parts.slice( 0, -2 ).join( ', ' ), city: parts.slice( -2 ).join( ', ' ) };
}

export const FOOTER_CONTENT = {
  company: MENU_COMPANY,
  phoneHref: 'tel:+1' + MENU_COMPANY.phone.replace( /\D/g, '' ),
  mapsHref: 'https://maps.google.com/?q=' + encodeURIComponent( MENU_COMPANY.address ),
  consultHref: 'mailto:info@taliferro.tech?subject=Consultation&body=' + encodeURIComponent( CONSULT_BODY ),
  careers: MENU_COMPANY.links.find( ( link ) => /careers/i.test( link.label ) ),
  legal: MENU_COMPANY.links.filter( ( link ) => !/careers/i.test( link.label ) ),
  ...addressLines( MENU_COMPANY.address ),
};
