const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const requiredFiles = [
  "schemas/definitions/skill-definition.schema.json",
  "schemas/definitions/workflow-definition.schema.json",
  "schemas/instances/skill-instance.schema.json",
  "schemas/instances/workflow-instance.schema.json",
  "schemas/registries/capability-registry.schema.json",
  "schemas/registries/runtime-registry.schema.json",
  "examples/definitions/skills/email-triage.skill.json",
  "examples/definitions/workflows/email-triage.workflow.json"
];

function readJson(relativePath) {
  const fullPath = path.join(root, relativePath);
  if (!fs.existsSync(fullPath)) {
    throw new Error("Missing required file: " + relativePath);
  }
  return JSON.parse(fs.readFileSync(fullPath, "utf8"));
}

function walkJsonFiles(dir, files) {
  fs.readdirSync(dir).forEach(name => {
    const fullPath = path.join(dir, name);
    if (fs.statSync(fullPath).isDirectory()) {
      walkJsonFiles(fullPath, files);
      return;
    }
    if (name.endsWith(".json")) files.push(fullPath);
  });
}

function assertDescriptions(schema, pointer) {
  if (!schema || typeof schema !== "object") return;

  if (schema.properties && typeof schema.properties === "object") {
    Object.keys(schema.properties).forEach(key => {
      const child = schema.properties[key];
      const childPointer = pointer + "/properties/" + key;
      if (!child.description) {
        throw new Error("Missing description at " + childPointer);
      }
      assertDescriptions(child, childPointer);
    });
  }

  if (schema.items && typeof schema.items === "object") {
    assertDescriptions(schema.items, pointer + "/items");
  }
}

function assertStrictPublicOutput(skill, relativePath) {
  if (!skill.outputSchema || skill.outputSchema.additionalProperties !== false) {
    throw new Error(relativePath + " outputSchema must set additionalProperties: false");
  }
}

function assertImmutableIdentity(document, relativePath) {
  ["id", "version", "displayName", "description"].forEach(key => {
    if (!document[key]) throw new Error(relativePath + " missing " + key);
  });
}

function assertRequiredCapability(skill, relativePath) {
  const capabilities = skill.requirements && skill.requirements.capabilities;
  if (!Array.isArray(capabilities) || !capabilities.some(capability => capability.required === true)) {
    throw new Error(relativePath + " must declare at least one required capability");
  }
}

function assertLeanSkillDefinition(skill, relativePath) {
  [
    "status",
    "capabilityRequirements",
    "aiRequirements",
    "effects",
    "effectRules",
    "executionModes",
    "supportedDataBoundaries",
    "defaultDataBoundary",
    "approvalPolicy",
    "errors",
    "idempotency",
    "runtimeAdapters",
    "migrations",
    "resourceDomain",
    "behaviorPattern"
  ].forEach(key => {
    if (Object.prototype.hasOwnProperty.call(skill, key)) {
      throw new Error(relativePath + " should not include legacy SkillDefinition field " + key);
    }
  });

  ["configSchema", "inputSchema", "outputSchema"].forEach(key => {
    if (skill[key] && Object.prototype.hasOwnProperty.call(skill[key], "$schema")) {
      throw new Error(relativePath + " should not repeat $schema inside " + key);
    }
  });
}

requiredFiles.forEach(readJson);

const jsonFiles = [];
walkJsonFiles(root, jsonFiles);
jsonFiles.forEach(file => JSON.parse(fs.readFileSync(file, "utf8")));

const emailTriage = readJson("examples/definitions/skills/email-triage.skill.json");
assertImmutableIdentity(emailTriage, "examples/definitions/skills/email-triage.skill.json");
assertLeanSkillDefinition(emailTriage, "examples/definitions/skills/email-triage.skill.json");
assertDescriptions(emailTriage.configSchema, "#/configSchema");
assertDescriptions(emailTriage.inputSchema, "#/inputSchema");
assertDescriptions(emailTriage.outputSchema, "#/outputSchema");
assertStrictPublicOutput(emailTriage, "examples/definitions/skills/email-triage.skill.json");
assertRequiredCapability(emailTriage, "examples/definitions/skills/email-triage.skill.json");

console.log("skill schema package ok");
