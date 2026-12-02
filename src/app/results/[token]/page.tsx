import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  LockKeyhole,
  Sparkles,
  Trophy,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { CopyLinkButton } from "@/components/results/copy-link-button";
import { ClaimResultButton } from "@/components/results/claim-result-button";
import {
  PATHWAY_BY_ID,
  PATHWAYS_REQUIRING_INTERPRETATION,
  type PathwayId,
} from "@/lib/assessment/pathways";
import { rankPathways } from "@/lib/assessment/scoring";
import { getSubmissionByToken } from "@/lib/supabase/admin";
import { availabilityLabel, experienceLabel, type ExperienceLevel } from "@/lib/validation";
import { generateRoadmapFromAssessment } from "@/lib/roadmaps/generate";

const COMPARISON_CRITERIA: { label: string; render: (id: PathwayId) => string }[] = [
  {
    label: "Typical responsibilities",
    render: (id) => PATHWAY_BY_ID[id].responsibilities,
  },
  {
    label: "Main technical activities",
    render: (id) => PATHWAY_BY_ID[id].technicalActivities,
  },
  {
    label: "Required foundations",
    render: (id) => PATHWAY_BY_ID[id].foundations,
  },
  {
    label: "Common tools",
    render: (id) => PATHWAY_BY_ID[id].tools.join(", "),
  },
  {
    label: "Mathematics / analytical emphasis",
    render: (id) => PATHWAY_BY_ID[id].mathEmphasis,
  },
  {
    label: "Example beginner project",
    render: (id) => PATHWAY_BY_ID[id].beginnerProject,
  },
  {
    label: "Related pathways",
    render: (id) =>
      PATHWAY_BY_ID[id].relatedPathways.length > 0
        ? PATHWAY_BY_ID[id].relatedPathways.map((related) => PATHWAY_BY_ID[related].name).join(", ")
        : "—",
  },
];

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your results",
  robots: { index: false, follow: false },
};

export default async function ResultsPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  if (!token || token.length > 128) notFound();

  let submission;
  try {
    submission = await getSubmissionByToken(token);
  } catch (error) {
    console.error("Could not load result", error);
    throw new Error("Results are temporarily unavailable. Please try again later.");
  }

  if (!submission) notFound();

  const result = rankPathways(submission.answers);
  // If more than three pathways share first place, show the full tied group
  // rather than hiding tied pathways behind an arbitrary cut-off.
  const topThree = result.leaders.length > 3 ? result.leaders : result.ranking.slice(0, 3);
  const leader = result.ranking[0];
  const participant = submission.participants;
  const roadmap = generateRoadmapFromAssessment({
    answers: submission.answers,
    experienceLevel: (participant?.experience_level ?? "complete-beginner") as ExperienceLevel,
  });

  return (
    <div className="container max-w-5xl py-10 sm:py-16">
      <div className="animate-fade-in">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-full border border-primary/30 bg-primary/10 text-primary">
              <CheckCircle2 className="h-6 w-6" />
            </span>
            <div>
              <p className="text-xs font-medium uppercase tracking-widest text-primary">
                Assessment complete
              </p>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Well done, {participant?.full_name ?? "participant"}!
              </h1>
            </div>
          </div>
          <Badge variant="secondary" className="w-fit px-3 py-1">
            <LockKeyhole className="mr-1.5 h-3.5 w-3.5" /> Private result
          </Badge>
        </div>

        {participant ? (
          <div className="mt-5 flex flex-wrap gap-2 text-sm text-muted-foreground">
            <Badge variant="outline">{experienceLabel(participant.experience_level)}</Badge>
            <Badge variant="outline">{availabilityLabel(participant.availability)}</Badge>
          </div>
        ) : null}
      </div>

      <Card className="card-surface mt-8 animate-fade-up">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-medium">Your private results link</p>
            <p className="mt-1 break-all text-xs text-muted-foreground">
              Save this link to return to your results. Only someone with this link can open
              this page.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CopyLinkButton />
            <ClaimResultButton token={token} />
          </div>
        </CardContent>
      </Card>

      <Alert className="mt-6 border-amber-400/25 bg-amber-400/5 text-amber-100/90">
        <AlertCircle className="text-amber-300" />
        <AlertTitle>How to read these results</AlertTitle>
        <AlertDescription>
          These results show <strong>interest alignment</strong> based on the answers you gave.
          They are not a measure of aptitude, technical competence or qualification, and they
          do not guarantee career success. Use them to decide what to explore next.
        </AlertDescription>
      </Alert>

      <section className="mt-12" aria-labelledby="top-pathways-heading">
        <div className="mb-5 flex items-center gap-2">
          <Trophy className="h-5 w-5 text-primary" />
          <h2 id="top-pathways-heading" className="text-xl font-semibold tracking-tight sm:text-2xl">
            Your top three pathways
          </h2>
        </div>

        {result.hasTopTie ? (
          <p className="mb-4 text-sm text-muted-foreground">
            Two or more pathways are tied for first place. They share the same score and rank,
            and no preference has been invented between them.
          </p>
        ) : null}

        <div className="grid gap-4 md:grid-cols-3">
          {topThree.map((pathway, index) => (
            <Card
              key={pathway.id}
              className={cnTopCard(index)}
            >
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-xs font-medium uppercase tracking-widest text-primary">
                      #{pathway.rank} {pathway.isTied ? "· Tied" : "· Match"}
                    </span>
                    <CardTitle className="mt-2 text-lg leading-snug">{pathway.name}</CardTitle>
                  </div>
                  <span className="rounded-lg border border-primary/30 bg-background/40 px-2.5 py-1 text-sm font-semibold text-primary">
                    {pathway.score} pts
                  </span>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {PATHWAY_BY_ID[pathway.id].focus}
                </p>
                {pathway.isTied ? (
                  <Badge variant="outline" className="border-amber-300/40 text-amber-200">
                    Tied with {pathway.tieGroupSize - 1} other pathway
                    {pathway.tieGroupSize > 2 ? "s" : ""}
                  </Badge>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="mt-12" aria-labelledby="pathway-roadmap-heading">
        <div className="mb-5 flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-primary" />
          <h2 id="pathway-roadmap-heading" className="text-xl font-semibold tracking-tight sm:text-2xl">
            Your pathway roadmap
          </h2>
        </div>
        <Card className="card-surface">
          <CardHeader>
            <CardTitle className="text-lg">{PATHWAY_BY_ID[leader.id].name}</CardTitle>
            <CardDescription>{PATHWAY_BY_ID[leader.id].focus}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div>
              <p className="text-sm font-medium">Tools to learn</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {PATHWAY_BY_ID[leader.id].tools.map((tool) => (
                  <Badge key={tool} variant="outline" className="font-normal">
                    {tool}
                  </Badge>
                ))}
              </div>
            </div>
            <div>
              <p className="text-sm font-medium">What to learn</p>
              <ul className="mt-2 list-inside list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {PATHWAY_BY_ID[leader.id].learningGoals.map((goal) => (
                  <li key={goal}>{goal}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-sm font-medium">Capstone project</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {PATHWAY_BY_ID[leader.id].capstoneProject}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                Aim for completion within about 2 months.
              </p>
            </div>
            <div>
              <p className="text-sm font-medium">Recommended resources</p>
              <ul className="mt-2 list-inside list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {PATHWAY_BY_ID[leader.id].recommendations.map((recommendation) => (
                  <li key={recommendation}>{recommendation}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-sm font-medium">Suggested roadmap milestones</p>
              <div className="mt-3 space-y-3">
                {roadmap.milestones.map((milestone) => (
                  <div
                    key={milestone.id}
                    className="rounded-lg border border-white/10 bg-white/[0.02] p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium">{milestone.title}</p>
                      <Badge variant="outline" className="font-normal">
                        {milestone.estimatedHours}h estimated
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{milestone.description}</p>
                    <ul className="mt-2 space-y-1">
                      {milestone.activities.map((activity) => (
                        <li key={activity.id} className="text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">{activity.title}</span>
                          {" · "}
                          {activity.activityType} · ~{Math.round(activity.estimatedMinutes / 60)}h
                          {activity.required ? "" : " · optional"}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      <section className="mt-12" aria-labelledby="pathway-comparison-heading">
        <div className="mb-5 flex items-center gap-2">
          <ArrowLeftRight className="h-5 w-5 text-primary" />
          <h2 id="pathway-comparison-heading" className="text-xl font-semibold tracking-tight sm:text-2xl">
            Compare pathways
          </h2>
        </div>
        <Card className="card-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-white/10 bg-white/[0.03] text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">Criteria</th>
                  {topThree.map((pathway) => (
                    <th key={pathway.id} scope="col" className="px-5 py-3 font-medium">
                      {pathway.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COMPARISON_CRITERIA.map(({ label, render }) => (
                  <tr
                    key={label}
                    className="border-b border-white/5 last:border-0 even:bg-white/[0.01]"
                  >
                    <td className="px-5 py-3 text-muted-foreground">{label}</td>
                    {topThree.map((pathway) => (
                      <td key={pathway.id} className="px-5 py-3">
                        {render(pathway.id)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </section>

      <section className="mt-10" aria-labelledby="first-project-heading">
        <Card className="card-surface border-primary/25">
          <CardHeader>
            <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-primary">
              <Sparkles className="h-4 w-4" /> Suggested beginner project
            </div>
            <CardTitle id="first-project-heading" className="text-xl">
              {PATHWAY_BY_ID[leader.id].name}
            </CardTitle>
            <CardDescription>
              A small, practical project you can start with — no prior expertise required.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="leading-relaxed text-foreground/90">
              {PATHWAY_BY_ID[leader.id].beginnerProject}
            </p>
            <div className="mt-5 rounded-lg border border-primary/20 bg-primary/5 p-4">
              <p className="text-sm font-medium text-primary">Recommended next step</p>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                Practical pathway exploration: spend a short, focused block of time building
                this project, note which parts you enjoyed, then compare the experience with
                the other pathways in your ranking before choosing what to study next.
              </p>
            </div>
            <Button asChild variant="outline" className="mt-5">
              <Link href="/">
                Explore Pathfinder again <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </section>

      <section className="mt-12" aria-labelledby="full-ranking-heading">
        <div className="mb-5 flex items-center gap-2">
          <Compass className="h-5 w-5 text-primary" />
          <h2 id="full-ranking-heading" className="text-xl font-semibold tracking-tight sm:text-2xl">
            Full pathway ranking
          </h2>
        </div>
        <p className="mb-4 text-sm text-muted-foreground">
          All 13 pathways, highest interest-alignment score first. Equal scores share a rank.
          Display order within a tie is fixed and carries no meaning.
        </p>

        <Card className="card-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="border-b border-white/10 bg-white/[0.03] text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">Rank</th>
                  <th scope="col" className="px-5 py-3 font-medium">Pathway</th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">Score</th>
                </tr>
              </thead>
              <tbody>
                {result.ranking.map((pathway) => (
                  <tr
                    key={pathway.id}
                    className="border-b border-white/5 last:border-0 even:bg-white/[0.01]"
                  >
                    <td className="px-5 py-3 text-muted-foreground">
                      #{pathway.rank}
                      {pathway.isTied ? (
                        <span className="ml-1 text-amber-300" aria-label="tied score">=</span>
                      ) : null}
                    </td>
                    <td className="px-5 py-3">
                      <span className="font-medium">{pathway.name}</span>
                      {pathway.isTied ? (
                        <span className="ml-2 text-xs text-amber-300">tied</span>
                      ) : null}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums">{pathway.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </section>

      <section className="mt-12" aria-labelledby="interpretation-heading">
        <h2 id="interpretation-heading" className="text-xl font-semibold tracking-tight sm:text-2xl">
          How similar pathways differ
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          These pathways often overlap. The distinctions below can help you decide what to
          explore first.
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {PATHWAYS_REQUIRING_INTERPRETATION.map((id) => (
            <Card key={id} className="card-surface">
              <CardContent className="p-4">
                <p className="text-sm font-semibold">{PATHWAY_BY_ID[id].name}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {PATHWAY_BY_ID[id].focus}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}

function cnTopCard(index: number): string {
  return index === 0
    ? "card-surface border-primary/40 bg-gradient-to-b from-primary/[0.08] to-card/80"
    : "card-surface";
}
