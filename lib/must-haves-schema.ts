// What the AI returns for something a tender says a firm must already have.

import * as z from "zod";
import { MUST_HAVE_KINDS } from "@/lib/must-haves";

export const MustHaveSchema = z.object({
  kind: z.enum(MUST_HAVE_KINDS),
  amount: z
    .number()
    .nullable()
    .describe("smallest cover or turnover accepted, in pounds, else null"),
  names: z
    .array(z.string())
    .describe("for accreditation: the names, any one of which is enough"),
  or_equivalent: z.boolean(),
  can_get_later: z
    .boolean()
    .describe(
      "true only if the tender says a bidder without it may promise to have it before the contract starts",
    ),
  label: z.string().describe("what is needed, in at most 12 plain words"),
});
