# Chief of Staff Walkthrough

Manual validation runbook for a deployed Apps Script project. The README explains what the system does and how to install it. 
This file is for proving each workflow behaves correctly before scheduled automation is allowed to run live.

Run this in order. Start with `dryRun: true`; only switch to live mode after the dry-run checks look sane.

## 0. Preconditions

- `npm run build` has been run.
- All `.gs` files from `dist/apps-script/` have been copied into one Apps Script project.
- Google Tasks advanced service is enabled in Apps Script.
- Script Properties are set:
  - `GEMINI_API_KEY`
  - `SHORTCUT_AUTH_TOKEN`
- `src/config/user.gs` has your expected timezone, labels, persona, and schedules.
- `USER_CONFIG` does not set `dryRun: false` yet.

Expected state: dry-run is active because `DEFAULT_CONFIG.dryRun` is `true`.

## 1. First Authorization And Preflight

1. In Apps Script, run `validateSetup()`.
2. Approve requested Google permissions.
3. Read the Apps Script logs.

Expected result:

- If labels do not exist yet, validation reports missing Gmail labels.
- If secrets are missing, validation reports missing Script Properties.
- If a custom `workspace.calendarId` is wrong, validation reports the missing calendar.
- No Gmail labels, Tasks, Calendar events, emails, or triggers are created by `validateSetup()`.

## 2. Initialize Workspace Labels

1. Run `initializeWorkspace()`.
2. Open Gmail settings or Gmail left sidebar.
3. Confirm these labels exist:
   - `Processed By AI`
   - `Chief of Staff`
   - `Applications`
   - `Applications/Archive`
   - `Meetings`
   - `Meetings/Archive`
   - `Outreach`
   - `Outreach/Archive`
   - `Personal`
   - `Personal/Archive`
   - `Subscriptions`
   - `Subscriptions/Archive`

Expected result:

- Labels are created if missing.
- No emails are moved or relabeled yet except label creation itself.

## 3. Validate Again

1. Run `validateSetup()` again.
2. Check logs.

Expected result:

- Validation passes.
- Logs include enabled module IDs and required services.

Do not continue until this passes.

## 4. Dry-Run Email Triage

1. Send yourself a test email from another account or create an unread inbox email with no user labels.
2. Use a subject/body that clearly belongs to one category, for example:
   - Subject: `Interview update for test role`
   - Body: `This is a smoke test application status email.`
3. Run `runEmailTriage()`.
4. Check Apps Script logs.
5. Check the Gmail thread.

Expected dry-run result:

- Logs show the intended label operations.
- The thread is not actually labeled because dry-run is active.
- Gemini may be called.

## 5. Dry-Run Task Auditor

1. Create a Google Task in the configured task list:
   - Title: `Figure out taxes this week`
   - Notes: leave blank
2. Run `runTaskAuditor()`.
3. Check logs.
4. Check the original task.

Expected dry-run result:

- Logs show intended task patch/insert or calendar creation.
- The task is not changed.
- No calendar event is created.

## 6. Dry-Run Briefing

1. Run `runBriefing()`.
2. Check logs.
3. Check Gmail inbox/sent mail.

Expected dry-run result:

- Logs show an intended email send.
- No briefing email is actually sent.
- If there is no source data and `sendWhenEmpty` is false, logs may show the briefing was skipped.

## 7. Dry-Run Refinement Block

1. Ensure at least one task exists that would need review after live task auditing, or manually create a task note with:

   ```text
   [COS_TASK]
   status: NEEDS_REVIEW
   source: Manual Smoke Test
   updatedBy: Manual Smoke Test
   question: What is the next action?
   [/COS_TASK]

   Original input:
   Figure out taxes this week
   ```

2. Run `runRefinementBlock()`.
3. Check logs.
4. Check Calendar.

Expected dry-run result:

- Logs show intended refinement block creation/update.
- No Calendar event is created.

## 8. Create Triggers In Dry-Run Mode

1. Run `setupTriggers()`.
2. Open Apps Script **Triggers**.
3. Confirm triggers exist for:
   - `runEmailTriage`
   - `runEmailRefinement`
   - `runTaskAuditor`
   - `runBriefing`
   - `runRefinementBlock`

Expected result:

- Trigger creation is real even while module actions remain dry-run.
- Old triggers for legacy handlers are removed if present.
- No trigger is created for `doPost`, because webhook intake is deployed as a web app.

## 9. Switch To Live Mode

Only do this after dry-run logs look correct.

1. In `src/config/user.gs`, add or uncomment:

   ```js
   dryRun: false,
   ```

2. Run `npm run build`.
3. Copy the updated `dist/apps-script/config.user.gs` into Apps Script.
4. Run `validateSetup()`.

Expected result:

- Validation passes.
- Future module runs can mutate Gmail, Tasks, Calendar, and email.

## 10. Live Email Triage Check

1. Send or prepare one unread, unlabeled test email.
2. Run `runEmailTriage()`.
3. Check the Gmail thread.

Expected live result:

- The thread receives one configured category label.
- The thread receives `Processed By AI` unless it is archived by category lifecycle.
- Important/starred status may change only if Gemini requested it.

Cleanup:

- Remove test labels or delete/archive the test email if desired.

## 11. Live Task Auditor Check

1. Create a Google Task:
   - Title: `Buy smoke test groceries`
   - Notes: blank
2. Run `runTaskAuditor()`.
3. Check the task list.

Expected live result:

- The task title may be normalized.
- Notes should begin with a `[COS_TASK]` block.
- Status should be `READY` for a clear task or `NEEDS_REVIEW` for vague work.

## 12. Live Calendar Promotion Check

1. Create a Google Task:
   - Title: `Test calendar promotion tomorrow at 3pm`
   - Notes: blank
2. Run `runTaskAuditor()`.
3. Check Calendar.
4. Check Tasks.

Expected live result:

- If Gemini extracts a valid date/time, a Calendar event is created.
- The original task is completed after event creation.
- If Gemini does not extract a valid date/time, no event is created and the task is converted to a COS task block instead.

Cleanup:

- Delete the test Calendar event if created.

## 13. Live Briefing Check

1. Run `runBriefing()`.
2. Check Gmail inbox or sent mail.

Expected live result:

- A briefing email is sent to your active user email.
- The email body includes:

   ```text
   System Markers: Do Not Edit
   [COS_MODULE:briefing]
   ```

- The sent thread should receive the `Chief of Staff` label.

Note:

- Running `runBriefing()` again with unchanged inputs may skip due to fingerprint dedupe.

## 14. Live Email Refinement Check

1. Reply to the briefing email from yourself with a simple instruction:

   ```text
   Add a task to buy coffee filters.
   ```

2. Run `runEmailRefinement()`.
3. Check the thread.
4. Check Google Tasks.

Expected live result:

- The thread gets a reply with an action summary.
- The reply includes a `[COS_PROCESSED:<messageId>]` marker.
- A new Google Task is created with a `[COS_TASK]` block.
- Re-running `runEmailRefinement()` should not process the same reply again.

## 15. Live Refinement Block Check

1. Make sure at least one open task has `status: NEEDS_REVIEW` in its `[COS_TASK]` block.
2. Run `runRefinementBlock()`.
3. Check Calendar around the configured review time.

Expected live result:

- A Calendar event appears with title like `Refinement Block: 1 Items`.
- The event description lists tasks needing review.
- If there are no review tasks, an existing refinement block for that slot is removed.

Cleanup:

- Delete any smoke-test refinement block after testing.

## 16. Webhook Intake Check

1. Deploy the Apps Script project as a web app.
2. Send a POST request to the web app URL:

   ```bash
   curl -X POST 'YOUR_WEB_APP_URL' \
     -H 'Content-Type: application/json' \
     -d '{"token":"YOUR_SHORTCUT_AUTH_TOKEN","text":"I need to start thinking about taxes this week"}'
   ```

3. Check the JSON response.
4. Check Google Tasks.

Expected live result:

- Response has `ok: true` and a decision.
- If classified as `TASK`, a task is created with a `[COS_TASK]` block.

Negative test:

```bash
curl -X POST 'YOUR_WEB_APP_URL' \
  -H 'Content-Type: application/json' \
  -d '{"token":"wrong","text":"test"}'
```

Expected result:

- Response includes `Unauthorized`.
- No task is created.

## 17. Final Trigger Check

1. Confirm `dryRun: false` is still intentional.
2. Run `setupTriggers()` once more after any schedule/config edits.
3. Open Apps Script **Triggers**.

Expected result:

- Only current framework trigger handlers are present.
- Legacy framework handlers are gone.
- Unrelated project triggers are preserved.

## Pass Criteria

The smoke test passes when:

- `validateSetup()` passes after initialization.
- Dry-run logs show intended Gmail/Tasks/Calendar/email actions without mutation.
- Live email triage labels one test thread correctly.
- Live task auditing creates or updates `[COS_TASK]` blocks.
- Live calendar promotion creates an event only from valid date/time output.
- Live briefing sends one marked briefing email.
- Live email refinement processes a reply once and creates/updates tasks.
- Live refinement block creates/updates/removes the review event correctly.
- Webhook intake accepts the correct token and rejects the wrong token.
- `setupTriggers()` leaves only current framework triggers plus unrelated non-framework triggers.

## Rollback

If something looks wrong:

1. Set `dryRun: true` in `src/config/user.gs`, then run `npm run build` and copy the updated flattened file.
2. Copy the updated config into Apps Script.
3. Run `setupTriggers()` so scheduled modules continue running safely.
4. Manually remove any smoke-test Gmail labels, tasks, or calendar events created during live checks.
