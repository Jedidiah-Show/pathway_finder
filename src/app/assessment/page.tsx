import type { Metadata } from "next";
import { AssessmentFlow } from "@/components/assessment/assessment-flow";

export const metadata: Metadata = {
  title: "Assessment",
  description: "Take the Pathfinder technology career pathways assessment.",
  robots: { index: false, follow: false },
};

export default function AssessmentPage() {
  return <AssessmentFlow />;
}
