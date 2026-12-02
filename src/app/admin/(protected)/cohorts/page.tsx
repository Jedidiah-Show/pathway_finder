import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { AlertCircle, Users } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  addCohortMember,
  createCohort,
  getCohortMemberships,
  getCohorts,
  listLearners,
} from "@/lib/supabase/admin";
import { getAdminUser } from "@/lib/supabase/server";
import { cohortMemberSchema, cohortSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Cohorts",
  robots: { index: false, follow: false },
};

async function createCohortAction(formData: FormData) {
  "use server";
  const admin = await getAdminUser();
  if (!admin) redirect("/admin/login");

  const parsed = cohortSchema.safeParse({
    name: formData.get("name"),
    description: formData.get("description") ?? "",
    startDate: formData.get("startDate") ?? "",
    endDate: formData.get("endDate") ?? "",
    status: formData.get("status"),
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid cohort.");

  await createCohort({
    adminAuthUserId: admin.id,
    name: parsed.data.name,
    description: parsed.data.description,
    startDate: parsed.data.startDate || null,
    endDate: parsed.data.endDate || null,
    status: parsed.data.status,
  });
  redirect("/admin/cohorts");
}

async function addMemberAction(formData: FormData) {
  "use server";
  const admin = await getAdminUser();
  if (!admin) redirect("/admin/login");

  const parsed = cohortMemberSchema.safeParse({
    cohortId: formData.get("cohortId"),
    learnerId: formData.get("learnerId"),
    role: formData.get("role"),
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid membership.");

  await addCohortMember({
    adminAuthUserId: admin.id,
    cohortId: parsed.data.cohortId,
    learnerId: parsed.data.learnerId,
    role: parsed.data.role,
  });
  redirect("/admin/cohorts");
}

export default async function CohortsPage() {
  let cohorts;
  let learners;
  try {
    [cohorts, learners] = await Promise.all([getCohorts(), listLearners()]);
  } catch (error) {
    console.error("Cohorts page failed", error);
    return (
      <div className="container py-12">
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>Could not load cohorts</AlertTitle>
          <AlertDescription>The ordered Milestone 1 migration may not be applied.</AlertDescription>
        </Alert>
      </div>
    );
  }

  const memberships = await Promise.all(
    cohorts.map(async (cohort) => ({
      cohort,
      members: await getCohortMemberships(cohort.id),
    })),
  );

  return (
    <div className="container py-10 sm:py-14">
      <div className="mb-8">
        <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">Admin</Badge>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Cohorts</h1>
        <p className="mt-2 text-muted-foreground">Create programmes and manage learner or mentor membership.</p>
      </div>

      <Card className="card-surface">
        <CardHeader>
          <CardTitle>Create cohort</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={createCohortAction} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="cohort-name">Name</Label>
              <Input id="cohort-name" name="name" required minLength={2} maxLength={100} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cohort-status">Status</Label>
              <Select name="status" defaultValue="planned">
                <SelectTrigger id="cohort-status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="planned">Planned</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                  <SelectItem value="archived">Archived</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="cohort-start">Start date</Label>
              <Input id="cohort-start" name="startDate" type="date" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cohort-end">End date</Label>
              <Input id="cohort-end" name="endDate" type="date" />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="cohort-description">Description</Label>
              <Input id="cohort-description" name="description" maxLength={500} />
            </div>
            <div className="sm:col-span-2"><Button type="submit">Create cohort</Button></div>
          </form>
        </CardContent>
      </Card>

      <section className="mt-8 space-y-4" aria-labelledby="cohort-list-heading">
        <h2 id="cohort-list-heading" className="text-xl font-semibold">Existing cohorts</h2>
        {memberships.length === 0 ? (
          <Card className="card-surface"><CardContent className="py-10 text-sm text-muted-foreground">No cohorts yet.</CardContent></Card>
        ) : memberships.map(({ cohort, members }) => (
          <Card key={cohort.id} className="card-surface">
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <CardTitle>{cohort.name}</CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {cohort.start_date ?? "No start"} · {cohort.end_date ?? "No end"}
                  </p>
                </div>
                <Badge variant="outline">{cohort.status}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {learners.length > 0 ? (
                <form action={addMemberAction} className="grid gap-3 sm:grid-cols-[1fr_160px_auto]">
                  <input type="hidden" name="cohortId" value={cohort.id} />
                  <div className="space-y-2">
                    <Label htmlFor={`learner-${cohort.id}`}>Learner</Label>
                    <Select name="learnerId">
                      <SelectTrigger id={`learner-${cohort.id}`}><SelectValue placeholder="Select learner" /></SelectTrigger>
                      <SelectContent>
                        {learners.map((learner) => (
                          <SelectItem key={learner.id} value={learner.id}>{learner.display_name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`role-${cohort.id}`}>Role</Label>
                    <Select name="role" defaultValue="learner">
                      <SelectTrigger id={`role-${cohort.id}`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="learner">Learner</SelectItem>
                        <SelectItem value="mentor">Mentor</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-end"><Button type="submit">Add member</Button></div>
                </form>
              ) : null}

              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Users className="h-4 w-4" />
                {members.length} active or inactive membership{members.length === 1 ? "" : "s"}
              </div>
              {members.map((member) => (
                <div key={member.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm">
                  <span>{member.learner?.display_name ?? member.auth_user_id}</span>
                  <div className="flex gap-2">
                    <Badge variant="secondary">{member.role}</Badge>
                    <Badge variant="outline">{member.status}</Badge>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
      </section>
    </div>
  );
}
