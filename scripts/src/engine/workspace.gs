const COS_TASK_OPEN = "[COS_TASK]";
const COS_TASK_CLOSE = "[/COS_TASK]";

function getOrCreateGmailLabel(labelName) {
  return GmailApp.getUserLabelByName(labelName) || GmailApp.createLabel(labelName);
}

function getConfiguredCalendar(config) {
  const calendarId = config && config.workspace ? config.workspace.calendarId : "default";
  if (!calendarId || calendarId === "default") return CalendarApp.getDefaultCalendar();
  const calendar = CalendarApp.getCalendarById(calendarId);
  if (!calendar) throw new Error("Calendar not found or inaccessible: " + calendarId);
  return calendar;
}

function logRunOperation(moduleId, operation, details) {
  const context = details || {};
  if (!context.runId) context.runId = getRunId();
  logInfo(moduleId || "workspace", operation, context);
}

function getRunId() {
  if (typeof Utilities !== "undefined" && Utilities.getUuid) return Utilities.getUuid();
  return "run-" + new Date().getTime();
}

function applyGmailLabel(thread, labelName, moduleId) {
  if (isDryRun(moduleId)) {
    logRunOperation(moduleId || "workspace", "dry_run_apply_label", { label: labelName, subject: thread.getFirstMessageSubject() });
    return;
  }
  getOrCreateGmailLabel(labelName).addToThread(thread);
}

function removeGmailLabel(thread, labelName, moduleId) {
  if (isDryRun(moduleId)) {
    logRunOperation(moduleId || "workspace", "dry_run_remove_label", { label: labelName, subject: thread.getFirstMessageSubject() });
    return;
  }
  const label = GmailApp.getUserLabelByName(labelName);
  if (label) label.removeFromThread(thread);
}

function markThreadImportant(thread, moduleId) {
  if (isDryRun(moduleId)) return logRunOperation(moduleId, "dry_run_mark_important", { subject: thread.getFirstMessageSubject() });
  thread.markImportant();
}

function markThreadUnimportant(thread, moduleId) {
  if (isDryRun(moduleId)) return logRunOperation(moduleId, "dry_run_mark_unimportant", { subject: thread.getFirstMessageSubject() });
  thread.markUnimportant();
}

function starLastMessage(thread, moduleId) {
  if (isDryRun(moduleId)) return logRunOperation(moduleId, "dry_run_star_message", { subject: thread.getFirstMessageSubject() });
  thread.getMessages().pop().star();
}

function searchGmailThreads(query, limit) {
  return GmailApp.search(query, 0, limit || 20);
}

function listOpenTasks(taskListId) {
  return (Tasks.Tasks.list(taskListId, { showCompleted: false }).items || []);
}

function insertTask(taskListId, payload, moduleId) {
  if (isDryRun(moduleId)) {
    logRunOperation(moduleId, "dry_run_insert_task", payload);
    return { id: "dry-run-task", title: payload.title, notes: payload.notes || "" };
  }
  return Tasks.Tasks.insert(payload, taskListId);
}

function patchTask(taskListId, taskId, payload, moduleId) {
  if (isDryRun(moduleId)) {
    logRunOperation(moduleId, "dry_run_patch_task", { taskId: taskId, payload: payload });
    return payload;
  }
  return Tasks.Tasks.patch(payload, taskListId, taskId);
}

function completeTask(taskListId, taskId, moduleId) {
  return patchTask(taskListId, taskId, { status: "completed" }, moduleId);
}

function createCalendarBlock(title, startValue, durationMinutes, moduleId, options) {
  const start = startValue instanceof Date ? startValue : new Date(startValue);
  const end = new Date(start.getTime() + (durationMinutes || 30) * 60000);
  const eventOptions = options || {};

  if (isDryRun(moduleId)) {
    logRunOperation(moduleId, "dry_run_create_calendar_event", { title: title, start: start.toISOString(), end: end.toISOString(), options: eventOptions });
    return null;
  }
  return getConfiguredCalendar(getConfig()).createEvent(title, start, end, eventOptions);
}

function sendEmail(to, subject, body, moduleId) {
  if (isDryRun(moduleId)) {
    logRunOperation(moduleId, "dry_run_send_email", { to: to, subject: subject, bodyChars: body.length });
    return;
  }
  GmailApp.sendEmail(to, subject, body);
}

function replyToThread(thread, body, moduleId) {
  if (isDryRun(moduleId)) {
    logRunOperation(moduleId, "dry_run_reply_to_thread", { subject: thread.getFirstMessageSubject(), bodyChars: body.length });
    return;
  }
  thread.reply(body);
}

function renderTaskBlock(fields, body) {
  const lines = [COS_TASK_OPEN];
  ["status", "source", "updatedBy", "question"].forEach(key => {
    if (fields[key]) lines.push(key + ": " + sanitizeTaskBlockValue(fields[key]));
  });
  lines.push(COS_TASK_CLOSE);
  if (body) return lines.join("\n") + "\n\n" + body;
  return lines.join("\n");
}

function parseTaskBlock(notes) {
  if (!notes || notes.indexOf(COS_TASK_OPEN) !== 0) {
    return { hasBlock: false, fields: {}, body: notes || "" };
  }

  const closeIndex = notes.indexOf(COS_TASK_CLOSE);
  if (closeIndex === -1) return { hasBlock: false, fields: {}, body: notes };

  const blockText = notes.substring(COS_TASK_OPEN.length, closeIndex).trim();
  const body = notes.substring(closeIndex + COS_TASK_CLOSE.length).replace(/^\s+/, "");
  const fields = {};
  blockText.split(/\n/).forEach(line => {
    const idx = line.indexOf(":");
    if (idx > -1) {
      const key = line.substring(0, idx).trim();
      fields[key] = line.substring(idx + 1).trim();
    }
  });
  return { hasBlock: true, fields: fields, body: body };
}

function sanitizeTaskBlockValue(value) {
  return String(value).replace(/\r?\n/g, " ").trim();
}

function isCosTaskWithStatus(task, status) {
  const parsed = parseTaskBlock(task.notes || "");
  return parsed.hasBlock && parsed.fields.status === status;
}

function formatDateOnly(date, timezone) {
  return Utilities.formatDate(date, timezone, "EEE, MMM d");
}

function stableJson(value) {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (isPlainConfigObject(value)) {
    return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + stableJson(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

function simpleFingerprint(value) {
  const text = stableJson(value);
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) - hash) + text.charCodeAt(i);
    hash |= 0;
  }
  return String(hash);
}

function renderPersona(config) {
  const persona = config.user.persona || {};
  return [
    "Assistant name: " + (persona.name || "Assistant"),
    "Archetype: " + (persona.archetype || "chief of staff"),
    "Voice: " + (persona.voice || "clear and concise"),
    "Constraints: " + (persona.constraints || "Be useful and concise."),
    persona.systemPromptAdditions ? "Additional instructions: " + persona.systemPromptAdditions : ""
  ].filter(Boolean).join("\n");
}

function renderCategoryPrompt(config) {
  const categories = config.workspace.gmail.categories || {};
  return Object.keys(categories).map(key => {
    const category = categories[key];
    return "- " + key + ": active label '" + category.label + "', archive label '" + category.archiveLabel + "'. " + category.description;
  }).join("\n");
}

function isValidIsoDateTime(value) {
  if (!value || typeof value !== "string") return false;
  const date = new Date(value);
  return !isNaN(date.getTime());
}

function taskExists(taskId, tasks) {
  return !!findTaskById(taskId, tasks);
}

function findTaskById(taskId, tasks) {
  if (!taskId) return null;
  const matches = (tasks || []).filter(task => task.id === taskId);
  return matches.length ? matches[0] : null;
}

if (typeof module !== "undefined") {
  module.exports = {
    renderTaskBlock: renderTaskBlock,
    parseTaskBlock: parseTaskBlock,
    stableJson: stableJson,
    simpleFingerprint: simpleFingerprint,
    isValidIsoDateTime: isValidIsoDateTime,
    taskExists: taskExists
  };
}
