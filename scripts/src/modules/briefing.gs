const BRIEFING_FINGERPRINT_PROPERTY = "COS_MODULE_BRIEFING_LAST_INPUT_FINGERPRINT";

function runBriefing() {
  const moduleId = "briefing";
  const config = getConfig();
  const moduleConfig = getModuleConfig(moduleId, config);
  if (!moduleConfig.enabled) return;

  const input = collectBriefingInput(config, moduleConfig);
  const hasContent = input.gmail.length > 0 || input.calendar.length > 0 || input.tasks.length > 0;
  if (!hasContent && !moduleConfig.settings.sendWhenEmpty) {
    logInfo(moduleId, "empty_briefing_skipped");
    return;
  }

  const fingerprint = simpleFingerprint(input.fingerprintBasis);
  if (moduleConfig.settings.dedupeEnabled && isDuplicateBriefingInput(fingerprint)) {
    logInfo(moduleId, "duplicate_briefing_skipped", { fingerprint: fingerprint });
    return;
  }

  const prompt = [
    "Current date: " + new Date().toDateString() + ". Timezone: " + config.user.timezone + ".",
    "",
    "Persona:",
    renderPersona(config),
    "",
    "Write a clean plain-text daily briefing for " + config.user.name + ".",
    "Do not include a subject line. Do not use markdown syntax. Focus on high-signal items and ask concise questions for tasks needing review.",
    "",
    "DATA:",
    JSON.stringify({
      gmail: input.gmail,
      calendar: input.calendar,
      readyTasks: input.readyTasks,
      reviewTasks: input.reviewTasks
    })
  ].join("\n");

  const result = callGeminiText(prompt, {
    moduleId: moduleId,
    operation: "generate_briefing",
    aiOptions: resolveAiRequestOptions(moduleId, config)
  });
  if (!result.ok) return;

  const now = new Date();
  const subject = renderBriefingSubject(moduleConfig.settings.subjectTemplate, now, config.user.timezone);
  const body = result.data + "\n\n---\nSystem Markers: Do Not Edit\n[COS_MODULE:briefing]";
  const to = config.user.email || Session.getActiveUser().getEmail();

  sendEmail(to, subject, body, moduleId);
  if (!isDryRun(moduleId)) {
    Utilities.sleep(2000);
    const sentThreads = searchGmailThreads('in:sent to:me subject:"' + subject + '"', 1);
    if (sentThreads.length > 0) applyGmailLabel(sentThreads[0], config.workspace.gmail.systemLabels.assistantThread, moduleId);
    saveBriefingFingerprint(fingerprint);
  }
}

function collectBriefingInput(config, moduleConfig) {
  const settings = moduleConfig.settings;
  const now = new Date();
  const data = {
    gmail: [],
    calendar: [],
    tasks: [],
    readyTasks: [],
    reviewTasks: [],
    fingerprintBasis: {}
  };

  if (settings.includeGmail) {
    data.gmail = collectBriefingGmail(config, settings);
  }
  if (settings.includeCalendar) {
    data.calendar = getConfiguredCalendar(config).getEventsForDay(now).map(event => ({
      title: event.getTitle(),
      start: event.getStartTime().toISOString ? event.getStartTime().toISOString() : String(event.getStartTime())
    }));
  }
  if (settings.includeTasks) {
    data.tasks = listOpenTasks(config.workspace.taskListId).slice(0, config.privacy.maxTasksInPrompt || 50);
    data.readyTasks = data.tasks.filter(task => isCosTaskWithStatus(task, "READY")).map(task => task.title);
    data.reviewTasks = data.tasks.filter(task => isCosTaskWithStatus(task, "NEEDS_REVIEW")).map(task => {
      const parsed = parseTaskBlock(task.notes || "");
      return { title: task.title, question: parsed.fields.question || "" };
    });
  }

  data.fingerprintBasis = {
    gmail: data.gmail.map(item => ({ id: item.id, subject: item.subject })),
    calendar: data.calendar,
    tasks: data.tasks.map(task => ({ id: task.id, title: task.title, notes: task.notes }))
  };
  return data;
}

function collectBriefingGmail(config, settings) {
  const categories = config.workspace.gmail.categories;
  const labels = Object.keys(categories).filter(key => categories[key].includeInBriefing).map(key => categories[key].label);
  if (labels.length === 0) return [];

  const labelQuery = labels.map(label => 'label:"' + label + '"').join(" OR ");
  const query = "(" + labelQuery + ") newer_than:" + (settings.gmailLookbackDays || 1) + "d";
  return searchGmailThreads(query, settings.maxGmailThreads || 25).map(thread => {
    const message = thread.getMessages().pop();
    return {
      id: thread.getId ? thread.getId() : message.getId(),
      subject: thread.getFirstMessageSubject(),
      isImportant: thread.isImportant(),
      from: message.getFrom(),
      snippet: message.getPlainBody().substring(0, config.privacy.maxBriefingSnippetChars || 300)
    };
  });
}

function renderBriefingSubject(template, date, timezone) {
  return (template || "Morning Briefing - {{date}}").replace("{{date}}", formatDateOnly(date, timezone));
}

function isDuplicateBriefingInput(fingerprint) {
  const value = PropertiesService.getScriptProperties().getProperty(BRIEFING_FINGERPRINT_PROPERTY);
  if (!value) return false;
  try {
    const parsed = JSON.parse(value);
    return parsed.fingerprint === fingerprint;
  } catch (err) {
    return false;
  }
}

function saveBriefingFingerprint(fingerprint) {
  PropertiesService.getScriptProperties().setProperty(BRIEFING_FINGERPRINT_PROPERTY, JSON.stringify({
    fingerprint: fingerprint,
    generatedAt: new Date().toISOString()
  }));
}

function validateBriefingModule(config, moduleConfig, errors) {
  const settings = moduleConfig.settings;
  if (!settings.includeGmail && !settings.includeCalendar && !settings.includeTasks) {
    errors.push("briefing must include at least one data source.");
  }
}
