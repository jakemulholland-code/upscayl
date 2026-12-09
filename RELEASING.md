# Releasing Paramount Upscaler

The installers are built on GitHub's own machines by the `Paramount release` workflow (`.github/workflows/paramount-release.yml`): a Windows installer (`.exe`) and a Mac disk image (`.dmg`) for Apple Silicon Macs (M1 or newer). No Mac is needed to make the Mac one.

## Releasing a new version

1. Commit and push your changes to `main` on the fork.
2. Tag the commit with the new version, starting `paramount-v`, and push the tag:

```powershell
git tag paramount-v2.15.1
```

```powershell
git push fork paramount-v2.15.1
```

3. The workflow builds both installers (about 15 to 25 minutes), checks each app starts, and attaches them to a **draft** release on the fork's Releases page, with install steps for both.
4. Check the draft, then publish it. Share the release page link, or download the two files and put them in Google Drive.

The number after `paramount-v` becomes the app's version (shown in the installer names), so `package.json` doesn't need editing. Keep each new number higher than the last, so an installer updates the copy already installed. The prefix keeps upstream Upscayl's own `v…` tags from starting a build here: don't push those to the fork with `git push --tags`.

To build and check the installers without releasing, open the fork's **Actions** tab, pick **Paramount release** and click **Run workflow**. The installers are then downloadable from that run for 7 days.

## What people see when they install

Neither installer is code-signed, so:

- **Windows:** SmartScreen shows "Windows protected your PC". Click **More info**, then **Run anyway**.
- **Mac:** the first time it's opened macOS refuses. Open **System Settings > Privacy & Security**, scroll down and click **Open Anyway** next to Paramount Upscaler. The app is ad-hoc signed (`scripts/adhoc-sign-mac.js`), which stops macOS calling it "damaged".
- **Google Drive:** files over 100 MB get a "can't scan this file for viruses" page first. Click **Download anyway**. The GitHub release page doesn't have this step.

Removing the warnings needs an Apple Developer account ($99 a year, then notarisation via `notarize.js` with `APPLEID`, `APPLEIDPASS` and `TEAMID` set) and a Windows code-signing certificate.

## Things to know

- **Intel Macs aren't supported.** Logo removal's runtime (`onnxruntime-node`) has no Intel Mac build. The app still loads it only when logo removal is used, so on an unsupported machine just that feature fails.
- **The logo removal models aren't in git** (208 MB and 4.75 MB). Locally they live in `resources/inpaint/`. The workflow downloads them from Hugging Face ([Carve/LaMa-ONNX](https://huggingface.co/Carve/LaMa-ONNX) `lama_fp32.onnx`, and [SWHL/RapidOCR](https://huggingface.co/SWHL/RapidOCR) `PP-OCRv4/ch_PP-OCRv4_det_infer.onnx` saved as `text_det.onnx`) and checks their SHA-256 against the files the app was built with. If you change a model, update the hashes and the cache key in the workflow.
- **Local Windows builds** still work as before with `npm run dist:win`. The installer lands in `dist/`.
- Auto-update is switched off in this build, so people install new versions by hand from the release.
