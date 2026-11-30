/**
 * The official Pathfinder assessment. Questions and option wording are copied
 * verbatim from the product brief and must not be changed without an explicit
 * assessment version bump.
 */
export interface QuestionOption {
  key: AnswerKey;
  text: string;
}

export interface Question {
  id: QuestionId;
  number: number;
  prompt: string;
  options: readonly QuestionOption[];
}

export const ANSWER_KEYS = ["A", "B", "C", "D"] as const;
export type AnswerKey = (typeof ANSWER_KEYS)[number];

export const QUESTION_IDS = [
  "q1",
  "q2",
  "q3",
  "q4",
  "q5",
  "q6",
  "q7",
  "q8",
  "q9",
  "q10",
] as const;
export type QuestionId = (typeof QUESTION_IDS)[number];

export const PARTICIPANT_INSTRUCTIONS =
  "Choose the option that best describes your interests and preferred way of working. There are no right or wrong answers. Answer honestly rather than choosing what sounds most prestigious or financially rewarding.";

export const QUESTIONS: readonly Question[] = [
  {
    id: "q1",
    number: 1,
    prompt: "What excites you most about working in technology?",
    options: [
      {
        key: "A",
        text: "Designing attractive websites, applications, and interfaces that people enjoy using.",
      },
      {
        key: "B",
        text: "Building the underlying logic, systems, APIs, and databases that make applications work.",
      },
      {
        key: "C",
        text: "Creating intelligent applications, working with data, and developing systems that can learn or reason.",
      },
      {
        key: "D",
        text: "Setting up infrastructure, automating processes, securing systems, and ensuring technology runs reliably.",
      },
    ],
  },
  {
    id: "q2",
    number: 2,
    prompt: "When faced with a problem, which approach interests you most?",
    options: [
      {
        key: "A",
        text: "Improving how people interact with a product and making the experience easier.",
      },
      {
        key: "B",
        text: "Understanding the underlying system and writing code to solve the problem.",
      },
      {
        key: "C",
        text: "Investigating information, identifying patterns, and using data to find solutions.",
      },
      {
        key: "D",
        text: "Troubleshooting technical failures, investigating security issues, and improving reliability.",
      },
    ],
  },
  {
    id: "q3",
    number: 3,
    prompt: "Which set of tools would you most enjoy working with?",
    options: [
      {
        key: "A",
        text: "HTML, CSS, JavaScript, Figma, and frontend frameworks.",
      },
      {
        key: "B",
        text: "Python, Go, APIs, databases, and backend frameworks.",
      },
      {
        key: "C",
        text: "Python, Jupyter Notebook, datasets, statistical tools, and machine learning libraries.",
      },
      {
        key: "D",
        text: "Linux, cloud platforms, networking tools, Docker, automation, and security tools.",
      },
    ],
  },
  {
    id: "q4",
    number: 4,
    prompt: "Which statement best describes you?",
    options: [
      {
        key: "A",
        text: "I enjoy creativity, visual design, and seeing the immediate results of my work.",
      },
      {
        key: "B",
        text: "I enjoy logical thinking, solving programming problems, and understanding how systems work.",
      },
      {
        key: "C",
        text: "I enjoy analysis, discovering patterns, experimenting, and drawing conclusions from information.",
      },
      {
        key: "D",
        text: "I enjoy troubleshooting, understanding complex environments, and making systems dependable.",
      },
    ],
  },
  {
    id: "q5",
    number: 5,
    prompt: "Which project would you be most excited to build?",
    options: [
      {
        key: "A",
        text: "A beautiful and interactive website or mobile application.",
      },
      {
        key: "B",
        text: "A reliable application with user accounts, APIs, databases, and business logic.",
      },
      {
        key: "C",
        text: "An AI assistant or predictive system that can analyze information and produce intelligent results.",
      },
      {
        key: "D",
        text: "A secure, automated, cloud-hosted platform that can handle failures and scale reliably.",
      },
    ],
  },
  {
    id: "q6",
    number: 6,
    prompt: "Which activity would you most enjoy doing regularly?",
    options: [
      {
        key: "A",
        text: "Designing interfaces, implementing user experiences, and improving product usability.",
      },
      {
        key: "B",
        text: "Writing application code, developing services, and integrating databases and APIs.",
      },
      {
        key: "C",
        text: "Preparing data, experimenting with models, evaluating results, and developing intelligent features.",
      },
      {
        key: "D",
        text: "Automating infrastructure, monitoring systems, managing deployments, and improving security.",
      },
    ],
  },
  {
    id: "q7",
    number: 7,
    prompt: "How do you feel about mathematics and statistics?",
    options: [
      {
        key: "A",
        text: "I enjoy mathematical and statistical concepts and would like to use them regularly.",
      },
      {
        key: "B",
        text: "I am comfortable with basic mathematics but prefer programming and building applications.",
      },
      {
        key: "C",
        text: "I enjoy interpreting data, identifying trends, and using statistical reasoning.",
      },
      {
        key: "D",
        text: "I prefer practical technical problem-solving, infrastructure, networking, and troubleshooting.",
      },
    ],
  },
  {
    id: "q8",
    number: 8,
    prompt: "Which beginner project would you choose first?",
    options: [
      {
        key: "A",
        text: "A personal portfolio, interactive dashboard, or mobile application.",
      },
      {
        key: "B",
        text: "A school management API, task management system, or business application.",
      },
      {
        key: "C",
        text: "An AI-powered document assistant, predictive model, or data analysis application.",
      },
      {
        key: "D",
        text: "A cloud deployment pipeline, automated server environment, or security monitoring system.",
      },
    ],
  },
  {
    id: "q9",
    number: 9,
    prompt: "An application is not working as expected. Which part would you investigate first?",
    options: [
      {
        key: "A",
        text: "The user interface, accessibility, and overall user experience.",
      },
      {
        key: "B",
        text: "The application code, API responses, database queries, and business logic.",
      },
      {
        key: "C",
        text: "The data, assumptions, model predictions, and analytical results.",
      },
      {
        key: "D",
        text: "System logs, network connectivity, infrastructure configuration, and security settings.",
      },
    ],
  },
  {
    id: "q10",
    number: 10,
    prompt:
      "By the end of your learning journey, what would you most like people to recognize you for?",
    options: [
      {
        key: "A",
        text: "Creating excellent digital products and outstanding user experiences.",
      },
      {
        key: "B",
        text: "Building reliable software applications and solving complex programming problems.",
      },
      {
        key: "C",
        text: "Developing intelligent systems and extracting useful insights from data.",
      },
      {
        key: "D",
        text: "Designing secure, scalable, automated, and reliable technology infrastructure.",
      },
    ],
  },
];

export const QUESTION_BY_ID: Record<QuestionId, Question> = Object.fromEntries(
  QUESTIONS.map((question) => [question.id, question]),
) as Record<QuestionId, Question>;
