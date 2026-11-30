import Link from "next/link";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function NotFound() {
  return (
    <div className="container flex min-h-[60vh] items-center justify-center py-16">
      <Card className="card-surface w-full max-w-md text-center">
        <CardContent className="flex flex-col items-center gap-4 p-10">
          <Compass className="h-8 w-8 text-primary" />
          <div>
            <h1 className="text-2xl font-semibold">Page not found</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              This link is invalid or the result is no longer available. Results are private and
              can only be opened with the exact link shown after submission.
            </p>
          </div>
          <Button asChild>
            <Link href="/">Return to Pathfinder</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
