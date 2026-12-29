# Thursday Night Ledger — Setup Guide

A free, standalone website for your 5-man Thursday Night Football parlay league.
Everyone opens the same URL in Chrome or Safari, types in their leg for the week,
and you (the commissioner) mark each leg Hit or Miss after the game. Points and
standings update live for everyone.

This uses two free services:
- **GitHub Pages** — hosts the website itself, for free, at a URL like `https://yourname.github.io/parlay-tracker`
- **Firebase Firestore** — a free real-time database that stores the picks so everyone sees the same data

No coding needed beyond copy-pasting a few values. Should take about 15–20 minutes the first time.

---

## Part 1 — Create your Firebase project (the database)

1. Go to https://console.firebase.google.com and sign in with any Google account.
2. Click **Add project**. Name it something like `parlay-tracker`. You can decline Google Analytics (not needed).
3. Once the project is created, in the left sidebar click **Build → Firestore Database**.
4. Click **Create database**.
   - Choose a location close to you (any US region is fine).
   - Choose **Start in test mode** for now — we'll tighten this in Part 3.
5. Back in the project overview, click the **web icon (`</>`)** to register a new web app.
   - Give it a nickname like "parlay-web". You do **not** need Firebase Hosting — skip that checkbox.
6. Firebase will show you a `firebaseConfig` object that looks like this:

   ```js
   const firebaseConfig = {
     apiKey: "AIza...",
     authDomain: "parlay-tracker-xxxx.firebaseapp.com",
     projectId: "parlay-tracker-xxxx",
     storageBucket: "parlay-tracker-xxxx.appspot.com",
     messagingSenderId: "123456789",
     appId: "1:123456789:web:abcdef"
   };
   ```

   Copy these values into **`firebase-config.js`** in this project, replacing the `"REPLACE_ME"` placeholders.

   > These values are safe to make public — they identify your project, not secret keys. Real protection comes from Firestore Security Rules (Part 3).

---

## Part 2 — Push this project to GitHub

If you don't already have a GitHub account, create one free at https://github.com.

1. Go to https://github.com/new and create a new repository, e.g. named `parlay-tracker`. Keep it **Public** (required for free GitHub Pages) or **Private** if you have GitHub Pages access on a paid plan.
2. On your computer, open a terminal in this project folder and run:

   ```bash
   git init
   git add .
   git commit -m "Initial parlay tracker"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/parlay-tracker.git
   git push -u origin main
   ```

   (Replace `YOUR-USERNAME` with your GitHub username.)

3. On GitHub, go to your repo's **Settings → Pages**.
   - Under "Build and deployment", set **Source** to `Deploy from a branch`.
   - Set **Branch** to `main` and folder to `/ (root)`. Click **Save**.
4. Wait 1–2 minutes, then refresh the Pages settings page. It will show your live URL, something like:

   ```
   https://YOUR-USERNAME.github.io/parlay-tracker/
   ```

That's the link to send your friends.

---

## Part 3 — Lock down the database (required)

**Don't skip this.** Test mode shuts itself off after 30 days, and then nothing loads or saves.

Test mode leaves your database open to anyone on the internet, not just your friends. Since there's no login system here, the simplest reasonable fix is to only allow reads/writes to your specific document:

1. In Firebase Console → Firestore Database → **Rules** tab, replace the rules with:

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /parlayLeague/season2026 {
         allow read, create: if true;
         // Refuses any save that would drop weeks, e.g. from an old open tab.
         allow update: if request.resource.data.weeks.size() >= resource.data.weeks.size();
       }
     }
   }
   ```

   This only opens up the one document your app uses (`parlayLeague/season2026`) and blocks everything else in your project. It's not real authentication — anyone with your website link who inspects the page could still write to it — but it matches the trust level of a friend group, and it's a meaningful step up from a wide-open database. Click **Publish**.

2. Firestore's free tier ("Spark plan") includes 50,000 reads and 20,000 writes a day — miles more than 5 friends checking a scoreboard weekly will ever use. You will not be charged.

---

## Part 4 — Using it week to week

- The site opens in **View mode** by default. Anyone can type their leg into their own row — no login needed for that.
- Click **View mode** (top right) and enter the password **`Ryan123`** to unlock **Commissioner mode**. In that mode you can:
  - Tap a result badge to cycle it **Pending → Hit → Miss**
  - Click **+ New week** to open the next Thursday's slate
  - Click **Catch up** to add every missing week at once and fill in all picks and results on one page
  - Click **Download backup** to save the whole season as a spreadsheet file
  - Edit picks after kickoff (everyone else's picks lock at kickoff)
  - Click the pencil next to a name to rename someone
- The matchup shown for each week is pulled from the hardcoded 2026 schedule in `schedule.js`. It auto-advances one game at a time as you add weeks, starting from Week 2 (Sept 17, Lions at Bills) since that's the season's first real Thursday Night Football game.
- Each pick says **Saved** or **NOT saved** underneath. The site opens on the current week.
- A 🔥 marks two or more hits in a row, and a 🎉 marks a week where everyone hit.
- The kickoff lock is only on the page, like the password. It keeps honest friends honest.
- Everyone's browser updates live — no refresh needed — since it's all reading from the same Firestore document.

## Changing the password later

Open `app.js` and change the `COMMISSIONER_PASSWORD` constant near the top, then commit and push the change:

```bash
git add app.js
git commit -m "Update commissioner password"
git push
```

## Updating the schedule for future seasons

Edit the `TNF_SCHEDULE` array in `schedule.js` with next season's dates, kickoff times and matchups, then push the change the same way.
