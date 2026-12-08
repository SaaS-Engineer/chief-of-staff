function getModuleRegistry() {
  return {
    emailTriage: {
      entrypointName: "runEmailTriage",
      entrypoint: runEmailTriage,
      validate: validateEmailTriageModule,
      services: ["gmail", "urlFetch"],
      dataContracts: ["gmailSystemLabels", "gmailCategories"]
    },
    taskAuditor: {
      entrypointName: "runTaskAuditor",
      entrypoint: runTaskAuditor,
      validate: validateTaskAuditorModule,
      services: ["tasks", "calendar", "urlFetch"],
      dataContracts: ["cosTaskBlock"]
    },
    briefing: {
      entrypointName: "runBriefing",
      entrypoint: runBriefing,
      validate: validateBriefingModule,
      services: ["gmail", "tasks", "calendar", "urlFetch"],
      dataContracts: ["cosTaskBlock", "gmailSystemLabels", "gmailCategories"]
    },
    emailRefinement: {
      entrypointName: "runEmailRefinement",
      entrypoint: runEmailRefinement,
      validate: validateEmailRefinementModule,
      services: ["gmail", "tasks", "calendar", "urlFetch"],
      dataContracts: ["cosTaskBlock", "gmailSystemLabels"]
    },
    refinementBlock: {
      entrypointName: "runRefinementBlock",
      entrypoint: runRefinementBlock,
      validate: validateRefinementBlockModule,
      services: ["tasks", "calendar"],
      dataContracts: ["cosTaskBlock"]
    },
    intakeRouter: {
      entrypointName: "doPost",
      entrypoint: doPost,
      validate: validateIntakeRouterModule,
      services: ["tasks", "urlFetch"],
      dataContracts: ["cosTaskBlock"]
    }
  };
}
