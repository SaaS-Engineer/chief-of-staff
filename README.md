# Chief of Staff Apps Script Framework

Personal automation system that turns Gmail, Google Tasks, Calendar, and Gemini into a lightweight Chief of Staff. It triages inbox threads, converts vague inputs into structured tasks, sends daily briefings, processes replies as instructions, and reserves refinement time for work that needs human judgment.

This is not a hosted SaaS app. It runs inside your own Google Apps Script project, uses your Google account permissions, and keeps configuration in repo-owned `.gs` files plus Apps Script Script Properties for secrets.

## What It Does

The framework runs a set of scheduled and on-demand workflows:

- Email triage labels unread Gmail threads into configured workflow buckets, marks important/starred items when appropriate, and archives completed or stale threads.
- Task review audits Google Tasks, normalizes vague tasks, adds structured `[COS_TASK]` metadata, and promotes time-specific work onto Calendar.
- Daily briefing collects Gmail, Calendar, and Tasks context into one marked email thread that can be replied to with follow-up instructions.
- Email refinement reads replies to Chief of Staff threads, turns instructions into task/calendar actions, and marks processed messages so replies are not handled twice.
- Refinement blocks schedule review time for tasks that need clarification, then update or remove the block as the queue changes.
- Intake webhook accepts short text from shortcuts or other tools and routes it into the task system when appropriate.

## System Model

The project is deliberately modular:

- `src/config/`: default, example, and personal configuration.
- `src/engine/`: shared config merge, Gemini calls, Workspace operations, logging, and trigger management.
- `src/modules/`: independent workflows for triage, tasks, briefing, refinement, and intake.
- `scripts/`: local tooling, including the Apps Script flatten build.
- `tests/`: local pure-helper coverage.

Apps Script itself is flat: all `.gs` files share one global scope. The repo uses folders for maintainability, then `npm run build` generates flat deployment files in `dist/apps-script/`.

## Current Scope

This v1 is config-file based:

- No external OAuth app.
- No installer.
- No hosted control plane.
- No database beyond Gmail labels, Task notes, Calendar events, and Apps Script properties.

Google authorization happens through Apps Script the first time you run the setup and module functions.

## Core Workflows

### Email Triage

`runEmailTriage()` searches unread/unprocessed Gmail threads, sends bounded message context to Gemini, and applies configured category labels. It can recheck selected existing labels, archive completed items, and tag self-referential assistant threads with the `Chief of Staff` label.

### Task Review

`runTaskAuditor()` scans open Google Tasks, classifies whether each task is actionable, needs review, or should become a Calendar event, then writes structured metadata into the task notes. Time-specific tasks can be promoted to Calendar and completed in Tasks.

### Daily Briefing

`runBriefing()` gathers recent Gmail, Calendar, and Task context, dedupes repeated briefings by fingerprint, and sends a marked briefing email. Replies to that thread become an input channel for later refinement.

### Email Refinement

`runEmailRefinement()` reads unprocessed replies in assistant-labeled threads. It interprets the reply as an instruction, applies supported actions, and replies with an action summary. Processed reply markers prevent duplicate execution.

### Refinement Block

`runRefinementBlock()` finds tasks marked `NEEDS_REVIEW` and creates or updates a Calendar block for resolving them. If no review queue remains, it removes the configured block for that slot.

### Intake Webhook

`doPost(e)` accepts JSON from a shortcut or external tool:

```json
{
  "token": "value matching SHORTCUT_AUTH_TOKEN",
  "text": "I need to start thinking about taxes this week"
}
```

Valid requests are classified and routed into Google Tasks when appropriate.

## Setup

### 1. Configure

Edit `src/config/user.gs`.

Current default user config includes:

- User: `Matts`
- Timezone: `America/Chicago`
- Persona: `Fox`
- Gmail system labels: `Processed By AI`, `Chief of Staff`
- Categories: `Applications`, `Meetings`, `Outreach`, `Personal`, `Subscriptions`
- Task list: `@default`
- Briefing: 8 AM Chicago time
- Refinement block setup: Friday 11 PM Chicago time

The framework default is dry-run:

```js
dryRun: true
```

Leave dry-run on until validation and manual module checks look right.

### 2. Build Flat Apps Script Files

```bash
npm run build
```

Copy all `.gs` files from `dist/apps-script/` into one Apps Script project:

- `config.defaults.gs`
- `config.user.gs`
- `config.example.gs`
- `engine_config.gs`
- `engine_ai.gs`
- `engine_workspace.gs`
- `engine_triggers.gs`
- `engine_logging.gs`
- `module_registry.gs`
- `module_email_triage.gs`
- `module_task_auditor.gs`
- `module_briefing.gs`
- `module_email_refinement.gs`
- `module_refinement_block.gs`
- `module_intake_router.gs`

Keep `WALKTHROUGH.md`, `src/`, `tests/`, `scripts/`, and `package.json` local only.

### 3. Enable Google Services

Required services:

- Gmail
- Calendar
- UrlFetch
- Google Tasks advanced service

In Apps Script, open **Services** and add **Tasks API**.

### 4. Set Script Properties

In Apps Script, go to **Project Settings > Script Properties** and add:

- `GEMINI_API_KEY`: Gemini API key.
- `SHORTCUT_AUTH_TOKEN`: shared token expected by the intake webhook.

These property names can be changed in config, but the defaults are defined in `src/config/defaults.gs`.

### 5. Initialize

Run these functions from the Apps Script editor:

1. `validateSetup()`
2. `initializeWorkspace()`
3. `validateSetup()`
4. Manual dry-run checks:
   - `runEmailTriage()`
   - `runTaskAuditor()`
   - `runBriefing()`
   - `runEmailRefinement()`
   - `runRefinementBlock()`
5. Set `dryRun: false` in `src/config/user.gs`, run `npm run build`, and copy the updated flattened config into Apps Script.
6. `setupTriggers()`

For detailed validation steps, use [WALKTHROUGH.md](WALKTHROUGH.md).

## Trigger Behavior

Triggers are generated from `modules.*.schedule` in config:

- `emailTriage`: every 15 minutes
- `emailRefinement`: every 30 minutes
- `taskAuditor`: every 4 hours
- `briefing`: daily at 8 AM
- `refinementBlock`: weekly Friday at 11 PM
- `intakeRouter`: no time trigger; exposed through `doPost(e)`

`setupTriggers()` deletes and recreates only framework-owned triggers. It also cleans up legacy handler triggers:

- `processUnreadEmails`
- `processEmailRefinements`
- `auditAndPromoteTasks`
- `generateDailyBriefing`
- `scheduleRefinementBlock`

## Public Functions

- `validateSetup()`: non-mutating preflight validation.
- `initializeWorkspace()`: creates configured Gmail labels.
- `setupTriggers()`: syncs framework-owned triggers from config.
- `runEmailTriage()`
- `runTaskAuditor()`
- `runBriefing()`
- `runEmailRefinement()`
- `runRefinementBlock()`
- `doPost(e)`: shortcut/webhook intake endpoint.

## Local Verification

Local tests cover pure helpers only. They do not touch live Gmail, Tasks, Calendar, Script Properties, or Gemini.

```bash
npm test
```

Build and syntax-check the flattened Apps Script files:

```bash
npm run build
node -e "const fs=require('fs'),path=require('path'),vm=require('vm'); const dir='dist/apps-script'; const files=fs.readdirSync(dir).filter(f=>f.endsWith('.gs')).sort(); new vm.Script(files.map(f=>fs.readFileSync(path.join(dir,f),'utf8')).join('\n')); console.log('ok')"
```
