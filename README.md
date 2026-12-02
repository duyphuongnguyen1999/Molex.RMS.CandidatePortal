# Molex RMS Candidate Portal

Mobile-first Angular SPA for collecting candidate contact details and identity information from the QR code on a Vietnamese Citizen Identity Card (CCCD).

This application is a public-facing component of the Molex Recruitment Management System (RMS). It provides candidates with a focused four-step flow for securely verifying their email address, scanning their CCCD QR code, reviewing the extracted information, and submitting the application.

## Candidate Flow

The candidate completes four steps:

1. **Guidance**
2. **Email verification**
3. **Extract personal information by scanning QR code in national card**
4. **Information review and submission**

The interface is optimized for mobile devices because candidates are expected to use a phone camera to scan the QR code on their CCCD.

---

## Key Features

### Mobile-first user experience

- Responsive card-based layout optimized for mobile browsers.
- Four short and focused steps.
- Sticky action buttons on small screens.
- Compact progress indicator.
- No horizontal scrolling on supported mobile screen sizes.

### Google email verification

- Uses Google Identity Services to verify the candidate's email address.
- Displays the verified email immediately after Google authentication succeeds.
- Google authentication is independent from the consent checkbox.
- Does not create a Supabase Auth account for the candidate.
- Does not require a Google client secret in the Angular application.

### CCCD QR scanning

Candidates can obtain CCCD information using either:

- the phone camera; or
- an existing image containing the CCCD QR code.

The scanner is presented through a mobile-friendly tab container:

```text
Camera | Choose image
```

Only one scanning method is displayed at a time.

The application:

- prioritizes the rear-facing camera on mobile devices;
- scans QR codes only;
- displays a centered QR viewfinder;
- stops the camera after a valid CCCD QR code is detected;
- parses the QR data locally in the browser.

### Privacy-aware processing

The selected image and raw QR content remain on the candidate's device.

Only the parsed fields required for recruitment are submitted:

- verified email address;
- phone number;
- citizen ID number;
- previous ID number, when available;
- full name;
- date of birth;
- gender;
- address;
- issue date;
- consent version and timestamp.

The browser does not have direct write access to the database.

---

## Technology Stack

- Angular
- TypeScript
- Google Identity Services
- ZXing QR scanner
- Supabase Edge Functions
- Supabase PostgreSQL
- GitHub Actions
- GitHub Pages

---

## Prerequisites

Install the following tools before running or deploying the project:

- Node.js compatible with the Angular version declared in `package.json`
- npm
- Supabase CLI
- Git
- A Google Cloud project
- A Supabase project
- A GitHub repository

Confirm the local versions:

```bash
node --version
npm --version
supabase --version
git --version
```

---

## Project Structure

```text
.
├── public/
│   ├── logo-molex.svg
│   └── logo-creating-connections-for-life.svg
│
├── src/
│   ├── app/
│   │   ├── app.html
│   │   ├── app.scss
│   │   ├── app.ts
│   │   └── utils/
│   │       └── citizen-qr.ts
│   │
│   ├── environments/
│   │   ├── environment.ts
│   │   └── environment.production.ts
│   │
│   ├── index.html
│   └── main.ts
│
├── supabase/
│   ├── functions/
│   │   └── submit-candidate/
│   │       ├── index.ts
│   │       └── deno.json
│   │
│   └── migrations/
│       └── candidate_submissions.sql
│
├── .github/
│   └── workflows/
│       └── deploy-pages.yml
│
├── angular.json
├── package.json
├── tsconfig.json
└── README.md
```

---

## Frontend Configuration

Update the development configuration:

```text
src/environments/environment.ts
```

```ts
export const environment = {
  production: false,

  googleClientId:
    'YOUR_GOOGLE_WEB_CLIENT_ID.apps.googleusercontent.com',

  submitCandidateUrl:
    'https://YOUR_PROJECT_REF.supabase.co/functions/v1/submit-candidate',

  consentVersion:
    '2026-01',
} as const;
```

Update the production configuration:

```text
src/environments/environment.production.ts
```

```ts
export const environment = {
  production: true,

  googleClientId:
    'YOUR_GOOGLE_WEB_CLIENT_ID.apps.googleusercontent.com',

  submitCandidateUrl:
    'https://YOUR_PROJECT_REF.supabase.co/functions/v1/submit-candidate',

  consentVersion:
    '2026-01',
} as const;
```

These values are public application configuration:

- `googleClientId` identifies the Google web application.
- `submitCandidateUrl` is the public Edge Function endpoint.
- `consentVersion` identifies the privacy notice accepted by the candidate.

Do not place any of the following values in Angular environment files:

```text
Google client secret
Supabase service-role key
Database password
Private signing key
```

Anything included in an Angular application can be inspected from the browser after deployment.

---

## Google Identity Configuration

Open Google Cloud Console and configure Google Auth Platform.

### Create the OAuth client

Create a client with the following application type:

```text
Web application
```

Add the exact JavaScript origins used by the application.

Development:

```text
http://localhost
http://localhost:4200
```

GitHub Pages:

```text
https://YOUR_GITHUB_USER.github.io
```

Origins must:

- include the protocol;
- include the port when applicable;
- not include a path;
- not include a trailing slash.

Correct:

```text
https://YOUR_GITHUB_USER.github.io
```

Incorrect:

```text
https://YOUR_GITHUB_USER.github.io/rms-candidate-portal/
```

The production origin must also be included in the Supabase `ALLOWED_ORIGINS` secret.

### Client secret

This project uses Google Identity Services to obtain an ID token through the browser callback flow.

A Google client secret is not required by the Angular application and must never be included in the frontend source.

---

## Run Locally

Install dependencies:

```bash
npm install
```

Run the CCCD QR parser tests:

```bash
npm run check:parser
```

Start the Angular development server:

```bash
npm start
```

Open the application at:

```text
http://localhost:4200
```

Camera access is available on:

- `localhost`; or
- pages delivered through HTTPS.

To test the camera on a physical phone, use an HTTPS deployment rather than an unsecured local network URL.

---

## Supabase Setup

### Install Supabase CLI

```bash
npm install supabase --save-dev
```

### Sign in to Supabase CLI

```bash
supabase login
```

### Link the local project

```bash
supabase link --project-ref YOUR_PROJECT_REF
```

### Apply database migrations

```bash
supabase db push
```

Confirm that the following table has been created:

```text
public.candidate_submissions
```

The migration:

- creates the submission table and database constraints;
- enables Row Level Security;
- removes direct table access from `anon` and `authenticated`;
- allows database writes only through trusted server-side execution.

Candidates are not Supabase Auth users.

---

## Configure Edge Function Secrets

Set the Google Web Client ID:

```bash
supabase secrets set GOOGLE_CLIENT_ID="YOUR_GOOGLE_WEB_CLIENT_ID.apps.googleusercontent.com"
```

Set the active consent version:

```bash
supabase secrets set CONSENT_VERSION="2026-01"
```

Set the permitted browser origins:

```bash
supabase secrets set ALLOWED_ORIGINS="http://localhost:4200,https://YOUR_GITHUB_USER.github.io"
```

Supabase provides the following environment variables to the deployed Edge Function runtime:

```text
SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY
```

The service-role key must only be accessed by the Edge Function. Never copy it into Angular, commit it to Git, or expose it through GitHub Pages.

---

## Deploy the Edge Function

Deploy the candidate submission endpoint:

```bash
supabase functions deploy submit-candidate --no-verify-jwt
```

The `--no-verify-jwt` option is required because candidates do not authenticate through Supabase Auth.

The function performs its own authentication by verifying the Google ID token.

After deployment, the endpoint is:

```text
https://YOUR_PROJECT_REF.supabase.co/functions/v1/submit-candidate
```

Use this URL as `submitCandidateUrl` in the Angular environment configuration.

---

## Submission Security Model

The Edge Function does not trust an email address supplied directly by the browser.

The submission flow is:

1. Google Identity Services returns an ID token to Angular.
2. Angular sends the ID token and candidate data to the Edge Function.
3. The Edge Function verifies:
   - the Google token signature;
   - token issuer;
   - token audience;
   - token expiry;
   - `email_verified`;
   - request origin;
   - active consent version;
   - candidate field formats.
4. The Edge Function obtains the email from the verified token.
5. The Edge Function writes the validated submission using the server-side service-role key.

The browser never receives the service-role key and has no direct insert permission on the database table.

---

## Idempotent Submission

Angular generates a UUID for each submission request:

```ts
crypto.randomUUID();
```

The UUID is stored as the primary key of the submission.

If a network interruption causes Angular to retry the same request, the Edge Function compares the existing record with the submitted data. When the records match, the function returns the existing submission instead of creating a duplicate.

A new request ID must not be generated when retrying the same submission.

---

## Consent Version

`consentVersion` identifies the exact privacy notice accepted by the candidate.

Example:

```text
2026-01
```

When the privacy notice changes, update the version in both locations:

```text
Angular environment configuration
Supabase CONSENT_VERSION secret
```

For example:

```text
2026-01 → 2026-02
```

The Edge Function rejects a submission when the version sent by Angular does not match the active server-side version. This prevents an outdated browser session from submitting against a newer privacy notice.

---

## Build for Production

Run:

```bash
npm run build
```

For GitHub Pages, the base path must match the repository name.

Example repository:

```text
rms-candidate-portal
```

Build command:

```bash
npm run build -- --base-href=/rms-candidate-portal/
```

Angular typically produces the static deployment files under:

```text
dist/PROJECT_NAME/browser/
```

Confirm the actual output path in `angular.json` before configuring the GitHub Pages workflow.

---

## Deploy to GitHub Pages

The repository includes:

```text
.github/workflows/deploy-pages.yml
```

The workflow:

1. checks out the source;
2. installs dependencies using `npm ci`;
3. builds Angular with the repository base path;
4. uploads the static browser output;
5. deploys the artifact to GitHub Pages.

In the GitHub repository:

```text
Settings
→ Pages
→ Build and deployment
→ Source
→ GitHub Actions
```

After the workflow succeeds, the site is available at:

```text
https://YOUR_GITHUB_USER.github.io/rms-candidate-portal/
```

Before testing production, confirm that this origin is configured in both:

- Google Authorized JavaScript origins;
- Supabase `ALLOWED_ORIGINS`.

---

## Validation and Testing

### Local validation

```bash
npm install
npm run check:parser
npm run build
```

### Candidate flow

Verify all four steps:

- consent is required before continuing;
- Google email appears immediately after authentication;
- email display does not depend on the consent checkbox;
- camera scanning works using a rear-facing camera;
- image-based QR scanning works;
- only valid CCCD QR data is accepted;
- the camera stops after a successful scan;
- candidate information appears correctly on the confirmation screen;
- phone validation works;
- successful submission creates one database record;
- retrying the same request does not create a duplicate.

### Mobile validation

Test on representative devices and browsers:

- Android with Google Chrome;
- iPhone with Safari;
- supported corporate mobile browsers, if applicable.

Verify:

- no horizontal overflow;
- camera permission behavior;
- QR focus and scan performance;
- sticky action buttons;
- Google authentication popup behavior;
- image selection from camera roll;
- readable text and tap targets.

---

## Production Readiness Checklist

### Configuration

- [ ] Replace every `YOUR_...` placeholder.
- [ ] Use the same Google Web Client ID in Angular and the Edge Function secret.
- [ ] Configure the exact Google JavaScript origins.
- [ ] Configure the exact origins in `ALLOWED_ORIGINS`.
- [ ] Confirm the GitHub Pages base path.
- [ ] Confirm the Angular build output path.

### Privacy and compliance

- [ ] Replace the provisional privacy wording with the approved Molex privacy notice or link.
- [ ] Confirm the consent version with the process owner.
- [ ] Define the retention period for candidate data.
- [ ] Define who may access candidate submissions.
- [ ] Define correction and deletion procedures.
- [ ] Confirm incident reporting and response responsibilities.
- [ ] Confirm whether additional candidate notices or localization are required.

### Security

- [ ] Confirm the service-role key is not present in Angular.
- [ ] Confirm the service-role key is not committed to Git.
- [ ] Confirm direct database access is revoked from `anon` and `authenticated`.
- [ ] Confirm the Edge Function validates Google ID tokens.
- [ ] Confirm CORS origins are restricted.
- [ ] Confirm server-side validation matches database constraints.
- [ ] Review Edge Function logs without logging ID tokens, raw QR data, or complete CCCD information.

### Functional testing

- [ ] Test Google authentication from localhost.
- [ ] Test Google authentication from GitHub Pages.
- [ ] Test camera scanning on Android.
- [ ] Test camera scanning on iPhone.
- [ ] Test image QR scanning.
- [ ] Test invalid and non-CCCD QR codes.
- [ ] Test phone validation.
- [ ] Test duplicate submission retry.
- [ ] Confirm successful insertion in `candidate_submissions`.

---

## Important Files

| File | Purpose |
|---|---|
| `src/app/app.html` | Four-step candidate interface |
| `src/app/app.scss` | Mobile-first visual system |
| `src/app/app.ts` | Google identity, scanner, validation, and submission flow |
| `src/app/utils/citizen-qr.ts` | Vietnamese CCCD QR parser |
| `src/environments/environment.ts` | Local public configuration |
| `src/environments/environment.production.ts` | Production public configuration |
| `supabase/functions/submit-candidate/index.ts` | Trusted server-side submission endpoint |
| `supabase/functions/submit-candidate/deno.json` | Edge Function dependency configuration |
| `supabase/migrations/` | Database schema, constraints, and access control |
| `.github/workflows/deploy-pages.yml` | Automated GitHub Pages deployment |

---

## Data Handling Summary

| Data | Processed in browser | Sent to server | Stored |
|---|---:|---:|---:|
| Selected CCCD image | Yes | No | No |
| Raw QR string | Yes | No | No |
| Parsed CCCD fields | Yes | Yes | Yes |
| Google ID token | Temporarily | Yes | No |
| Verified email | Displayed | Derived by server | Yes |
| Phone number | Yes | Yes | Yes |
| Consent version and time | Yes | Yes | Yes |
| Supabase service-role key | No | Server only | Supabase secret |

---

## Operational Notes

- The Angular application and Edge Function are deployed independently.
- Updating Angular requires a new GitHub Pages deployment.
- Updating the Edge Function requires a new Supabase function deployment.
- Updating the database schema requires a new migration and `supabase db push`.
- Updating the privacy notice requires a new consent version in both Angular and Supabase.
- Do not log raw ID tokens, raw QR strings, complete CCCD details, or service-role credentials.

---

## License and Ownership

Internal Molex recruitment application.

The project owner should define repository visibility, contribution rules, support ownership, privacy approval, and production access before release.