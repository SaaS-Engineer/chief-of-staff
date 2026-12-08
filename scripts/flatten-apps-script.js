const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const outputDir = path.join(root, "dist", "apps-script");

const files = [
  ["src/config/defaults.gs", "config.defaults.gs"],
  ["src/config/user.gs", "config.user.gs"],
  ["src/config/example.gs", "config.example.gs"],
  ["src/engine/config.gs", "engine_config.gs"],
  ["src/engine/ai.gs", "engine_ai.gs"],
  ["src/engine/workspace.gs", "engine_workspace.gs"],
  ["src/engine/triggers.gs", "engine_triggers.gs"],
  ["src/engine/logging.gs", "engine_logging.gs"],
  ["src/modules/registry.gs", "module_registry.gs"],
  ["src/modules/email_triage.gs", "module_email_triage.gs"],
  ["src/modules/task_auditor.gs", "module_task_auditor.gs"],
  ["src/modules/briefing.gs", "module_briefing.gs"],
  ["src/modules/email_refinement.gs", "module_email_refinement.gs"],
  ["src/modules/refinement_block.gs", "module_refinement_block.gs"],
  ["src/modules/intake_router.gs", "module_intake_router.gs"]
];

fs.rmSync(outputDir, { recursive: true, force: true });
fs.mkdirSync(outputDir, { recursive: true });

for (const [source, target] of files) {
  fs.copyFileSync(path.join(root, source), path.join(outputDir, target));
}

console.log("Flattened " + files.length + " Apps Script files to " + path.relative(root, outputDir));
