const USER_CONFIG = {
  // Uncomment when ready to allow live Gmail/Tasks/Calendar/email mutations.
  // dryRun: false,

  // Personal identity, timezone, and assistant voice used in prompts.
  user: {
    name: "matts",
    timezone: "America/Chicago",
    persona: {
      name: "Fox",
      archetype: "analytical, sharp chief of staff inspired by Fox Mulder",
      voice: "direct, dry, investigative, and high-signal",
      constraints: "Uncover what matters, ask for clarification when work is vague, and keep operational copy clean.",
      briefingOpeningStyle: "brief, Mulder-esque, and lightly dry"
    }
  },

  // Global model default. Per-module model/preset overrides can live under modules.*.settings.ai.
  ai: {
    defaultModel: "gemini-3.1-flash-lite-preview"
  },

  // Workspace resources this framework reads from and writes to.
  workspace: {
    // Google Tasks list ID. "@default" is the account's default Tasks list.
    taskListId: "@default",
    // Optional: set calendarId to a specific calendar ID; default comes from config.defaults.gs.
    // calendarId: "default",
    gmail: {
      systemLabels: {
        // Marks threads already handled by the framework.
        processed: "Processed By AI",
        // Marks CoS briefing/refinement threads for reply processing.
        assistantThread: "Chief of Staff"
      },

      // Email triage categories. Keys are internal; label names are Gmail labels.
      categories: {
        applications: {
          label: "Applications",
          // Explicit archive label; not derived by convention.
          archiveLabel: "Applications/Archive",
          // Prompt guidance for AI classification.
          description: "Job applications, interview invites, active recruiting conversations, and application status updates. Archive rejections, closed roles, and low-value status messages.",
          // Whether this category appears in the daily briefing Gmail section.
          includeInBriefing: true,
          // Optional category type for sensible module behavior.
          kind: "workflow",
          // Whether already-labeled active threads should be revisited.
          recheckExisting: false,
          recheckLimit: 10
        },
        meetings: {
          label: "Meetings",
          archiveLabel: "Meetings/Archive",
          description: "Meeting invitations, event logistics, scheduling, and calendar-relevant threads. Keep future events active and archive past events.",
          includeInBriefing: false,
          kind: "event",
          recheckExisting: true,
          recheckLimit: 20
        },
        outreach: {
          label: "Outreach",
          archiveLabel: "Outreach/Archive",
          description: "Surface-level, cold, automated, or lightweight professional networking.",
          includeInBriefing: true,
          kind: "relationship",
          recheckExisting: false,
          recheckLimit: 10
        },
        personal: {
          label: "Personal",
          archiveLabel: "Personal/Archive",
          description: "Targeted, high-context, one-to-one human conversations.",
          includeInBriefing: true,
          kind: "relationship",
          recheckExisting: false,
          recheckLimit: 10
        },
        subscriptions: {
          label: "Subscriptions",
          archiveLabel: "Subscriptions/Archive",
          description: "Newsletters, subscriptions, automated digests, and low-priority recurring senders.",
          includeInBriefing: false,
          kind: "subscription",
          recheckExisting: false,
          recheckLimit: 10
        }
      }
    }
  },

  // Only overrides from DEFAULT_CONFIG are needed here.
  modules: {
    briefing: {
      // Daily trigger time for the briefing email.
      schedule: { type: "daily", hour: 8, timezone: "America/Chicago" },
      settings: {
        // {{date}} is replaced with a short local date.
        subjectTemplate: "Fox's Morning Briefing - {{date}}"
      }
    },
    refinementBlock: {
      // Weekly trigger that prepares the upcoming review block.
      schedule: { type: "weekly", weekday: "FRIDAY", hour: 23, timezone: "America/Chicago" }
    }
  }
};
