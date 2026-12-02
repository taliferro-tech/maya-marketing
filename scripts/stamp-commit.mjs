// SYNCED FROM taliferro-ui/menu-component - edit it there, then run
// taliferro-ui/menu-component/sync.sh.
// Writes the commit being built into package.json ("commit"), so the menu's
// bottom bar shows "v2026.12.2-build.1 · 319c29b" (Ty, 2026-12-02). Runs
// before the build (package.json "prebuild"). Outside git it leaves "".
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pkgPath = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '../package.json' );
let commit = '';
try {
  commit = execSync( 'git rev-parse --short=7 HEAD', { cwd: path.dirname( pkgPath ), stdio: ['ignore', 'pipe', 'ignore'] } ).toString().trim();
} catch {
  // Not a git checkout: no commit to show.
}
const pkg = JSON.parse( fs.readFileSync( pkgPath, 'utf8' ) );
if ( pkg.commit !== commit ) {
  pkg.commit = commit;
  fs.writeFileSync( pkgPath, `${JSON.stringify( pkg, null, 2 )}\n` );
}
console.log( `Build commit: ${commit || '(none)'}` );
