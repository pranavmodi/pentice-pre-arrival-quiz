# Weekly house-rule updates

## Approach in five lines

1. I store the guide each reservation received, independently of quiz versions.
2. I compare changed Markdown with the last publication and check Gemini’s proposed changes against both sources.
3. I match rules to confirmed stays by building, dates and booking details, flagging uncertain cases for operations.
4. I skip facts already communicated or demonstrated by a fully correct answer about that specific updated rule.
5. I combine remaining changes into one simulated message per stay and record successful delivery in SQLite to prevent repeats.

## Try it

Use Node 24 or later. From the project root on `change-1`, run the following commands.

```sh
npm ci
npm run build
npm run demo:updates
```

The demo runs the production API against a local Markdown server and an in-memory database. It checks Harbor Lofts, changes parking from $18 to $25, then checks again. Finally it adds a new EV charging rule. No booking records the vehicle type, so the last check creates one building review and sends zero additional messages. No API key, external messages or edits to the bundled files are needed.

| Reservation | First price change | Repeat check |
| --- | --- | --- |
| R109 Ava | Send the new price | Already informed |
| R105 Maya | Ask operations about missing parking data | Still awaiting review |
| R101 Emma and R104 James | Skip because they do not need parking | Skip |
| R107 Sofia | Skip because no initial message was sent | Skip |

## Run against the configured guides

Start the app with `npm start`. In a second terminal, run `npm run check:updates` to poll both buildings once. For port 4000 use `PORT=4000 npm run check:updates`. An external scheduler can run that command hourly. No timer starts inside the web process. The two pinned Gist revisions in the README are fixed examples. Use a trusted URL that serves the latest Markdown for recurring checks.

```sh
base=http://127.0.0.1:3000/api/properties/harbor
curl -fsS "$base/check-updates" -H 'Content-Type: application/json' -d '{}'
curl -fsS "$base/updates"
```

Use `pine` for Pine Court. The first call returns decisions, reviews and simulated deliveries. The second returns the last report and message history. The request cannot override the configured source URL. The existing app and guest quiz flow are unchanged.

## Assumptions and limits

- **Baseline.** The first poll seeds the original appendix as the guide previously sent to the synthetic roster, except R107. Stays begin two days after seeding and last four nights. A real booking feed would call `saveStay` when details change and `initial` when the initial message succeeds. Completion of a quiz alone never creates a message history.
- **Dates.** Use Chicago calendar dates, arrival inclusive and departure exclusive. Arrival and checkout rules use their respective event dates. Undated rules apply immediately, including new parking prices for existing bookings. Use ISO dates, for example “The gym is closed from 2026-12-26 through 2026-12-28.” “Through” includes the last day, “until” excludes it. After midnight means before 06:00 for the demo.
- **Scope.** The catalog in `lib/updates/rules.ts` recognizes common rules in the two guides. Markdown formatting and sentence order are ignored. It expects self-contained rule sentences, with dates and conditions in the same sentence. Unsupported content, ambiguous dates or conflicting audience predictions go to building review. A missing guest detail goes to reservation review. The next check reevaluates affected stays, even with an unchanged hash. Operations can inspect reviews through the API. There is no staff approval screen.
- **AI.** With `GEMINI_API_KEY`, the server sends changed rule excerpts together for one interpretation per changed document, with one retry and a ten-second limit per call. Guest details stay local. Exact quote and ID coverage, schema, numeric and audience checks constrain the response. Model failure leaves the last publication intact. Without a key, the local parser handles supported factual edits and flags uncertain wording. Neither path guarantees understanding of arbitrary prose.
- **Acknowledgement.** A submitted answer after the last successful communication must earn full credit, match the current rule and explicitly cover the changed wording, amount or time. A high total, a related question or partial credit does not count. Omitted or removed rules do not gain a quiz acknowledgement.
- **Delivery.** Each successful event saves the reservation’s cumulative known facts. A failed simulated send leaves them unchanged. A transaction checks the publication again and writes the simulated receipt and updated history together. An overlapping stale poll gets HTTP 409 and can retry. Production delivery would need a durable outbox, provider idempotency and delivery confirmations. Nothing here sends real SMS or email.

## Checks

`npm test` includes the reservation, quiz, retry, concurrency, persistence and failure cases. `npm run typecheck` checks types. After building, run `npm run test:browser` with Playwright Chromium installed. With an exported Gemini key, `npm run eval:live` also tests the original quiz flow and five change scenarios on the two synthetic guides. Live evaluations use provider quota.
