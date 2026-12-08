function doPost(e) {
  const config = getConfig();
  const moduleConfig = getModuleConfig("intakeRouter", config);
  if (!moduleConfig.enabled) return jsonResponse({ error: "intakeRouter disabled" });

  try {
    const data = JSON.parse(e.postData.contents);
    const tokenName = moduleConfig.settings.authTokenProperty || "SHORTCUT_AUTH_TOKEN";
    const expectedToken = getScriptProperty(tokenName);

    if (!expectedToken || data.token !== expectedToken) {
      logWarn("intakeRouter", "unauthorized_request");
      return jsonResponse({ error: "Unauthorized" });
    }

    const result = routeIntakeText(data.text || "", config, moduleConfig);
    return jsonResponse(result);
  } catch (err) {
    logError("intakeRouter", "request_failed", { error: err.toString() });
    return jsonResponse({ error: err.toString() });
  }
}

function routeIntakeText(input, config, moduleConfig) {
  const moduleId = "intakeRouter";
  const prompt = [
    "Current time: " + new Date().toISOString() + ". Timezone: " + config.user.timezone + ".",
    "User input: " + JSON.stringify(input),
    "",
    "Classify this input.",
    "ALARM means immediate phone-only timer/alarm/reminder that should not become a Google Task.",
    "TASK means anything requiring a record or future action.",
    "For TASK, use READY only when it is a clear standalone task. Use NEEDS_REVIEW when vague, project-like, or missing timing/context.",
    "Return JSON only."
  ].join("\n");

  const schema = {
    type: "OBJECT",
    properties: {
      type: { type: "STRING", enum: ["ALARM", "TASK"] },
      status: { type: "STRING", enum: ["READY", "NEEDS_REVIEW"] },
      detail: { type: "STRING" },
      question: { type: "STRING" },
      isoDate: { type: "STRING" },
      minutes: { type: "NUMBER" }
    },
    required: ["type", "detail"]
  };

  const result = callGeminiStructured(prompt, schema, {
    moduleId: moduleId,
    operation: "route_intake",
    aiOptions: resolveAiRequestOptions(moduleId, config)
  });
  if (!result.ok) return result;

  const decision = result.data;
  if (decision.type === "TASK") {
    const displayName = getModuleDisplayName(moduleId, config);
    const payload = {
      title: decision.detail,
      notes: renderTaskBlock({
        status: decision.status || "NEEDS_REVIEW",
        source: displayName,
        updatedBy: displayName,
        question: decision.question || ""
      }, "Original input:\n" + input)
    };
    if (decision.isoDate && isValidIsoDateTime(decision.isoDate)) payload.due = decision.isoDate;
    insertTask(config.workspace.taskListId, payload, moduleId);
  }

  return { ok: true, decision: decision };
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function validateIntakeRouterModule(config, moduleConfig, errors) {
  if (!moduleConfig.settings.authTokenProperty) errors.push("intakeRouter.settings.authTokenProperty is required.");
}
