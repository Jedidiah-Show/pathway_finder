import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertCircle,
  Download,
  Inbox,
  TrendingUp,
  Users,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SubmissionsTable, type SubmissionRow } from "@/components/admin/submissions-table";
import { PATHWAY_BY_ID, type PathwayId } from "@/lib/assessment/pathways";
import {
  getAdminSnapshot,
  getCohortPerformanceSummaries,
  getCohorts,
  type CohortPerformanceSummary,
  type CohortRecord,
} from "@/lib/supabase/admin";
import {
  AVAILABILITY_LEVELS,
  EXPERIENCE_LEVELS,
  availabilityLabel,
  experienceLabel,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Administrator dashboard",
  robots: { index: false, follow: false },
};

export default async function AdminDashboardPage() {
  let snapshot;
  let cohorts: CohortRecord[] = [];
  let cohortSummaries: CohortPerformanceSummary[] = [];
  try {
    [snapshot, cohorts, cohortSummaries] = await Promise.all([
      getAdminSnapshot(),
      getCohorts(),
      getCohortPerformanceSummaries(),
    ]);
  } catch (error) {
    console.error("Admin dashboard failed", error);
    return (
      <div className="container py-12">
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>Could not load submissions</AlertTitle>
          <AlertDescription>
            The database could not be reached. Check your Supabase configuration and try again.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const rows: SubmissionRow[] = snapshot.submissions.map((submission) => {
    const participant = submission.participants;
    const firstId = submission.top_pathway_ids?.[0] as PathwayId | undefined;
    return {
      id: submission.id,
      fullName: participant?.full_name ?? "Unknown participant",
      submittedAt: submission.created_at,
      experience: experienceLabel(participant?.experience_level ?? ""),
      availability: availabilityLabel(participant?.availability ?? ""),
      topPathway: firstId ? PATHWAY_BY_ID[firstId]?.name ?? firstId : "Unknown",
      topScore: firstId ? Number(submission.scores?.[firstId] ?? 0) : 0,
      learnerName: submission.learner?.display_name ?? null,
    };
  });

  return (
    <div className="container py-10 sm:py-14">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">
            Admin
          </Badge>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight">Overview</h1>
          <p className="mt-2 text-muted-foreground">
            Assessment submissions for Engineering Workation 2026/2027.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/api/admin/export">
            <Download className="h-4 w-4" /> Export CSV
          </Link>
        </Button>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={<Users className="h-5 w-5" />}
          label="Total submissions"
          value={snapshot.total}
        />
        <Card className="card-surface">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Experience levels
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Breakdown
              items={EXPERIENCE_LEVELS.map((level) => ({
                label: level.label,
                value: snapshot.byExperience[level.value] ?? 0,
              }))}
              total={snapshot.total}
            />
          </CardContent>
        </Card>
        <Card className="card-surface">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Daily availability
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Breakdown
              items={AVAILABILITY_LEVELS.map((level) => ({
                label: level.label,
                value: snapshot.byAvailability[level.value] ?? 0,
              }))}
              total={snapshot.total}
            />
          </CardContent>
        </Card>
        <StatCard
          icon={<TrendingUp className="h-5 w-5" />}
          label="Distinct first-choice pathways"
          value={Object.keys(snapshot.byFirstChoice).length}
        />
      </div>

      {cohorts.length > 0 ? (
        <Card className="card-surface mt-4">
          <CardHeader>
            <CardTitle>Cohort performance</CardTitle>
            <CardDescription>Persisted membership, roadmap and intervention totals.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {cohorts.map((cohort) => {
              const summary = cohortSummaries.find((item) => item.cohortId === cohort.id);
              return (
                <div key={cohort.id} className="rounded-lg border border-white/10 p-3 text-sm">
                  <p className="font-medium">{cohort.name}</p>
                  <div className="mt-2 flex justify-between text-xs text-muted-foreground">
                    <span>{summary?.learnerCount ?? 0} learners</span>
                    <span>{summary?.roadmapCount ?? 0} roadmaps</span>
                  </div>
                  <p className="mt-2 text-xs text-amber-300">
                    {summary?.interventionCount ?? 0} requiring intervention
                  </p>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      <Card className="card-surface mt-4">
        <CardHeader>
          <CardTitle>First-choice pathway distribution</CardTitle>
          <CardDescription>
            Based on the highest-scoring pathway for each submission. Ties are counted by the
            first pathway shown in the ranking.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {snapshot.total === 0 ? (
            <EmptyState message="No pathway distribution yet. Submissions will appear here." />
          ) : (
            <Breakdown
              items={Object.entries(snapshot.byFirstChoice)
                .map(([id, value]) => ({
                  label: PATHWAY_BY_ID[id as PathwayId]?.name ?? id,
                  value,
                }))
                .sort((a, b) => b.value - a.value)}
              total={snapshot.total}
            />
          )}
        </CardContent>
      </Card>

      <Card className="card-surface mt-4">
        <CardHeader>
          <CardTitle>Assessment version distribution</CardTitle>
          <CardDescription>
            Submissions grouped by the assessment version used at submission time.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {Object.keys(snapshot.byAssessmentVersion).length === 0 ? (
            <EmptyState message="No assessment version data yet. Submissions will appear here." />
          ) : (
            <Breakdown
              items={Object.entries(snapshot.byAssessmentVersion).map(([version, value]) => ({
                label: version,
                value,
              }))}
              total={snapshot.total}
            />
          )}
        </CardContent>
      </Card>

      <section className="mt-10" aria-labelledby="participants-heading">
        <div className="mb-5">
          <h2 id="participants-heading" className="text-xl font-semibold tracking-tight">
            Participants
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Search, filter and open an individual submission to see answers and pathway scores.
          </p>
        </div>

        {rows.length === 0 ? (
          <Card className="card-surface">
            <CardContent className="py-14">
              <EmptyState message="No submissions yet. Complete the public assessment to see data here." />
            </CardContent>
          </Card>
        ) : (
          <SubmissionsTable rows={rows} />
        )}
      </section>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
}) {
  return (
    <Card className="card-surface">
      <CardContent className="flex h-full flex-col justify-between gap-4 p-5">
        <div className="flex items-center justify-between text-muted-foreground">
          <span className="text-sm">{label}</span>
          <span className="text-primary">{icon}</span>
        </div>
        <p className="text-3xl font-semibold tabular-nums">{value}</p>
      </CardContent>
    </Card>
  );
}

function Breakdown({
  items,
  total,
}: {
  items: { label: string; value: number }[];
  total: number;
}) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <div className="space-y-3">
      {items.map((item) => (
        <div key={item.label}>
          <div className="mb-1 flex items-center justify-between gap-3 text-xs">
            <span className="truncate text-muted-foreground">{item.label}</span>
            <span className="shrink-0 tabular-nums">
              {item.value}
              {total > 0 ? (
                <span className="ml-1 text-muted-foreground">
                  ({Math.round((item.value / total) * 100)}%)
                </span>
              ) : null}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-primary/80 transition-all"
              style={{ width: `${(item.value / max) * 100}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-8 text-center">
      <Inbox className="h-7 w-7 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}
