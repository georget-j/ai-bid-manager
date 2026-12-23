/**
 * The roofing preset: it recognises the questions real buyers ask, fills only
 * the gaps, and survives the tender being read again.
 */

import { describe, expect, it } from "vitest";
import { planQuestions } from "@/lib/opportunity-questions";
import { buildUserPrompt } from "@/lib/prompts";
import {
  answerGuide,
  isRoofingTender,
  missingPresetQuestions,
  PRESET_SOURCE,
  presetSectionFor,
  ROOFING_PRESET,
} from "@/lib/response-preset";

const about = (text: string) => presetSectionFor(text)?.id ?? null;
const question = (question_text: string) => ({
  question_text,
  question_class: "question",
});
const savedPreset = () =>
  missingPresetQuestions([]).map((q, i) => ({
    ...q,
    id: String(i),
    ai_draft: null,
    answer_status: "unanswered",
  }));

describe("which heading a buyer's question belongs to", () => {
  // Reworded from published roofing tenders. See docs/ROOFING_PRESET.md.
  it.each([
    ["Describe the approach you will use to deliver the roof works.", "method"],
    [
      "Provide three case studies of completed projects comparable in size and complexity, with client referee details.",
      "experience",
    ],
    [
      "Provide an organisation chart and CVs for the project team, with their roles and responsibilities.",
      "team",
    ],
    [
      "Provide an outline delivery programme with key dates and milestones, including scaffold erection and strip of the roof.",
      "programme",
    ],
    [
      "Explain your approach to health and safety and how you ensure the safety of people on your sites.",
      "health-safety",
    ],
    [
      "How will you manage the safety of employees, sub-contractors and other building users?",
      "health-safety",
    ],
    [
      "Identify the key project risks and how you will address them. Provide a risk register.",
      "risks",
    ],
    [
      "How will you communicate with residents and give them safe access?",
      "occupants",
    ],
    ["Describe your waste management and recycling methods.", "environment"],
    ["What social value will you deliver for the community?", "social-value"],
    [
      "What warranty do you give on materials and workmanship, and what aftercare?",
      "materials",
    ],
    [
      "How will you get it right first time, with no defects at handover?",
      "quality",
    ],
  ])("%s", (text, id) => expect(about(text)).toBe(id));

  it("leaves a question alone when it fits no heading", () => {
    expect(about("State your company registration number.")).toBeNull();
  });

  it("doesn't take a question for the introduction by accident", () => {
    expect(about("Provide an executive summary.")).toBe("introduction");
    expect(about("Describe your company's approach to safety.")).toBe(
      "health-safety",
    );
  });

  it("recognises its own headings", () => {
    for (const s of ROOFING_PRESET) expect(about(s.question)).toBe(s.id);
  });
});

describe("starting from the preset", () => {
  it("adds every heading once", () => {
    const all = missingPresetQuestions([]);
    expect(all).toHaveLength(ROOFING_PRESET.length);
    expect(missingPresetQuestions(all)).toEqual([]);
  });

  it("skips what the buyer already asks, but not what a form covers", () => {
    const missing = missingPresetQuestions([
      question("Describe your waste management and recycling methods."),
      {
        question_text: "Complete the health and safety form.",
        question_class: "requirement",
      },
    ]).map((q) => q.section_ref);
    expect(missing).not.toContain("Environment and waste");
    expect(missing).toContain("Health and safety");
  });

  it("is only for roofing tenders", () => {
    expect(isRoofingTender({ title: "Re-roofing of Block 4" })).toBe(true);
    expect(isRoofingTender({ title: "Flat Roof Replacement" })).toBe(true);
    expect(
      isRoofingTender({ title: "Works at Hall", cpv_codes: ["45261210"] }),
    ).toBe(true);
    expect(
      isRoofingTender({ title: "Proofreading", cpv_codes: ["79821100"] }),
    ).toBe(false);
  });
});

describe("reading the tender again", () => {
  it("keeps the headings, except one the buyer turns out to ask about", () => {
    const saved = savedPreset();
    const asked = {
      ...saved[0],
      ...question("Describe your waste management and recycling methods."),
      source_document: "tender.pdf",
    };
    const plan = planQuestions(saved, [asked]);
    const dropped = plan.deleteIds.map(
      (id) => saved.find((q) => q.id === id)!.section_ref,
    );
    expect(dropped).toEqual(["Environment and waste"]);
  });

  it("keeps an answered heading even then", () => {
    const saved = savedPreset().map((q) => ({ ...q, ai_draft: "Ours" }));
    const plan = planQuestions(saved, [
      { ...saved[0], ...question("Describe your recycling methods.") },
    ]);
    expect(plan.deleteIds).toEqual([]);
    expect(saved[0].source_document).toBe(PRESET_SOURCE);
  });
});

describe("the drafting prompt", () => {
  it("carries the points, and the buyer's word limit over ours", () => {
    const section = presetSectionFor("Describe your recycling methods.")!;
    const tender = { title: "Hall roof", description: "Slate, 200 m2" };
    const prompt = buildUserPrompt(
      "Q",
      [],
      undefined,
      answerGuide(section, tender),
    );
    expect(prompt).toContain("Slate, 200 m2");
    expect(prompt).toContain(section.cover[0]);
    expect(prompt).toContain(`about ${section.words} words`);
    expect(answerGuide(section, tender, true)).not.toContain(
      String(section.words),
    );
    expect(buildUserPrompt("Q", [])).not.toContain("strong answers");
  });
});
