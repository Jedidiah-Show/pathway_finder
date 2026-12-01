import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MessageSquare, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDiscussionComment, createDiscussion, getDiscussionComments, getDiscussions } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Collaboration",
  robots: { index: false, follow: false },
};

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

export default async function CollaborationPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");

  const discussions = await getDiscussions();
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
    </div>
  );
}
