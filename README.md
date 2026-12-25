# Suitlease API

## Code structure

Express routes in `src/routes` select authentication, validation and controller functions. Zod schemas in `src/schemas` describe request inputs. The validation middleware stores parsed values in `req.validated` and returns HTTP 400 with field errors for invalid input. Controllers coordinate application workflows. Models in `src/models` encapsulate MongoDB operations using the native driver. Database indexes are initialized in `src/services.js`. The Zod schemas validate API inputs and do not enforce database-wide document constraints.

Use Node 24 and npm. Run `npm ci`, copy .env.example to .env and supply your settings. Run `npm run dev` locally or `npm start` in production. Run `npm test` for HTTP tests with simulated external services.

## Before deployment

- Configure MONGODB_URI for Atlas or a replica set supporting transactions. DB_NAME defaults to Suitlease. GET / checks the process. GET /ready initializes unique indexes and pings MongoDB. Resolve duplicate users by email and duplicate agreements by email and apartmentNo before rollout.
- Confirm apartments use a unique apartmentNo with consistent types and numeric rent in USD. Review old pending applications and member roles because the previous server promoted applicants immediately. Reconcile checked agreements manually against approvals. Only confirmed approvals should have accepted=true, processedAt and verified rent. Reconcile existing payments before enabling monthly billing to avoid double billing.
- Configure FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY together. Quote the private key in .env and retain its newline escapes. Alternatively use FIREBASE_SERVICE_ACCOUNT containing JSON or application default credentials. Never commit keys. Review all existing admin records and set uid to the verified Firebase UID for each legitimate admin. Rotate any passwords exposed by previous logs.
- If Atlas SRV resolution fails with ECONNREFUSED, DNS_SERVERS accepts a comma-separated resolver list for the Node process. Leave it unset when system DNS works.
- A new database starts empty. Register a verified Firebase user through POST /users, then grant the intended administrator the admin role in MongoDB after checking the stored UID. Apartment documents require apartmentNo and rent. No default accounts or listings are created.
- Set CLIENT_ORIGINS to comma-separated frontend origins. Configure Stripe keys and register POST /stripe/webhook for payment_intent.succeeded. Use the endpoint signing secret. Test the full flow in Stripe test mode before going live. Configure request limits at the hosting gateway.

## Client changes

Send Authorization with Bearer followed by a Firebase ID token from a Firebase account (email verification is optional under npm run dev and required in production) on protected routes, including POST /users and POST /admin-login. The latter checks admin access after Firebase sign-in. Registration accepts name and photoURL. The server controls identity and role.

Submit apartmentNo to POST /agreements. Membership starts on approval. PATCH /agreements/respond/:id accepts a boolean accepted. Existing PUT approval and rejection routes also work.

POST /create-payment-intent bills one full month of rent per approved agreement per UTC calendar month. It ignores client amounts and returns clientSecret and amount in cents. Discounts are not applied. Coupons use code, discount (percentage) and optional description. Payment history uses USD dollars. Reconcile canceled intents manually before retrying.
