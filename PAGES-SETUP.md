# GitHub Pages – one-time repository setup

The application code and automated validation are in place. GitHub Actions can validate the PWA, but the connected GitHub integration is not allowed to create the repository's Pages site. The repository owner must enable Pages once.

1. Open the repository: https://github.com/eatechnick-jpg/jh-mediacore
2. Open **Settings** → **Pages**.
3. Under **Build and deployment**, set **Source** to **GitHub Actions**.
4. Save if GitHub shows a Save button.
5. Open **Actions** and rerun the latest **Validate and deploy JH MediaCore** workflow, or push a new commit.

After this one-time setting, pushes to `main` run JavaScript/manifest checks and deploy the static PWA.

## Important product scope

This repository is currently a browser PWA foundation. It does not contain native NDI ingest, DXV3 decoding, independent hardware HDMI outputs, genlock, or guaranteed unattended recovery. Those capabilities require a separate native playback/output engine and physical device testing; they must not be represented as completed by the PWA.
