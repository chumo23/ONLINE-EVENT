# Storing data in Firebase

Accounts, maps (every published version + the editor draft), admin settings and upload records
can live in **Cloud Firestore** instead of PostgreSQL. The game server itself (Colyseus, LiveKit
tokens, the REST API) still runs as before: Firebase only replaces the database.

Uploaded files stay in the upload folder (or S3/R2); only their records go to Firestore.

## 1. Create the Firebase project (once)

1. Open https://console.firebase.google.com → **Add project** (Google Analytics is not needed).
2. **Build → Firestore Database → Create database**. Pick a location near your players
   (e.g. `asia-southeast1` Singapore) and **Production mode** (only the server reads and
   writes; browsers never talk to Firestore directly).
3. **Project settings (⚙) → Service accounts → Generate new private key**. A JSON file downloads.
4. Rename it `firebase-key.json` and put it in `apps/server/` (git ignores it).
   **Never commit it or paste its contents anywhere**: it is the full key to your data.

## 2. Switch the server to Firebase

In `.env`:

```
DATA_BACKEND=firebase
FIREBASE_SERVICE_ACCOUNT=firebase-key.json
```

Optional, to bring over the accounts, maps and settings you already have in PostgreSQL
(run it while PostgreSQL is still running; user ids are kept, so nobody has to log in again):

```
pnpm --filter @ves/server data:copy-to-firebase
```

Then start as usual (`run.bat` skips the local database when `DATA_BACKEND=firebase`).
The startup log shows `[map] "…" vN (firebase)`. If the key or Firestore is wrong, the server
stops with a message saying so.

To go back, set `DATA_BACKEND=postgres` (the PostgreSQL data is untouched by the copy).

## What is where (Firestore console → Data)

| Collection | One document per | Fields |
|---|---|---|
| `users` | account | `email`, `role` (user/coadmin; admins come from `ADMIN_EMAILS`), `createdAt`, `lastLoginAt`, `passwordHash` (scrypt), `tokenVersion` |
| `userEmails` | email | `userId` (keeps emails unique) |
| `emailCodes` | pending sign-up / reset code | `codeHash`, `expiresAt`, `attempts` |
| `mapReleases` | published map version | `version`, `objects` (count), `gz` (gzipped map JSON), `createdAt` |
| `mapDraft` | `main` | the editor's draft (`gz`) |
| `counters` | `mapRelease` | `next` = last version number |
| `settings` | `event`, `proximity`, `mapSeedHash` | `value` |
| `uploads` | uploaded file | `originalName`, `mime`, `size`, `url`, `createdAt` |

Editing documents by hand in the console works (e.g. a user's `role`), but don't touch
`passwordHash`, `gz` or `counters`.

## Cost

The Spark (free) plan covers a small event easily: 50k reads, 20k writes and 1 GiB per day.
Each player login is a few reads; a map is read once per server start.

## Local emulator (optional, for testing without a project)

`firebase emulators:start --only firestore --project demo-snow-town`, then in `.env`
`DATA_BACKEND=firebase`, `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` and no key.
