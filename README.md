# Sookta Tracker (ವೇದ ಪಾಠ)

A public page that shows which Sooktas each student has learned and which are still to learn. It opens straight to the tracker. Only the teacher can edit.

Live at https://omicron6.github.io/sookta-tracker/

## How it works

- The ticks live in `data/progress.json` in this repository. There is no database and no server.
- The site is plain files, built by GitHub Actions and served by GitHub Pages.
- The teacher taps **Edit** and types the **password**. Ticks and new Sooktas are collected on the page, then **Save changes** commits them to `data/progress.json` in one commit, straight from the browser. The workflow then rebuilds the site, so everyone sees the change in a minute or two.
- Every save is a normal git commit, so a mistake can be undone by reverting that commit.

## How the password works, and its limit

GitHub only lets someone save if they hold a GitHub token. So the site contains one token (limited to this repository, Contents read and write), **locked with the teacher's password** in `data/unlock.json`. The password unlocks it inside the browser. Neither the token nor the password appears in the repository or the built site in plain text.

The limit: the locked copy is public, so anyone can download it and try passwords on their own computer without any limit. The lock uses AES-256 with PBKDF2 (600,000 rounds), which makes each guess slow, but a short or guessable password (a name with a few digits, say) can still be found. **A long, unusual password is the only real protection.** If the password may be known, lock a new key with a new password (below) and delete the old token in GitHub settings.

### Lock a key with a password

1. Make a token at https://github.com/settings/personal-access-tokens/new
   - Repository access: **Only select repositories**, then `sookta-tracker`.
   - Repository permissions: **Contents: Read and write**. Nothing else.
   - Expiry: GitHub allows at most one year. When it expires, repeat these steps.
2. Run `npm run lock-key`. It asks for the token and the password (typing is hidden), checks the token works, and writes `data/unlock.json`.
3. Commit and push `data/unlock.json`. The site rebuilds with the new lock.

Anyone who knows the password can also read the token from the browser's storage after unlocking, so only share the password with people allowed to edit.

On a device, **Stay unlocked on this device** keeps the unlocked key in the browser so the password is not asked each time. **Lock editing on this device** (bottom of the page in edit mode) removes it.

## Adding a student

Edit `data/progress.json`: add the name to `students` and a `0` to the end of every Sookta's `done` list. New Sooktas are added from the page in edit mode.

## Commands

- `npm run dev` runs the site locally at http://localhost:3000/sookta-tracker
- `npm test` runs the unit tests.
- `npm run build` makes the static site in `out/`.
- `npm run lock-key` locks a GitHub token with a password.
