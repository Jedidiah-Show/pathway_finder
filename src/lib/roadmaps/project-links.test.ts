import { describe, expect, it } from "vitest";
import { groupActivityIdsByWeeklyProject } from "./project-links";

describe("daily activity project links", () => {
  it("groups activity IDs by their template weekly objective", () => {
    expect(groupActivityIdsByWeeklyProject({
      templateId: "template-1",
      activities: [
        { day_number: 1, objective_id: "week-a" },
        { day_number: 2, objective_id: "week-a" },
        { day_number: 8, objective_id: "week-b" },
      ],
      objectives: [
        { id: "week-a", week_number: 1 },
        { id: "week-b", week_number: 2 },
      ],
    })).toEqual(new Map([
      [1, ["template-template-1-day-1", "template-template-1-day-2"]],
      [2, ["template-template-1-day-8"]],
    ]));
  });

  it("rejects activities without an objective mapping", () => {
    expect(() => groupActivityIdsByWeeklyProject({
      templateId: "template-1",
      activities: [{ day_number: 1, objective_id: "missing" }],
      objectives: [],
    })).toThrow("Daily activity 1 has no matching weekly objective.");
  });

  it("rejects duplicate day IDs that would make activity links ambiguous", () => {
    expect(() => groupActivityIdsByWeeklyProject({
      templateId: "template-1",
      activities: [
        { day_number: 1, objective_id: "week-a" },
        { day_number: 1, objective_id: "week-b" },
      ],
      objectives: [
        { id: "week-a", week_number: 1 },
        { id: "week-b", week_number: 2 },
      ],
    })).toThrow("Daily activity day number 1 is not unique.");
  });
});
