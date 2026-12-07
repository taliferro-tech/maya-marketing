import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, input, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { EditPlanComponent } from './edit-plan.component';
import { MissionGoalComponent } from './mission-goal.component';
import { MissionOutcomeComponent } from './mission-outcome.component';
import { MissionResultsPanelComponent, ResultsTab } from './mission-results-panel.component';
import { MissionsApiService } from './missions-api.service';
import { ColumnView, MissionView, Person, PRODUCT_LABEL, StepView, Who, currentColumn, emailsGoingOut, leftUntil, missionState, nameOf, stripColumns, whoOf } from './missions.model';
import { OwnerTokenComponent } from './owner-token.component';
import { PlanStripComponent, paint } from './plan-strip.component';
import { StepDrawerComponent } from './step-drawer.component';

const ORIGIN: Record<string, string> = { ask: 'General Assistant', maya: 'the Marketing Assistant', playbook: 'a playbook', suggestion: 'a suggestion', move: 'Moves', signal: 'the Signal Engine', schedule: 'a schedule', backlog: 'your backlog' };
const OUTCOME: Record<string, string> = { action: 'Action', insight: 'Insight', shortlist: 'Shortlist', program: 'Program', assetSet: 'Asset set' };

/**
 * Mission detail (design 2a, 13a), the core screen: who is doing what right
 * now. A banner for the current step, the strip, the timeline with results,
 * who does what, and - once it's finished - the report. Every step opens the
 * drawer. Refreshes while TODD and Maya work. Synced from taliferro-ui/missions.
 */
@Component( {
  selector: 'tm-mission-detail',
  standalone: true,
  imports: [OwnerTokenComponent, PlanStripComponent, StepDrawerComponent, EditPlanComponent, MissionResultsPanelComponent, MissionOutcomeComponent, MissionGoalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (mission(); as m) {
      @if (editing()) {
        <tm-edit-plan [mission]="m" [viewerId]="viewerId()" [people]="people()" (saved)="onSaved($event)" (cancelled)="editing.set(false)" />
      } @else {
        <div class="detail" data-cy="mission-detail">
          <header>
            <div class="titles">
              <span class="kicker" data-cy="mission-kicker">{{ kicker() }}</span>
              <h1 data-cy="mission-title">{{ m.title || m.request }}</h1>
            </div>
            <div class="head-actions">
              @if (canEdit()) { <button type="button" class="btn" (click)="editing.set(true)" data-cy="edit-plan">Edit plan</button> }
              @if (m.status === 'proposed' && m.isOwner) { <button type="button" class="btn primary" (click)="start()" [disabled]="busy()" data-cy="start">Start</button> }
              @if (canCancel()) {
                @if (confirmingCancel()) {
                  <span class="muted" data-cy="cancel-confirm">Cancel this Mission? Nothing else will run.</span>
                  <button type="button" class="btn" (click)="cancel()" [disabled]="busy()" data-cy="cancel-yes">Yes, cancel</button>
                  <button type="button" class="btn" (click)="confirmingCancel.set(false)" [disabled]="busy()">Keep it</button>
                } @else {
                  <button type="button" class="btn" (click)="confirmingCancel.set(true)" data-cy="cancel">Cancel</button>
                }
              }
              @if (canDelete()) {
                @if (confirmingDelete()) {
                  <span class="muted" data-cy="delete-confirm">Delete this Mission? You can't undo it. Emails it already sent stay in Outreach.</span>
                  <button type="button" class="btn danger" (click)="remove()" [disabled]="busy()" data-cy="delete-yes">Yes, delete</button>
                  <button type="button" class="btn" (click)="confirmingDelete.set(false)" [disabled]="busy()">Keep it</button>
                } @else if (!confirmingCancel()) {
                  <button type="button" class="btn" (click)="confirmingDelete.set(true)" data-cy="delete">Delete</button>
                }
              }
            </div>
          </header>

          @if (m.status !== 'proposed' && m.steps.length) {
            <!-- Insights and Report open in a slide-out once it's finished (design_handoff_mission_insights_report). -->
            <div class="results-row" data-cy="results-row">
              <span class="state-pill" data-cy="mission-state" [attr.data-tone]="state().tone"><span class="dot"></span>{{ state().label }}<span class="count">· {{ stepCount() }}</span></span>
              <button type="button" class="rbtn" [disabled]="!resultsReady() || !m.report?.insights" (click)="openPanel('insights', $event)" data-cy="open-insights">Insights@if (resultsReady() && m.report?.insights?.findings?.length) { <span class="badge">{{ m.report!.insights!.findings.length }}</span> }</button>
              <button type="button" class="rbtn" [disabled]="!resultsReady()" (click)="openPanel('report', $event)" data-cy="open-report">Report</button>
              @if (!resultsReady()) { <span class="muted helper">Available when the mission finishes</span> }
            </div>
          }

          @if (m.goal || m.goalProgress) { <tm-mission-goal [mission]="m" (saved)="onSaved($event)" /> }

          @if (banner(); as b) {
            <div class="banner" [style.background]="b.bg" data-cy="mission-banner" [attr.data-state]="b.state">
              <tm-owner-token [who]="b.who" [size]="40" [people]="people()" />
              <div class="banner-text">
                <b [style.color]="b.fg">{{ b.title }}</b>
                @if (b.detail) { <span>{{ b.detail }}</span> }
              </div>
              @if (b.cta) { <button type="button" class="btn primary" (click)="open(b.column)" data-cy="banner-cta">{{ b.cta }}</button> }
            </div>
          }

          @if (m.status === 'awaiting_user' && m.questions?.length) {
            <!-- Lifted from PlanReply: a Mission opened from a link (the General Assistant) can stop here first (2026-11-26). -->
            <div class="questions" data-cy="planner-questions">
              <p>Before I plan it:</p>
              @for (q of m.questions; track q; let i = $index) {
                <label class="q"><span>{{ q }}</span><input (input)="setAnswer(i, $any($event.target).value)" [attr.data-cy]="'question-' + i" [disabled]="!m.isOwner"></label>
              }
              @if (m.isOwner) { <button type="button" class="btn primary" (click)="answer()" [disabled]="busy()" data-cy="answer-questions">Plan it</button> }
            </div>
          }

          @if (m.status === 'queued' || m.status === 'running') {
            @if (!m.steps.length) {
              <div class="planning" data-cy="planning"><b>Planning…</b><span>{{ m.statusDetail || 'Working out the steps' }}</span>
                <div class="skeleton">@for (i of skeleton; track i) { <span [style.opacity]="1 - i * 0.1"></span> }</div>
              </div>
            }
          }

          @if (m.steps.length) {
            <div class="strip-full"><tm-plan-strip [steps]="m.steps" mode="full" [viewerId]="viewerId()" [people]="people()" (stepClick)="open($event)" /></div>
            <div class="strip-compact"><tm-plan-strip [steps]="m.steps" mode="compact" [viewerId]="viewerId()" [people]="people()" /></div>
          }

          @if (assets().length && approvalColumn(); as approval) {
            <section class="assets" data-cy="asset-set">
              <div class="assets-head">
                <h2>{{ assets().length }} pieces ready</h2>
                <button type="button" class="btn primary" (click)="open(approval)" data-cy="asset-approve">Approve {{ assets().length }}</button>
              </div>
              <div class="tiles">
                @for (a of assets(); track a.stepId) {
                  <div class="tile" data-cy="asset-tile"><span class="preview" [class.violet]="a.kind !== 'doc'">{{ a.channel }}</span><b>{{ a.title }}</b><span class="ready">Ready</span></div>
                }
              </div>
            </section>
          }

          @if (emails(); as e) {
            <!-- Queued isn't sent: the queue paces them into business hours, so say when (Ty, 2026-11-03: "where are they?"). -->
            <section class="emails" data-cy="mission-emails">
              <div><b>{{ e.title }}</b><span class="muted">{{ e.detail }}</span></div>
              @if (e.sentLink) { <a class="open" href="https://outreach.16ahead.com/sent" target="_blank" rel="noopener" data-cy="emails-sent-link">See them in Outreach Sent ↗</a> }
            </section>
          }

                    @if (followUps().length) {
            <!-- The work the Mission handed out: "Done" isn't over while these are open (Ty, 2026-11-03). -->
            <section class="follow-ups" data-cy="follow-ups">
              <h2>Follow-ups</h2>
              @for (f of followUps(); track f.id) {
                <a class="follow-up" [class.done]="f.done" [href]="f.url" target="_blank" rel="noopener" data-cy="follow-up">
                  <span class="check">{{ f.done ? '✓' : '' }}</span>
                  <span class="fu-title">{{ f.title }}</span>
                  <span class="muted">{{ f.meta }}</span>
                  <span class="open">Open in Moves ↗</span>
                </a>
              }
            </section>
          }

          <tm-mission-outcome [mission]="m" [viewerId]="viewerId()" [people]="people()" />

          @if (panel(); as tab) {
            <tm-mission-results-panel [mission]="m" [tab]="tab" [viewerId]="viewerId()" [people]="people()" (tabChange)="setPanel($event)" (closed)="closePanel()" />
          }

          @if (m.steps.length) {
            <div class="columns">
              <section class="timeline">
                <h2>Timeline</h2>
                <tm-plan-strip [steps]="m.steps" mode="list" [viewerId]="viewerId()" [people]="people()" (stepClick)="open($event)" />
              </section>
              <aside class="side" data-cy="who-does-it">
                <h3>Who does it</h3>
                @for (o of owners(); track o.who) {
                  <div class="who-row"><tm-owner-token [who]="o.who" [size]="28" [label]="true" [people]="people()" /><span>{{ o.count }} step{{ o.count === 1 ? '' : 's' }}</span></div>
                }
                <h3>Your time</h3>
                <p>{{ yourTime() }}</p>
                @if (m.products.length) {
                  <h3>Uses</h3>
                  <div class="chips">@for (p of m.products; track p) { <span class="chip">{{ productLabel(p) }}</span> }</div>
                }
              </aside>
            </div>
          }
        </div>
      }

      @if (drawer(); as column) {
        <tm-step-drawer [mission]="m" [column]="column" [viewerId]="viewerId()" [people]="people()" (closed)="drawer.set(null)" (acted)="onActed($event)" />
      }
    } @else if (error()) {
      <p class="error" data-cy="mission-error">{{ error() }}</p>
    } @else {
      <p class="loading">Loading…</p>
    }
  `,
  styles: [`
    :host { display: block; font-family: var(--font); color: var(--text); }
    .detail { display: flex; flex-direction: column; gap: 22px; }
    .questions { display: flex; flex-direction: column; gap: 14px; align-items: flex-start; padding: 20px; border-radius: 24px; background: var(--surface); }
    .questions > p { margin: 0; font-weight: 700; }
    .q { display: flex; flex-direction: column; gap: 6px; font-size: 14px; font-weight: 700; width: 100%; }
    .q input { height: 44px; border-radius: 14px; border: 0; background: var(--bg, #fff); padding: 0 14px; font: inherit; color: var(--text); }
    header { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
    .titles { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .kicker { font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
    .results-row { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
    .state-pill { height: 40px; padding: 0 16px; border-radius: 999px; background: var(--surface); font-size: 14px; font-weight: 600; display: inline-flex; align-items: center; gap: 8px; }
    .state-pill .dot { width: 8px; height: 8px; border-radius: 50%; background: #86aeff; }
    .state-pill[data-tone="you"] .dot { background: #f2b84b; }
    .state-pill[data-tone="waiting"] .dot { background: #8a91a0; }
    .state-pill[data-tone="done"] .dot { background: #3ccf8e; }
    .state-pill[data-tone="stopped"] .dot { background: #e5484d; }
    .state-pill .count { color: var(--muted); font-weight: 500; }
    .emails { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 16px 20px; border-radius: 16px; background: var(--surface); }
    .emails div { display: flex; flex-direction: column; gap: 2px; }
    .emails .open { font-size: 13px; font-weight: 700; color: inherit; }
    .follow-ups { display: flex; flex-direction: column; gap: 8px; }
    .follow-ups h2 { font-size: 20px; font-weight: 800; margin: 0 0 4px; }
    .follow-up { display: flex; align-items: center; gap: 12px; padding: 14px 18px; border-radius: 14px; background: var(--surface); color: inherit; text-decoration: none; flex-wrap: wrap; }
    .follow-up:hover { filter: brightness(1.12); }
    .follow-up .check { width: 22px; height: 22px; border-radius: 50%; border: 2px solid var(--muted); display: inline-flex; align-items: center; justify-content: center; font-size: 12px; flex: none; }
    .follow-up.done .check { border-color: #3ccf8e; color: #3ccf8e; }
    .follow-up.done .fu-title { text-decoration: line-through; color: var(--muted); }
    .follow-up .fu-title { font-weight: 700; flex: 1; min-width: 160px; }
    .follow-up .open { font-size: 13px; color: var(--muted); }
    .rbtn { height: 40px; padding: 0 18px; border: 0; border-radius: 999px; background: var(--blue); color: #fff; font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; }
    .rbtn:hover:not(:disabled) { filter: brightness(1.12); }
    .rbtn:disabled { background: var(--surface); color: var(--muted); cursor: not-allowed; opacity: .7; }
    .rbtn .badge { min-width: 22px; height: 22px; padding: 0 6px; border-radius: 999px; background: rgba(255, 255, 255, .22); font-size: 12px; display: inline-flex; align-items: center; justify-content: center; }
    .helper { font-size: 13px; }
    h1 { margin: 0; font-size: 34px; font-weight: 700; letter-spacing: -0.04em; line-height: 1.1; }
    .head-actions { display: flex; gap: 8px; }
    .head-actions .muted { align-self: center; font-size: 13px; color: var(--muted); }
    .btn { height: 44px; padding: 0 22px; border-radius: 999px; border: 0; background: var(--surface); color: var(--text); font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; white-space: nowrap; }
    .btn.primary { background: var(--blue); color: #fff; }
    .btn.danger { background: #e5484d; color: #fff; }
    .btn:disabled { opacity: .5; }
    .banner { display: flex; align-items: center; gap: 14px; border-radius: 22px; padding: 16px 18px; flex-wrap: wrap; }
    .banner-text { flex: 1; min-width: 200px; display: flex; flex-direction: column; gap: 2px; }
    .banner-text b { font-size: 18px; }
    .banner-text span { font-size: 14px; }
    .planning { display: flex; flex-direction: column; gap: 8px; background: var(--surface); border-radius: 22px; padding: 18px; }
    .planning span { color: var(--muted); font-size: 14px; }
    .skeleton { display: grid; grid-template-columns: repeat(8, 1fr); gap: 6px; margin-top: 6px; }
    .skeleton span { height: 10px; border-radius: 999px; background: var(--surface2); }
    .strip-compact { display: none; }
    .assets { display: flex; flex-direction: column; gap: 12px; }
    .assets-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .assets h2, .timeline h2 { margin: 0; font-size: 20px; font-weight: 700; }
    .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 10px; }
    .tile { display: flex; flex-direction: column; gap: 6px; background: var(--surface); border-radius: 18px; padding: 10px; font-size: 13px; }
    .preview { height: 96px; border-radius: 14px; background: var(--t-blue); color: var(--t-blue-fg); display: flex; align-items: flex-end; padding: 8px 10px; font-size: 12px; font-weight: 700; box-sizing: border-box; }
    .preview.violet { background: var(--t-violet); color: var(--t-violet-fg); }
    .ready { align-self: flex-start; height: 22px; padding: 0 9px; border-radius: 999px; background: var(--t-green); color: var(--t-green-fg); font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; }
    .columns { display: flex; flex-wrap: wrap; gap: 24px; align-items: flex-start; }
    .timeline { flex: 1 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 12px; }
    .side { flex: 0 1 320px; min-width: 280px; background: var(--surface); border-radius: 24px; padding: 18px 20px; display: flex; flex-direction: column; gap: 10px; }
    .side h3 { margin: 8px 0 0; font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
    .side p { margin: 0; font-size: 15px; }
    .who-row { display: flex; align-items: center; justify-content: space-between; font-size: 14px; color: var(--muted); }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .chip { height: 28px; padding: 0 10px; border-radius: 999px; background: var(--bg); font-size: 12px; font-weight: 700; display: inline-flex; align-items: center; }
    .error, .loading { color: var(--muted); }
    @media (max-width: 760px) {
      h1 { font-size: 28px; }
      .strip-full { display: none; }
      .strip-compact { display: block; }
      .side { flex: 1 1 100%; }
    }
  `],
} )
export class MissionDetailComponent implements OnDestroy {
  private readonly api = inject( MissionsApiService );

  readonly missionId = input.required<string>();
  readonly viewerId = input( '' );
  readonly people = input<Record<string, Person>>( {} );
  /** A Mission already loaded (fixtures, or a parent that has it). */
  readonly initial = input<MissionView | null>( null );

  readonly mission = signal<MissionView | null>( null );
  readonly error = signal( '' );
  readonly busy = signal( false );
  readonly confirmingCancel = signal( false );
  readonly confirmingDelete = signal( false );
  /** Your own Missions, open or finished, but not mid-step (Ty, 2026-11-04). The Marketing Assistant clears hers. */
  readonly canDelete = computed( () => {
    const m = this.mission();
    return !!m && !!m.canDelete && ![ 'queued', 'running' ].includes( m.status as string );
  } );
  /** The owner can stop a Mission that hasn't finished (Ty, 2026-11-03: there was no way to). */
  readonly canCancel = computed( () => {
    const m = this.mission();
    return !!m && m.isOwner && ![ 'done', 'cancelled', 'failed' ].includes( m.status as string );
  } );
  readonly editing = signal( false );

  private readonly router = inject( Router, { optional: true } );
  private readonly route = inject( ActivatedRoute, { optional: true } );
  /** Which results tab is open; kept in the URL (?panel=insights|report) so a link opens it. */
  readonly panel = signal<ResultsTab | null>( null );
  private panelTrigger: HTMLElement | null = null;
  private wantedPanel = ( this.route?.snapshot.queryParamMap.get( 'panel' ) || '' ) as ResultsTab | '';
  readonly resultsReady = computed( () => {
    const m = this.mission();
    return !!m && !!m.report && ( m.status === 'done' || m.status === 'failed' );
  } );
  readonly state = computed( () => missionState( this.mission()!, this.columns(), this.viewerId(), this.people() ) );
  readonly stepCount = computed( () => {
    const m = this.mission()!;
    const finished = m.steps.filter( ( s ) => s.status === 'done' || s.status === 'skipped' || s.status === 'failed' ).length;
    return `${finished} of ${m.steps.length} steps`;
  } );

  readonly emails = computed( () => {
    const sends = this.mission()?.sends;
    if ( !sends || !sends.queued ) return null;
    const many = ( n: number ) => `${n} email${n === 1 ? '' : 's'}`;
    const time = ( iso: string ) => new Date( iso ).toLocaleString( 'en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' } );
    const going = emailsGoingOut( sends );
    const sent = sends.sent === null ? null : sends.sent;
    if ( going ) {
      const when = sends.firstAt && Date.parse( sends.firstAt ) > Date.now() ? `Going out ${time( sends.firstAt )} to ${new Date( sends.lastAt! ).toLocaleTimeString( 'en-US', { hour: 'numeric', minute: '2-digit' } )}` : `Going out until ${time( sends.lastAt! )}`;
      return { title: `${many( sends.queued )} queued${sent ? `, ${sent} sent so far` : ''}`, detail: `${when}, paced into business hours. They show in Outreach Sent as each goes out.`, sentLink: !!sent };
    }
    return { title: `${many( sends.queued )} sent`, detail: 'They’re in Outreach Sent, with opens and replies.', sentLink: true };
  } );
    readonly followUps = computed( () => ( this.mission()?.followUps || [] ).map( ( f ) => {
    const who = f.assigneeId === this.viewerId() ? 'You' : nameOf( f.assigneeId || 'you', this.people() );
    const due = f.dueDate && !Number.isNaN( Date.parse( f.dueDate ) ) ? ` · due ${new Date( f.dueDate ).toLocaleDateString( 'en-US', { month: 'short', day: 'numeric' } )}` : '';
    return { id: f.id, title: f.title, done: f.done, meta: f.done ? `${who} · done` : `${who}${due}`, url: `https://moves.16ahead.com/app?move=${encodeURIComponent( f.id )}` };
  } ) );

  openPanel ( tab: ResultsTab, event?: Event ): void {
    this.panelTrigger = ( event?.currentTarget as HTMLElement ) || null;
    this.setPanel( tab );
  }

  setPanel ( tab: ResultsTab ): void {
    this.panel.set( tab );
    void this.router?.navigate( [], { relativeTo: this.route, queryParams: { panel: tab }, queryParamsHandling: 'merge', replaceUrl: true } );
  }

  closePanel (): void {
    const tab = this.panel();
    this.panel.set( null );
    void this.router?.navigate( [], { relativeTo: this.route, queryParams: { panel: null }, queryParamsHandling: 'merge', replaceUrl: true } );
    // Focus goes back where it came from; opened from a link, to that tab's button.
    const back = this.panelTrigger || ( document.querySelector( `[data-cy="open-${tab}"]` ) as HTMLElement | null );
    back?.focus();
    this.panelTrigger = null;
  }
  readonly drawer = signal<ColumnView | null>( null );
  readonly skeleton = [0, 1, 2, 3, 4, 5, 6, 7];
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor () {
    // A link with ?panel= opens that tab once the finished Mission has loaded.
    effect( () => {
      if ( !this.wantedPanel || !this.resultsReady() ) return;
      const tab = this.wantedPanel === 'insights' && !this.mission()?.report?.insights ? 'report' : this.wantedPanel;
      this.wantedPanel = '';
      this.panel.set( tab === 'insights' || tab === 'report' ? tab : null );
    }, { allowSignalWrites: true } );
    effect( () => {
      const id = this.missionId();
      const initial = this.initial();
      if ( initial ) this.mission.set( initial );
      void this.load( id );
    } );
  }

  ngOnDestroy (): void {
    if ( this.timer ) clearTimeout( this.timer );
  }

  readonly columns = computed( () => stripColumns( this.mission()?.steps || [], this.viewerId(), this.people() ) );

  readonly kicker = computed( () => {
    const m = this.mission()!;
    const started = m.startedAt ? ` · Started ${new Date( m.startedAt ).toLocaleDateString( undefined, { month: 'short', day: 'numeric' } )}` : m.status === 'proposed' ? ' · Not started' : '';
    return `Mission · ${OUTCOME[m.outcomeType] || 'Action'}${started} from ${ORIGIN[m.origin] || 'General Assistant'}`;
  } );

  readonly canEdit = computed( () => {
    const m = this.mission();
    return Boolean( m && m.isOwner && m.steps.length && ['proposed', 'active'].includes( m.status ) );
  } );

  /** The current-step banner (2a): Maya/TODD working, waiting on you, waiting on the world, failed. */
  readonly banner = computed( () => {
    const m = this.mission();
    if ( !m || m.status === 'done' || m.status === 'proposed' || m.status === 'cancelled' ) return null;
    const column = currentColumn( this.columns() );
    if ( !column ) return null;
    const step = column.step && column.step.status === 'active' ? column.step : m.steps.find( ( s ) => column.stepIds.includes( s.id ) && s.status === 'active' ) || column.step;
    const colors = paint( column.look, column.who );
    const base = { column, who: column.who as Who, bg: colors.bg, fg: colors.lfg, state: column.look, cta: '' };
    const title = step ? step.title.charAt( 0 ).toLowerCase() + step.title.slice( 1 ) : column.title;
    switch ( column.look ) {
      case 'run':
        return { ...base, title: `${nameOf( column.who, this.people() )} is working: ${title}`, detail: '' };
      case 'wait': {
        const left = leftUntil( step ? step.waitUntil : null );
        return { ...base, who: 'todd' as Who, title: `Waiting${left ? `: ${left} left` : ''}`, detail: step ? step.detail || step.title : '' };
      }
      case 'fail':
        return { ...base, title: `A step failed and came to ${column.who === 'you' ? 'you' : nameOf( column.who, this.people() )}: ${title}`, detail: step ? step.why : '', cta: column.who === 'you' ? 'Take a look' : '' };
      default: {
        const mine = column.who === 'you';
        const cta = mine ? ( step && step.kind === 'approval' ? 'Review and approve' : step && step.kind === 'decision' ? 'Choose' : 'Open' ) : '';
        const minutes = step && step.minutes ? `About ${step.minutes} minute${step.minutes === 1 ? '' : 's'}. ` : step && step.kind === 'approval' ? 'About 3 minutes. ' : '';
        const tail = step && step.kind === 'approval' && step.why.toLowerCase().includes( 'send' ) ? 'Nothing sends until you approve.' : step ? step.why : '';
        return { ...base, title: `Waiting on ${mine ? 'you' : nameOf( column.who, this.people() )}: ${title}`, detail: mine ? `${minutes}${tail}`.trim() : '', cta };
      }
    }
  } );

  readonly owners = computed( () => {
    const counts = new Map<Who, number>();
    this.columns().forEach( ( column ) => {
      if ( column.kind === 'branch' ) return;
      counts.set( column.who, ( counts.get( column.who ) || 0 ) + 1 );
    } );
    const order: Who[] = ['todd', 'maya', 'you'];
    return [...counts.entries()].sort( ( a, b ) => ( order.indexOf( a[0] ) + 9 ) % 9 - ( order.indexOf( b[0] ) + 9 ) % 9 ).map( ( [who, count] ) => ( { who, count } ) );
  } );

  readonly yourTime = computed( () => {
    const m = this.mission()!;
    const yours = m.steps.filter( ( s ) => s.owner === 'person' && s.holder.assigneeId === this.viewerId() );
    const mine = yours.filter( ( s ) => !s.when );
    const minutes = mine.reduce( ( sum, s ) => sum + ( s.minutes || ( s.kind === 'approval' ? 3 : s.kind === 'decision' ? 1 : 10 ) ), 0 );
    const approvals = mine.filter( ( s ) => s.kind === 'approval' ).length;
    // Approvals that only come up if something happens (replies, opens) are counted apart, so the panel matches the timeline.
    const maybe = yours.filter( ( s ) => s.when && s.kind === 'approval' ).length;
    const more = maybe ? `, plus up to ${maybe} more if they come up` : '';
    if ( !minutes && !maybe ) return 'None. 16Ahead and the Marketing Assistant do every step.';
    if ( !minutes ) return `None for sure. Up to ${maybe} approval${maybe === 1 ? '' : 's'} if they come up.`;
    return `About ${minutes} minute${minutes === 1 ? '' : 's'}${approvals ? `, for ${approvals} approval${approvals === 1 ? '' : 's'}` : ''}${more}`;
  } );

  /** Asset set (13a): what Maya made that the waiting approval covers. */
  readonly assets = computed( () => {
    const m = this.mission();
    if ( !m || m.outcomeType !== 'assetSet' ) return [];
    return m.steps.filter( ( s ) => s.status === 'done' && s.output && ( s.output['documentId'] || s.output['postId'] ) && ['email.create', 'image.obtain', 'social.draftPost', 'sayit.draftPost', 'todd.write'].includes( s.tool ) )
      .map( ( s ) => ( { stepId: s.id, title: s.resultSummary || s.title, channel: PRODUCT_LABEL[s.product] || s.product, kind: s.tool === 'todd.write' ? 'doc' : 'media' } ) );
  } );

  readonly approvalColumn = computed( () => this.columns().find( ( c ) => c.active && c.step && c.step.kind === 'approval' && c.who === 'you' ) || null );

  productLabel ( product: string ): string {
    return PRODUCT_LABEL[product] || product;
  }

  open ( column: ColumnView ): void {
    this.drawer.set( column );
  }

  /**
   * After you act on a step, the step it leads to may be yours too ("My own
   * list" -> attach the list). Open it for you instead of leaving you to find
   * it (Ty, 2026-11-03: picked My own list, nothing asked for the list).
   */
  private follow: { stepId: string; until: number; before: Set<string> } | null = null;

  onActed ( event: { stepId: string } ): void {
    const m = this.mission();
    this.follow = { stepId: event.stepId, until: Date.now() + 20000, before: new Set( ( m ? m.steps : [] ).filter( ( s ) => this.isMineNow( s ) ).map( ( s ) => s.id ) ) };
    this.refreshSoon();
  }

  private isMineNow ( step: StepView ): boolean {
    return step.status === 'active' && ( step.owner === 'person' || Boolean( step.handoff ) ) && whoOf( step.holder, this.viewerId() ) === 'you';
  }

  private followUp ( mission: MissionView ): void {
    const f = this.follow;
    if ( !f ) return;
    if ( Date.now() > f.until ) { this.follow = null; return; }
    if ( this.drawer() ) return;
    const cols = this.columns();
    const from = cols.find( ( c ) => c.stepIds.includes( f.stepId ) );
    const next = mission.steps.find( ( s ) => s.id !== f.stepId && !f.before.has( s.id ) && this.isMineNow( s )
      && ( s.dependsOn.includes( f.stepId ) || String( s.when || '' ).includes( `$step:${f.stepId}.` ) || Boolean( from && from.stepIds.includes( s.id ) ) ) );
    if ( !next ) return;
    const column = cols.find( ( c ) => c.stepIds.includes( next.id ) );
    if ( !column ) return;
    this.follow = null;
    this.drawer.set( column );
  }

  onSaved ( mission: MissionView ): void {
    this.mission.set( mission );
    this.editing.set( false );
    this.refreshSoon();
  }

  async remove (): Promise<void> {
    this.busy.set( true );
    try {
      await this.api.remove( this.missionId() );
      void this.router?.navigate( [ '..' ], { relativeTo: this.route } );
    } catch ( error: any ) {
      this.error.set( ( error && error.error && error.error.message ) || 'It didn’t delete. Try again.' );
      this.confirmingDelete.set( false );
    } finally {
      this.busy.set( false );
    }
  }

  async cancel (): Promise<void> {
    this.busy.set( true );
    try {
      this.mission.set( await this.api.cancel( this.missionId() ) );
      this.confirmingCancel.set( false );
      this.refreshSoon();
    } catch ( error: any ) {
      this.error.set( ( error && error.error && error.error.message ) || 'It didn’t cancel. Try again.' );
    } finally {
      this.busy.set( false );
    }
  }

  async start (): Promise<void> {
    this.busy.set( true );
    try {
      this.mission.set( await this.api.start( this.missionId() ) );
      this.refreshSoon();
    } catch ( error: any ) {
      this.error.set( ( error && error.error && error.error.message ) || 'It didn’t start. Try again.' );
    } finally {
      this.busy.set( false );
    }
  }

  private readonly answers = signal<string[]>( [] );

  setAnswer ( index: number, value: string ): void {
    const next = [...this.answers()];
    next[index] = value;
    this.answers.set( next );
  }

  /** Sends the answers; the planner picks the Mission back up. */
  async answer (): Promise<void> {
    const m = this.mission();
    if ( !m ) return;
    const answers = m.questions.map( ( question, i ) => ( { question, answer: this.answers()[i] || '' } ) ).filter( ( a ) => a.answer.trim() );
    if ( !answers.length ) return;
    this.busy.set( true );
    try {
      this.mission.set( await this.api.answer( m.id, answers ) );
      this.answers.set( [] );
      this.refreshSoon( 2000 );
    } catch ( error: any ) {
      this.error.set( ( error && error.error && error.error.message ) || 'Those answers didn’t go through. Try again.' );
    } finally {
      this.busy.set( false );
    }
  }

  refreshSoon ( ms = 1200 ): void {
    if ( this.timer ) clearTimeout( this.timer );
    this.timer = setTimeout( () => void this.load( this.missionId() ), ms );
  }

  private async load ( id: string ): Promise<void> {
    try {
      const mission = await this.api.get( id );
      this.mission.set( mission );
      this.error.set( '' );
      this.followUp( mission );
      // Keep it live while TODD and Maya are working; slow down when it's waiting on people.
      if ( ['queued', 'running'].includes( mission.status ) || mission.phase === 'working' ) this.refreshSoon( 4000 );
      else if ( mission.status === 'active' ) this.refreshSoon( 30000 );
    } catch ( error: any ) {
      if ( !this.mission() ) this.error.set( error && error.status === 404 ? 'That Mission isn’t in this workspace.' : 'Couldn’t load this Mission.' );
    }
  }
}
