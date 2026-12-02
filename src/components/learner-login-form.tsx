"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

type Mode = "signin" | "signup";

export function LearnerLoginForm() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);

    const supabase = createSupabaseBrowserClient();

    try {
      if (mode === "signin") {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
        if (signInError) throw signInError;
      } else {
        const { error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { display_name: displayName } },
        });
        if (signUpError) throw signUpError;
        setInfo(
          "Account created. If your project requires email confirmation, check your inbox and confirm, then sign in.",
        );
      }
      router.push("/learn");
      router.refresh();
    } catch (submitError) {
      const message =
        submitError instanceof Error ? submitError.message : "Something went wrong. Please try again.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="container max-w-md py-16">
      <Card className="card-surface">
        <CardHeader>
          <CardTitle className="text-xl">Learner sign in</CardTitle>
          <CardDescription>
            Access your learning workspace. New here? Create an account — a learner profile is set
            up for you automatically. This never grants administrator or mentor privileges.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="flex rounded-lg border border-white/10 p-1 text-sm">
              <button
                type="button"
                className={`flex-1 rounded-md px-3 py-1.5 ${mode === "signin" ? "bg-white/[0.06] font-medium" : "text-muted-foreground"}`}
                onClick={() => setMode("signin")}
              >
                Sign in
              </button>
              <button
                type="button"
                className={`flex-1 rounded-md px-3 py-1.5 ${mode === "signup" ? "bg-white/[0.06] font-medium" : "text-muted-foreground"}`}
                onClick={() => setMode("signup")}
              >
                Create account
              </button>
            </div>

            {mode === "signup" ? (
              <div className="space-y-2">
                <Label htmlFor="display-name">Display name (optional)</Label>
                <Input
                  id="display-name"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  autoComplete="name"
                />
              </div>
            ) : null}

            <div className="space-y-2">
              <Label htmlFor="learner-email">Email address</Label>
              <Input
                id="learner-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="learner-password">Password</Label>
              <Input
                id="learner-password"
                type="password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>

            {error ? (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertTitle>Sign-in failed</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            {info ? (
              <Alert>
                <AlertTitle>Check your email</AlertTitle>
                <AlertDescription>{info}</AlertDescription>
              </Alert>
            ) : null}

            <Button type="submit" className="w-full" size="lg" disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {loading ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
            </Button>
          </form>

          <Button
            type="button"
            variant="ghost"
            className="mt-4 w-full"
            onClick={() => router.push("/admin/login")}
          >
            Administrator sign in
          </Button>
          <Button asChild variant="ghost" className="mt-1 w-full">
            <a href="/">
              <ArrowLeft className="h-4 w-4" /> Back to Pathfinder
            </a>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
