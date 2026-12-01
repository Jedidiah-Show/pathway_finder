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
  /** Tools and technologies a participant in this pathway may want to learn. */
  tools: readonly string[];
  /** Concrete learning goals for this pathway. */
  learningGoals: readonly string[];
  /** Suggested capstone project for this pathway; sized for ~2 months. */
  capstoneProject: string;
  /** Curated learning recommendations (books, courses, resources) for this pathway. */
  recommendations: readonly string[];
  /** Typical responsibilities of professionals in this pathway. */
  responsibilities: string;
  /** Main technical activities performed in this pathway. */
  technicalActivities: string;
  /** Required foundations for this pathway. */
  foundations: string;
  /** Mathematics / analytical emphasis for this pathway. */
  mathEmphasis: string;
  /** Related pathways for comparison and navigation. */
  relatedPathways: readonly PathwayId[];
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
    tools: [
      "HTML5",
      "CSS3",
      "JavaScript (ES2022)",
      "React",
      "TypeScript",
      "Vite",
      "Vitest / Testing Library",
      "ARIA / accessibility",
    ],
    learningGoals: [
      "Semantic HTML and accessible markup",
      "CSS layout with Flexbox and Grid",
      "Component state, props and hooks",
      "Client-side routing and data fetching",
      "Performance and accessibility best practices",
    ],
    capstoneProject:
      "Within about 2 months, build and deploy a personal analytics dashboard with multiple components, internal state, routing and a small automated test suite.",
    recommendations: [
      "MDN Web Docs",
      "Refactoring UI",
      "You Don't Know JS",
      "Epic React",
      "Frontend Masters — Component Architecture",
    ],
    responsibilities:
      "Own the implementation of user-facing features, including layout, components, client state and accessibility.",
    technicalActivities:
      "Build responsive interfaces, manage component state and integrate backend APIs into the interface.",
    foundations:
      "HTML, CSS, JavaScript and browser APIs, plus a component framework.",
    mathEmphasis: "Low — interaction and visual logic dominate.",
    relatedPathways: ["UX", "MO"],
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
    tools: [
      "Node.js",
      "TypeScript",
      "Express or Fastify",
      "PostgreSQL",
      "Prisma or Drizzle",
      "REST API design",
      "JWT / session auth",
      "Vitest",
    ],
    learningGoals: [
      "REST API design and versioning",
      "Database schema design and migrations",
      "Authentication and authorisation flows",
      "Input validation, error handling and logging",
      "Testing and CI for services",
    ],
    capstoneProject:
      "Within about 2 months, build a task-management API with user accounts, validation, a database and tested endpoints, then deploy it.",
    recommendations: [
      "Designing Data-Intensive Applications",
      "System Design Interview — An Insider's Guide",
      "Pro ASP.NET Core",
      "REST API Design Rulebook",
    ],
    responsibilities:
      "Design and build server-side services, APIs and data layers that applications rely on.",
    technicalActivities:
      "Design and implement APIs, business logic, persistence and authentication flows.",
    foundations:
      "Programming fundamentals, data structures, relational databases and basic networking.",
    mathEmphasis: "Low to moderate — algorithmic problem solving is more common than advanced mathematics.",
    relatedPathways: ["FS", "AI"],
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
    tools: [
      "React",
      "Node.js",
      "TypeScript",
      "PostgreSQL",
      "Prisma or Drizzle",
      "Docker",
      "REST / GraphQL",
    ],
    learningGoals: [
      "Frontend-backend integration",
      "Cross-stack data modelling",
      "Auth across the stack",
      "Containerised deployment",
    ],
    capstoneProject:
      "Within about 2 months, extend the reading-list app with authentication, a real database and deployment, or build a small full-stack feature end to end.",
    recommendations: [
      "Full Stack Deep Learning",
      "The Pragmatic Programmer",
      "Architecture Patterns with Node.js",
    ],
    responsibilities:
      "Own end-to-end features, from interface through API, data and deployment concerns.",
    technicalActivities:
      "Connect frontend interfaces with backend services and databases to deliver complete features.",
    foundations:
      "Frontend, backend and database foundations plus integration patterns.",
    mathEmphasis: "Low to moderate.",
    relatedPathways: ["BE", "FE"],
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
    tools: [
      "Python",
      "OpenAI API or LiteLLM",
      "LangChain or LlamaIndex",
      "pgvector / vector store",
      "Embeddings and retrieval",
      "RAG evaluation",
      "FastAPI",
    ],
    learningGoals: [
      "Prompt design and iteration",
      "Retrieval-augmented generation (RAG)",
      "Embeddings, chunking and retrieval quality",
      "Evaluating answers and tracing failures",
    ],
    capstoneProject:
      "Within about 2 months, build the AI-powered document assistant with retrieval over a small document set and basic evaluation.",
    recommendations: [
      "Building LLM Applications",
      "The RAG Book",
      "Prompt Engineering Guide",
      "LangChain / LlamaIndex documentation",
    ],
    responsibilities:
      "Build applications that integrate, orchestrate and evaluate AI model outputs.",
    technicalActivities:
      "Design prompts, retrieval pipelines, evaluation and product integration.",
    foundations:
      "Python, API usage and basic machine-learning literacy.",
    mathEmphasis: "Low to moderate — statistics and experimentation expected.",
    relatedPathways: ["ML", "DS"],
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
    tools: ["Python", "pandas", "scikit-learn", "PyTorch", "matplotlib", "FastAPI"],
    learningGoals: [
      "Data preparation and cleaning",
      "Model training and evaluation",
      "Experiment tracking and reproducibility",
      "Model serving through an API",
    ],
    capstoneProject:
      "Within about 2 months, train a small classifier on a public dataset, evaluate it on a held-out set and expose it through a simple API.",
    recommendations: [
      "Hands-On Machine Learning with Scikit-Learn, Keras & TensorFlow",
      "Deep Learning (Goodfellow et al.)",
      "Full Stack Deep Learning",
      "MLflow documentation",
    ],
    responsibilities:
      "Train, evaluate, deploy and monitor machine learning models in production.",
    technicalActivities:
      "Prepare data, train models, evaluate, version and serve models through APIs.",
    foundations:
      "Strong statistics and mathematics background with programming skills.",
    mathEmphasis: "High — mathematics and statistics are central.",
    relatedPathways: ["AI", "DS"],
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
    tools: [
      "Python",
      "pandas",
      "SQL",
      "PostgreSQL",
      "Plotly / matplotlib / Tableau",
      "Statistics",
    ],
    learningGoals: [
      "Exploratory data analysis",
      "Data cleaning and transformation",
      "Visualisation and interpretation",
      "Communicating findings",
    ],
    capstoneProject:
      "Within about 2 months, analyse a public CSV dataset, create three charts and write a short report explaining what you found.",
    recommendations: [
      "Storytelling with Data",
      "Practical Statistics for Data Scientists",
      "Data Visualization: A Practical Introduction",
    ],
    responsibilities:
      "Explore data, identify trends and communicate insights through reports and dashboards.",
    technicalActivities:
      "Clean data, analyse trends, build visualisations and reports.",
    foundations:
      "Statistics, SQL and data-visualisation tools.",
    mathEmphasis: "Moderate — statistics central, programming moderate.",
    relatedPathways: ["DS", "DE"],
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
    tools: ["Python", "pandas", "numpy", "scipy", "statsmodels", "visualisation"],
    learningGoals: [
      "Statistical reasoning and hypothesis testing",
      "Predictive modelling basics",
      "Interpreting uncertainty",
      "Limitations and assumptions",
    ],
    capstoneProject:
      "Within about 2 months, analyse a public dataset, test a simple hypothesis with statistical reasoning and present conclusions with limitations.",
    recommendations: [
      "Think Stats",
      "An Introduction to Statistical Learning",
      "Practical Statistics for Data Scientists",
    ],
    responsibilities:
      "Use statistical reasoning and experimentation to answer domain questions with data and models.",
    technicalActivities:
      "Analyse data, test hypotheses, build predictive models and interpret uncertainty.",
    foundations:
      "Statistics, mathematics and programming.",
    mathEmphasis: "High — statistics and mathematics central.",
    relatedPathways: ["DA", "ML", "DE"],
    sortOrder: 7,
  },
  {
    id: "DE",
    name: "Data Engineering",
    shortDescription: "Build reliable pipelines and data infrastructure.",
    focus:
      "Data engineering focuses on building reliable data pipelines and infrastructure that move, transform and store data so it can be used dependably.",
    beginnerProject:
      "Create a small pipeline that loads a public CSV, cleans it, stores it in a database and refreshes on a schedule.",
    tools: [
      "Python",
      "SQL",
      "Apache Airflow / Prefect / cron",
      "Docker",
      "dbt or simple transforms",
    ],
    learningGoals: [
      "ETL and pipeline design",
      "Data modelling",
      "Orchestration and scheduling",
      "Storage and reliability",
    ],
    capstoneProject:
      "Within about 2 months, create a small pipeline that loads a public CSV, cleans it, stores it in a database and refreshes on a schedule.",
    recommendations: [
      "Designing Data-Intensive Applications",
      "The Data Engineering Cookbook",
      "Apache Airflow documentation",
    ],
    responsibilities:
      "Build reliable data pipelines and data infrastructure.",
    technicalActivities:
      "Design ETL/ELT pipelines, data modelling, orchestration and storage.",
    foundations:
      "Programming, SQL and data-modelling foundations.",
    mathEmphasis: "Low to moderate.",
    relatedPathways: ["DA", "ML", "CP"],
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
    tools: [
      "AWS / GCP / Azure",
      "Terraform",
      "Docker",
      "GitHub Actions CI/CD",
      "Kubernetes basics",
      "Prometheus / Grafana",
    ],
    learningGoals: [
      "Infrastructure as code",
      "Containerisation and deployment pipelines",
      "Monitoring and health checks",
      "Repeatable environments",
    ],
    capstoneProject:
      "Within about 2 months, containerise a small app, write an automated deployment pipeline and add basic health checks and monitoring.",
    recommendations: [
      "The DevOps Handbook",
      "Kubernetes Patterns",
      "Terraform Up and Running",
      "The Phoenix Project",
    ],
    responsibilities:
      "Build and operate infrastructure, deployment pipelines and reliability practices.",
    technicalActivities:
      "Containerise applications, automate deployments, add monitoring and health checks.",
    foundations:
      "Cloud concepts, containers, CI/CD and basic networking.",
    mathEmphasis: "Low.",
    relatedPathways: ["BE", "CY"],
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
    tools: [
      "Linux",
      "Networking",
      "OWASP Top 10",
      "Python or Go",
      "Burp / ZAP basics",
      "Threat modelling",
    ],
    learningGoals: [
      "Threat modelling",
      "Secure development practices",
      "Authentication and transport security",
      "Hardening and vulnerability review",
    ],
    capstoneProject:
      "Within about 2 months, set up a small lab environment, practise basic hardening checks and document how to secure a simple web application.",
    recommendations: [
      "The Web Application Hacker's Handbook",
      "OWASP Testing Guide",
      "Threat Modeling: Designing for Security",
    ],
    responsibilities:
      "Protect systems, identify risks and respond to security concerns.",
    technicalActivities:
      "Threat modelling, hardening, vulnerability analysis and secure design.",
    foundations: "Networking, Linux and security fundamentals.",
    mathEmphasis: "Low to moderate — risk assessment uses quantitative basics.",
    relatedPathways: ["CP", "BE"],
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
    tools: [
      "Vitest / Jest",
      "Playwright / Cypress",
      "GitHub Actions CI",
      "Coverage tools",
    ],
    learningGoals: [
      "Test design and risk-based coverage",
      "TDD and automated testing",
      "CI integration",
      "Reporting and regression suites",
    ],
    capstoneProject:
      "Within about 2 months, write a test plan and a small automated test suite for a simple application, covering common and edge-case user flows.",
    recommendations: [
      "Agile Software Testing",
      "Test-Driven Development: By Example",
      "The Lean Startup",
    ],
    responsibilities:
      "Design tests, automate checks and improve confidence in software quality.",
    technicalActivities:
      "Write test plans, test cases and automated suites, integrate CI.",
    foundations: "Programming fundamentals and testing frameworks.",
    mathEmphasis: "Low.",
    relatedPathways: ["FE", "BE"],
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
    tools: [
      "React Native",
      "Swift",
      "Kotlin",
      "Xcode / Android Studio",
      "Local storage (AsyncStorage / SQLite)",
      "XCTest / Detox",
    ],
    learningGoals: [
      "Mobile UI conventions and navigation",
      "Local state and storage",
      "Platform-specific behaviour",
      "Cross-platform testing",
    ],
    capstoneProject:
      "Within about 2 months, build a simple mobile app with two screens, local storage and a form that validates input before saving.",
    recommendations: [
      "React Native official documentation",
      "Swift.org / Android Developers documentation",
      "Local-first mobile patterns",
    ],
    responsibilities:
      "Build mobile applications for phones and tablets with attention to platform conventions.",
    technicalActivities:
      "Implement UI, local state and storage, navigation and platform APIs.",
    foundations: "Mobile UI, programming and platform SDKs.",
    mathEmphasis: "Low.",
    relatedPathways: ["FE", "UX"],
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
    tools: [
      "Figma",
      "User research",
      "Prototyping",
      "Usability testing",
      "Design systems",
    ],
    learningGoals: [
      "User research and problem framing",
      "Wireframes and prototypes",
      "Usability testing",
      "Design systems and handoff",
    ],
    capstoneProject:
      "Within about 2 months, redesign one screen of an app you use often: sketch the current flow, identify problems and create a clearer prototype.",
    recommendations: [
      "Don't Make Me Think",
      "The Design of Everyday Things",
      "Sprint",
      "Laws of UX",
    ],
    responsibilities:
      "Shape product experiences through research, design and testing.",
    technicalActivities:
      "User research, wireframes, prototypes, usability testing and design systems.",
    foundations: "Design fundamentals, research methods and prototyping tools.",
    mathEmphasis: "Low.",
    relatedPathways: ["FE", "MO"],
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
