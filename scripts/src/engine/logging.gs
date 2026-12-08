const LOG_LEVELS = { DEBUG: 10, INFO: 20, WARN: 30, ERROR: 40 };

function logDebug(moduleId, eventName, context) {
  logEvent("DEBUG", moduleId, eventName, context);
}

function logInfo(moduleId, eventName, context) {
  logEvent("INFO", moduleId, eventName, context);
}

function logWarn(moduleId, eventName, context) {
  logEvent("WARN", moduleId, eventName, context);
}

function logError(moduleId, eventName, context) {
  logEvent("ERROR", moduleId, eventName, context);
}

function logEvent(level, moduleId, eventName, context) {
  const config = typeof getConfig === "function" ? getConfig() : DEFAULT_CONFIG;
  const configuredLevel = (config.logging && config.logging.level) || "INFO";
  if (LOG_LEVELS[level] < LOG_LEVELS[configuredLevel]) return;

  const safeContext = context || {};
  Logger.log(level + " [" + moduleId + "] " + eventName + " " + JSON.stringify(safeContext));
}
