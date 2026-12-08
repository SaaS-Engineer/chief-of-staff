const assert = require("assert");
const fs = require("fs");
const vm = require("vm");

const files = [
  "src/config/defaults.gs",
  "src/config/user.gs",
  "src/engine/config.gs",
  "src/engine/workspace.gs",
  "src/engine/triggers.gs",
  "src/modules/email_triage.gs",
  "src/modules/task_auditor.gs",
  "src/modules/briefing.gs",
  "src/modules/email_refinement.gs",
  "src/modules/refinement_block.gs",
  "src/modules/intake_router.gs",
  "src/modules/registry.gs"
];

const context = {
  console,
  Logger: { log: () => {} },
  Utilities: {
    getUuid: () => "test-run-id",
    formatDate: () => "Sat, May 2"
  },
  GmailApp: {
    getUserLabelByName: () => ({})
  },
  CalendarApp: {
    getCalendarById: id => id === "missing" ? null : {},
    getDefaultCalendar: () => ({})
  },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: name => name === "GEMINI_API_KEY" || name === "SHORTCUT_AUTH_TOKEN" ? "secret" : null
    })
  }
};
vm.createContext(context);

for (const file of files) {
  vm.runInContext(fs.readFileSync(file, "utf8"), context, { filename: file });
}

function test(name, fn) {
  try {
    fn();
    console.log("ok", name);
  } catch (err) {
    console.error("not ok", name);
    throw err;
  }
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

test("deepMergeConfig merges objects and replaces arrays", () => {
  const merged = context.deepMergeConfig(
    { a: { b: 1, c: [1, 2], d: "keep" } },
    { a: { c: [3], e: true } }
  );
  assert.deepStrictEqual(plain(merged), { a: { b: 1, c: [3], d: "keep", e: true } });
});

test("getConfig preserves current workflow user overrides", () => {
  const config = context.getConfig();
  assert.strictEqual(config.user.name, "matts");
  assert.strictEqual(config.user.timezone, "America/Chicago");
  assert.strictEqual(config.workspace.gmail.systemLabels.assistantThread, "Chief of Staff");
  assert.strictEqual(config.modules.briefing.schedule.timezone, "America/Chicago");
});

test("validateConfig accepts resolved v1 config without checking secrets", () => {
  const result = context.validateConfig(context.getConfig(), { checkSecrets: false });
  assert.deepStrictEqual(plain(result.errors), []);
  assert.strictEqual(result.ok, true);
});

test("validateSchedule rejects unsupported minute intervals", () => {
  const errors = [];
  context.validateSchedule("emailTriage", { type: "minutes", every: 7 }, errors);
  assert.ok(errors.some(error => error.includes("minutes")));
});

test("validateSchedule accepts all supported schedule shapes", () => {
  const schedules = [
    null,
    { type: "minutes", every: 15 },
    { type: "hours", every: 4 },
    { type: "daily", hour: 8, timezone: "America/Chicago" },
    { type: "weekly", weekday: "FRIDAY", hour: 23, timezone: "America/Chicago" }
  ];

  schedules.forEach(schedule => {
    const errors = [];
    context.validateSchedule("module", schedule, errors);
    assert.deepStrictEqual(plain(errors), []);
  });
});

test("trigger ownership includes current and legacy handlers", () => {
  const handlers = context.getFrameworkOwnedTriggerHandlers();
  assert.ok(handlers.includes("runEmailTriage"));
  assert.ok(handlers.includes("runTaskAuditor"));
  assert.ok(handlers.includes("doPost"));
  assert.ok(handlers.includes("processUnreadEmails"));
});

test("task block round trips fields and body", () => {
  const notes = context.renderTaskBlock({
    status: "NEEDS_REVIEW",
    source: "Intake Router",
    updatedBy: "Task Review",
    question: "What is the next action?"
  }, "Original input:\nThink about taxes");

  const parsed = context.parseTaskBlock(notes);
  assert.strictEqual(parsed.hasBlock, true);
  assert.strictEqual(parsed.fields.status, "NEEDS_REVIEW");
  assert.strictEqual(parsed.fields.source, "Intake Router");
  assert.strictEqual(parsed.fields.updatedBy, "Task Review");
  assert.strictEqual(parsed.fields.question, "What is the next action?");
  assert.strictEqual(parsed.body, "Original input:\nThink about taxes");
});

test("fingerprint is stable across object key order", () => {
  const left = context.simpleFingerprint({ b: 2, a: { d: 4, c: 3 } });
  const right = context.simpleFingerprint({ a: { c: 3, d: 4 }, b: 2 });
  assert.strictEqual(left, right);
});

test("configured Gmail labels are unique", () => {
  const labels = context.getConfiguredGmailLabels(context.getConfig());
  assert.strictEqual(labels.filter(label => label === "Chief of Staff").length, 1);
  assert.ok(labels.includes("Applications"));
  assert.ok(labels.includes("Applications/Archive"));
});

test("workspace validation reports missing labels without creating them", () => {
  context.GmailApp.getUserLabelByName = label => label === "Chief of Staff" ? {} : null;
  const result = context.validateConfig(context.getConfig(), { checkSecrets: false, checkWorkspace: true });
  assert.strictEqual(result.ok, false);
  assert.ok(result.errors.some(error => error.includes("Missing Gmail label")));
  context.GmailApp.getUserLabelByName = () => ({});
});

test("calendar validation reports missing configured calendar", () => {
  const config = context.deepMergeConfig(context.getConfig(), { workspace: { calendarId: "missing" } });
  const result = context.validateConfig(config, { checkSecrets: false, checkWorkspace: true });
  assert.strictEqual(result.ok, false);
  assert.ok(result.errors.some(error => error.includes("Missing or inaccessible Calendar ID")));
});

test("AI option resolution is caller-owned", () => {
  const config = context.deepMergeConfig(context.getConfig(), {
    modules: {
      briefing: {
        settings: {
          ai: { model: "module-model", preset: "expressive" }
        }
      }
    }
  });
  const options = context.resolveAiRequestOptions("briefing", config);
  assert.strictEqual(options.model, "module-model");
  assert.strictEqual(options.presetName, "expressive");
  assert.strictEqual(options.secretProperty, "GEMINI_API_KEY");
});

test("date and task validation helpers reject unsafe AI decisions", () => {
  assert.strictEqual(context.isValidIsoDateTime("2026-05-02T12:00:00Z"), true);
  assert.strictEqual(context.isValidIsoDateTime("not-a-date"), false);
  assert.strictEqual(context.taskExists("a", [{ id: "a" }]), true);
  assert.strictEqual(context.taskExists("b", [{ id: "a" }]), false);
});
