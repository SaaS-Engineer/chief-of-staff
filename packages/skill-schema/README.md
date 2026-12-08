# Chief of Staff Skill Schema

Draft v1 schema standard for portable, AI-legible Chief of Staff skills and workflows.

This package is intentionally separate from the current Apps Script implementation. The Apps Script modules are one runtime target; the schema here defines the durable catalog, instance, workflow, capability, and runtime contracts.

## Core Objects

- `SkillDefinition`: immutable catalog artifact. Declares what a skill does, config/input/output schemas, compact capability and AI requirements, optional natural-language configuration guidance, and optional catalog metadata.
- `SkillInstance`: user-approved activation of a skill. References an immutable skill version, stores hydrated config, selected capability/runtime/AI bindings, chosen execution mode, data boundary, local guardrails, and approval snapshot references.
- `WorkflowDefinition`: immutable workflow graph template. Uses explicit nodes and edges so workflows can be validated, audited, replayed, and eventually visualized.
- `WorkflowInstance`: user-approved activation of a workflow. Stores concrete step config, provider/runtime bindings, guardrails, approval state, and execution defaults.
- `CapabilityRegistry`: central compatibility registry for abstract integration capabilities and provider implementations.
- `RuntimeRegistry`: central compatibility registry for execution environments.

## Design Rules

- Published definitions are immutable. Changes require a new SemVer version, while publication state belongs in package or registry metadata.
- Skill definitions do not carry a local schema-format version until loaders or registries actually dispatch on one.
- Domain and behavior pattern fields are provisional metadata until first-class domain/pattern contracts exist.
- Config, input, output, event payload, and AI output contracts use JSON Schema 2020-12.
- Public outputs are strict: `additionalProperties: false`. Flexible diagnostics belong in runtime or audit events.
- Skills declare abstract capabilities, not providers. Provider constraints use optional `allowedProviders` / `excludedProviders`.
- Capability requirements may include structured semantic constraints from a controlled vocabulary.
- AI is first-class. Skills declare AI capability requirements, not exact models, except for BYO bindings at instance time.
- Effective effects are computed from registries, config, runtime execution mode, and guardrails.
- Approval is whole-skill or whole-workflow; approval wording and risk highlighting are platform policy.
- Generic `transform` workflow nodes are deterministic only. AI-powered transformation uses explicit `aiTask` nodes.
- Mutating live skills require idempotency enforcement at runtime or platform level.
- Audit logs store structured, redacted summaries by default.

## Ownership Rules

- `SkillDefinition`: stable catalog contract for one reusable capability.
- `SkillInstance`: user or org activation, hydrated config, selected providers, selected runtime, approval snapshot, execution mode, and guardrails.
- `WorkflowDefinition`: stable graph template and node/edge contracts.
- `WorkflowInstance`: concrete workflow activation, node configs, bindings, schedules, approvals, and runtime choices.
- `CapabilityRegistry`: provider capabilities, feature semantics, effect mappings, and provider-specific constraints.
- `RuntimeRegistry`: adapters, entrypoints, packaging/deployment metadata, and runtime support matrix.
- Platform policy: approval highlighting, data boundaries, idempotency enforcement, common error handling, audit data, and diagnostics.

## Directory Layout

```text
packages/skill-schema/
  schemas/
    definitions/
    instances/
    registries/
  examples/
    definitions/
      skills/
      workflows/
    instances/
      users/
      orgs/
    registries/
```

## Current Draft Schemas

- `schemas/definitions/skill-definition.schema.json`
- `schemas/definitions/workflow-definition.schema.json`
- `schemas/instances/skill-instance.schema.json`
- `schemas/instances/workflow-instance.schema.json`
- `schemas/registries/capability-registry.schema.json`
- `schemas/registries/runtime-registry.schema.json`

## First Example

`examples/definitions/skills/email-triage.skill.json` maps the existing `src/modules/email_triage.gs` module into a portable skill definition.

Instance examples are intentionally scoped under `examples/instances/users/` or `examples/instances/orgs/` because a configured activation is owned by a user or organization, not by the global catalog.
