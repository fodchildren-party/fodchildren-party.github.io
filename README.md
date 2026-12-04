# FOD Children Party

A Next.js static site for party programs and registration, backed by Firebase Authentication and Cloud Firestore. GitHub Actions publishes the static export to GitHub Pages.

## Local development

```powershell
npm install --ignore-scripts
npm run dev
```

Open `http://localhost:3000`. This workspace's npm policy blocks lifecycle scripts; install dependencies with `--ignore-scripts` when running locally.

The Firebase web configuration is public client configuration, not an admin secret. It is injected from GitHub Actions repository variables during Pages builds and read from `.env.local` for local development. `NEXT_PUBLIC_` values are intentionally present in the published browser bundle; never place service-account keys, passwords, or other private credentials in these variables.

Set these values in GitHub repository **Settings → Secrets and variables → Actions → Variables** and in an ignored local `.env.local`:

- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_DATABASE_URL`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`

Enable Email/Password in Firebase Authentication and create a Firestore database in project `fodchildren-party`.

## Create an administrator

Create the administrator account in Firebase Console under Authentication, then create a Firestore document at `admins/{AUTH_UID}`. The document may contain `{ "role": "admin" }`; the app and Firestore rules authorize access by the document's existence and matching UID.

The login form suggests `admin@gmail.com`, but no password or privileged account is stored in this repository. Do not deploy the supplied weak starter password. Create a unique password in Firebase Console and change it immediately if it has already been used anywhere.

## Firestore data and privacy

- `programs`: public program details, writable by admins.
- `attendees`: full registration details, readable and writable only by admins except for atomic public registration creates.
- `attendeeDirectory`: approved attendees' public display name, gender, and program association. The public Attendees modal exposes this information; obtain guardian consent before adding attendees to the public directory.
- `nameReservations`: deterministic reservation keys that prevent duplicate first, middle, and last name combinations from being created through Firestore.
- `admins`: administrator UID documents, provisioned in the Firebase Console.

Registration creates a pending attendee and name reservation in one Firestore batch. Admins can add, edit, approve, disapprove, or remove attendees; approving creates the public directory record, while disapproving removes it. Only approved attendees count toward the dashboard's gender and age-group totals. Firestore rules prevent public registrations from setting approval or writing directory records. Existing directory records without an `approved: true` field are excluded from public reads.

## Deploy Firestore rules

For a local deployment, install/use Firebase CLI, authenticate with a Firebase project maintainer account, and deploy:

```powershell
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules --project fodchildren-party
```

The `Deploy Firestore rules` workflow is manual. Add a Firebase service-account JSON key with Firestore Rules deployment permissions as the GitHub Actions secret `FIREBASE_SERVICE_ACCOUNT`, then run the workflow from the Actions tab.

## Deploy to GitHub Pages

Push to `main` to run `.github/workflows/pages.yml`. In the repository settings, set Pages deployment source to **GitHub Actions**. The project is configured for static export at the repository root (`fodchildren-party.github.io`).

Build locally with:

```powershell
npm run build
```

The exported site is written to `out/`.
