/** Sharing a bid between colleagues, and signing answers off before it's sent. */
import { describe, expect, it } from "vitest";
import {
  nameOf,
  namePeople,
  needsSignOff,
  tasksLine,
  teamStatus,
  type BidTeam,
} from "@/lib/bid-team";
import { checkBeforeSending } from "@/lib/send-check";

const team = (over: Partial<BidTeam> = {}): BidTeam => ({
  me: "sam",
  people: [
    { id: "sam", name: "Sam" },
    { id: "priya", name: "Priya" },
  ],
  checker: "priya",
  canChangeChecker: true,
  ...over,
});

describe("what colleagues are called", () => {
  it("makes a name from the email address", () => {
    expect(
      namePeople([
        { user_id: "1", email: "priya.shah@example.com" },
        { user_id: "2", email: "dave@example.com" },
      ]).map((p) => p.name),
    ).toEqual(["Priya Shah", "Dave"]);
  });

  it("keeps the whole address when two would look the same", () => {
    expect(
      namePeople([
        { user_id: "1", email: "tom.lee@a.com" },
        { user_id: "2", email: "tom-lee@b.com" },
        { user_id: "3", email: "_@b.com" },
      ]).map((p) => p.name),
    ).toEqual(["tom.lee@a.com", "tom-lee@b.com", "_@b.com"]);
  });

  it("names nobody who has left the firm", () => {
    expect(nameOf(team(), "sam")).toBe("you");
    expect(nameOf(team(), "gone")).toBeNull();
    expect(nameOf(null, "sam")).toBeNull();
  });
});

describe("signing off", () => {
  const done = { answer_status: "approved" };
  const signed = { ...done, signed_off_at: "2026-12-25T10:00:00Z" };

  it("waits only when someone checks the bid", () => {
    expect(needsSignOff(done, "priya")).toBe(true);
    expect(needsSignOff(signed, "priya")).toBe(false);
    expect(needsSignOff(done, null)).toBe(false);
    expect(needsSignOff({ answer_status: "drafted" }, "priya")).toBe(false);
  });

  it("says who has the answer now", () => {
    expect(teamStatus(done, team())?.label).toBe("Being checked");
    expect(teamStatus(done, team({ me: "priya" }))?.label).toBe(
      "For you to check",
    );
    expect(teamStatus(signed, team())?.label).toBe("Signed off");
    expect(
      teamStatus({ answer_status: "drafted", sent_back_note: "Dates" }, team())
        ?.label,
    ).toBe("Sent back");
  });

  it("changes nothing for a firm of one, or a bid nobody checks", () => {
    expect(teamStatus(done, null)).toBeNull();
    expect(teamStatus(done, team({ checker: null }))).toBeNull();
  });

  it("holds up the document to send", () => {
    const row = {
      question_text: "How?",
      question_class: "question",
      is_mandatory: false,
      ai_draft: "Carefully.",
    };
    const waiting = { ...row, ...done };
    const rows = [waiting, { ...row, ...signed }];
    expect(checkBeforeSending(rows, "priya").unsigned).toEqual([waiting]);
    expect(checkBeforeSending(rows, null).unsigned).toEqual([]);

    const back = { ...row, answer_status: "drafted", sent_back_note: "Dates" };
    const check = checkBeforeSending([back], "priya");
    expect(check.unsigned).toEqual([back]);
    expect(check.leftOut).toEqual([]);
    expect(checkBeforeSending([back], null).leftOut).toEqual([back]);
  });
});

it("says what someone has to do", () => {
  expect(tasksLine(0, 0)).toBeNull();
  expect(tasksLine(1, 0)).toBe("You have 1 answer to write");
  expect(tasksLine(0, 2)).toBe("You have 2 answers to check");
  expect(tasksLine(3, 2)).toBe("You have 3 answers to write and 2 to check");
});
