function runEmailRefinement() {
  const moduleId = "emailRefinement";
  const config = getConfig();
  const moduleConfig = getModuleConfig(moduleId, config);
  if (!moduleConfig.enabled) return;

  const assistantLabel = config.workspace.gmail.systemLabels.assistantThread;
  const query = 'label:"' + assistantLabel + '" from:me to:me';
  const threads = searchGmailThreads(query, moduleConfig.settings.maxThreadsPerRun || 20);
  if (threads.length === 0) return logInfo(moduleId, "no_threads");

  const taskListId = config.workspace.taskListId;
  const allTasks = listOpenTasks(taskListId);
  const myEmail = Session.getActiveUser().getEmail();

  threads.forEach(thread => processRefinementThread(thread, allTasks, myEmail, config, moduleConfig));
}

function processRefinementThread(thread, allTasks, myEmail, config, moduleConfig) {
  const moduleId = "emailRefinement";
  const messages = thread.getMessages();
  const threadText = messages.map(message => message.getPlainBody()).join("\n");
  const newMessages = messages.filter(message => {
    const body = message.getPlainBody();
    const fromMe = message.getFrom().indexOf(myEmail) !== -1;
    const isSystemBody = body.indexOf("[COS_MODULE:") !== -1 || body.indexOf("System Markers: Do Not Edit") !== -1;
    const processed = threadText.indexOf("[COS_PROCESSED:" + message.getId() + "]") !== -1;
    return fromMe && !isSystemBody && !processed;
  });

  if (newMessages.length === 0) return;

  const replyText = newMessages.map(message => cleanUserReply(message.getPlainBody(), moduleConfig.settings.maxReplyChars)).filter(Boolean).join("\n\n");
  if (!replyText) return;

  const prompt = [
    "Current time: " + new Date().toISOString() + ". Timezone: " + config.user.timezone + ".",
    "",
    "User replies:",
    replyText,
    "",
    "Current active tasks:",
    JSON.stringify(allTasks.map(task => ({ id: task.id, title: task.title, notes: task.notes }))),
    "",
    "Break the user replies into distinct actions.",
    "PROMOTE_TO_CALENDAR requires an existing taskId and isoDate.",
    "NEW_CALENDAR_EVENT requires isoDate.",
    "NEW_TASK_KEEP creates a READY task.",
    "NEW_TASK_REFINE creates a NEEDS_REVIEW task with a question.",
    "UPDATE_TASK updates an existing task without scheduling it."
  ].join("\n");

  const schema = {
    type: "ARRAY",
    items: {
      type: "OBJECT",
      properties: {
        actionType: { type: "STRING", enum: ["PROMOTE_TO_CALENDAR", "NEW_CALENDAR_EVENT", "NEW_TASK_KEEP", "NEW_TASK_REFINE", "UPDATE_TASK"] },
        taskId: { type: "STRING" },
        newTitle: { type: "STRING" },
        isoDate: { type: "STRING" },
        notes: { type: "STRING" },
        question: { type: "STRING" }
      },
      required: ["actionType", "newTitle"]
    }
  };

  const result = callGeminiStructured(prompt, schema, {
    moduleId: moduleId,
    operation: "process_reply",
    aiOptions: resolveAiRequestOptions(moduleId, config)
  });
  if (!result.ok || !Array.isArray(result.data)) return;

  const summary = applyRefinementDecisions(result.data, allTasks, config, moduleConfig);
  if (summary.actionsTaken) {
    const markers = newMessages.map(message => "[COS_PROCESSED:" + message.getId() + "]").join(" ");
    const body = summary.lines.join("\n") + "\n\n---\nSystem Markers: Do Not Edit\n[COS_MODULE:emailRefinement] " + markers;
    replyToThread(thread, body, moduleId);
    applyGmailLabel(thread, config.workspace.gmail.systemLabels.processed, moduleId);
  }
}

function applyRefinementDecisions(decisions, allTasks, config, moduleConfig) {
  const moduleId = "emailRefinement";
  const taskListId = config.workspace.taskListId;
  const displayName = getModuleDisplayName(moduleId, config);
  const lines = [moduleConfig.settings.summaryHeader + ":"];
  let actionsTaken = false;

  decisions.forEach(decision => {
    if (decision.actionType === "PROMOTE_TO_CALENDAR" && decision.taskId && decision.isoDate) {
      if (!taskExists(decision.taskId, allTasks)) {
        logWarn(moduleId, "invalid_task_id", { actionType: decision.actionType, taskId: decision.taskId });
        return;
      }
      if (!isValidIsoDateTime(decision.isoDate)) {
        logWarn(moduleId, "invalid_calendar_date", { actionType: decision.actionType, isoDate: decision.isoDate });
        return;
      }
      createCalendarBlock(decision.newTitle, decision.isoDate, moduleConfig.settings.defaultEventDurationMinutes, moduleId);
      completeTask(taskListId, decision.taskId, moduleId);
      lines.push("Scheduled and cleared: " + decision.newTitle);
      actionsTaken = true;
    } else if (decision.actionType === "NEW_CALENDAR_EVENT" && decision.isoDate) {
      if (!isValidIsoDateTime(decision.isoDate)) {
        logWarn(moduleId, "invalid_calendar_date", { actionType: decision.actionType, isoDate: decision.isoDate });
        return;
      }
      createCalendarBlock(decision.newTitle, decision.isoDate, moduleConfig.settings.defaultEventDurationMinutes, moduleId);
      lines.push("Scheduled new event: " + decision.newTitle);
      actionsTaken = true;
    } else if (decision.actionType === "NEW_TASK_KEEP") {
      insertTask(taskListId, {
        title: decision.newTitle,
        notes: renderTaskBlock({ status: "READY", source: displayName, updatedBy: displayName }, decision.notes || "")
      }, moduleId);
      lines.push("Added task: " + decision.newTitle);
      actionsTaken = true;
    } else if (decision.actionType === "NEW_TASK_REFINE") {
      insertTask(taskListId, {
        title: decision.newTitle,
        notes: renderTaskBlock({ status: "NEEDS_REVIEW", source: displayName, updatedBy: displayName, question: decision.question || "" }, decision.notes || "")
      }, moduleId);
      lines.push("Added review task: " + decision.newTitle);
      actionsTaken = true;
    } else if (decision.actionType === "UPDATE_TASK" && decision.taskId) {
      if (!taskExists(decision.taskId, allTasks)) {
        logWarn(moduleId, "invalid_task_id", { actionType: decision.actionType, taskId: decision.taskId });
        return;
      }
      patchTask(taskListId, decision.taskId, {
        title: decision.newTitle,
        notes: renderTaskBlock({ status: "READY", source: displayName, updatedBy: displayName }, decision.notes || "")
      }, moduleId);
      lines.push("Updated task: " + decision.newTitle);
      actionsTaken = true;
    }
  });

  return { actionsTaken: actionsTaken, lines: lines };
}

function cleanUserReply(body, maxChars) {
  return body.split(/On\s.+wrote:/)[0].substring(0, maxChars || 1500).trim();
}

function validateEmailRefinementModule(config, moduleConfig, errors) {
  if (!config.workspace.gmail.systemLabels.assistantThread) errors.push("emailRefinement requires assistantThread system label.");
  if (!moduleConfig.settings.defaultEventDurationMinutes) errors.push("emailRefinement.settings.defaultEventDurationMinutes is required.");
}
