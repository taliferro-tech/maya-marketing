import { Injectable } from '@angular/core';
import { BehaviorSubject, filter, Observable, take } from 'rxjs';
import { DataService } from './data.service';
import { LoggerService } from './logger.service';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';

@Injectable( {
  providedIn: 'root'
} )
export class SettingsService {

  private settingsSubject = new BehaviorSubject<any>( {} );
  settings$ = this.settingsSubject.asObservable();
  private userId: string = '';
  private isLoggedIn: boolean = false;
  private showOutageBanner: boolean = false;
  private readonly sayItMode: boolean = this.isSayItContext();
  private readonly missingFeatureWarnings = new Set<string>();
  // Set once Firestore refuses a settings save, so we stop retrying this session.
  private settingsWriteRefused = false;

  constructor (
    private dataService: DataService,
    private logger: LoggerService,
    private authService: AuthService
  ) {
    if ( this.sayItMode ) {
      // SayIt does not use per-user settings; keep defaults and avoid any DB calls.
      this.settingsSubject.next( {} );
      return;
    }
    try {
      this.authService.isLoggedIn().subscribe( isLoggedIn => {
        this.isLoggedIn = isLoggedIn;
        this.authService.getUserId().subscribe( userId => {
          if ( userId && !this.hasSettingsBeenLoaded() ) {
            this.userId = userId;
            this.fetchAndSetSettings( userId );
          }
        } );
      } );
    } catch ( error ) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        ( error as any ).code === 'auth/missing-project-id' ||
        ( error as any ).code === 'auth/network-request-failed'
      ) {
        this.showOutageBanner = true;
        this.logger.error( "User Not logged In" );
      }
    }
  }

  isGoogleCloudDown (): boolean {
    return this.showOutageBanner;
  }

  getSettings (): any {
    return this.settingsSubject.getValue();
  }

  updateSetting ( key: string, value: any ): void {
    if ( this.sayItMode ) {
      // No settings persistence in SayIt
      return;
    }
    const current = this.getSettings();
    const updated = { ...current, [key]: value };
    this.settingsSubject.next( updated );
    this.saveSettings( this.userId, updated, 'Auto-saving setting failed' );
  }


  private hasSettingsBeenLoaded (): boolean {
    const settings = this.settingsSubject.getValue();
    return settings && Object.keys( settings ).length > 1;
  }

  waitForSettings (): Observable<any> {
    if ( this.sayItMode ) {
      return this.settings$.pipe( take( 1 ) );
    }
    return this.settings$.pipe(
      filter( settings => !!settings && Object.keys( settings ).length > 1 ),
      take( 1 )
    );
  }


  private fetchAndSetSettings ( userId: string ): void {
    if ( this.sayItMode ) {
      return;
    }
    try {
      if ( this.isLoggedIn )
        this.dataService.getDocument( 'SETTINGS', userId, userId ).pipe( take( 1 ) ).subscribe( doc => {
          const normalized = doc ? { ...doc, id: doc.id || userId } : { id: userId };
          const migrated = this.migrateSettingsIfNeeded( normalized, userId );
          this.settingsSubject.next( migrated );
        } );
    } catch ( error ) {
      this.logger.info( "Can't get settings for user not logged in" );
    }
  }

  private migrateSettingsIfNeeded ( settings: any, userId: string ): any {
    if ( settings.settingsVersion && settings.settingsVersion >= 2 ) {
      return settings;
    }

    const categories = [
      'contactFeatures', 'contactFields', 'surveyFeatures', 'taskFeatures',
      'communicationFeatures', 'accessibilityFeatures', 'projectVendorManagementFeatures',
      'educationFeatures', 'regulatoryFeatures', 'documentManagementFeatures',
      'userInterfacePersonalizationFeatures', 'dataManagementFeatures',
      'knowledgeFeatures', 'todayFeatures', 'sayItFeatures',
    ];

    const migrated: any = { ...settings, settingsVersion: 2 };

    for ( const category of categories ) {
      const features = migrated[category];
      if ( !Array.isArray( features ) ) continue;
      migrated[category] = features.map( ( f: any ) => ( {
        ...f,
        enabled: f.futureFeature ? false : true,
      } ) );
    }

    this.saveSettings( userId, migrated, 'Settings migration save failed' );

    return migrated;
  }

  /**
   * Settings live at tenants/{tenantId}/settings/{userId}, and the Firestore
   * rules let only the workspace owner (tenantId == uid) write there. Team
   * members of someone else's workspace (e.g. a reviewer on the master
   * workspace) can't, so we keep their settings in memory and never try.
   */
  private canWriteSettings ( userId: string ): boolean {
    if ( !userId || this.settingsWriteRefused ) return false;
    if ( !environment.multiTenant ) return true;
    try {
      return this.dataService.getTenantId() === userId;
    } catch {
      return false;
    }
  }

  private saveSettings ( userId: string, settings: any, failureMessage: string ): void {
    if ( !this.canWriteSettings( userId ) ) return;
    let pending: Promise<unknown>;
    try {
      pending = Promise.resolve( this.dataService.setDocument( 'SETTINGS', userId, settings, userId ) );
    } catch ( err ) {
      pending = Promise.reject( err );
    }
    pending.catch( err => {
      if ( ( err as any )?.code === 'permission-denied' ) {
        this.settingsWriteRefused = true;
        this.logger.info( 'Settings not saved: this account cannot write workspace settings' );
        return;
      }
      this.logger.error( failureMessage, err );
    } );
  }

  isSurveyFeatureEnabled ( shortDescription: string ): boolean {
    const feature = this.getSettings().surveyFeatures?.find( ( f: { shortDescription: string; } ) => f.shortDescription === shortDescription );

    if ( feature === undefined ) {
      this.warnMissingFeatureOnce( 'survey', shortDescription, `Survey Feature "${shortDescription}" not found — defaulting to TRUE` );
      return true;
    }

    return feature.enabled ?? true;
  }

  isTaskFeatureEnabled ( shortDescription: string ): boolean {
    const feature = this.getSettings().taskFeatures?.find( ( f: { shortDescription: string; } ) => f.shortDescription === shortDescription );

    if ( feature === undefined ) {
      this.warnMissingFeatureOnce( 'task', shortDescription, `Task Feature "${shortDescription}" not found — defaulting to TRUE` );
      return true;
    }

    return feature.enabled ?? true;
  }

  isCommunicationFeatureEnabled ( shortDescription: string ): boolean {
    const feature = this.getSettings().communicationFeatures?.find( ( f: { shortDescription: string; } ) => f.shortDescription === shortDescription );

    if ( feature === undefined ) {
      this.warnMissingFeatureOnce( 'communication', shortDescription, `Communication Feature "${shortDescription}" not found — defaulting to TRUE` );
      return true;
    }

    return feature.enabled ?? true;
  }

  isAccessibilityFeatureEnabled ( shortDescription: string ): boolean {
    const feature = this.getSettings().accessibilityFeatures?.find( ( f: { shortDescription: string; } ) => f.shortDescription === shortDescription );

    if ( feature === undefined ) {
      this.warnMissingFeatureOnce( 'accessibility', shortDescription, `Accessibility Feature "${shortDescription}" not found — defaulting to TRUE` );
      return true;
    }

    return feature.enabled ?? true;
  }

  isContactFeatureEnabled ( shortDescription: string ): boolean {
    const feature = this.getSettings().contactFeatures?.find( ( f: { shortDescription: string; } ) => f.shortDescription === shortDescription );

    if ( feature === undefined ) {
      this.warnMissingFeatureOnce( 'contact', shortDescription, `Contact Feature "${shortDescription}" not found — defaulting to TRUE` );
      return true;
    }

    return feature.enabled ?? true;
  }

  isProjectVendorManagementFeatureEnabled ( shortDescription: string ): boolean {
    const feature = this.getSettings().projectVendorManagementFeatures?.find( ( f: { shortDescription: string; } ) => f.shortDescription === shortDescription );

    if ( feature === undefined ) {
      this.warnMissingFeatureOnce( 'project_vendor_management', shortDescription, `Project Vendor Management Feature "${shortDescription}" not found — defaulting to TRUE` );
      return true;
    }

    return feature.enabled ?? true;
  }

  isEducationFeatureEnabled ( shortDescription: string ): boolean {
    const feature = this.getSettings().educationFeatures?.find( ( f: { shortDescription: string; } ) => f.shortDescription === shortDescription );

    if ( feature === undefined ) {
      this.warnMissingFeatureOnce( 'education', shortDescription, `Education Feature "${shortDescription}" not found — defaulting to TRUE` );
      return true;
    }

    return feature.enabled ?? true;
  }

  isRegulatoryFeatureEnabled ( shortDescription: string ): boolean {
    const feature = this.getSettings().educationFeatures?.find( ( f: { shortDescription: string; } ) => f.shortDescription === shortDescription );

    if ( feature === undefined ) {
      this.warnMissingFeatureOnce( 'regulatory', shortDescription, `Regaluatory Feature "${shortDescription}" not found — defaulting to TRUE` );
      return true;
    }

    return feature.enabled ?? true;
  }

  isdocumentManagementFeatureEnabled ( shortDescription: string ): boolean {
    const feature = this.getSettings().documentManagementFeatures?.find( ( f: { shortDescription: string; } ) => f.shortDescription === shortDescription );

    if ( feature === undefined ) {
      this.warnMissingFeatureOnce( 'document_management', shortDescription, `Document Management Feature "${shortDescription}" not found — defaulting to TRUE` );
      return true;
    }

    return feature.enabled ?? true;
  }

  isUserInterfacePersonalizationFeatureEnabled ( shortDescription: string ): boolean {
    const feature = this.getSettings().userInterfacePersonalizationFeatures?.find( ( f: { shortDescription: string; } ) => f.shortDescription === shortDescription );

    if ( feature === undefined ) {
      this.warnMissingFeatureOnce( 'ui_personalization', shortDescription, `User Interface Personalization Feature "${shortDescription}" not found — defaulting to TRUE` );
      return true;
    }

    return feature.enabled ?? true;
  }

  isDataManagementFeatureEnabled ( shortDescription: string ): boolean {
    const feature = this.getSettings().dataManagementFeatures?.find( ( f: { shortDescription: string; } ) => f.shortDescription === shortDescription );

    if ( feature === undefined ) {
      this.warnMissingFeatureOnce( 'data_management', shortDescription, `Data Management Feature "${shortDescription}" not found — defaulting to TRUE` );
      return true;
    }

    return feature.enabled ?? true;
  }

  isContactFieldEnabled ( fieldName: string ): boolean {
    const feature = this.getSettings().contactFields?.find( ( f: { shortDescription: string; } ) => f.shortDescription === fieldName );

    if ( feature === undefined ) {
      this.warnMissingFeatureOnce( 'contact_field', fieldName, `Contact Field Feature "${fieldName}" not found — defaulting to TRUE` );
      return true;
    }

    return feature.enabled ?? true;
  }

  private isSayItContext (): boolean {
    try {
      const path = ( window.location?.pathname || '' ).toLowerCase();
      const hostname = ( window.location?.hostname || '' ).toLowerCase();
      return path.includes( 'say-it' )
        || path.includes( 'sayit' )
        || hostname === 'sayit.taliferro.tech'
        || hostname === 'sayit.16ahead.com'
        || hostname === 'todd-sayit.web.app';
    } catch {
      return false;
    }
  }

  public clearAll (): void {
    // Reset BehaviorSubject state
    this.settingsSubject.next( {} );

    // Reset in-memory state
    this.userId = '';
    this.isLoggedIn = false;
    this.showOutageBanner = false;
    this.settingsWriteRefused = false;
    this.missingFeatureWarnings.clear();
  }

  private warnMissingFeatureOnce ( domain: string, shortDescription: string, message: string ): void {
    const key = `${domain}:${shortDescription}`;
    if ( this.missingFeatureWarnings.has( key ) ) return;
    this.missingFeatureWarnings.add( key );
    this.logger.warn( message );
  }

}
