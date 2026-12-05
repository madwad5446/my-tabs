# My Tabs

A guitar songbook app for your phone and PC. It includes your 207 saved Ultimate Guitar songs, autoscroll that remembers its speed for each song, transpose with a clear "transposed" marker, capo controls, chord diagrams, a Crowd favorites sort, and suggested songs to learn.

## How it is set up

| Piece | Where it lives | Public? |
|---|---|---|
| The app (this folder) | GitHub repo `my-tabs`, served by GitHub Pages | Public (it contains no lyrics) |
| Your songs, pasted sheets, speeds and keys | GitHub repo `my-tabs-data` | **Private** |

Lyrics stay in the private repo only. Never paste sheets into the public `my-tabs` repo.

## One-time setup (about 15 minutes, on your PC)

### 1. Put the app on GitHub Pages
1. On github.com, click **New repository**. Name it `my-tabs`, set it to **Public**, and check **Add a README file**. Create it.
2. In the new repo, click **Add file → Upload files**. Drag in everything inside this folder (index.html, sw.js, manifest.webmanifest, README.md, and the `css`, `js` and `icons` folders). Click **Commit changes**.
3. Go to **Settings → Pages**. Under "Branch," choose `main` and `/ (root)`, then **Save**.
4. After a minute, your app is live at `https://YOUR-USERNAME.github.io/my-tabs/`.

### 2. Make the private data repo
1. Click **New repository** again. Name it `my-tabs-data`, set it to **Private**, and check **Add a README file**. Create it. Leave it empty otherwise; the app fills it.

### 3. Make an access token (lets the app save to the private repo)
1. Go to **Settings (your profile) → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Name: `My Tabs app`. Expiration: your choice (1 year is fine; the app tells you when it stops working).
3. Repository access: **Only select repositories** → `my-tabs-data`.
4. Permissions → Repository permissions → **Contents: Read and write**. Nothing else.
5. Generate, and copy the token. It starts with `github_pat_`.

### 4. Connect each device
1. Open `https://YOUR-USERNAME.github.io/my-tabs/` on the PC.
2. Tap **Settings**, then enter your GitHub username, `my-tabs-data`, and the token. Tap **Save and connect**. The status should say "Synced."
3. Do the same on your Android phone in Chrome. Then open Chrome's **⋮ menu → Add to Home screen → Install**. It now opens like a regular app, full screen.

The token is stored only in that browser on that device. If you lose the phone, delete the token on GitHub and make a new one.

## Using it

- **Add lyrics and chords to a song:** open the song → **Paste the sheet** (or **Edit**). On the PC, open the tab on Ultimate Guitar, select the whole sheet, copy it, and paste it in. Chord lines and tab lines show in red, and lyrics show in black.
- **Add a new song:** tap **+** on the Songs screen.
- **Autoscroll:** ▶ starts and stops it, and so does tapping anywhere on the sheet. Use − and + or the slider to set the speed. Each song remembers its own speed on every device. The screen stays awake while it scrolls.
- **Transpose:** use − and + next to the key. When a song is not in its original key, the key box turns orange and a banner says how far it moved. **Reset** puts it back. The new key is remembered.
- **Capo:** use − and + next to the capo box. The app shows both the chord shapes you play and the key the song sounds in.
- **Easier shapes:** this suggests a capo position that keeps the song at the same pitch but uses friendlier chords.
- **Remove a song:** swipe it left in the list and tap **Remove** (on the PC, right-click it). You can also tap **Remove** inside the song. Tap **Undo** to bring it back right away, or restore it later under **Settings → Show removed songs**.
- **Crowd favorites:** sorts by how widely known each song is. Mark any song "Good for groups: Yes" (or "No") in **Edit** to pin it to the top (or drop it to the bottom).
- **Learn tab:** songs picked from your styles and artists. **Add to My Songs** puts one in your list, ready for you to paste the sheet.

## Updating the app later
To update the app, upload new versions of the changed files to the `my-tabs` repo. Phones pick up the change the next time the app opens with signal. Your songs are not affected.
