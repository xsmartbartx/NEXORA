-- A lead that bought. "Qualified" was the furthest a lead could get.
ALTER TABLE "growth_leads" DROP CONSTRAINT "growth_leads_stage_chk";
--> statement-breakpoint
ALTER TABLE "growth_leads" ADD CONSTRAINT "growth_leads_stage_chk"
  CHECK ("growth_leads"."stage" in ('new', 'contacted', 'qualified', 'customer', 'disqualified'));
