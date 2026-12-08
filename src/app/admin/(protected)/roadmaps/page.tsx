import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";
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
import { PATHWAYS } from "@/lib/assessment/pathways";
import {
  assignRoadmapTemplate,
  addRoadmapTemplateHierarchy,
  createRoadmapTemplate,
  getCohorts,
  getRoadmapTemplates,
  publishRoadmapTemplate,
  seedGeneratedPublishedTemplatesForAllPathways,
  listLearners,
} from "@/lib/supabase/admin";
import { getAdminUser } from "@/lib/supabase/server";
import {
  EXPERIENCE_LEVELS,
  roadmapAssignmentSchema,
  roadmapHierarchySchema,
  roadmapTemplateSchema,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Roadmap templates",
  robots: { index: false, follow: false },
};

async function createTemplateAction(formData: FormData) {
  "use server";
  const admin = await getAdminUser();
  if (!admin) redirect("/admin/login");
  const parsed = roadmapTemplateSchema.safeParse({
    pathwayId: formData.get("pathwayId"),
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    targetExperienceLevel: formData.get("targetExperienceLevel"),
    targetDurationWeeks: Number(formData.get("targetDurationWeeks")),
    version: Number(formData.get("version")),
    status: formData.get("status"),
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid roadmap template.");

  await createRoadmapTemplate({
    adminAuthUserId: admin.id,
    pathwayId: parsed.data.pathwayId,
    title: parsed.data.title,
    description: parsed.data.description,
    targetExperienceLevel: parsed.data.targetExperienceLevel,
    targetDurationWeeks: parsed.data.targetDurationWeeks,
    version: parsed.data.version,
    status: parsed.data.status,
  });
  redirect("/admin/roadmaps");
}

async function assignTemplateAction(formData: FormData) {
  "use server";
  const admin = await getAdminUser();
  if (!admin) redirect("/admin/login");
  const parsed = roadmapAssignmentSchema.safeParse({
    learnerId: formData.get("learnerId"),
    templateId: formData.get("templateId"),
    cohortId: formData.get("cohortId") ?? "",
    startDate: formData.get("startDate"),
    careerObjective: formData.get("careerObjective"),
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid roadmap assignment.");

  await assignRoadmapTemplate({
    adminAuthUserId: admin.id,
    learnerId: parsed.data.learnerId,
    templateId: parsed.data.templateId,
    cohortId: parsed.data.cohortId || null,
    startDate: parsed.data.startDate,
    careerObjective: parsed.data.careerObjective,
  });
  redirect("/admin/roadmaps");
}

async function seedAllPathwaysAction() {
  "use server";
  const admin = await getAdminUser();
  if (!admin) redirect("/admin/login");
  await seedGeneratedPublishedTemplatesForAllPathways({ adminAuthUserId: admin.id });
  redirect("/admin/roadmaps");
}

async function publishTemplateAction(formData: FormData) {
  "use server";
  const admin = await getAdminUser();
  if (!admin) redirect("/admin/login");
  const templateId = String(formData.get("templateId") ?? "");
  if (!templateId) throw new Error("Template id is required.");
  await publishRoadmapTemplate({ adminAuthUserId: admin.id, templateId });
  redirect("/admin/roadmaps");
}

async function authorHierarchyAction(formData: FormData) {
  "use server";
  const admin = await getAdminUser();
  if (!admin) redirect("/admin/login");

  const raw = String(formData.get("hierarchy") ?? "");
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new Error("Hierarchy must be valid JSON.");
  }
  const parsed = roadmapHierarchySchema.safeParse(payload);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid roadmap hierarchy.");

  await addRoadmapTemplateHierarchy({
    adminAuthUserId: admin.id,
    templateId: parsed.data.templateId,
    competencies: parsed.data.competencies,
    monthlyOutcomes: parsed.data.monthlyOutcomes,
    monthlyProjects: parsed.data.monthlyProjects,
    weeklyObjectives: parsed.data.weeklyObjectives,
    weeklyProjects: parsed.data.weeklyProjects,
    dailyActivities: parsed.data.dailyActivities,
    capstone: parsed.data.capstone,
    capstoneMilestones: parsed.data.capstoneMilestones,
  });
  redirect("/admin/roadmaps");
}

export default async function RoadmapsPage() {
  let templates;
  let learners;
  let cohorts;
  try {
    [templates, learners, cohorts] = await Promise.all([
      getRoadmapTemplates(),
      listLearners(),
      getCohorts(),
    ]);
  } catch (error) {
    console.error("Roadmaps page failed", error);
    return (
      <div className="container py-12">
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>Could not load roadmap templates</AlertTitle>
          <AlertDescription>Confirm that migrations 0001 and 0002 are applied.</AlertDescription>
        </Alert>
      </div>
    );
  }

  const publishedTemplates = templates.filter((template) => template.status === "published");
  return (
    <div className="container py-10 sm:py-14">
      <div className="mb-8">
        <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">Admin</Badge>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Roadmap templates</h1>
        <p className="mt-2 text-muted-foreground">Create versioned templates and assign published snapshots to learners.</p>
      </div>

      <Card className="card-surface">
        <CardHeader><CardTitle>Create template</CardTitle></CardHeader>
        <CardContent>
          <form action={createTemplateAction} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="template-pathway">Pathway</Label>
              <Select name="pathwayId" required>
                <SelectTrigger id="template-pathway"><SelectValue placeholder="Select pathway" /></SelectTrigger>
                <SelectContent>
                  {PATHWAYS.map((pathway) => (
                    <SelectItem key={pathway.id} value={pathway.id}>{pathway.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="template-title">Title</Label>
              <Input id="template-title" name="title" required minLength={3} maxLength={150} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="template-experience">Experience level</Label>
              <Select name="targetExperienceLevel" required>
                <SelectTrigger id="template-experience"><SelectValue placeholder="Select level" /></SelectTrigger>
                <SelectContent>
                  {EXPERIENCE_LEVELS.map((level) => (
                    <SelectItem key={level.value} value={level.value}>{level.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="template-duration">Weeks</Label>
                <Input id="template-duration" name="targetDurationWeeks" type="number" min={1} max={52} defaultValue={8} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="template-version">Version</Label>
                <Input id="template-version" name="version" type="number" min={1} defaultValue={1} required />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="template-status">Status</Label>
              <Select name="status" defaultValue="draft">
                <SelectTrigger id="template-status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="archived">Archived</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="template-description">Description</Label>
              <Input id="template-description" name="description" maxLength={1000} />
            </div>
            <div className="sm:col-span-2"><Button type="submit">Create template</Button></div>
          </form>
        </CardContent>
      </Card>

      <Card className="card-surface mt-8">
        <CardHeader><CardTitle>Author roadmap hierarchy</CardTitle></CardHeader>
        <CardContent>
          {templates.length === 0 ? (
            <p className="text-sm text-muted-foreground">Create a draft template before authoring hierarchy content.</p>
          ) : (
            <form action={authorHierarchyAction} className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor="hierarchy-template">Draft template</Label>
                <Select name="hierarchyTemplateId">
                  <SelectTrigger id="hierarchy-template"><SelectValue placeholder="Select draft template" /></SelectTrigger>
                  <SelectContent>
                    {templates.filter((template) => template.status === "draft").map((template) => (
                      <SelectItem key={template.id} value={template.id}>{template.title} · v{template.version}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="hierarchy-json">Hierarchy JSON</Label>
                <textarea
                  id="hierarchy-json"
                  name="hierarchy"
                  rows={16}
                  required
                  className="w-full rounded-md border border-white/10 bg-white/[0.02] p-3 font-mono text-xs"
                  defaultValue={
                    '{"templateId":"","careerObjective":"","competencies":[],"monthlyOutcomes":[],"monthlyProjects":[],"weeklyObjectives":[],"weeklyProjects":[],"dailyActivities":[],"capstone":{"title":"","problemStatement":"","deliverables":[],"acceptanceCriteria":[],"evidenceRequirements":[]},"capstoneMilestones":[]}'
                  }
                />
                <p className="text-xs text-muted-foreground">
                  Include the selected template ID and the complete competencies, monthly outcomes,
                  weekly objectives, dated activity definitions and capstone.
                </p>
              </div>
              <Button type="submit">Save hierarchy</Button>
            </form>
          )}
        </CardContent>
      </Card>

      <Card className="card-surface mt-8">
        <CardHeader><CardTitle>Assign published template</CardTitle></CardHeader>
        <CardContent>
          {learners.length === 0 || publishedTemplates.length === 0 ? (
            <p className="text-sm text-muted-foreground">Learners and at least one published template are required.</p>
          ) : (
            <form action={assignTemplateAction} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="assignment-learner">Learner</Label>
                <Select name="learnerId" required>
                  <SelectTrigger id="assignment-learner"><SelectValue placeholder="Select learner" /></SelectTrigger>
                  <SelectContent>
                    {learners.map((learner) => (
                      <SelectItem key={learner.id} value={learner.id}>{learner.display_name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="assignment-template">Template</Label>
                <Select name="templateId" required>
                  <SelectTrigger id="assignment-template"><SelectValue placeholder="Select template" /></SelectTrigger>
                  <SelectContent>
                    {publishedTemplates.map((template) => (
                      <SelectItem key={template.id} value={template.id}>{template.title} · v{template.version}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="assignment-cohort">Cohort</Label>
                <Select name="cohortId">
                  <SelectTrigger id="assignment-cohort"><SelectValue placeholder="No cohort" /></SelectTrigger>
                  <SelectContent>
                    {cohorts.map((cohort) => (
                      <SelectItem key={cohort.id} value={cohort.id}>{cohort.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="assignment-start">Start date</Label>
                <Input id="assignment-start" name="startDate" type="date" required />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="assignment-objective">Career objective</Label>
                <Input id="assignment-objective" name="careerObjective" required minLength={3} maxLength={300} />
              </div>
              <div className="sm:col-span-2"><Button type="submit">Assign roadmap</Button></div>
            </form>
          )}
        </CardContent>
      </Card>

      <Card className="card-surface mt-8">
        <CardHeader><CardTitle>Template inventory</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {templates.length === 0 ? (
            <p className="text-sm text-muted-foreground">No templates created yet.</p>
          ) : templates.map((template) => (
            <div key={template.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm">
              <span>{template.title}</span>
              <div className="flex gap-2">
                <Badge variant="secondary">v{template.version}</Badge>
                <Badge variant="outline">{template.status}</Badge>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
