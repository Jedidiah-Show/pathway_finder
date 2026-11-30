import Link from "next/link";
import {
  ArrowRight,
  Clock3,
  Compass,
  ListChecks,
  LockKeyhole,
  Route,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PATHWAYS } from "@/lib/assessment/pathways";

const steps = [
  {
    title: "Tell us about you",
    description: "Your name, experience level and how much time you can commit each day.",
  },
  {
    title: "Answer 10 questions",
    description: "Pick the option that best matches your interests and preferred way of working.",
  },
  {
    title: "Get your pathways",
    description: "See your top three matches, a full ranking and a beginner project to start with.",
  },
];

export default function HomePage() {
  return (
    <div>
      <section className="container pb-16 pt-16 sm:pb-24 sm:pt-24">
        <div className="mx-auto max-w-3xl text-center">
          <Badge
            variant="outline"
            className="mb-6 gap-2 border-primary/30 bg-primary/10 px-3 py-1 text-primary"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Engineering Workation 2026/2027
          </Badge>

          <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-6xl">
            Discover your path. <span className="text-primary">Build your future.</span>
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-balance text-base text-muted-foreground sm:text-lg">
            Technology Career Pathways Assessment — Engineering Workation 2026/2027.
          </p>

          <p className="mx-auto mt-6 max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground">
            A short assessment that helps you explore which areas of technology fit how you
            like to think, build and solve problems. You will get a clear starting point — not
            a judgement of what you can or cannot do.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row">
            <Button asChild size="lg" className="w-full shadow-lg shadow-primary/10 sm:w-auto">
              <Link href="/assessment">
                Start Assessment
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Clock3 className="h-4 w-4 text-primary" />
              About 6–8 minutes · 10 questions
            </div>
          </div>

          <p className="mt-4 text-xs text-muted-foreground">
            No account required. No email address needed. Your results stay private.
          </p>
        </div>
      </section>

      <section className="container pb-20">
        <div className="grid gap-4 md:grid-cols-3">
          {steps.map((step, index) => (
            <Card key={step.title} className="card-surface animate-fade-up" style={{ animationDelay: `${index * 80}ms` }}>
              <CardHeader>
                <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  {index === 0 ? (
                    <Compass className="h-5 w-5" />
                  ) : index === 1 ? (
                    <ListChecks className="h-5 w-5" />
                  ) : (
                    <Route className="h-5 w-5" />
                  )}
                </div>
                <CardTitle className="text-base">
                  <span className="mr-2 text-muted-foreground">0{index + 1}</span>
                  {step.title}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm leading-relaxed text-muted-foreground">
                {step.description}
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="container pb-20">
        <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr] lg:items-center">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Clarity before commitment.
            </h2>
            <p className="mt-4 leading-relaxed text-muted-foreground">
              This assessment identifies{" "}
              <span className="font-medium text-foreground">interests</span>, not proven
              technical ability. There are no right or wrong answers, and your score is not an
              aptitude test, a qualification, or a promise of career success. Use it as a
              conversation starter and a nudge toward your next practical project.
            </p>
            <div className="mt-6 flex items-start gap-3 rounded-lg border border-primary/20 bg-primary/5 p-4">
              <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <p className="text-sm leading-relaxed text-muted-foreground">
                Your results are reachable only through a private, unguessable link generated
                when you submit. Other participants cannot view them.
              </p>
            </div>
          </div>

          <Card className="card-surface">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium uppercase tracking-wider text-muted-foreground">
                13 pathways you can explore
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {PATHWAYS.map((pathway) => (
                  <Badge key={pathway.id} variant="secondary" className="font-normal">
                    {pathway.name}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="container pb-24">
        <Card className="card-surface overflow-hidden">
          <CardContent className="flex flex-col items-start justify-between gap-6 p-8 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-xl font-semibold">Ready to find your direction?</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Ten questions. A private result page. A practical first project.
              </p>
            </div>
            <Button asChild size="lg">
              <Link href="/assessment">
                Start Assessment
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
