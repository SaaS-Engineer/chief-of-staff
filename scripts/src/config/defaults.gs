const DEFAULT_CONFIG = {
  version: 1,

  // Safety default: AI may run, but Workspace mutations are logged until disabled.
  dryRun: true,

  // Generic identity and writing style used by prompts and user-facing copy.
  user: {
    name: "User",
    timezone: "Etc/UTC",
    email: null,
    persona: {
      name: "Assistant",
      archetype: "practical chief of staff",
      voice: "clear, concise, and operational",
      constraints: "Prioritize concrete next actions and avoid embellishment.",
      briefingOpeningStyle: "brief and direct",
      systemPromptAdditions: ""
    }
  },

  // Framework AI defaults. Modules can override model/preset in their settings.
  ai: {
    defaultModel: "gemini-2.5-flash",
    defaultPreset: "deterministic",
    retryCount: 3,
    retryBaseMs: 2000,
    secretProperty: "GEMINI_API_KEY",
    presets: {
      deterministic: { temperature: 0.1 },
      balanced: { temperature: 0.4 },
      expressive: { temperature: 0.8 }
    }
  },

  // Hard caps for data sent to prompts.
  privacy: {
    allowContextExpansion: false,
    maxEmailBodyChars: 1500,
    maxEmailBodyCharsWithOverride: 4000,
    maxBriefingSnippetChars: 300,
    maxTasksInPrompt: 50
  },
  logging: {
    level: "INFO"
  },

  // Shared Workspace resources and semantic label names.
  workspace: {
    taskListId: "@default",
    calendarId: "default",
    gmail: {
      systemLabels: {
        // Applied after framework processing.
        processed: "Processed By AI",
        // Applied to briefing/refinement threads so replies can be found.
        assistantThread: "Chief of Staff"
      },

      // Categories are user-defined workflow buckets for Gmail triage.
      categories: {
        action: {
          label: "Action",
          archiveLabel: "Action/Archive",
          description: "Items requiring direct user attention or follow-up.",
          includeInBriefing: true,
          kind: "workflow",
          recheckExisting: false,
          recheckLimit: 10
        },
        reference: {
          label: "Reference",
          archiveLabel: "Reference/Archive",
          description: "Useful information that should be retained but does not need action.",
          includeInBriefing: false,
          kind: "reference",
          recheckExisting: false,
          recheckLimit: 10
        }
      }
    }
  },

  // Module defaults. User config should override only what differs.
  modules: {
    emailTriage: {
      enabled: true,
      displayName: "Email Triage",
      schedule: { type: "minutes", every: 15 },
      settings: {
        maxThreadsPerRun: 20,
        inboxLimit: 10,
        rawQueryOverride: null,
        includeUnreadOnly: true,
        excludeUserLabels: true,
        allowContextExpansion: true,
        ai: { preset: "deterministic" }
      }
    },
    taskAuditor: {
      enabled: true,
      displayName: "Task Review",
      schedule: { type: "hours", every: 4 },
      settings: {
        maxTasksPerRun: 25,
        defaultEventDurationMinutes: 30,
        ai: { preset: "deterministic" }
      }
    },
    briefing: {
      enabled: true,
      displayName: "Daily Briefing",
      schedule: { type: "daily", hour: 8, timezone: "Etc/UTC" },
      settings: {
        includeGmail: true,
        includeCalendar: true,
        includeTasks: true,
        gmailLookbackDays: 1,
        maxGmailThreads: 25,
        sendWhenEmpty: false,
        dedupeEnabled: true,
        subjectTemplate: "Morning Briefing - {{date}}",
        ai: { preset: "balanced" }
      }
    },
    emailRefinement: {
      enabled: true,
      displayName: "Email Refinement",
      schedule: { type: "minutes", every: 30 },
      settings: {
        maxThreadsPerRun: 20,
        maxReplyChars: 1500,
        defaultEventDurationMinutes: 30,
        summaryHeader: "Action Summary",
        ai: { preset: "deterministic" }
      }
    },
    refinementBlock: {
      enabled: true,
      displayName: "Refinement Block",
      schedule: { type: "weekly", weekday: "FRIDAY", hour: 23, timezone: "Etc/UTC" },
      settings: {
        weekday: "SATURDAY",
        hour: 10,
        durationMinutes: 15,
        titlePrefix: "Refinement Block"
      }
    },
    intakeRouter: {
      enabled: true,
      displayName: "Intake Router",
      schedule: null,
      settings: {
        authTokenProperty: "SHORTCUT_AUTH_TOKEN",
        ai: { preset: "deterministic" }
      }
    }
  }
};
