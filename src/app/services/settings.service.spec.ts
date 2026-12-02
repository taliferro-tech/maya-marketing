import { of } from 'rxjs';
import { SettingsService } from './settings.service';

describe( 'SettingsService settings saves', () => {
  const OWNER = 'owner-uid';
  const MASTER = 'yH3nWanUv0RqDCNfwXBOXLWuxt52';
  const MEMBER = 'system-check-bot';

  let dataService: any;
  let logger: any;

  const flush = () => new Promise( resolve => setTimeout( resolve, 0 ) );

  function create ( userId: string, tenantId: string, storedDoc: any ): SettingsService {
    dataService = {
      getDocument: jasmine.createSpy( 'getDocument' ).and.returnValue( of( storedDoc ) ),
      setDocument: jasmine.createSpy( 'setDocument' ).and.returnValue( Promise.resolve( { success: true } ) ),
      getTenantId: jasmine.createSpy( 'getTenantId' ).and.returnValue( tenantId ),
    };
    logger = jasmine.createSpyObj( 'LoggerService', ['info', 'warn', 'error'] );
    const authService: any = {
      isLoggedIn: () => of( true ),
      getUserId: () => of( userId ),
    };
    return new SettingsService( dataService, logger, authService );
  }

  const unmigrated = { id: 'x', contactFeatures: [{ shortDescription: 'a', enabled: false }] };

  it( 'saves the migrated settings for the workspace owner (unchanged behavior)', () => {
    const service = create( OWNER, OWNER, { ...unmigrated, id: OWNER } );

    expect( dataService.setDocument ).toHaveBeenCalledTimes( 1 );
    const [endpoint, id, data, user] = dataService.setDocument.calls.mostRecent().args;
    expect( [endpoint, id, user] ).toEqual( ['SETTINGS', OWNER, OWNER] );
    expect( data.settingsVersion ).toBe( 2 );
    expect( data.contactFeatures[0].enabled ).toBeTrue();
    expect( service.getSettings().settingsVersion ).toBe( 2 );
  } );

  it( 'never writes for a member of someone else\'s workspace, but still migrates in memory', () => {
    const service = create( MEMBER, MASTER, null );

    expect( dataService.setDocument ).not.toHaveBeenCalled();
    expect( service.getSettings() ).toEqual( jasmine.objectContaining( { id: MEMBER, settingsVersion: 2 } ) );
    expect( logger.error ).not.toHaveBeenCalled();
  } );

  it( 'does not write when the stored settings are already migrated', () => {
    create( OWNER, OWNER, { id: OWNER, settingsVersion: 2 } );
    expect( dataService.setDocument ).not.toHaveBeenCalled();
  } );

  it( 'keeps a member\'s setting change in memory without saving it', () => {
    const service = create( MEMBER, MASTER, null );
    service.updateSetting( 'theme', 'dark' );
    expect( service.getSettings().theme ).toBe( 'dark' );
    expect( dataService.setDocument ).not.toHaveBeenCalled();
  } );

  it( 'handles a refused save quietly and stops retrying', async () => {
    const service = create( OWNER, OWNER, { id: OWNER, settingsVersion: 2 } );
    dataService.setDocument.and.returnValue( Promise.reject( { code: 'permission-denied' } ) );

    service.updateSetting( 'theme', 'dark' );
    await flush();
    service.updateSetting( 'theme', 'light' );
    await flush();

    expect( dataService.setDocument ).toHaveBeenCalledTimes( 1 );
    expect( logger.error ).not.toHaveBeenCalled();
    expect( logger.info ).toHaveBeenCalled();
    expect( service.getSettings().theme ).toBe( 'light' );
  } );

  it( 'still reports other save failures as errors', async () => {
    const service = create( OWNER, OWNER, { id: OWNER, settingsVersion: 2 } );
    dataService.setDocument.and.returnValue( Promise.reject( new Error( 'offline' ) ) );

    service.updateSetting( 'theme', 'dark' );
    await flush();

    expect( logger.error ).toHaveBeenCalledWith( 'Auto-saving setting failed', jasmine.any( Error ) );
  } );
} );
