import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { getRequestOrgId } from "@/lib/org";
import { readOrgProfile, upsertOrgProfile } from "@/lib/procurement/data";
import { canLookUpCompanies } from "@/lib/research/registers";
import { normaliseInsurance } from "@/lib/procurement/types";

// One line of cover: a plain number (the pre-070 shape older clients still
// send) or the structured {amount, insurer?, policy_number?, expires_at?}
// object. Saves go through normaliseInsurance, so storage converges on the
// object shape either way.
const InsuranceLineSchema = z
  .union([
    z.number(),
    z.object({
      amount: z.number().nullable().optional(),
      insurer: z.string().optional(),
      policy_number: z.string().optional(),
      expires_at: z.string().optional(),
    }),
  ])
  .nullable()
  .optional();

const InsuranceSchema = z
  .object({
    professional_indemnity: InsuranceLineSchema,
    public_liability: InsuranceLineSchema,
    employers_liability: InsuranceLineSchema,
  })
  .nullable()
  .optional();

const AddressSchema = z
  .object({
    line1: z.string().nullable().optional(),
    line2: z.string().nullable().optional(),
    city: z.string().nullable().optional(),
    postcode: z.string().nullable().optional(),
    country: z.string().nullable().optional(),
  })
  .nullable()
  .optional();

const KeyPersonSchema = z.object({
  name: z.string().min(1),
  role: z.string().min(1),
  bio: z.string().nullable().optional(),
});

const FrameworkSchema = z.object({
  name: z.string().min(1),
  reference: z.string().nullable().optional(),
  expires_at: z.string().nullable().optional(),
});

const PolicySchema = z.object({
  name: z.string().min(1),
  last_reviewed: z.string().nullable().optional(),
  document_id: z.string().nullable().optional(),
});

const ApprovalSchema = z.object({
  manufacturer: z.string().trim().min(1).max(120),
  system: z.string().trim().max(200).nullable().optional(),
  expires_at: z.string().nullable().optional(),
});

const ProfileSchema = z.object({
  name: z.string().min(1),
  organisation_type: z.string().optional(),
  sectors: z.array(z.string()).default([]),
  services: z.array(z.string()).default([]),
  keywords: z.array(z.string()).default([]),
  cpv_codes: z.array(z.string()).default([]),
  regions: z.array(z.string()).default([]),
  certifications: z.array(z.string()).default([]),
  accreditations: z.array(z.string()).default([]),
  insurance: InsuranceSchema,
  min_contract_value: z.number().nullable().optional(),
  max_contract_value: z.number().nullable().optional(),
  preferred_buyers: z.array(z.string()).default([]),
  excluded_buyers: z.array(z.string()).default([]),
  excluded_keywords: z.array(z.string()).default([]),
  // Buildout (migration 053)
  company_size_band: z.string().nullable().optional(),
  annual_turnover: z.number().nullable().optional(),
  year_established: z.number().int().nullable().optional(),
  delivery_models: z.array(z.string()).default([]),
  social_value: z.array(z.string()).default([]),
  // Grant eligibility (migration 059)
  legal_form: z.string().nullable().optional(),
  is_registered_charity: z.boolean().nullable().optional(),
  charity_number: z.string().nullable().optional(),
  company_number: z.string().nullable().optional(),
  match_funding_capacity: z.number().nullable().optional(),
  beneficiaries: z.array(z.string()).default([]),
  grant_themes: z.array(z.string()).default([]),
  // Business credentials (migration 070)
  website: z.string().nullable().optional(),
  vat_number: z.string().nullable().optional(),
  registered_address: AddressSchema,
  incorporation_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD")
    .nullable()
    .optional(),
  sic_codes: z.array(z.string()).default([]),
  trading_names: z.array(z.string()).default([]),
  employee_count: z.number().int().min(0).nullable().optional(),
  key_people: z.array(KeyPersonSchema).default([]),
  memberships: z.array(z.string()).default([]),
  frameworks: z.array(FrameworkSchema).default([]),
  policies: z.array(PolicySchema).default([]),
  manufacturer_approvals: z.array(ApprovalSchema).max(30).optional(),
  carbon_reduction_plan: z.boolean().nullable().optional(),
});

export async function GET() {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ profile: null });
  }

  try {
    const profile = await readOrgProfile(orgId);
    return NextResponse.json({ profile, canLookUp: canLookUpCompanies() });
  } catch (error) {
    console.error("[profile]", error);
    return NextResponse.json(
      { error: "We couldn't load your details. Try again in a minute." },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }

  try {
    const body = await request.json();
    const parsed = ProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Something you typed can’t be saved. Check it and try again.",
          details: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const profile = await upsertOrgProfile(orgId, {
      ...parsed.data,
      organisation_type: parsed.data.organisation_type ?? null,
      min_contract_value: parsed.data.min_contract_value ?? null,
      max_contract_value: parsed.data.max_contract_value ?? null,
      // Stores the structured shape whichever era the client sent.
      insurance: normaliseInsurance(parsed.data.insurance),
      company_size_band: parsed.data.company_size_band ?? null,
      annual_turnover: parsed.data.annual_turnover ?? null,
      year_established: parsed.data.year_established ?? null,
      legal_form: parsed.data.legal_form ?? null,
      is_registered_charity: parsed.data.is_registered_charity ?? null,
      charity_number: parsed.data.charity_number ?? null,
      company_number: parsed.data.company_number ?? null,
      match_funding_capacity: parsed.data.match_funding_capacity ?? null,
      website: parsed.data.website ?? null,
      vat_number: parsed.data.vat_number ?? null,
      registered_address: parsed.data.registered_address ?? null,
      incorporation_date: parsed.data.incorporation_date ?? null,
      employee_count: parsed.data.employee_count ?? null,
      carbon_reduction_plan: parsed.data.carbon_reduction_plan ?? null,
    });

    return NextResponse.json({ profile });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
