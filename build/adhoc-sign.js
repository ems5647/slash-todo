// Ad-hoc signs the Mac app (no Apple certificate needed) so macOS sees it as
// com.slashtodo.app rather than a bare Electron binary. Without this, Screen
// Recording permission (used by the eyedropper) can show as on but not apply.
// Each build gets a new signature, so the permission must be granted again
// after installing a new build.
const { execFileSync } = require('child_process');
const path = require('path');

exports.default = async function adhocSign(context) {
  if (context.electronPlatformName !== 'darwin') return;
  // Each bundle (the app and its helpers) is signed under its own Info.plist identifier
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
};
