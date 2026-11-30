/**
 * The 13 supported career pathways.
 *
 * `sortOrder` is used only to keep display order stable when scores tie.
 * It is never used as a scoring signal or to break a tie in favour of a pathway.
 */
export interface PathwayDefinition {
  id: PathwayId;
  name: string;
  shortDescription: string;
  focus: string;
  beginnerProject: string;
  sortOrder: number;
}

export const PATHWAY_IDS = [
  "FE",
  "BE",
  "FS",
  "AI",
  "ML",
  "DA",
  "DS",
  "DE",
  "CP",
  "CY",
  "QA",
  "MO",
  "UX",
] as const;

export type PathwayId = (typeof PATHWAY_IDS)[number];

export const PATHWAYS: readonly PathwayDefinition[] = [
  {
    id: "FE",
    name: "Frontend Engineering",
    shortDescription: "Build the interfaces people interact with.",
    focus:
      "Frontend engineering focuses on creating accessible, responsive interfaces and turning product ideas into interactive experiences in the browser.",
    beginnerProject:
      "Build a personal portfolio site with a responsive layout, a small interactive component, and an accessible navigation menu.",
    sortOrder: 1,
  },
  {
    id: "BE",
    name: "Backend Engineering",
    shortDescription: "Design the logic, APIs and data behind products.",
    focus:
      "Backend engineering focuses on application logic, APIs, databases, authentication and the services that make products work reliably.",
    beginnerProject:
      "Build a small task management API with user accounts, input validation, a database and a few well-tested endpoints.",
    sortOrder: 2,
  },
  {
    id: "FS",
    name: "Full-stack Engineering",
    shortDescription: "Work across the interface and the underlying system.",
    focus:
      "Full-stack engineering focuses on connecting user interfaces with APIs, databases and server-side logic to deliver complete product features.",
    beginnerProject:
      "Build a simple reading-list app with a frontend, an API, a database and a deployment to a free hosting provider.",
    sortOrder: 3,
  },
  {
    id: "AI",
    name: "AI Engineering",
    shortDescription: "Create applications powered by AI models and services.",
    focus:
      "AI Engineering focuses on building applications using AI models and services, including prompting, retrieval, evaluation and integrating model outputs into useful products.",
    beginnerProject:
      "Build an AI-powered document assistant that answers questions about a small set of documents and shows its sources.",
    sortOrder: 4,
  },
  {
    id: "ML",
    name: "Machine Learning Engineering",
    shortDescription: "Train, evaluate and deploy machine learning models.",
    focus:
      "Machine Learning Engineering focuses on training, evaluating, and deploying machine learning models, including data preparation, model selection and monitoring.",
    beginnerProject:
      "Train a small classifier on a public dataset, evaluate it with a held-out test set, and expose it through a simple API.",
    sortOrder: 5,
  },
  {
    id: "DA",
    name: "Data Analytics",
    shortDescription: "Turn data into clear, actionable insights.",
    focus:
      "Data analytics focuses on exploring datasets, cleaning information, finding trends and communicating insights through charts and reports.",
    beginnerProject:
      "Analyse a public CSV dataset, clean it, create three charts and write a short report explaining what you found.",
    sortOrder: 6,
  },
  {
    id: "DS",
    name: "Data Science",
    shortDescription: "Use statistics and experimentation to answer questions.",
    focus:
      "Data Science focuses on statistical analysis, experimentation, and predictive insights, combining domain questions with data and modelling.",
    beginnerProject:
      "Analyse a public dataset, test a simple hypothesis with statistical reasoning and present your conclusions and limitations.",
    sortOrder: 7,
  },
  {
    id: "DE",
    name: "Data Engineering",
    shortDescription: "Build reliable pipelines and data infrastructure.",
    focus:
      "Data Engineering focuses on building reliable data pipelines and infrastructure that move, transform and store data so it can be used dependably.",
    beginnerProject:
      "Create a small pipeline that loads a public CSV, cleans it, stores it in a database and refreshes on a schedule.",
    sortOrder: 8,
  },
  {
    id: "CP",
    name: "Cloud, DevOps and Platform Engineering",
    shortDescription: "Automate infrastructure, deployments and reliability.",
    focus:
      "Cloud/DevOps/Platform Engineering focuses on infrastructure, automation, deployment, and reliability, including monitoring and repeatable environments.",
    beginnerProject:
      "Containerise a small app, write an automated deployment pipeline and add basic health checks and monitoring.",
    sortOrder: 9,
  },
  {
    id: "CY",
    name: "Cybersecurity",
    shortDescription: "Protect systems and manage security risks.",
    focus:
      "Cybersecurity focuses on protecting systems, identifying vulnerabilities, and managing security risks through careful analysis and secure practices.",
    beginnerProject:
      "Set up a small lab environment, practise basic hardening checks and document how you would secure a simple web application.",
    sortOrder: 10,
  },
  {
    id: "QA",
    name: "Quality Assurance and Software Testing",
    shortDescription: "Find defects and raise confidence in software.",
    focus:
      "Quality assurance and software testing focuses on designing test cases, finding defects early and improving the reliability and usability of software.",
    beginnerProject:
      "Write a test plan and a small automated test suite for a simple application, covering common and edge-case user flows.",
    sortOrder: 11,
  },
  {
    id: "MO",
    name: "Mobile Development",
    shortDescription: "Build applications for phones and tablets.",
    focus:
      "Mobile development focuses on building responsive applications for phones and tablets, with attention to touch interactions, performance and platform conventions.",
    beginnerProject:
      "Build a simple mobile app with two screens, local storage and a form that validates input before saving.",
    sortOrder: 12,
  },
  {
    id: "UX",
    name: "UI/UX and Product Design",
    shortDescription: "Shape usable, thoughtful digital experiences.",
    focus:
      "UI/UX and product design focuses on understanding users, designing clear interfaces and improving how people experience a product.",
    beginnerProject:
      "Redesign one screen of an app you use often: sketch the current flow, identify problems and create a clearer prototype.",
    sortOrder: 13,
  },
];

export const PATHWAY_BY_ID: Record<PathwayId, PathwayDefinition> = Object.fromEntries(
  PATHWAYS.map((pathway) => [pathway.id, pathway]),
) as Record<PathwayId, PathwayDefinition>;

/** Pathways that need a more precise interpretation note in the results. */
export const PATHWAYS_REQUIRING_INTERPRETATION: readonly PathwayId[] = [
  "AI",
  "ML",
  "DS",
  "DE",
  "CP",
  "CY",
];
