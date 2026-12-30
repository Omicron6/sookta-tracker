# Sookta Tracker (ವೇದ ಪಾಠ)

A public page that shows which Sooktas each student has learned and which are still to learn. It opens straight to the tracker. Only the teacher can edit.

Live at https://omicron6.github.io/sookta-tracker/

## How it works

- The ticks live in `data/progress.json` in this repository. There is no database and no server.
- The site is plain files, built by GitHub Actions and served by GitHub Pages.
- The teacher taps **Edit** and pastes an **editing key** (a GitHub token, see below). Ticks and new Sooktas are collected on the page, then **Save changes** commits them to `data/progress.json` in one commit, straight from the browser. The workflow then rebuilds the site, so everyone sees the change in a minute or two.
- Every save is a normal git commit, so a mistake can be undone by reverting that commit.
- Only someone holding the key can save. Everyone else can only look.

## The editing key

Make one at https://github.com/settings/personal-access-tokens/new

- Repository access: **Only select repositories**, then `sookta-tracker`.
- Repository permissions: **Contents: Read and write**.
- Expiry: GitHub allows at most one year. When it expires, make a new one and paste it in.

The page can remember the key on that device (browser storage). Use **Forget the editing key on this device** at the bottom in edit mode to remove it. Do not share the key. If it leaks, delete it in GitHub settings and make a new one.

## Adding a student

Edit `data/progress.json`: add the name to `students` and a `0` to the end of every Sookta's `done` list. New Sooktas are added from the page in edit mode.

## Commands

- `npm run dev` runs the site locally at http://localhost:3000/sookta-tracker
- `npm test` runs the unit tests.
- `npm run build` makes the static site in `out/`.
