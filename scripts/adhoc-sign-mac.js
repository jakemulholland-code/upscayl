// electron-builder afterPack hook: ad-hoc signs the Mac app before the .dmg
// is made. Without an Apple Developer certificate electron-builder doesn't
// sign at all, and Apple Silicon Macs then call the downloaded app
// "damaged". An ad-hoc signature (no certificate) gets it down to the
// usual "Open Anyway" step in System Settings > Privacy & Security.
const { execFileSync } = require("child_process");
const path = require("path");

exports.default = async function adhocSignMac(context) {
  if (context.electronPlatformName !== "darwin") return;
  const app = path.join(
    context.appOutDir,
    `${context.packager.appInfo.productFilename}.app`,
  );
  console.log(`Ad-hoc signing ${app}`);
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", app], {
    stdio: "inherit",
  });
};
