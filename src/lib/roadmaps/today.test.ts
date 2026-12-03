import { describe, expect, it } from "vitest";
import { groupTodayActivities, missingDependencies } from "./today";

describe("Today activity grouping", () => {
  it("separates today, overdue and upcoming work", () => {
    const result = groupTodayActivities([
      { scheduledDate: "2026-12-03", dueDate: null, status: "planned" },
      { scheduledDate: "2026-12-02", dueDate: null, status: "in_progress" },
      { scheduledDate: "2026-12-04", dueDate: null, status: "planned" },
      { scheduledDate: "2026-12-03", dueDate: null, status: "completed" },
    ], "2026-12-03");

    expect(result.today).toHaveLength(1);
    expect(result.overdue).toHaveLength(1);
    expect(result.upcoming).toHaveLength(1);
  });

  it("uses due_date fallback and excludes verified work", () => {
    const result = groupTodayActivities([
      { scheduledDate: null, dueDate: "2026-12-03", status: "planned" },
      { scheduledDate: null, dueDate: "2026-12-03", status: "verified" },
    ], "2026-12-03");
    expect(result.today).toHaveLength(1);
  });

  it("identifies unmet activity dependencies", () => {
    expect(
      missingDependencies(
        ["a", "b"],
        [
          { id: "a", status: "completed" },
          { id: "b", status: "in_progress" },
        ],
      ),
    ).toEqual(["b"]);
  });
});
