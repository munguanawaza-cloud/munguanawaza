# Firebase security rules

## Scope
- Firestore rules preserve the existing \`admins\`, \`kolwezi_chat\`, \`orders\`, and \`test\` access paths and add Ads, categories, and payment-ledger policies.
- Ads moderation accepts the existing verified bootstrap admin and \`/admins/{uid}\` grants, plus an optional server-issued \`admin: true\` Firebase Auth custom claim.
- Payment records are staff-entered after manual payment confirmation. There is intentionally no client write path for payment evidence.
- Ad Storage objects are private and owner-only. The app must not expose download tokens/URLs publicly. Public image delivery needs a trusted endpoint that checks the linked ad's published/unexpired status before it is implemented.

## Required operational work
1. Assign any \`admin: true\` custom claim only from a trusted Admin SDK environment; never from a client.
2. Use server-side code (Admin SDK / Cloud Functions) for \`views\` and \`inquiries\` counters and for public image delivery. Client writes to those counters are denied.
3. Keep phone numbers, email addresses, exact street addresses, and payment evidence outside public \`ads/{adId}\` documents.
4. Ensure public ad queries include \`status == "published"\` and an \`expiresAt\` greater than the current time; owner queries must filter \`userId == request.auth.uid\`. Active category queries should filter \`active == true\`.
5. Confirm the deployed Firebase project and named database before running deployment. The app config currently selects database \`ai-studio-munguanaweza-905bb4ff-52f9-4c65-b5cf-dbafdb709862\`; this is not proof that the Firebase CLI is authenticated to the same production project.

## Emulator tests
The behavioral test suite is in \`tests/firestore.rules.test.mjs\` and uses \`@firebase/rules-unit-testing\`. The shared GitHub Actions workflow installs the rules test tooling in an isolated temporary directory, starts the Firestore Emulator against demo project ID `demo-mungu-anaweza`, and runs `node --test tests/firestore.rules.test.mjs`. This keeps test-only tooling out of the production application dependency tree. The emulator must load the configured named database. For a local setup, an example is:

\`\`\`sh
bun add --dev @firebase/rules-unit-testing
bunx firebase emulators:exec --only firestore --project demo-mungu-anaweza "bun run tests/firestore.rules.test.mjs"
\`\`\`

Do not deploy until the emulator suite passes and the Firebase project/database target is independently confirmed. This PR does not deploy rules.


## Expiry behavior and limitation
- A direct document `get` is allowed only while a published ad has a timestamp `expiresAt > request.time`.
- Public `list` authorization is based on `status == "published"`. Firestore rules cannot prove that a client-supplied `Timestamp.now()` query bound is later than the server's `request.time`, so the client query must also include `expiresAt > now`.
- Ad documents are public content and contain no private contact/payment data. A client that deliberately omits the expiry filter can still enumerate older published ads.
- If expiry must be enforced against every possible client query, add a trusted scheduled backend that transitions expired ads to `status == "expired"`. That backend is not part of this PR and must be tested/deployed separately.
