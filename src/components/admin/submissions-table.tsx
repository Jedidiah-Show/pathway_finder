"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Search, SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AVAILABILITY_LEVELS,
  EXPERIENCE_LEVELS,
} from "@/lib/validation";
import { PATHWAYS } from "@/lib/assessment/pathways";

export interface SubmissionRow {
  id: string;
  fullName: string;
  learnerName: string | null;
  submittedAt: string;
  experience: string;
  availability: string;
  topPathway: string;
  topScore: number;
}

const PAGE_SIZE = 10;

export function SubmissionsTable({ rows }: { rows: SubmissionRow[] }) {
  const [query, setQuery] = useState("");
  const [experience, setExperience] = useState("all");
  const [availability, setAvailability] = useState("all");
  const [pathway, setPathway] = useState("all");
  const [page, setPage] = useState(0);

  useEffect(() => setPage(0), [query, experience, availability, pathway]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => {
      const matchesQuery =
        !needle ||
        [row.fullName, row.topPathway, row.experience, row.availability].some((value) =>
          value.toLowerCase().includes(needle),
        );
      return (
        matchesQuery &&
        (experience === "all" || row.experience === experience) &&
        (availability === "all" || row.availability === availability) &&
        (pathway === "all" || row.topPathway === pathway)
      );
    });
  }, [rows, query, experience, availability, pathway]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto_auto]">
        <div className="relative">
          <Search className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name or pathway…"
            className="pl-9"
            aria-label="Search submissions"
          />
        </div>
        <Select value={experience} onValueChange={setExperience}>
          <SelectTrigger className="sm:w-56" aria-label="Filter by experience">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All experience levels</SelectItem>
            {EXPERIENCE_LEVELS.map((level) => (
              <SelectItem key={level.value} value={level.value}>
                {level.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={availability} onValueChange={setAvailability}>
          <SelectTrigger className="sm:w-48" aria-label="Filter by availability">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All availability</SelectItem>
            {AVAILABILITY_LEVELS.map((level) => (
              <SelectItem key={level.value} value={level.value}>
                {level.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={pathway} onValueChange={setPathway}>
          <SelectTrigger className="sm:w-56" aria-label="Filter by pathway">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All pathways</SelectItem>
            {PATHWAYS.map((pathwayDefinition) => (
              <SelectItem key={pathwayDefinition.id} value={pathwayDefinition.name}>
                {pathwayDefinition.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Card className="card-surface overflow-hidden">
        {visible.length === 0 ? (
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <SlidersHorizontal className="h-6 w-6 text-muted-foreground" />
            <div>
              <p className="font-medium">No matching submissions</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Try a different search term or clear the filters.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery("");
                setExperience("all");
                setAvailability("all");
              }}
            >
              Clear filters
            </Button>
          </CardContent>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-white/10 bg-white/[0.03] text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Participant</th>
                  <th scope="col" className="px-4 py-3 font-medium">Learner</th>
                  <th scope="col" className="px-4 py-3 font-medium">Submitted</th>
                  <th scope="col" className="px-4 py-3 font-medium">Experience</th>
                  <th scope="col" className="px-4 py-3 font-medium">Availability</th>
                  <th scope="col" className="px-4 py-3 font-medium">Top pathway</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Score</th>
                  <th scope="col" className="px-4 py-3"><span className="sr-only">View</span></th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.id} className="border-b border-white/5 last:border-0 hover:bg-white/[0.03]">
                    <td className="px-4 py-3 font-medium">{row.fullName}</td>
                  <td className="px-4 py-3">
                    {row.learnerName ? (
                      <span className="block text-xs font-normal text-muted-foreground">
                        Learner: {row.learnerName}
                      </span>
                    ) : null}
                  </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {new Date(row.submittedAt).toLocaleDateString(undefined, {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{row.experience}</td>
                    <td className="px-4 py-3 text-muted-foreground">{row.availability}</td>
                    <td className="px-4 py-3">
                      <Badge variant="secondary" className="font-normal">{row.topPathway}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.topScore}</td>
                    <td className="px-4 py-3 text-right">
                      <Button asChild variant="ghost" size="sm">
                        <Link href={`/admin/submissions/${row.id}`}>
                          View <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {filtered.length > PAGE_SIZE ? (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, filtered.length)} of{" "}
            {filtered.length}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 0}
              onClick={() => setPage((value) => Math.max(0, value - 1))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= pageCount - 1}
              onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
