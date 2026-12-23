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
The behavioral test suite is in \`tests/firestore.rules.test.mjs\` and uses \`@firebase/rules-unit-testing\`. Install that package as a development dependency in a controlled environment, then run the Firestore emulator and execute the Node test file. The emulator must load the configured named database. Example:

\`\`\`sh
bun add --dev @firebase/rules-unit-testing
bunx firebase emulators:exec --only firestore --project demo-mungu-anaweza "bun run tests/firestore.rules.test.mjs"
\`\`\`

Do not deploy until the emulator suite passes and the Firebase project/database target is independently confirmed. This PR does not deploy rules.
