# Sookta Tracker (ವೇದ ಪಾಠ)

A public page that shows which Sooktas each student has learned and which are still to learn. It opens straight to the tracker. Only the teacher can edit.

## How it works

- The ticks live in `data/progress.json` in this repository. There is no database.
- The page is built from that file. Everyone sees the same data.
- The teacher taps **Edit**, enters the password, ticks any number of cells, and presses **Save changes**. The server checks the password and saves all the ticks as **one commit** to `data/progress.json` through the GitHub API. Vercel then rebuilds the site, so everyone sees the change in about a minute.
- Every save is a normal git commit, so a mistake can be undone by reverting that commit.

## Settings (Vercel, Project Settings, Environment Variables)

| Name | What it is |
| --- | --- |
| `EDIT_PASSWORD` | The password the teacher types to unlock editing. Use a long one. |
| `GITHUB_TOKEN` | A fine-grained personal access token for this repository only, with **Contents: Read and write**. |
| `GITHUB_REPO` | `Omicron6/sookta-tracker` |
| `GITHUB_BRANCH` | `main` (optional, this is the default) |

Without these three the page still shows the data. Editing then says it is not set up.

## Adding a student or a Sookta

Edit `data/progress.json`: add the name to `students` and a `0` to the end of every Sookta's `done` list, or add a new object to `sooktas` with one `0` or `1` per student.

## Commands

- `npm run dev` runs the site locally.
- `npm test` runs the unit tests.
- `npm run build` makes the production build.
