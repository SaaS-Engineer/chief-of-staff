function runRefinementBlock() {
  const moduleId = "refinementBlock";
  const config = getConfig();
  const moduleConfig = getModuleConfig(moduleId, config);
  if (!moduleConfig.enabled) return;

  const reviewTasks = listOpenTasks(config.workspace.taskListId).filter(task => isCosTaskWithStatus(task, "NEEDS_REVIEW"));
  const start = nextWeekdayAtHour(moduleConfig.settings.weekday, moduleConfig.settings.hour);
  const end = new Date(start.getTime() + (moduleConfig.settings.durationMinutes || 15) * 60000);
  const titlePrefix = moduleConfig.settings.titlePrefix || "Refinement Block";
  const calendar = getConfiguredCalendar(config);
  const existingEvents = calendar.getEvents(start, end, { search: titlePrefix });

  if (reviewTasks.length === 0) {
    if (existingEvents.length > 0) {
      if (isDryRun(moduleId)) {
        logRunOperation(moduleId, "dry_run_delete_refinement_block", { count: existingEvents.length });
      } else {
        existingEvents.forEach(event => event.deleteEvent());
      }
    }
    return;
  }

  const title = titlePrefix + ": " + reviewTasks.length + " Items";
  const description = "Review and schedule these tasks:\n\n" + reviewTasks.map((task, index) => {
    const parsed = parseTaskBlock(task.notes || "");
    return (index + 1) + ". " + task.title + (parsed.fields.question ? " - " + parsed.fields.question : "");
  }).join("\n");

  if (isDryRun(moduleId)) {
    logRunOperation(moduleId, "dry_run_upsert_refinement_block", { title: title, start: start.toISOString(), description: description });
    return;
  }

  if (existingEvents.length === 0) {
    calendar.createEvent(title, start, end, { description: description });
  } else {
    existingEvents[0].setTitle(title);
    existingEvents[0].setDescription(description);
  }
}

function nextWeekdayAtHour(weekday, hour) {
  const target = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"].indexOf(String(weekday).toUpperCase());
  const now = new Date();
  const date = new Date(now.getTime());
  let daysToAdd = (target - now.getDay() + 7) % 7;
  if (daysToAdd === 0 && now.getHours() >= hour) daysToAdd = 7;
  date.setDate(now.getDate() + daysToAdd);
  date.setHours(hour, 0, 0, 0);
  return date;
}

function validateRefinementBlockModule(config, moduleConfig, errors) {
  if (getWeekdayConstant(moduleConfig.settings.weekday) === null) errors.push("refinementBlock.settings.weekday is invalid.");
  if (typeof moduleConfig.settings.hour !== "number") errors.push("refinementBlock.settings.hour is required.");
}
