function getConfig() {
  const userConfig = typeof USER_CONFIG === "undefined" ? {} : USER_CONFIG;
  return deepMergeConfig(DEFAULT_CONFIG, userConfig);
}

function deepMergeConfig(base, override) {
  if (Array.isArray(base) || Array.isArray(override)) {
    return cloneConfigValue(override === undefined ? base : override);
  }
  if (!isPlainConfigObject(base) || !isPlainConfigObject(override)) {
    return cloneConfigValue(override === undefined ? base : override);
  }

  const merged = cloneConfigValue(base);
  Object.keys(override).forEach(key => {
    merged[key] = deepMergeConfig(base[key], override[key]);
  });
  return merged;
}

function cloneConfigValue(value) {
  if (Array.isArray(value)) return value.map(cloneConfigValue);
  if (isPlainConfigObject(value)) {
    const copy = {};
    Object.keys(value).forEach(key => {
      copy[key] = cloneConfigValue(value[key]);
    });
    return copy;
  }
  return value;
}

function isPlainConfigObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function getModuleConfig(moduleId, config) {
  const resolved = config || getConfig();
  return resolved.modules[moduleId];
}

function getModuleDisplayName(moduleId, config) {
  const moduleConfig = getModuleConfig(moduleId, config);
  return moduleConfig && moduleConfig.displayName ? moduleConfig.displayName : moduleId;
}

function isDryRun(moduleId, config) {
  const resolved = config || getConfig();
  const moduleConfig = moduleId ? getModuleConfig(moduleId, resolved) : null;
  if (moduleConfig && typeof moduleConfig.dryRun === "boolean") return moduleConfig.dryRun;
  return resolved.dryRun !== false;
}

function validateSetup() {
  const config = getConfig();
  const result = validateConfig(config, { checkSecrets: true, checkWorkspace: true });
  if (!result.ok) {
    logError("setup", "validation_failed", { errors: result.errors });
    throw new Error("Setup validation failed:\n" + result.errors.join("\n"));
  }
  logInfo("setup", "validation_ok", {
    enabledModules: getEnabledModuleIds(config),
    requiredServices: getRequiredServices(config)
  });
  return result;
}

function validateConfig(config, options) {
  const opts = options || {};
  const errors = [];

  if (!config || !config.modules) errors.push("Missing modules config.");
  if (!config.user || !config.user.timezone) errors.push("Missing user.timezone.");
  if (!config.workspace || !config.workspace.gmail) errors.push("Missing workspace.gmail config.");
  if (!config.ai || !config.ai.defaultModel) errors.push("Missing ai.defaultModel.");

  validateGmailConfig(config, errors);
  validateModuleConfigs(config, errors);
  if (opts.checkSecrets) validateSecrets(config, errors);
  if (opts.checkWorkspace) validateWorkspaceResources(config, errors);

  return { ok: errors.length === 0, errors: errors };
}

function validateWorkspaceResources(config, errors) {
  validateWorkspaceLabels(config, errors);
  validateWorkspaceCalendar(config, errors);
}

function validateWorkspaceLabels(config, errors) {
  if (typeof GmailApp === "undefined") return;
  getConfiguredGmailLabels(config).forEach(labelName => {
    if (!GmailApp.getUserLabelByName(labelName)) {
      errors.push("Missing Gmail label: " + labelName + ". Run initializeWorkspace() to create configured labels.");
    }
  });
}

function validateWorkspaceCalendar(config, errors) {
  if (typeof CalendarApp === "undefined") return;
  const calendarId = config.workspace && config.workspace.calendarId;
  if (!calendarId || calendarId === "default") return;
  if (!CalendarApp.getCalendarById(calendarId)) {
    errors.push("Missing or inaccessible Calendar ID: " + calendarId + ".");
  }
}

function validateGmailConfig(config, errors) {
  const gmail = config.workspace && config.workspace.gmail;
  if (!gmail) return;

  const labels = gmail.systemLabels || {};
  ["processed", "assistantThread"].forEach(key => {
    if (!labels[key]) errors.push("Missing workspace.gmail.systemLabels." + key + ".");
  });

  const categories = gmail.categories || {};
  const categoryKeys = Object.keys(categories);
  if (categoryKeys.length === 0) errors.push("At least one Gmail category is required.");

  categoryKeys.forEach(key => {
    const category = categories[key];
    if (!category.label) errors.push("Category " + key + " is missing label.");
    if (!category.archiveLabel) errors.push("Category " + key + " is missing archiveLabel.");
    if (!category.description) errors.push("Category " + key + " is missing description.");
    if (category.kind && ["event", "workflow", "relationship", "reference", "subscription"].indexOf(category.kind) === -1) {
      errors.push("Category " + key + " has unsupported kind: " + category.kind + ".");
    }
  });
}

function validateModuleConfigs(config, errors) {
  const registry = getModuleRegistry();
  Object.keys(config.modules || {}).forEach(moduleId => {
    const moduleConfig = config.modules[moduleId];
    const registryEntry = registry[moduleId];

    if (!registryEntry) {
      errors.push("Unknown module configured: " + moduleId + ".");
      return;
    }
    if (typeof moduleConfig.enabled !== "boolean") errors.push(moduleId + ".enabled must be boolean.");
    if (!moduleConfig.displayName) errors.push(moduleId + ".displayName is required.");
    validateSchedule(moduleId, moduleConfig.schedule, errors);

    if (moduleConfig.enabled && registryEntry.validate) {
      registryEntry.validate(config, moduleConfig, errors);
    }
  });
}

function validateSchedule(moduleId, schedule, errors) {
  if (schedule === null) return;
  if (!schedule || !schedule.type) {
    errors.push(moduleId + ".schedule must be null or include type.");
    return;
  }

  if (schedule.type === "minutes") {
    if ([1, 5, 10, 15, 30].indexOf(schedule.every) === -1) {
      errors.push(moduleId + ".schedule.every minutes must be one of 1, 5, 10, 15, 30.");
    }
    return;
  }
  if (schedule.type === "hours") {
    if ([1, 2, 4, 6, 8, 12].indexOf(schedule.every) === -1) {
      errors.push(moduleId + ".schedule.every hours must be one of 1, 2, 4, 6, 8, 12.");
    }
    return;
  }
  if (schedule.type === "daily") {
    validateHour(moduleId, schedule.hour, errors);
    validateTimezone(moduleId, schedule.timezone, errors);
    return;
  }
  if (schedule.type === "weekly") {
    validateHour(moduleId, schedule.hour, errors);
    validateTimezone(moduleId, schedule.timezone, errors);
    if (!schedule.weekday || getWeekdayConstant(schedule.weekday) === null) {
      errors.push(moduleId + ".schedule.weekday is invalid.");
    }
    return;
  }
  errors.push(moduleId + ".schedule.type is unsupported: " + schedule.type + ".");
}

function validateHour(moduleId, hour, errors) {
  if (typeof hour !== "number" || hour < 0 || hour > 23 || Math.floor(hour) !== hour) {
    errors.push(moduleId + ".schedule.hour must be an integer from 0 to 23.");
  }
}

function validateTimezone(moduleId, timezone, errors) {
  if (!timezone || typeof timezone !== "string" || timezone.indexOf("/") === -1) {
    errors.push(moduleId + ".schedule.timezone must be an IANA timezone string.");
  }
}

function validateSecrets(config, errors) {
  const props = PropertiesService.getScriptProperties();
  const aiSecretName = config.ai.secretProperty || "GEMINI_API_KEY";
  if (!props.getProperty(aiSecretName)) errors.push("Missing ScriptProperty: " + aiSecretName + ".");

  const intake = config.modules.intakeRouter;
  if (intake && intake.enabled) {
    const tokenName = intake.settings.authTokenProperty || "SHORTCUT_AUTH_TOKEN";
    if (!props.getProperty(tokenName)) errors.push("Missing ScriptProperty: " + tokenName + ".");
  }
}

function getEnabledModuleIds(config) {
  const resolved = config || getConfig();
  return Object.keys(resolved.modules).filter(moduleId => resolved.modules[moduleId].enabled);
}

function getRequiredServices(config) {
  const resolved = config || getConfig();
  const registry = getModuleRegistry();
  const serviceMap = {};
  getEnabledModuleIds(resolved).forEach(moduleId => {
    (registry[moduleId].services || []).forEach(service => {
      serviceMap[service] = true;
    });
  });
  return Object.keys(serviceMap).sort();
}

function resolveAiRequestOptions(moduleId, config) {
  const resolved = config || getConfig();
  const moduleConfig = moduleId && resolved.modules[moduleId] ? resolved.modules[moduleId] : {};
  const moduleAi = (moduleConfig.settings && moduleConfig.settings.ai) || {};
  const model = moduleAi.model || resolved.ai.defaultModel;
  const presetName = moduleAi.preset || resolved.ai.defaultPreset || "deterministic";
  const preset = resolved.ai.presets[presetName] || resolved.ai.presets.deterministic || {};

  return {
    model: model,
    presetName: presetName,
    preset: preset,
    secretProperty: resolved.ai.secretProperty || "GEMINI_API_KEY",
    retryCount: resolved.ai.retryCount || 3,
    retryBaseMs: resolved.ai.retryBaseMs || 2000
  };
}

function initializeWorkspace() {
  const config = getConfig();
  const result = validateConfig(config, { checkSecrets: false });
  if (!result.ok) throw new Error("Workspace initialization validation failed:\n" + result.errors.join("\n"));

  const labels = getConfiguredGmailLabels(config);
  labels.forEach(labelName => getOrCreateGmailLabel(labelName));
  logInfo("setup", "workspace_initialized", { labels: labels });
}

function getConfiguredGmailLabels(config) {
  const gmail = config.workspace.gmail;
  const labels = [];
  Object.keys(gmail.systemLabels || {}).forEach(key => labels.push(gmail.systemLabels[key]));
  Object.keys(gmail.categories || {}).forEach(key => {
    labels.push(gmail.categories[key].label);
    labels.push(gmail.categories[key].archiveLabel);
  });
  return uniqueStrings(labels.filter(Boolean));
}

function uniqueStrings(values) {
  const seen = {};
  return values.filter(value => {
    if (seen[value]) return false;
    seen[value] = true;
    return true;
  });
}

if (typeof module !== "undefined") {
  module.exports = {
    deepMergeConfig: deepMergeConfig,
    validateConfig: validateConfig,
    validateSchedule: validateSchedule,
    resolveAiRequestOptions: resolveAiRequestOptions,
    uniqueStrings: uniqueStrings
  };
}
