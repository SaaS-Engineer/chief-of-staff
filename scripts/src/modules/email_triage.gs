function runEmailTriage() {
  const moduleId = "emailTriage";
  const config = getConfig();
  const moduleConfig = getModuleConfig(moduleId, config);
  if (!moduleConfig.enabled) return;

  const threads = fetchEmailTriageThreads(config, moduleConfig);
  if (threads.length === 0) {
    logInfo(moduleId, "no_threads");
    return;
  }

  threads.forEach(thread => {
    if (isAssistantThreadCandidate(thread, config)) {
      applyGmailLabel(thread, config.workspace.gmail.systemLabels.assistantThread, moduleId);
      applyGmailLabel(thread, config.workspace.gmail.systemLabels.processed, moduleId);
      logInfo(moduleId, "assistant_thread_labeled", { subject: thread.getFirstMessageSubject() });
      return;
    }

    const decision = getEmailTriageDecision(thread, config, moduleConfig, false);
    if (!decision) return;

    if (decision.needsMoreContext && canExpandEmailContext(config, moduleConfig)) {
      const expanded = getEmailTriageDecision(thread, config, moduleConfig, true);
      if (expanded) applyEmailTriageDecision(thread, expanded, config);
      return;
    }

    applyEmailTriageDecision(thread, decision, config);
  });
}

function isAssistantThreadCandidate(thread, config) {
  const message = thread.getMessages().pop();
  const activeEmail = config.user.email || Session.getActiveUser().getEmail();
  const from = message.getFrom() || "";
  const to = message.getTo() || "";
  return activeEmail && from.indexOf(activeEmail) !== -1 && to.indexOf(activeEmail) !== -1;
}

function fetchEmailTriageThreads(config, moduleConfig) {
  const settings = moduleConfig.settings;
  const gmail = config.workspace.gmail;
  const max = settings.maxThreadsPerRun || 20;
  const threads = [];

  if (settings.rawQueryOverride) {
    return searchGmailThreads(settings.rawQueryOverride, max);
  }

  let inboxQuery = "in:inbox";
  if (settings.includeUnreadOnly) inboxQuery += " is:unread";
  if (settings.excludeUserLabels) inboxQuery += " -has:userlabels";
  inboxQuery += ' -label:"' + gmail.systemLabels.processed + '"';
  inboxQuery += ' -label:"' + gmail.systemLabels.assistantThread + '"';

  searchGmailThreads(inboxQuery, settings.inboxLimit || 10).forEach(thread => threads.push(thread));

  Object.keys(gmail.categories).forEach(key => {
    const category = gmail.categories[key];
    if (!category.recheckExisting) return;
    const limit = category.recheckLimit || 10;
    const query = 'label:"' + category.label + '" -label:"' + category.archiveLabel + '"';
    searchGmailThreads(query, limit).forEach(thread => threads.push(thread));
  });

  return uniqueThreads(threads).slice(0, max);
}

function getEmailTriageDecision(thread, config, moduleConfig, expanded) {
  const moduleId = "emailTriage";
  const message = thread.getMessages().pop();
  const maxChars = expanded ? config.privacy.maxEmailBodyCharsWithOverride : config.privacy.maxEmailBodyChars;
  const context = {
    now: new Date().toISOString(),
    from: message.getFrom(),
    to: message.getTo(),
    subject: message.getSubject(),
    body: message.getPlainBody().substring(0, maxChars)
  };

  const prompt = [
    "You are routing one Gmail thread for a modular Chief of Staff system.",
    "Current time: " + context.now + ". Timezone: " + config.user.timezone + ".",
    "",
    "Persona:",
    renderPersona(config),
    "",
    "System labels:",
    JSON.stringify(config.workspace.gmail.systemLabels),
    "",
    "Categories:",
    renderCategoryPrompt(config),
    "",
    "Return a categoryKey from the configured categories. For event categories, extract eventDateTime when possible.",
    "Use lifecycle ARCHIVE only for completed/dead threads or past events. If unsure, use ACTIVE.",
    "Set needsMoreContext only when the truncated body prevents a reliable decision.",
    "",
    "Email:",
    JSON.stringify(context)
  ].join("\n");

  const schema = {
    type: "OBJECT",
    properties: {
      categoryKey: { type: "STRING" },
      lifecycle: { type: "STRING", enum: ["ACTIVE", "ARCHIVE"] },
      eventDateTime: { type: "STRING" },
      isImportant: { type: "BOOLEAN" },
      isStarred: { type: "BOOLEAN" },
      needsMoreContext: { type: "BOOLEAN" },
      confidence: { type: "NUMBER" }
    },
    required: ["categoryKey", "lifecycle", "isImportant", "isStarred", "needsMoreContext", "confidence"]
  };

  const result = callGeminiStructured(prompt, schema, {
    moduleId: moduleId,
    operation: "classify_email",
    aiOptions: resolveAiRequestOptions(moduleId, config)
  });
  if (!result.ok) return null;

  const decision = result.data;
  if (!config.workspace.gmail.categories[decision.categoryKey]) {
    logWarn(moduleId, "invalid_category", { categoryKey: decision.categoryKey, subject: context.subject });
    return null;
  }
  return decision;
}

function applyEmailTriageDecision(thread, decision, config) {
  const moduleId = "emailTriage";
  const category = config.workspace.gmail.categories[decision.categoryKey];
  let targetLabel = category.label;

  if (category.kind === "event" && decision.eventDateTime) {
    const eventDate = new Date(decision.eventDateTime);
    if (!isNaN(eventDate.getTime()) && eventDate.getTime() < Date.now()) {
      targetLabel = category.archiveLabel;
    }
  } else if (decision.lifecycle === "ARCHIVE" && decision.confidence >= 0.75) {
    targetLabel = category.archiveLabel;
  }

  applyGmailLabel(thread, targetLabel, moduleId);
  if (targetLabel === category.archiveLabel) {
    removeGmailLabel(thread, category.label, moduleId);
    markThreadUnimportant(thread, moduleId);
  } else {
    applyGmailLabel(thread, config.workspace.gmail.systemLabels.processed, moduleId);
  }

  if (decision.isImportant && targetLabel !== category.archiveLabel) markThreadImportant(thread, moduleId);
  if (decision.isStarred) starLastMessage(thread, moduleId);

  logInfo(moduleId, "thread_processed", {
    subject: thread.getFirstMessageSubject(),
    categoryKey: decision.categoryKey,
    label: targetLabel
  });
}

function canExpandEmailContext(config, moduleConfig) {
  return config.privacy.allowContextExpansion && moduleConfig.settings.allowContextExpansion;
}

function uniqueThreads(threads) {
  const seen = {};
  return threads.filter(thread => {
    const id = thread.getId ? thread.getId() : thread.getFirstMessageSubject();
    if (seen[id]) return false;
    seen[id] = true;
    return true;
  });
}

function validateEmailTriageModule(config, moduleConfig, errors) {
  if (!moduleConfig.settings.maxThreadsPerRun) errors.push("emailTriage.settings.maxThreadsPerRun is required.");
  if (Object.keys(config.workspace.gmail.categories || {}).length === 0) errors.push("emailTriage requires at least one Gmail category.");
}
