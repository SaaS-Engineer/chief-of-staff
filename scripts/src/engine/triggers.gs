const LEGACY_FRAMEWORK_ENTRYPOINTS = [
  "processUnreadEmails",
  "processEmailRefinements",
  "auditAndPromoteTasks",
  "generateDailyBriefing",
  "scheduleRefinementBlock"
];

function setupTriggers() {
  validateSetup();
  const config = getConfig();
  const ownedHandlers = getFrameworkOwnedTriggerHandlers();

  ScriptApp.getProjectTriggers().forEach(trigger => {
    if (ownedHandlers.indexOf(trigger.getHandlerFunction()) !== -1) {
      ScriptApp.deleteTrigger(trigger);
    }
  });

  const registry = getModuleRegistry();
  getEnabledModuleIds(config).forEach(moduleId => {
    const moduleConfig = config.modules[moduleId];
    if (moduleConfig.schedule === null) return;
    createScheduledTrigger(registry[moduleId].entrypointName, moduleConfig.schedule);
  });

  logInfo("setup", "triggers_synchronized", { handlers: ownedHandlers });
}

function getFrameworkOwnedTriggerHandlers() {
  const registry = getModuleRegistry();
  const current = Object.keys(registry).map(moduleId => registry[moduleId].entrypointName);
  return uniqueStrings(current.concat(LEGACY_FRAMEWORK_ENTRYPOINTS));
}

function createScheduledTrigger(handlerName, schedule) {
  let builder = ScriptApp.newTrigger(handlerName).timeBased();

  if (schedule.type === "minutes") {
    builder.everyMinutes(schedule.every).create();
  } else if (schedule.type === "hours") {
    builder.everyHours(schedule.every).create();
  } else if (schedule.type === "daily") {
    builder.atHour(schedule.hour).everyDays(1).inTimezone(schedule.timezone).create();
  } else if (schedule.type === "weekly") {
    builder.onWeekDay(getWeekdayConstant(schedule.weekday)).atHour(schedule.hour).inTimezone(schedule.timezone).create();
  } else {
    throw new Error("Unsupported schedule type: " + schedule.type);
  }
}

function getWeekdayConstant(value) {
  if (!value) return null;
  const upper = String(value).toUpperCase();
  if (typeof ScriptApp === "undefined") {
    return ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"].indexOf(upper) !== -1 ? upper : null;
  }
  const weekdays = {
    SUNDAY: ScriptApp.WeekDay.SUNDAY,
    MONDAY: ScriptApp.WeekDay.MONDAY,
    TUESDAY: ScriptApp.WeekDay.TUESDAY,
    WEDNESDAY: ScriptApp.WeekDay.WEDNESDAY,
    THURSDAY: ScriptApp.WeekDay.THURSDAY,
    FRIDAY: ScriptApp.WeekDay.FRIDAY,
    SATURDAY: ScriptApp.WeekDay.SATURDAY
  };
  return weekdays[upper] || null;
}
