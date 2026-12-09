# Family Digital Locker: the installed web app (PWA) on GitHub Pages

This folder is the installable version of your locker. It is a small website that you put on GitHub Pages. It signs you in with Google and talks to your Apps Script project, which still holds all your documents in your own Drive. Your normal Apps Script app keeps working as before.

**What you get:** your own icon, an app window with no browser bar, an install button, and a faster start. Sharing, printing and downloading also behave better here than inside the Apps Script page, because the app is no longer shown inside a frame.

**What you do not get:** offline documents. The app needs the internet, and nothing from your vault is ever kept on the device.

You need three free accounts: your Google account (you have it), a GitHub account, and a Google Cloud project (only used to create the sign-in; no billing is needed).

There are four parts. Do them in order.

---

## Part 1. Create the Google sign-in (client ID)

1. Open https://console.cloud.google.com while signed in as the owner Google account.
2. Click the project picker at the top, choose **New project**, name it `Family Locker`, and click **Create**. Make sure it is the selected project.
3. Open the menu, then **APIs & Services**, then **OAuth consent screen** (it may be called **Google Auth Platform**).
4. Set it up: app name `Family Locker`, your email as the support email and contact email, audience **External**. Save.
5. Under **Audience**, add your own Google email (and any family member who will sign in) as a **Test user**. Leave the app in Testing; you do not need to publish it.
6. Open **Credentials** (or **Clients**), choose **Create credentials**, then **OAuth client ID**.
   - Application type: **Web application**. Name: `Family Locker web`.
   - Under **Authorized JavaScript origins** click **Add URI** and enter `https://YOURNAME.github.io` (replace YOURNAME with your GitHub username). Enter only the site address: no `/family-locker`, no slash at the end.
   - Leave redirect URIs empty. Click **Create**.
7. Copy the **Client ID**. It ends with `.apps.googleusercontent.com`. You will use it twice.

---

## Part 2. Prepare Apps Script

1. In your script project, **add** a new file named `ApiGateway` (a .gs file) and paste in `ApiGateway.gs`.
2. **Replace** these files with the new versions: `Security.gs`, `Database.gs`, `ExpiryManager.gs`, `Tests.gs`, `Config.gs`, `Index.html`, `JavaScript.html`, and `appsscript.json`. (appsscript.json gained one permission, to let the script ask Google to check sign-ins.)
3. Open `ApiGateway.gs`. Near the top, change the two lines:
   - `PWA_CLIENT_ID` to your Client ID from Part 1.
   - `PWA_SITE_URL` to `https://YOURNAME.github.io/family-locker/` (use your username and your repository name from Part 3).
4. Save every file. Run **`setup`** once. Then run **`setupPwa`** and approve the new permission (Connect to an external service). The log should say the installed web app is set up.
5. Run **`testAll`**. The last line should say all checks passed. The Phase 7 lines should say PASS.
6. Create the API deployment: **Deploy**, then **New deployment**, click the gear icon and choose **Web app**.
   - Description: `Installed app API`.
   - **Execute as: Me**.
   - **Who has access: Anyone**.
   - Click **Deploy** and copy the **Web app URL**. It ends in `/exec`. You will use it in Part 3.
7. Your original owner-only deployment stays as it is. Update it too: **Deploy**, **Manage deployments**, pencil icon, **Version: New version**, **Deploy**.

"Anyone" only means anyone can *reach* the address. Nobody can do anything without signing in with a Google account you have allowed, and only a fixed list of functions can be called. Setup, tests and repair functions are not reachable.

---

## Part 3. Put the app on GitHub Pages

1. Sign in at https://github.com. Click **New repository**. Name it `family-locker`, choose **Public**, and click **Create repository**. (A free GitHub account needs a public repository for Pages. It will contain only the app's pages and icons, never your documents or any secret.)
2. Click **Add file**, then **Upload files**. Drag in everything from this folder: `index.html`, `app.js`, `styles.css`, `config.js`, `sw.js`, `manifest.webmanifest`, and the whole `icons` folder. `index.html` must sit at the top level of the repository, not inside another folder. Click **Commit changes**.
3. Open **Settings**, then **Pages**. Under **Build and deployment** choose **Deploy from a branch**, branch **main**, folder **/ (root)**, and click **Save**. After a minute or two the page shows your address: `https://YOURNAME.github.io/family-locker/`.
4. Open `config.js` in the repository, click the pencil icon, and fill in the two values:
   - `apiUrl`: the Web app URL from Part 2, step 6.
   - `googleClientId`: your Client ID from Part 1.
   Click **Commit changes**.

---

## Part 4. Open it and install it

1. Open `https://YOURNAME.github.io/family-locker/` and click **Sign in with Google**. Choose your account. If Google says the app is not verified, that is expected for your own private project: continue.
2. Install it:
   - **Android (Chrome):** the **Install this app** button appears on the sign-in page, or use the menu, then **Install app**.
   - **iPhone (Safari):** tap **Share**, then **Add to Home Screen**.
   - **Computer (Chrome or Edge):** click the install icon at the right end of the address bar.
3. Open the installed app. Sign in again if asked.

---

## How it behaves

- A sign-in lasts 2 hours and extends itself while you use the app. It is kept only until you close the app window.
- **Lock** and the idle lock now sign you out completely. Opening the app again needs your Google sign-in, so it is real protection, not just a privacy screen.
- **Sign out** signs out this device. **Settings, Security, Sign out the installed app everywhere** ends every device's session at once.
- Links in reminder emails now open the installed app and go straight to the document.
- Only the owner and any active people in the `Authorized_Users` sheet can sign in.
- Everything else works as before: uploads, scanning, search, expiry reminders, backups, reports and sharing.

---

## Updating later

- **Page changes:** on GitHub, **Add file, Upload files**, drop the new files with the same names, and commit. The app picks them up on the next open.
- **Server changes:** replace the Apps Script files, then update **both** deployments to a new version (the owner-only one and the `Installed app API` one).

---

## If something goes wrong

| What you see | Likely cause | What to do |
|---|---|---|
| Setup needed: put your web app address and Google client ID in config.js | config.js still has the placeholders | Edit config.js on GitHub (Part 3, step 4) |
| The Google button does not appear, or the browser console says the origin is not allowed | The origin in Part 1 does not match exactly | In Google Cloud, Credentials, your client: the origin must be exactly `https://YOURNAME.github.io`, no path and no slash. Wait a few minutes after saving |
| This Google account is not allowed to sign in | The account is not the owner or an active user, or the Client ID in ApiGateway.gs differs from config.js | Check both Client IDs match. Add the person in the `Authorized_Users` sheet |
| The installed web app is not set up on the server yet | setupPwa has not run | Fill in the two constants in ApiGateway.gs and run setupPwa |
| Could not reach the server | The API deployment is not set to Anyone, the address is not the /exec one, or the network blocks it | Check Part 2, step 6, and that apiUrl in config.js is that exact address |
| Please sign in again keeps appearing | The session expired or sessions were signed out everywhere | Sign in again |
| A blank page on GitHub | index.html is inside a folder, or Pages is not switched on yet | Move index.html to the top level and recheck Settings, Pages |
| Changes do not show | The old copy is still being used | Close and reopen the app, or hard-refresh (Ctrl+Shift+R) |
| Too many failed sign-in attempts | 20 failed sign-ins in a row pause sign-in for 15 minutes | Wait 15 minutes, then sign in with the right account |

---

## What is stored where

- **GitHub:** the app's pages and icons only. No documents, no passwords, no secrets. The web app address and the client ID in config.js are public identifiers.
- **Your phone or computer:** the app shell (so it opens quickly) and a sign-in token for the open window. No documents, lists or file data.
- **Your Google account:** all documents, the index, the backups, and the secret used to sign session tokens (kept in the script's private properties).

To switch the installed app off, set the `Installed app API` deployment back to **Only myself**, or archive that deployment.
