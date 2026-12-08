import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MessageSquare, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  addDiscussionComment,
  createDiscussion,
  createTeamProject,
  type TeamProjectRecord,
  getDiscussionComments,
  getAuthorizedDiscussions,
  getAuthorizedTeamProjects,
  submitTeamProjectFeedback,
  addTeamProjectMember,
  removeTeamProjectMember,
  listTeamProjectMembers,
  updateTeamProjectStatus,
} from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Collaboration",
  robots: { index: false, follow: false },
};


async function addTeamProjectMemberAction(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");
  const projectId = String(formData.get("projectId") ?? "");
  const userId = String(formData.get("userId") ?? "").trim();
  const responsibility = String(formData.get("responsibility") ?? "").trim() || null;
  if (!projectId || !userId) throw new Error("Project and member user id are required.");
  await addTeamProjectMember({ authUserId: user.id, projectId, userId, responsibility });
  redirect("/collaboration");
}

async function removeTeamProjectMemberAction(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");
  const projectId = String(formData.get("projectId") ?? "");
  const userId = String(formData.get("userId") ?? "");
  if (!projectId || !userId) throw new Error("Project and member are required.");
  await removeTeamProjectMember({ authUserId: user.id, projectId, userId });
  redirect("/collaboration");
}

async function updateTeamProjectStatusAction(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");
  const projectId = String(formData.get("projectId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!projectId || !["planned","active","completed","archived"].includes(status)) throw new Error("Invalid status.");
  await updateTeamProjectStatus({ authUserId: user.id, projectId, status: status as "planned" | "active" | "completed" | "archived" });
  redirect("/collaboration");
}

async function submitTeamProjectFeedbackAction(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");
  const projectId = String(formData.get("projectId") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  const kind = formData.get("kind") === "peer_review" ? "peer_review" : "feedback";
  const ratingRaw = formData.get("rating");
  const rating = ratingRaw ? Number(ratingRaw) : null;
  if (!projectId || !body) throw new Error("Project and feedback body are required.");
  await submitTeamProjectFeedback({ authUserId: user.id, projectId, kind, body, rating });
  redirect("/collaboration");
}

async function createDiscussionAction(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");
  const title = formData.get("title") as string;
  const body = formData.get("body") as string;
  const visibility = (formData.get("visibility") as string) || "cohort";
  await createDiscussion({
    cohortId: null,
    pathwayId: null,
    authorId: user.id,
    title,
    body,
    visibility,
  });
  redirect("/collaboration");
}

async function addCommentAction(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");
  const discussionId = formData.get("discussionId") as string;
  const body = formData.get("body") as string;
  await addDiscussionComment({ discussionId, authorId: user.id, body });
  redirect("/collaboration");
}

async function createProjectAction(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const objectives = String(formData.get("objectives") ?? "").trim();
  if (title.length < 2 || title.length > 150) throw new Error("Project title must be between 2 and 150 characters.");
  await createTeamProject({
    cohortId: null,
    title,
    description,
    objectives,
    createdBy: user.id,
  });
  redirect("/collaboration");
}

export default async function CollaborationPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");

  const discussions = await getAuthorizedDiscussions({
    authUserId: user.id,
    email: user.email ?? null,
  });
  let teamProjects: TeamProjectRecord[] = [];
  try {
    teamProjects = await getAuthorizedTeamProjects({
      authUserId: user.id,
      email: user.email ?? null,
    });
  } catch (error) {
    console.error("Team projects unavailable", error);
  }
  const commentsByDiscussion = new Map<string, Awaited<ReturnType<typeof getDiscussionComments>>>();
  for (const discussion of discussions) {
    commentsByDiscussion.set(discussion.id, await getDiscussionComments(discussion.id));
  }

  return (
    <div className="container max-w-5xl py-10 sm:py-14">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Users className="h-6 w-6" />
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Collaboration</h1>
          <p className="text-sm text-muted-foreground">
            Asynchronous discussions with your cohort and peers.
          </p>
        </div>
      </div>

      <Card className="card-surface mt-8">
        <CardHeader>
          <CardTitle className="text-sm">Start a discussion</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={createDiscussionAction} className="space-y-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="title">Title</Label>
              <Input id="title" name="title" placeholder="Discussion title" required />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="body">Body</Label>
              <textarea
                id="body"
                name="body"
                rows={3}
                required
                className="w-full rounded-md border border-white/10 bg-white/[0.02] p-2 text-sm"
              />
            </div>
            <input type="hidden" name="visibility" value="cohort" />
            <Button type="submit" className="w-full text-sm">Create discussion</Button>
          </form>
        </CardContent>
      </Card>

      <div className="mt-8 space-y-4">
        {discussions.length === 0 ? (
          <Card className="card-surface">
            <CardContent className="py-10 text-center">
              <p className="font-medium">No discussions yet.</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Start the first discussion with your cohort.
              </p>
            </CardContent>
          </Card>
        ) : (
          discussions.map((discussion) => {
            const comments = commentsByDiscussion.get(discussion.id) ?? [];
            return (
              <Card key={discussion.id} className="card-surface">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">{discussion.title}</CardTitle>
                  <Badge variant="outline">{discussion.visibility}</Badge>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm text-muted-foreground">{discussion.body}</p>
                  <div className="space-y-2">
                    {comments.map((comment) => (
                      <div key={comment.id} className="rounded-md border border-white/10 bg-white/[0.02] p-2 text-xs">
                        {comment.body}
                      </div>
                    ))}
                  </div>
                  <form action={addCommentAction} className="flex gap-2">
                    <input type="hidden" name="discussionId" value={discussion.id} />
                    <Input name="body" placeholder="Add a comment…" className="h-8 text-xs flex-1" required />
                    <Button type="submit" size="sm" variant="outline">Comment</Button>
                  </form>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      <div className="mt-8 text-xs text-muted-foreground flex items-center gap-1">
        <MessageSquare className="h-3 w-3" /> Comments are added by learners and mentors.
      </div>

      <Card className="card-surface mt-8">
        <CardHeader>
          <CardTitle className="text-sm">Create a team project</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={createProjectAction} className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="project-title">Project title</Label>
              <Input id="project-title" name="title" required minLength={2} maxLength={150} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="project-description">Description</Label>
              <Input id="project-description" name="description" maxLength={1000} />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="project-objectives">Objectives</Label>
              <Input id="project-objectives" name="objectives" maxLength={2000} />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" size="sm">Create project</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="mt-6 space-y-3">
        <p className="text-sm font-medium">Team projects</p>
        {teamProjects.length === 0 ? (
          <Card className="card-surface">
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              No team projects yet.
            </CardContent>
          </Card>
        ) : await Promise.all(teamProjects.map(async (project) => {
          let members: Array<{ user_id: string; responsibility: string | null }> = [];
          try { members = await listTeamProjectMembers(project.id, user.id); } catch { members = []; }
          return (
          <Card key={project.id} className="card-surface">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="text-sm">{project.title}</CardTitle>
                <Badge variant="outline">{project.status}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              {project.description ? <p>{project.description}</p> : null}
              {project.objectives ? <p>{project.objectives}</p> : null}
              <form action={updateTeamProjectStatusAction} className="flex items-center gap-2 text-xs">
                <input type="hidden" name="projectId" value={project.id} />
                <select name="status" defaultValue={project.status} className="h-8 rounded-md border border-white/10 bg-background px-2">
                  <option value="planned">Planned</option><option value="active">Active</option><option value="completed">Completed</option><option value="archived">Archived</option>
                </select>
                <Button type="submit" size="sm" variant="ghost">Update status</Button>
              </form>
              <details className="border-t border-white/10 pt-2">
                <summary className="cursor-pointer text-xs">Members ({members.length})</summary>
                <ul className="mt-1 space-y-1">
                  {members.map((m) => (
                    <li key={m.user_id} className="flex items-center justify-between gap-2 text-xs">
                      <span>{m.user_id}{m.responsibility ? ` — ${m.responsibility}` : ""}</span>
                      <form action={removeTeamProjectMemberAction}><input type="hidden" name="projectId" value={project.id} /><input type="hidden" name="userId" value={m.user_id} /><Button type="submit" size="sm" variant="ghost">Remove</Button></form>
                    </li>
                  ))}
                </ul>
                <form action={addTeamProjectMemberAction} className="mt-2 flex flex-wrap gap-2 text-xs">
                  <input type="hidden" name="projectId" value={project.id} />
                  <input name="userId" placeholder="Member auth user id" className="h-8 rounded-md border border-white/10 bg-background px-2" />
                  <input name="responsibility" placeholder="Responsibility" className="h-8 rounded-md border border-white/10 bg-background px-2" />
                  <Button type="submit" size="sm" variant="outline">Add member</Button>
                </form>
              </details>
              <form action={submitTeamProjectFeedbackAction} className="mt-2 flex flex-col gap-2 border-t border-white/10 pt-2">
                <input type="hidden" name="projectId" value={project.id} />
                <textarea name="body" placeholder="Add feedback or peer review..." required minLength={1} className="min-h-16 rounded-md border border-white/10 bg-background p-2 text-xs" />
                <div className="flex flex-wrap items-center gap-2">
                  <select name="kind" className="h-9 rounded-md border border-white/10 bg-background px-2 text-xs">
                    <option value="feedback">Feedback</option>
                    <option value="peer_review">Peer review</option>
                  </select>
                  <select name="rating" className="h-9 rounded-md border border-white/10 bg-background px-2 text-xs">
                    <option value="">No rating</option>
                    <option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="5">5</option>
                  </select>
                  <Button type="submit" size="sm" variant="outline">Submit</Button>
                </div>
              </form>
            </CardContent>
          </Card>
          );
        }))}
      </div>
    </div>
  );
}
