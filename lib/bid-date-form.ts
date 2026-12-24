// What a firm can send when it adds or changes a date.

import * as z from "zod";
import { ALL_DATE_KINDS, isDay } from "@/lib/bid-dates";

const day = z.string().refine(isDay);

export const DateSchema = z.object({
  kind: z.enum(ALL_DATE_KINDS),
  label: z.string().trim().max(120).optional(),
  on_date: day.nullable(),
  end_date: day.nullable().optional(),
  at_time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable()
    .optional(),
  must_attend: z.boolean().optional(),
  amount: z.number().min(0).max(1e9).nullable().optional(),
});

/** Several new dates at once. Eight is more than the form for a won job has. */
export const DatesSchema = z.object({
  dates: z.array(DateSchema).min(1).max(8),
});

/** A date to tick off, take off, or change. */
export const DateChangeSchema = DateSchema.partial().extend({
  done: z.boolean().optional(),
});

/** What's wrong with a new date, in words for the firm, or null. */
export function dateProblem(d: z.infer<typeof DateSchema>): string | null {
  if (!d.on_date) return "Pick a date.";
  if (d.kind === "other" && !d.label) return "Say what the date is for.";
  return null;
}
