// macOS installs an update only when it is signed with the same certificate as the running app. CI signs
// with our own (self-signed) one; MAC_SIGN_IDENTITY names it. Without it the app is signed ad-hoc:
// it starts, but it cannot update itself.
const { execFileSync } = require('node:child_process');
const path = require('node:path');

exports.default = async ({ electronPlatformName, appOutDir, packager }) => {
  if (electronPlatformName !== 'darwin') return;
  const app = path.join(appOutDir, `${packager.appInfo.productFilename}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', process.env.MAC_SIGN_IDENTITY || '-', app], { stdio: 'inherit' });
};
