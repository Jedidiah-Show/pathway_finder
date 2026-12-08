import { PATHWAY_BY_ID, type PathwayId } from "../assessment/pathways";

type ActivityType = "learn" | "practise" | "build" | "demonstrate" | "review";

export interface GeneratedTemplateHierarchy {
  competencies: Array<{ name: string; description?: string }>;
  monthlyOutcomes: Array<{ monthNumber: number; title: string; description?: string; acceptanceCriteria: string[] }>;
  monthlyProjects: Array<{ monthNumber: number; title: string; description?: string; deliverables: string[]; acceptanceCriteria: string[]; estimatedHours?: number }>;
  weeklyObjectives: Array<{ weekNumber: number; title: string; description?: string }>;
  weeklyProjects: Array<{ weekNumber: number; title: string; description?: string; deliverables: string[]; acceptanceCriteria: string[] }>;
  dailyActivities: Array<{ dayNumber: number; title: string; description?: string; activityType: ActivityType; estimatedMinutes: number }>;
  capstone: { title: string; problemStatement: string; deliverables: string[]; acceptanceCriteria: string[]; evidenceRequirements: string[] };
  capstoneMilestones: Array<{ milestoneNumber: number; title: string; description?: string; dueWeek: number; deliverables: string[]; acceptanceCriteria: string[] }>;
}

const WEEKDAY_PATTERN: ActivityType[] = ["learn", "practise", "build", "review", "learn", "practise", "demonstrate"];

/**
 * Build a COMPLETE, duration-spanning daily roadmap for a pathway when no
 * published template exists. Deterministic; every claim is grounded in pathway
 * definitions; no external resources are invented. Fallback only.
 */
export function buildCompleteRoadmapHierarchy(input: {
  pathwayId: PathwayId;
  durationWeeks: number;
  careerObjective?: string;
}): GeneratedTemplateHierarchy {
  const pathway = PATHWAY_BY_ID[input.pathwayId];
  if (!pathway) throw new Error(`Unknown pathway: ${input.pathwayId}`);
  const durationWeeks = Math.max(1, Math.min(52, Math.floor(input.durationWeeks)));
  const totalDays = durationWeeks * 7;
  const totalMonths = Math.max(1, Math.ceil(durationWeeks / 4));
  const goals = pathway.learningGoals.length > 0 ? [...pathway.learningGoals] : [`Core ${pathway.name} foundations`];
  const tools = pathway.tools.length > 0 ? [...pathway.tools] : [];

  const weeklyObjectives = Array.from({ length: durationWeeks }, (_, i) => {
    const week = i + 1;
    const goal = goals[(week - 1) % goals.length];
    return {
      weekNumber: week,
      title: `Week ${week}: ${goal}`.slice(0, 150),
      description: `Develop "${goal}" with guided practice and a weekly deliverable contributing to the capstone.`,
    };
  });

  const weeklyProjects = Array.from({ length: durationWeeks }, (_, i) => {
    const week = i + 1;
    const objective = weeklyObjectives[i].title.replace(/^Week \d+: /, "");
    return {
      weekNumber: week,
      title: `Weekly project ${week}: apply ${objective}`.slice(0, 150),
      deliverables: [`A working artifact demonstrating ${objective}.`, "A short evidence note or recorded demo."],
      acceptanceCriteria: [`Artifact addresses "${objective}".`, "Evidence submitted."],
    };
  });

  const monthlyOutcomes = Array.from({ length: totalMonths }, (_, i) => {
    const month = i + 1;
    const startWeek = (month - 1) * 4 + 1;
    return {
      monthNumber: month,
      title: `Month ${month}: integrated ${pathway.name} progress`.slice(0, 150),
      description: `Integrate weeks ${startWeek}–${Math.min(startWeek + 3, durationWeeks)} into a reviewed project contributing to the capstone.`,
      acceptanceCriteria: ["Monthly deliverable completed.", "Project review conducted.", "Competency progression recorded."],
    };
  });

  const monthlyProjects = Array.from({ length: totalMonths }, (_, i) => ({
    monthNumber: i + 1,
    title: `Monthly integrated project ${i + 1}`.slice(0, 150),
    description: `Combine monthly competencies into a reviewed deliverable.`,
    deliverables: [`Integrated project deliverable for month ${i + 1}.`, "Project review notes."],
    acceptanceCriteria: ["Meets acceptance criteria.", "Evidence submitted."],
    estimatedHours: 20,
  }));

  const dailyActivities = Array.from({ length: totalDays }, (_, i) => {
    const day = i + 1;
    const week = Math.ceil(day / 7);
    const weekday = (day - 1) % 7;
    const activityType = WEEKDAY_PATTERN[weekday];
    const objective = weeklyObjectives[week - 1].title.replace(/^Week \d+: /, "");
    const tool = tools.length ? ` (tools may include ${tools.slice(0, 3).join(", ")})` : "";
    let title: string;
    switch (activityType) {
      case "learn":
        title = `Learn: ${objective}`; break;
      case "practise":
        title = `Practise: ${objective}`; break;
      case "build":
        title = `Build: apply ${objective}`; break;
      case "review":
        title = `Review + reflect: ${objective}`; break;
      case "demonstrate":
        title = `Demonstrate + evidence: ${objective}`; break;
    }
    return {
      dayNumber: day,
      title: title.slice(0, 150),
      description: `Day ${day} of week ${week}. ${objective}. Record journal + evidence; contributes to weekly + monthly project.${tool}`.slice(0, 1000),
      activityType,
      estimatedMinutes: activityType === "build" || activityType === "demonstrate" ? 90 : 60,
    };
  });

  const capstoneMilestones = Array.from({ length: Math.max(1, Math.floor(durationWeeks / 4)) }, (_, i) => ({
    milestoneNumber: i + 1,
    title: `Capstone milestone ${i + 1}`,
    dueWeek: Math.min(durationWeeks, (i + 1) * 4),
    deliverables: [`Capstone checkpoint ${i + 1}.`],
    acceptanceCriteria: ["Checkpoint reviewed."],
  }));

  return {
    competencies: goals.map((goal) => ({ name: goal.slice(0, 150), description: `${pathway.name} competency: ${goal}` })),
    monthlyOutcomes,
    monthlyProjects,
    weeklyObjectives,
    weeklyProjects,
    dailyActivities,
    capstone: {
      title: `${pathway.name} capstone`.slice(0, 150),
      problemStatement: input.careerObjective?.trim() || pathway.capstoneProject || `Build a capstone demonstrating ${pathway.name} competence.`,
      deliverables: ["Complete capstone project.", "Final demonstration.", "Portfolio evidence."],
      acceptanceCriteria: ["All required competencies demonstrated.", "Evidence submitted.", "Structured review received."],
      evidenceRequirements: ["Repository or artifact links.", "Demonstration recording or screenshots.", "Written reflection."],
    },
    capstoneMilestones,
  };
}
