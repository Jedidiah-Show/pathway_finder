"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock3,
  Info,
  Loader2,
  LockKeyhole,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PARTICIPANT_INSTRUCTIONS,
  QUESTIONS,
  type AnswerKey,
} from "@/lib/assessment/questions";
import type { AnswerMap } from "@/lib/assessment/scoring";
import {
  AVAILABILITY_LEVELS,
  EXPERIENCE_LEVELS,
  registrationSchema,
  submissionSchema,
} from "@/lib/validation";
import { cn } from "@/lib/utils";

const DRAFT_KEY = "pathfinder-assessment-draft-v1";

type Stage = "register" | "quiz";
type RegistrationDraft = {
  fullName: string;
  experienceLevel: string;
  availability: string;
};

const emptyRegistration: RegistrationDraft = {
  fullName: "",
  experienceLevel: "",
  availability: "",
};

interface Draft {
  registration: RegistrationDraft;
  answers: Partial<AnswerMap>;
  questionIndex: number;
}

export function AssessmentFlow() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [stage, setStage] = useState<Stage>("register");
  const [registration, setRegistration] = useState<RegistrationDraft>(emptyRegistration);
  const [answers, setAnswers] = useState<Partial<AnswerMap>>({});
  const [questionIndex, setQuestionIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(DRAFT_KEY);
      if (raw) {
        const draft = JSON.parse(raw) as Partial<Draft>;
        if (draft.registration) setRegistration({ ...emptyRegistration, ...draft.registration });
        if (draft.answers) setAnswers(draft.answers);
        if (typeof draft.questionIndex === "number") {
          setQuestionIndex(Math.min(Math.max(draft.questionIndex, 0), QUESTIONS.length - 1));
        }
        if (draft.registration?.fullName) setStage("quiz");
      }
    } catch {
      // Ignore corrupted drafts and start fresh.
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const draft: Draft = { registration, answers, questionIndex };
    try {
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // Private browsing can block sessionStorage; the assessment still works.
    }
  }, [ready, registration, answers, questionIndex]);

  const answeredCount = useMemo(
    () => Object.keys(answers).filter((key) => Boolean(answers[key as keyof AnswerMap])).length,
    [answers],
  );

  const currentQuestion = QUESTIONS[questionIndex];
  const currentAnswer = answers[currentQuestion.id];
  const complete = answeredCount === QUESTIONS.length;

  const setAnswer = useCallback(
    (key: AnswerKey) => {
      setAnswers((previous) => ({ ...previous, [currentQuestion.id]: key }));
      setError(null);
    },
    [currentQuestion.id],
  );

  function handleRegistrationSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = registrationSchema.safeParse(registration);
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Please check your details and try again.",
      );
      return;
    }
    setRegistration(parsed.data);
    setError(null);
    setStage("quiz");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleSubmit() {
    const parsed = submissionSchema.safeParse({ ...registration, answers });
    if (!parsed.success) {
      setError("Answer every question before submitting your assessment.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await response.json()) as { token?: string; error?: string };

      if (!response.ok || !payload.token) {
        throw new Error(payload.error ?? "We could not save your assessment. Please try again.");
      }

      try {
        window.sessionStorage.removeItem(DRAFT_KEY);
      } catch {
        // Ignore storage failures.
      }
      router.push(`/results/${payload.token}`);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Something went wrong. Please try again.",
      );
      setSubmitting(false);
    }
  }

  if (!ready) {
    return (
      <div className="container flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Loading assessment" />
      </div>
    );
  }

  if (stage === "register") {
    return (
      <div className="container max-w-2xl py-12 sm:py-16">
        <div className="mb-8 text-center animate-fade-in">
          <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">
            Step 1 of 2 · Registration
          </Badge>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
            Let&apos;s start with you.
          </h1>
          <p className="mt-3 text-muted-foreground">
            No account, no email address. We only use these details to tailor your results.
          </p>
        </div>

        <Card className="card-surface animate-fade-up">
          <CardHeader>
            <CardTitle>Your details</CardTitle>
            <CardDescription>This takes less than a minute.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleRegistrationSubmit} className="space-y-6" noValidate>
              <div className="space-y-2">
                <Label htmlFor="fullName">Full name</Label>
                <Input
                  id="fullName"
                  name="name"
                  autoComplete="name"
                  placeholder="e.g. Ada Lovelace"
                  value={registration.fullName}
                  onChange={(event) =>
                    setRegistration((previous) => ({
                      ...previous,
                      fullName: event.target.value,
                    }))
                  }
                  maxLength={100}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="experienceLevel">Experience level</Label>
                <Select
                  value={registration.experienceLevel || undefined}
                  onValueChange={(value) =>
                    setRegistration((previous) => ({ ...previous, experienceLevel: value }))
                  }
                >
                  <SelectTrigger id="experienceLevel">
                    <SelectValue placeholder="Select your experience level" />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPERIENCE_LEVELS.map((level) => (
                      <SelectItem key={level.value} value={level.value}>
                        {level.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="availability">Daily availability</Label>
                <Select
                  value={registration.availability || undefined}
                  onValueChange={(value) =>
                    setRegistration((previous) => ({ ...previous, availability: value }))
                  }
                >
                  <SelectTrigger id="availability">
                    <SelectValue placeholder="Select your daily availability" />
                  </SelectTrigger>
                  <SelectContent>
                    {AVAILABILITY_LEVELS.map((level) => (
                      <SelectItem key={level.value} value={level.value}>
                        {level.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {error ? (
                <Alert variant="destructive">
                  <AlertCircle />
                  <AlertTitle>Check your details</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}

              <Button type="submit" size="lg" className="w-full">
                Continue to assessment
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="mt-6 flex items-center justify-center gap-2 text-center text-xs text-muted-foreground">
          <Clock3 className="h-3.5 w-3.5" /> The full assessment takes about 6–8 minutes.
        </p>
      </div>
    );
  }

  return (
    <div className="container max-w-3xl py-10 sm:py-14">
      <div className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">
            Step 2 of 2 · Assessment
          </Badge>
          <button
            type="button"
            onClick={() => {
              setStage("register");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Edit details
          </button>
        </div>

        <div className="mt-6 flex items-center justify-between text-sm">
          <span className="font-medium">
            Question {questionIndex + 1} of {QUESTIONS.length}
          </span>
          <span className="text-muted-foreground">{answeredCount} of {QUESTIONS.length} answered</span>
        </div>
        <Progress
          value={(answeredCount / QUESTIONS.length) * 100}
          className="mt-3"
          aria-label="Assessment progress"
        />
      </div>

      <Card key={currentQuestion.id} className="card-surface animate-fade-up">
        <CardHeader>
          <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-primary">
            <span>Question {currentQuestion.number}</span>
            <span className="h-px w-6 bg-primary/40" />
            <span>Choose one</span>
          </div>
          <CardTitle className="text-balance text-xl leading-snug sm:text-2xl">
            {currentQuestion.prompt}
          </CardTitle>
          <CardDescription className="leading-relaxed">
            {PARTICIPANT_INSTRUCTIONS}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RadioGroup
            value={currentAnswer ?? ""}
            onValueChange={(value) => setAnswer(value as AnswerKey)}
            aria-label={currentQuestion.prompt}
          >
            {currentQuestion.options.map((option) => {
              const selected = currentAnswer === option.key;
              return (
                <Label
                  key={option.key}
                  htmlFor={`q-${currentQuestion.id}-${option.key}`}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-lg border p-4 text-sm leading-relaxed transition-all hover:border-primary/50 hover:bg-primary/5",
                    selected
                      ? "border-primary bg-primary/10 shadow-[0_0_0_1px_hsl(var(--primary)/0.35)]"
                      : "border-white/10 bg-white/[0.02]",
                  )}
                >
                  <RadioGroupItem
                    id={`q-${currentQuestion.id}-${option.key}`}
                    value={option.key}
                    className="mt-0.5 shrink-0"
                  />
                  <span className="flex gap-2">
                    <span
                      className={cn(
                        "font-semibold",
                        selected ? "text-primary" : "text-muted-foreground",
                      )}
                    >
                      {option.key}.
                    </span>
                    <span>{option.text}</span>
                  </span>
                </Label>
              );
            })}
          </RadioGroup>
        </CardContent>
      </Card>

      <div className="mt-6 flex items-center justify-between gap-3">
        <Button
          variant="outline"
          onClick={() => setQuestionIndex((index) => Math.max(0, index - 1))}
          disabled={questionIndex === 0 || submitting}
        >
          <ArrowLeft className="h-4 w-4" /> Previous
        </Button>

        {questionIndex === QUESTIONS.length - 1 ? (
          <Button onClick={handleSubmit} disabled={!complete || submitting} size="lg">
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Saving…
              </>
            ) : (
              <>
                Submit assessment <Check className="h-4 w-4" />
              </>
            )}
          </Button>
        ) : (
          <Button
            onClick={() => setQuestionIndex((index) => Math.min(QUESTIONS.length - 1, index + 1))}
            disabled={!currentAnswer}
          >
            Next <ArrowRight className="h-4 w-4" />
          </Button>
        )}
      </div>

      {error ? (
        <Alert variant="destructive" className="mt-5">
          <AlertCircle />
          <AlertTitle>Unable to submit</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {!complete ? (
        <p className="mt-5 flex items-center gap-2 text-sm text-muted-foreground">
          <Info className="h-4 w-4" />
          Answer all {QUESTIONS.length} questions to unlock submission ({QUESTIONS.length - answeredCount} remaining).
        </p>
      ) : null}

      <div className="mt-8">
        <p className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Jump to a question
        </p>
        <div className="flex flex-wrap gap-2">
          {QUESTIONS.map((question, index) => {
            const answered = Boolean(answers[question.id]);
            return (
              <button
                key={question.id}
                type="button"
                onClick={() => {
                  setQuestionIndex(index);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                aria-label={`Go to question ${question.number}${answered ? ", answered" : ", not answered"}`}
                className={cn(
                  "flex h-10 w-10 items-center justify-center rounded-md border text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  index === questionIndex
                    ? "border-primary bg-primary text-primary-foreground"
                    : answered
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-white/10 bg-white/[0.02] text-muted-foreground hover:border-white/25",
                )}
              >
                {question.number}
              </button>
            );
          })}
        </div>
      </div>

      <p className="mt-8 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <LockKeyhole className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
        Your result will be available only through a private link shown after submission.
      </p>
    </div>
  );
}
