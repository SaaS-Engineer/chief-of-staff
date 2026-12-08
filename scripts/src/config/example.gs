const EXAMPLE_USER_CONFIG = {
  // Start safely. Set false only after validateSetup and dry-run checks pass.
  dryRun: true,

  // Replace with the user's name, timezone, and preferred assistant style.
  user: {
    name: "Your Name",
    timezone: "America/New_York",
    persona: {
      name: "Chief",
      archetype: "calm operating partner",
      voice: "plainspoken and practical",
      constraints: "Keep recommendations short and action-oriented.",
      briefingOpeningStyle: "one crisp sentence"
    }
  },

  // Pick a default model/preset for modules that do not override AI settings.
  ai: {
    defaultModel: "gemini-2.5-flash",
    defaultPreset: "deterministic"
  },

  // Configure Workspace resources and Gmail labels.
  workspace: {
    // Use "@default" unless you know the specific Google Tasks list ID.
    taskListId: "@default",
    gmail: {
      systemLabels: {
        // Stable semantic labels used across modules.
        processed: "Processed By AI",
        assistantThread: "Chief of Staff"
      },

      // Add, rename, or remove categories to match the user's inbox workflow.
      categories: {
        work: {
          label: "Work",
          // Archive labels are explicit so users can choose any naming scheme.
          archiveLabel: "Work/Archive",
          // This text is included in classification prompts.
          description: "Work items that may need action or review.",
          includeInBriefing: true,
          kind: "workflow"
        },
        events: {
          label: "Events",
          archiveLabel: "Events/Archive",
          description: "Upcoming events and scheduling logistics.",
          includeInBriefing: true,
          kind: "event",
          recheckExisting: true,
          recheckLimit: 20
        }
      }
    }
  },

  // Override only module settings that should differ from framework defaults.
  modules: {
    emailTriage: {
      // Runs from setupTriggers; null means no time-based trigger.
      enabled: true,
      schedule: { type: "minutes", every: 15 }
    },
    briefing: {
      enabled: true,
      schedule: { type: "daily", hour: 8, timezone: "America/New_York" },
      settings: {
        subjectTemplate: "Morning Briefing - {{date}}"
      }
    }
  }
};
