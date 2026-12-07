import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';

import { environment } from '../../../../environments/environment';
import { MayaStatusReport } from '../models/maya-status-report.models';
import { MayaContentSufficiency, MayaDeck, MayaDeckCritique, MayaEnrichedArgument, MayaKnownFacts, MayaPresentationStrategy } from '../models/maya-deck.models';

/** A question with a few likely answers, shown as option pills under the reply. */
export interface DirectorChoice {
  question: string;
  options: string[];
  /** The answer tapped, once there is one. */
  picked?: string;
}

export interface PublicMarketingDirectorMessage {
  id: string;
  role: 'user' | 'director';
  content: string;
  renderedContent?: string;
  /** Concise rationale for Maya's recommendation, separate from the answer. */
  why?: string;
  whyExpanded?: boolean;
  choices?: DirectorChoice[];
  /** The pills can still be tapped: the latest reply, until it's answered. */
  choicesOpen?: boolean;
  /** The user's reply made by tapping pills; the pills already show it, so it has no bubble. */
  fromChoices?: boolean;
}

export interface MayaPresentationRequirements {
  deckType?: string;
  audience?: string;
  objective?: string;
  supportingMaterial?: any[];
  company?: { name?: string; logo?: string };
  theme?: 'corporate' | 'minimal';
  accentColor?: string;
}

export interface MayaPresentationTurn {
  state: 'NEEDS_INFORMATION' | 'READY_TO_GENERATE';
  message: string;
  requirements: MayaPresentationRequirements;
  /** Full content-first deck, when Maya has completed planning. */
  deck?: MayaDeck;
  knownFacts?: MayaKnownFacts;
  contentSufficiency?: MayaContentSufficiency;
  strategy?: MayaPresentationStrategy;
  enrichedArgument?: MayaEnrichedArgument;
  critique?: MayaDeckCritique;
  deckPlan?: {
    title?: string;
    objective?: string;
    audience?: string;
    narrative?: string[];
    missingInformation?: string[];
    recommendedCompositions?: string[];
  };
}

export interface PublicMarketingDirectorSystemActionQuestion {
  questionText: string;
  questionType?: string;
  options?: string[];
  required?: boolean;
}

export type PublicMarketingDirectorSystemActionType =
  | 'create_document'
  | 'create_move'
  | 'create_survey'
  | 'create_response_flow'
  | 'send_email'
  | 'resolve_blocker';

export interface PublicMarketingDirectorSystemAction {
  type: PublicMarketingDirectorSystemActionType;
  title?: string;
  description?: string;
  summary?: string;
  body?: string;
  dueDate?: string;
  priority?: 'low' | 'medium' | 'high' | 'urgent' | null;
  ownerLabel?: string;
  question?: string;
  response?: string;
  category?: string;
  to?: string;
  /** resolve_blocker: the blocked item being settled. */
  actionId?: string;
  subject?: string;
  text?: string;
  html?: string;
  questions?: PublicMarketingDirectorSystemActionQuestion[];
}

interface PublicMarketingDirectorResponse {
  reply: string;
  why?: string;
  executionIntent: boolean;
  choices?: { question: string; options: string[]; }[];
  systemActions?: PublicMarketingDirectorSystemAction[];
}

// A single Move/action, carrying enough real detail for Maya to explain why
// it's blocked or what it delivered - not just its title. blockerNote and
// deliverableSummary/deliverableUrl are left undefined (not empty strings)
// when nothing was actually recorded, so the backend prompt can tell Maya to
// say so plainly instead of inventing a reason or a deliverable.
export interface MarketingDirectorMoveContextItem {
  /** The employee-action id, so Maya can settle a blocked item (resolve_blocker). */
  actionId?: string;
  title: string;
  status?: string;
  progress?: number;
  blocked?: boolean;
  blockerNote?: string;
  deliverableSummary?: string;
  deliverableUrl?: string;
}

export interface PublicMarketingDirectorWorkspaceContext {
  tenantId?: string;
  companyName?: string;
  companyDescription?: string;
  mission?: string;
  offerSummary?: string;
  operatorName?: string;
  accessModeLabel?: string;
  hasActivePlan?: boolean;
  // The saved master plan's own content, so Maya can reconcile moves/outcomes
  // against what the plan actually commits to instead of just knowing a plan
  // exists. Left undefined when there is no active plan.
  planTitle?: string;
  planGoals?: string[];
  planAudiences?: string[];
  planChannels?: string[];
  planCampaigns?: string[];
  planContentThemes?: string[];
  planKpis?: string[];
  planTimeline?: string;
  planRawText?: string;
  planUpdatedAt?: string | null;
  availableSystems?: string[];
  currentWorkItems?: MarketingDirectorMoveContextItem[];
  pendingApprovalItems?: MarketingDirectorMoveContextItem[];
  completedWorkItems?: MarketingDirectorMoveContextItem[];
  recentOutcomeSummary?: string;
  recentOutcomeDetails?: string;
  marketingKpis?: Array<{
    label: string;
    value: string;
    detail?: string;
  }>;
  weeklyGoals?: Array<{
    label: string;
    baseline: string;
    target: string;
    status?: string;
  }>;
  toddHandoff?: {
    owner: string;
    summary: string;
    nextActions: string[];
    routes?: string[];
  } | null;
  emailContext?: {
    subject: string;
    bodyText: string;
    recipientName?: string;
    recipientCompany?: string;
  } | null;
}

export interface PublicMarketingDirectorEmailContext {
  subject: string;
  bodyText: string;
  recipientName?: string;
  recipientCompany?: string;
  /** Which email and whose workspace, so the sender can read this
   *  conversation in Outreach > Conversations (2026-11-01). */
  emailId?: string;
  tenantId?: string;
}

export type PublicMarketingDirectorAccessMode =
  | 'free'
  | 'suite';

@Injectable( {
  providedIn: 'root'
} )
export class PublicMarketingDirectorService {
  // Questions asked in this tab, kept across reloads. The backend answers the
  // first ones with its stronger model and later ones with the cheaper one.
  private static readonly TURN_KEY = 'maya-advice-turns';
  private turns = 0;

  constructor ( private readonly http: HttpClient ) {}

  private nextTurn (): number {
    try {
      const turn = Number( sessionStorage.getItem( PublicMarketingDirectorService.TURN_KEY ) || 0 ) + 1;
      sessionStorage.setItem( PublicMarketingDirectorService.TURN_KEY, String( turn ) );
      return turn;
    } catch {
      return ++this.turns;
    }
  }

  /** One id per page load, so a conversation's turns stay together in Admin › Conversations. */
  private readonly conversationId = Math.random().toString( 36 ).slice( 2, 12 );

  /** A random id kept in this browser, so a visitor's turns group together. */
  private visitorId (): string {
    try {
      const key = '16a-visitor-id';
      let id = localStorage.getItem( key ) || '';
      if ( !id ) {
        id = `v-${ Math.random().toString( 36 ).slice( 2, 12 ) }`;
        localStorage.setItem( key, id );
      }
      return id;
    } catch {
      return '';
    }
  }

  async askDirector (
    message: string,
    history: PublicMarketingDirectorMessage[],
    accessMode: PublicMarketingDirectorAccessMode = 'free',
    workspaceContext?: PublicMarketingDirectorWorkspaceContext | null
  ): Promise<PublicMarketingDirectorResponse> {
    const headers = new HttpHeaders();
    const response = await this.http.post<{ response: PublicMarketingDirectorResponse; }>(
      `${environment.backendURL}/marketing-director/advice`,
      {
        message: String( message || '' ).trim(),
        includeWhy: true,
        turn: this.nextTurn(),
        // Admin › Conversations groups a visitor's turns by these (no personal data).
        visitorId: this.visitorId(),
        conversationId: this.conversationId,
        accessMode,
        workspaceContext: workspaceContext || null,
        history: ( history || [] ).slice( -10 ).map( item => ( {
          role: item.role,
          content: item.content
        } ) )
      },
      { headers }
    ).toPromise();

    if ( !response?.response?.reply ) {
      throw new Error( 'Marketing Director did not return a usable reply.' );
    }

    return response.response;
  }

  async analyzeStatusReport (workspaceContext: PublicMarketingDirectorWorkspaceContext, reportingPeriod: MayaStatusReport['reportingPeriod']): Promise<Partial<MayaStatusReport>> {
    const headers = new HttpHeaders();
    const response = await this.http.post<{ report?: Partial<MayaStatusReport>; }>(
      `${environment.backendURL}/marketing-director/status-report`,
      { workspaceContext, reportingPeriod },
      { headers }
    ).toPromise();
    return response?.report || {};
  }

  async runPresentationTurn (message: string, history: PublicMarketingDirectorMessage[], requirements: MayaPresentationRequirements): Promise<MayaPresentationTurn> {
    const headers = new HttpHeaders();
    const response = await this.http.post<{ response?: MayaPresentationTurn; }>(
      `${environment.backendURL}/marketing-director/presentation`,
      { message, history, requirements },
      { headers }
    ).toPromise();
    if ( !response?.response?.message ) throw new Error( 'The Marketing Assistant did not return a presentation response.' );
    return response.response;
  }

  // The visitor here is the email's recipient, not a logged-in TODD user -
  // there's no session to derive tenantId from, so it travels in the link
  // itself (query param) and gets sent as a header, same pattern already
  // used by other unauthenticated-but-tenant-scoped lookups in this app.
  async fetchEmailContext ( emailId: string, tenantId: string ): Promise<PublicMarketingDirectorEmailContext | null> {
    const safeEmailId = String( emailId || '' ).trim();
    const safeTenantId = String( tenantId || '' ).trim();
    if ( !safeEmailId || !safeTenantId ) return null;

    try {
      const headers = new HttpHeaders()
        .set( 'x-tenant-id', safeTenantId );
      const response = await this.http.get<{ success: boolean; data?: any; }>(
        `${environment.backendURL}/outreach/emails/${encodeURIComponent( safeEmailId )}`,
        // In the query too: the backend drops an unsigned X-Tenant-Id, and
        // the email's recipient is signed out (2026-11-01).
        { headers, params: { tenantId: safeTenantId } }
      ).toPromise();

      const record = response?.data;
      if ( !record ) return null;

      const subject = String( record.subject || '' ).trim();
      const bodyText = String( record.text || '' ).trim();
      if ( !subject && !bodyText ) return null;

      return {
        subject,
        bodyText,
        recipientName: String( record.contactName || '' ).trim() || undefined,
        recipientCompany: String( record.companyName || '' ).trim() || undefined,
        emailId: safeEmailId,
        tenantId: safeTenantId
      };
    } catch {
      return null;
    }
  }
}
