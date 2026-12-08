function runTaskAuditor() {
  const moduleId = "taskAuditor";
  const config = getConfig();
  const moduleConfig = getModuleConfig(moduleId, config);
  if (!moduleConfig.enabled) return;

  const taskListId = config.workspace.taskListId;
  const tasks = listOpenTasks(taskListId);
  const pending = tasks.filter(task => shouldAuditTask(task)).slice(0, moduleConfig.settings.maxTasksPerRun || 25);
  if (pending.length === 0) return logInfo(moduleId, "no_tasks");

  pending.forEach(task => auditOneTask(task, taskListId, config, moduleConfig));
}

function shouldAuditTask(task) {
  const parsed = parseTaskBlock(task.notes || "");
  if (!parsed.hasBlock) return true;
  return parsed.fields.status === "NEEDS_REVIEW";
}

function auditOneTask(task, taskListId, config, moduleConfig) {
  const moduleId = "taskAuditor";
  const parsed = parseTaskBlock(task.notes || "");
  const prompt = [
    "Current time: " + new Date().toISOString() + ". Timezone: " + config.user.timezone + ".",
    "Task title: " + task.title,
    "Task notes/context: " + (task.notes || ""),
    "",
    "Break this into distinct action items. Use CALENDAR only when a specific date and time are identifiable.",
    "Use KEEP for a clear task without a scheduled time. Use REFINE for vague/project-like work requiring an answer.",
    "Return JSON only."
  ].join("\n");

  const schema = {
    type: "ARRAY",
    items: {
      type: "OBJECT",
      properties: {
        action: { type: "STRING", enum: ["CALENDAR", "KEEP", "REFINE"] },
        refinedTitle: { type: "STRING" },
        isoDate: { type: "STRING" },
        question: { type: "STRING" }
      },
      required: ["action", "refinedTitle"]
    }
  };

  const result = callGeminiStructured(prompt, schema, {
    moduleId: moduleId,
    operation: "audit_task",
    aiOptions: resolveAiRequestOptions(moduleId, config)
  });
  if (!result.ok || !Array.isArray(result.data)) return;

  result.data.forEach((decision, index) => {
    const isPrimary = index === 0;
    applyTaskAuditDecision(task, taskListId, decision, isPrimary, parsed, config, moduleConfig);
  });
}

function applyTaskAuditDecision(originalTask, taskListId, decision, isPrimary, parsedOriginal, config, moduleConfig) {
  const moduleId = "taskAuditor";
  const displayName = getModuleDisplayName(moduleId, config);
  const source = parsedOriginal.fields.source || "Manual Entry";
  const body = parsedOriginal.body || ("Original input:\n" + originalTask.title);

  if (decision.action === "CALENDAR" && decision.isoDate) {
    if (!isValidIsoDateTime(decision.isoDate)) {
      logWarn(moduleId, "invalid_calendar_date", { taskId: originalTask.id, isoDate: decision.isoDate });
      return;
    }
    createCalendarBlock(decision.refinedTitle, decision.isoDate, moduleConfig.settings.defaultEventDurationMinutes, moduleId);
    if (isPrimary) completeTask(taskListId, originalTask.id, moduleId);
    return;
  }

  const status = decision.action === "REFINE" ? "NEEDS_REVIEW" : "READY";
  const payload = {
    title: decision.refinedTitle,
    notes: renderTaskBlock({
      status: status,
      source: source,
      updatedBy: displayName,
      question: decision.action === "REFINE" ? decision.question : ""
    }, body)
  };
  if (!isPrimary && originalTask.due) payload.due = originalTask.due;

  if (isPrimary) {
    patchTask(taskListId, originalTask.id, payload, moduleId);
  } else {
    insertTask(taskListId, payload, moduleId);
  }
}

function validateTaskAuditorModule(config, moduleConfig, errors) {
  if (!config.workspace.taskListId) errors.push("taskAuditor requires workspace.taskListId.");
  if (!moduleConfig.settings.defaultEventDurationMinutes) errors.push("taskAuditor.settings.defaultEventDurationMinutes is required.");
}
