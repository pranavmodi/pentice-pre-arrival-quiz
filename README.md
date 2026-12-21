## HOW TO RUN

Pentice pre-arrival quiz, Type A. A guest may know the parking price and still arrive without a reserved space. Open **Emma Wilson** in Arrivals to see a passing score, the precise rule she missed and a suggested follow-up.

**Part 2 on `change-1`** covers weekly guide changes and targeted guest notifications. See [the five-line explanation and runnable demo](CHANGE-1.md). After building, run `npm run demo:updates` for an isolated example without an API key.

**Proof of concept scope**

Quiz generation, validation, scoring, persistence and reporting are functional. Reservations and historical attempts are synthetic. Guest invitations are simulated through local links. Authentication, reservation system integration, real message delivery and human approval are outside this prototype’s scope.

**No API key is required to run the application.** Without a key, the app uses pre-reviewed quizzes for both properties.

To enable live AI generation, get your own Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey). Create a `.env.local` file in the project root, next to `package.json`, and replace the placeholder below with your key.

```dotenv
GEMINI_API_KEY=your_api_key_here
```

If the server is already running, restart it after adding the key. In **Quiz setup**, select **Prepare quiz** for a new quiz or **Regenerate quiz** to replace a reviewed quiz.

**Install and start**

Use Node.js 24 or later with npm. The app uses Node’s built-in SQLite module. The experimental SQLite warning on some Node versions is expected.

```sh
npm ci
npm run build
npm start
```

Open [the front desk](http://127.0.0.1:3000). The server binds to loopback. For development, run `npm run dev` instead. The default `arrival.sqlite` persists across restarts. To use a fresh database without disturbing another demo, start with `DATABASE_PATH=another.sqlite npm start`.

**Try the workflow**

1. In **Quiz setup**, prepare a quiz for each property. Choose coverage across sections or a focus on risk when a model is configured. Inspect the correct options and source evidence. The mode label distinguishes generated content from a reviewed fallback.
2. Open **Guest quiz** and choose Ava Chen at Harbor Lofts or Olivia Bennett at Pine Court. Answer a question and wait for “Progress saved” before refreshing. Finish the quiz, read the corrections, then try a retake.
3. Open the guest in **Arrivals**. Compare attempts and review missed options, source text and next steps. **Rule insights** counts the first completed attempt for each reservation. The ten fictional arrivals include seven seeded completions on reviewed quizzes. Those snapshots remain visible after regeneration.

**Configuration**

The two supplied guides are published unchanged in [this public GitHub Gist](https://gist.github.com/pranavmodi/6cb4c826e3848fa69ef58bb8ff57829f). To use those exact revisions, add these lines to `.env.local` and restart the server. Both links return Markdown directly without authentication or redirects.

```dotenv
HARBOR_RULES_URL=https://gist.githubusercontent.com/pranavmodi/6cb4c826e3848fa69ef58bb8ff57829f/raw/66767148f65fc87e34e938a905faf220e024f7fc/house-rules-harbor-lofts.md
PINE_RULES_URL=https://gist.githubusercontent.com/pranavmodi/6cb4c826e3848fa69ef58bb8ff57829f/raw/ac33ed9daf615aff9b5e970e2fd499f0b3890c77/house-rules-pine-court.md
```

With both URL settings unset, the demo uses identical local copies at [Harbor Lofts](http://127.0.0.1:3000/rules/house-rules-harbor-lofts.md) and [Pine Court](http://127.0.0.1:3000/rules/house-rules-pine-court.md). Set `HARBOR_RULES_URL` or `PINE_RULES_URL` to a trusted direct Markdown URL to change sources without editing code. Use synthetic material only. A new attempt checks the source hash and reuses a matching active quiz. Opening an existing attempt never calls the model.

You can also set `GEMINI_API_KEY` in the server environment. The direct Google SDK uses `gemini-3.1-flash-lite` by default. `QUIZ_MODEL` can select a compatible model. Restart after configuration changes. Gemini receives the synthetic guide and instructions. The verification request also includes the candidate prompts and options. The reservation roster and guest answers stay local.

**Verification**

```sh
npm run typecheck
npm test
# Browser tests use the production build, port 3171 and an isolated in-memory database.
npx playwright install chromium
npm run test:browser
# Optional. Export GEMINI_API_KEY to the shell first. This uses live API quota.
npm run eval:live -- --reporter=verbose --silent=false
```

The live evaluation verifies the two input hashes before calling Gemini. It fails on fallback, a missing multi-select item or obvious cross-property leakage. Separate live requests test misleading and corrected questions for check-out time, late visitor registration and second-car parking. The offline tests inject bad JSON, invalid options, false quotes, a changed numeric key, timeouts and source changes. They also verify scoring, answer-key alignment, database restarts, stale writes, duplicate submission and reporting.

**HTTP walkthrough**

With a new demo database, use this in a second shell. Indices start at zero. A new quiz can be prepared with `"property":"pine"` or `"strategy":"risk"`. Adding `"force":true` bypasses reuse. New attempts automatically prepare the property if needed.

```sh
base=http://127.0.0.1:3000/api
curl -fsS "$base/quizzes" -H 'Content-Type: application/json' -d '{"property":"harbor"}'
attempt=$(curl -fsS "$base/attempts" -H 'Content-Type: application/json' -d '{"reservation":"R109"}')
id=$(printf '%s' "$attempt" | node -p 'JSON.parse(require("fs").readFileSync(0,"utf8")).id')
curl -fsS "$base/attempts/$id"
curl -fsS -X PUT "$base/attempts/$id/answers" -H 'Content-Type: application/json' -d '{"index":0,"selected":[1],"revision":0}'
curl -fsS "$base/attempts/$id/submit" -H 'Content-Type: application/json' -d '{"revision":1}'
curl -fsS "$base/operations/arrivals"
curl -fsS "$base/operations/most-missed"
```

The first response identifies the quiz version, mode and count. The attempt starts at revision zero without an answer key. A successful save increments the revision. Repeat the PUT for each question using the latest revision or submit early as shown to score blanks as zero. The UI asks for every answer. A stale write returns 409. Replaying submit returns the stored result. POST `{"reservation":"R109","retake":true}` to `/api/attempts` to start again. Staff can inspect a full snapshot at `GET /api/quizzes/{quizId}`.

## ASSUMPTIONS

### Five decisions from the brief (page 3, section 04)

| Question | Decision | Why |
| --- | --- | --- |
| 1. What happens if the house rules do not support an AI-generated question? | Discard it. If too few valid questions remain, try one more batch. If that fails, use a reviewed quiz for the exact same guide or return HTTP 503. | Guests should only be graded on rules they could find in their guide. |
| 2. What does passing mean, and who sees the result? | Guests pass at 3.2/4 (80%) or higher. Front desk staff see the percentage, pass status and missed rules in **Arrivals**. A lower score or a high-impact miss triggers **Needs review** without blocking check-in. | A guest can pass overall and still need help with an important step, such as reserving parking. |
| 3. Can a guest retake the quiz, and what happens to the stored attempt? | Yes. After submission, a retake creates a new attempt on the current quiz. Earlier answers and scores stay intact. Staff see the latest result by default and can open previous attempts. | Staff can see what the guest learned and what they originally misunderstood. |
| 4. What stays fixed once a guest has answered? | The rules, questions, order, options, correct answers and weights are fixed from the start of the attempt. Guests can edit their selections until submission, which locks the answers and score. | A refresh or a change to the house rules should never change how an attempt is graded. |
| 5. What should the front desk do with the most missed questions? | Use **Rule insights** to identify frequent misses. Check the question and answer key against the source rule. Flag errors for correction or clarify the rule in the pre-arrival message. | Frequent misses can reveal a misleading question or unclear guest instructions. |

### Other assumptions

| Decision | How it works | Why |
| --- | --- | --- |
| Invitation timing | Plan to send the link 48 hours before arrival, or at booking for last-minute stays. The demo provides local links only. | Guests need time to act on rules such as reserving a parking space. |
| Question order | Put higher-impact rules last. For equal impact, follow the order in the guide. | The required 10% increase in weight gives more influence to mistakes with bigger consequences. |
| Partial credit | Give credit for correct choices and subtract credit for incorrect ones, with a minimum of zero. | Guests get credit for partial knowledge and gain nothing by selecting every option. |
| Rule insights | Count only the first completed attempt per reservation. Count partial answers as misses. Show misses and total attempts for each question and quiz version. | Retakes can hide initial confusion, and a percentage alone can hide a small sample. |
| Fallback | Use a prewritten quiz only when the guide exactly matches the original file for that property. | An outdated answer could teach the guest the wrong rule. |

The 80% threshold and impact ratings are starting points to check with front desk staff.

**Scoring.** A single choice earns 4 or 0. For multiple answers, use `4 × max(0, fraction of correct options selected − fraction of incorrect options selected)`. Starting at question index zero, each weight is `1.1^i`. Divide the sum of weighted points by the sum of weights. Compare the unrounded result to 3.2.

**Saved progress.** SQLite stores each quiz version with its source text and hash. Each property has one active version. A reservation can have one open attempt, which records the quiz ID, selections, revision and timestamps. Reloading restores saved choices and opens the first unanswered question, or the last one if all are answered. Submission saves the score and breakdown in one transaction.

**Question checks.** The server fetches the configured Markdown file with a six-second timeout and a 64 KB limit. It keeps the guide separate from the instructions. Zod checks for four options and valid answer indices. The app checks that the options are distinct and that each correct choice appears in a quote from the guide.

A second request asks the same model to answer the questions without seeing the proposed answers or explanations. The app rejects ambiguous questions, unsupported answers, missing conditions and disagreements about the answer key. It also checks for dropped phrases such as “past 10:00 PM” in the visitor ID rule.

The app needs 5 to 8 questions, including at least one with multiple correct answers. It can try a second batch. Each model call has a 10-second timeout, allowing up to 40 seconds across both batches. If the verifier times out or returns an invalid response, the app goes straight to the fallback. An unreadable guide returns HTTP 502. If generation fails and no fallback matches, the API returns HTTP 503.

## NOT BUILT

I built the guest quiz and front desk review first so staff can see which rules need explaining. I’d tackle the remaining work in this order.

1. **Protect guest information.** Anyone who can open the demo can see staff records. Before using real bookings, require staff sign-in, restrict access by property and give guests private links that expire. Add request limits, backups and a schedule for deleting old records.
2. **Let staff approve quizzes.** The app publishes questions automatically. Both AI checks can miss the same mistake, so staff should review answers and explanations before guests see them.
3. **Send invitations.** Connect the booking system, send each guest a quiz link automatically and let staff record follow-ups. Today the demo uses sample bookings and local links.
4. **Check whether the quiz helps.** Track preventable incidents per 100 stays and staff time spent on follow-up. Then decide whether to tailor retakes to missed rules, compare quiz versions or collect more detailed logs.

## AI LOG

- OpenAI Codex helped plan and implement the app, write the documentation and run the tests.
- Google Gemini generates questions and checks the answers in a second pass. Both passes missed a visitor ID restriction, so we added a check for missing conditions and a regression test.

## TIME SPENT

About 36 minutes of recorded Codex work across development, testing and publishing the guides. Planning and personal review took around 2 hours.
