function callGeminiText(prompt, context) {
  return callGemini(prompt, null, context);
}

function callGeminiStructured(prompt, schema, context) {
  return callGemini(prompt, schema, context);
}

function callGemini(prompt, responseSchema, context) {
  const ctx = context || {};
  const options = ctx.aiOptions || resolveAiRequestOptions(null);
  const apiKey = getScriptProperty(options.secretProperty);
  if (!apiKey) {
    return aiError(ctx, "missing_secret", "Missing ScriptProperty: " + options.secretProperty);
  }

  const url = "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(options.model) + ":generateContent?key=" + encodeURIComponent(apiKey);

  const generationConfig = cloneConfigValue(options.preset || {});
  if (responseSchema) {
    generationConfig.responseMimeType = "application/json";
    generationConfig.responseSchema = responseSchema;
  }

  const request = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: generationConfig
  };

  const fetchOptions = {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(request),
    muteHttpExceptions: true
  };

  const maxAttempts = options.retryCount || 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = UrlFetchApp.fetch(url, fetchOptions);
      const code = response.getResponseCode();
      const body = response.getContentText();

      if (code === 200) {
        const parsed = JSON.parse(body);
        const text = parsed.candidates &&
          parsed.candidates[0] &&
          parsed.candidates[0].content &&
          parsed.candidates[0].content.parts &&
          parsed.candidates[0].content.parts[0] &&
          parsed.candidates[0].content.parts[0].text;

        if (typeof text !== "string") return aiError(ctx, "empty_response", "Gemini returned no text.");
        if (!responseSchema) return { ok: true, data: text, rawText: text };

        try {
          return { ok: true, data: JSON.parse(text), rawText: text };
        } catch (parseErr) {
          return aiError(ctx, "json_parse_failed", parseErr.toString(), { rawText: text });
        }
      }

      if (code === 429 && attempt < maxAttempts) {
        Utilities.sleep((options.retryBaseMs || 2000) * attempt);
      } else {
        return aiError(ctx, "api_error", "Gemini HTTP " + code, { response: body });
      }
    } catch (err) {
      if (attempt === maxAttempts) return aiError(ctx, "transport_error", err.toString());
      Utilities.sleep((options.retryBaseMs || 2000) * attempt);
    }
  }

  return aiError(ctx, "retry_exhausted", "Gemini retries exhausted.");
}

function aiError(context, code, message, details) {
  const ctx = context || {};
  const error = {
    ok: false,
    error: {
      code: code,
      message: message,
      moduleId: ctx.moduleId || null,
      operation: ctx.operation || null,
      details: details || {}
    }
  };
  logWarn(ctx.moduleId || "ai", code, error.error);
  return error;
}

function getScriptProperty(name) {
  return PropertiesService.getScriptProperties().getProperty(name);
}
