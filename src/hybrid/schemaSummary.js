// src/hybrid/schemaSummary.js
// Complete schema summary for full database support

export const schemaSummary = `
====================================================
DATABASE SCHEMA SUMMARY (PostgreSQL - Xite)
====================================================

ONLY THE FOLLOWING TABLES ARE ALLOWED IN LLM SQL:
"Program", "Cohort", "Faculty", "AcademicPartner", "Enterprise",
"List", "CohortBranding", "CohortMediaSection", "ContentColorsBlock",
"CohortSectionMicrositeSection", "CohortOverviewSection", "CohortBenefitsSection",
"CohortCurriculumSection", "CohortCurriculumItem", "CohortBenefitsItem",
"CohortTestimonialSection", "CohortTestimonialItem", "CohortWhoShouldApplySection",
"DesignCohortCurriculumSection", "DesignCohortCurriculumSectionItem",
"DesignCohortCurriculumObjective", "DesignCohortCurriculumSession",
"CohortStatisticsSection", "CohortStatisticsWorkExperienceItem",
"CohortStatisticsIndustryItem", "CohortStatisticsDesignationItem",
"CohortStatisticsCompanyItem", "CohortFacultySection", "CohortFacultySectionItem",
"CohortIndustryExpertsSection", "CohortIndustryExpertsSectionItem",
"CohortCertificationSection", "CohortGenericSection", "CohortSectionOrder",
"MicrositePages", "ContentListBlock", "ContentListItem", "ContentActionBlock",
"CohortFee", "Currency", "FacultySubjectArea", "FacultySubSubjectArea", "FacultyCode",
"_CohortToCohortFee" (junction table for many-to-many relationship)

Do NOT generate SQL for any other tables.

====================================================
ENUMS (CASE SENSITIVE - MUST CAST)
====================================================

Program.status (ProgramStatus):
  'DRAFT', 'ACTIVE', 'INACTIVE'
  Usage: "Program"."status" = 'ACTIVE'::"ProgramStatus"

Program.type (ProgramType):
  'OPEN', 'CUSTOM', 'EXTERNAL'
  Usage: "Program"."type" = 'OPEN'::"ProgramType"

Cohort.status (WorkStatus):
  'DRAFT', 'PLANNING', 'ACTIVE', 'ARCHIVED'
  Usage: "Cohort"."status" = 'ACTIVE'::"WorkStatus"

Faculty.faculty_type (FacultyType):
  'PROFESSOR_TIER_1', 'PROFESSOR_TIER_2', 'PROFESSOR_TIER_3', 'COACH', 'SUCCESS_COACH'
  Usage: "Faculty"."faculty_type" = 'PROFESSOR_TIER_1'::"FacultyType"

SectionWidth:
  'center', 'full'
  Usage: "CohortOverviewSection"."section_width" = 'center'::"SectionWidth"

BannerImagePosition:
  'top', 'bottom', 'center', 'left', 'right'
  Usage: "CohortGenericSection"."banner_image_position" = 'top'::"BannerImagePosition"

CohortSectionType:
  'overview_section', 'benefits_section', 'design_curriculum_section',
  'faculty_section', 'industry_experts_section', 'statistics_section',
  'certification_section', 'testimonial_section', 'who_should_apply_section', 'custom_section'
  Usage: "CohortSectionOrder"."section_type" = 'overview_section'::"CohortSectionType"

ContentActionBlockType:
  'primary', 'secondary', 'link'
  Usage: "ContentActionBlock"."target" = 'primary'::"ContentActionBlockType"

====================================================
TABLES & COLUMNS (QUERYABLE)
====================================================

Program(
  id, name, description, program_key, short_name,
  status, type, enterprise_id, academic_partner_id,
  created_at, updated_at
)

Cohort(
  id, status, name, description, start_date, end_date,
  location, format, duration, cohort_key, cohort_num,
  program_id, max_cohort_size,
  faculty_section_id, industry_experts_section_id,
  overview_section_id, benefits_section_id,
  curriculum_section_id, statistics_section_id,
  testimonial_section_id, microsite_section_id,
  media_section_id, certification_section_id,
  who_should_apply_section_id, design_curriculum_section_id,
  cohort_branding_id, created_at, updated_at
)

Faculty(
  id, name, preferred_name, title, email, phone,
  description, note, profile_image,
  academic_partner_id, faculty_type, faculty_code_id,
  facultySubjectAreaId, created_at, updated_at
)

AcademicPartner(
  id, name, display_name, description, logo_url, address,
  created_at, updated_at
)

Enterprise(
  id, name, description, note, address,
  created_at, updated_at
)

List(
  id, name, program_id, created_at, updated_at
)

CohortBranding(
  id, font_name, default_border_radius,
  primary_color_id, secondary_color_id, background_color_id,
  created_at, updated_at
)

CohortMediaSection(
  id, title, description, banner_image_url, banner_image_width,
  brochure_url, university_logo_url, university_logo_width,
  university_banner_url, university_banner_width,
  is_section_visible, created_at, updated_at
)

ContentColorsBlock(
  id, background_color, text_color, color_type,
  created_at, updated_at
)

CohortSectionMicrositeSection(
  id, title, description, custom_domain, cohort_enrollment_link,
  visibility_start_date, visibility_end_date,
  top_description, bottom_description, created_at, updated_at
)

CohortOverviewSection(
  id, title, description, top_description, bottom_description,
  is_section_visible, section_width, created_at, updated_at
)

CohortBenefitsSection(
  id, title, top_description, bottom_description,
  section_width, is_section_visible, created_at, updated_at
)

CohortBenefitsItem(
  id, title, description, icon_image_url,
  parent_section_id, top_description, bottom_description,
  created_at, updated_at
)

CohortCurriculumSection(
  id, title, top_description, bottom_description,
  section_width, is_section_visible, created_at, updated_at
)

CohortCurriculumItem(
  id, title, description, parent_section_id,
  created_at, updated_at
)

CohortTestimonialSection(
  id, title, description, top_description, bottom_description,
  is_section_visible, section_width, created_at, updated_at
)

CohortTestimonialItem(
  id, title, quote, user_image_url, user_name,
  user_designation, user_company, parent_section_id, position,
  created_at, updated_at
)

CohortWhoShouldApplySection(
  id, title, description, top_description, bottom_description,
  section_width, is_section_visible, created_at, updated_at
)

DesignCohortCurriculumSection(
  id, title, overview, top_description, bottom_description,
  is_section_visible, created_at, updated_at
)

DesignCohortCurriculumSectionItem(
  id, title, overview, position, parent_section_id,
  created_at, updated_at
)

DesignCohortCurriculumObjective(
  id, description, position, parent_section_id,
  designCohortCurriculumSessionId, created_at, updated_at
)

DesignCohortCurriculumSession(
  id, title, overview, position, parent_section_id,
  created_at, updated_at
)

CohortStatisticsSection(
  id, title, top_description, bottom_description,
  is_section_visible, section_width,
  work_experience_item_id, industry_item_id,
  designation_item_id, company_item_id, created_at, updated_at
)

CohortStatisticsWorkExperienceItem(
  id, title, description, chart_image_url,
  created_at, updated_at
)

CohortStatisticsIndustryItem(
  id, title, description, data_list_id, created_at, updated_at
)

CohortStatisticsDesignationItem(
  id, title, description, data_list_id, created_at, updated_at
)

CohortStatisticsCompanyItem(
  id, title, top_description, bottom_description,
  image_url, section_width, created_at, updated_at
)

CohortFacultySection(
  id, title, top_description, bottom_description,
  section_width, is_section_visible, created_at, updated_at
)

CohortFacultySectionItem(
  id, position, "facultyId", parent_section_id,
  created_at, updated_at
)

CohortIndustryExpertsSection(
  id, title, top_description, bottom_description,
  section_width, is_section_visible, created_at, updated_at
)

CohortIndustryExpertsSectionItem(
  id, position, "facultyId", parent_section_id,
  created_at, updated_at
)

CohortCertificationSection(
  id, title, top_description, bottom_description,
  certificate_image_url, is_section_visible, created_at, updated_at
)

CohortGenericSection(
  id, title, description, top_description, bottom_description,
  banner_image_url, banner_image_position,
  is_section_visible, cohort_id, created_at, updated_at
)

CohortSectionOrder(
  id, cohort_id, section_type, section_position, section_id,
  created_at, updated_at
)

MicrositePages(
  id, title, slug, content, is_active, parent_id,
  created_at, updated_at
)

ContentListBlock(
  id, title, description, created_at, updated_at
)

ContentListItem(
  id, title, description, contentListBlockId,
  created_at, updated_at
)

ContentActionBlock(
  id, title, text, url, target, created_at, updated_at
)

CohortFee(
  id, amount, currency_id, created_at, updated_at
)

Currency(
  id, name, symbol, code, created_at, updated_at
)

FacultySubjectArea(
  id, name, description, created_at, updated_at
)

FacultySubSubjectArea(
  id, name, description, subject_area_id, created_at, updated_at
)

FacultyCode(
  id, name, description, created_at, updated_at
)

====================================================
RELATIONSHIPS (FOR JOINS - CRITICAL)
====================================================

CORE RELATIONSHIPS:
Program → Cohort
  "Cohort"."program_id" = "Program"."id"
  A Program has many Cohorts.

Program → AcademicPartner
  "Program"."academic_partner_id" = "AcademicPartner"."id"

Program → Enterprise
  "Program"."enterprise_id" = "Enterprise"."id"

Cohort → Program (reverse)
  "Cohort"."program_id" = "Program"."id"

FACULTY RELATIONSHIPS:
Faculty → AcademicPartner
  "Faculty"."academic_partner_id" = "AcademicPartner"."id"

Faculty → FacultySubjectArea
  "Faculty"."facultySubjectAreaId" = "FacultySubjectArea"."id"

Faculty → FacultyCode
  "Faculty"."faculty_code_id" = "FacultyCode"."id"

FacultySubjectArea → FacultySubSubjectArea
  "FacultySubSubjectArea"."subject_area_id" = "FacultySubjectArea"."id"

COHORT SECTION RELATIONSHIPS:
Cohort → CohortOverviewSection
  "Cohort"."overview_section_id" = "CohortOverviewSection"."id"

Cohort → CohortBenefitsSection
  "Cohort"."benefits_section_id" = "CohortBenefitsSection"."id"

Cohort → CohortCurriculumSection
  "Cohort"."curriculum_section_id" = "CohortCurriculumSection"."id"

Cohort → CohortFacultySection
  "Cohort"."faculty_section_id" = "CohortFacultySection"."id"

Cohort → CohortIndustryExpertsSection
  "Cohort"."industry_experts_section_id" = "CohortIndustryExpertsSection"."id"

Cohort → CohortStatisticsSection
  "Cohort"."statistics_section_id" = "CohortStatisticsSection"."id"

Cohort → CohortTestimonialSection
  "Cohort"."testimonial_section_id" = "CohortTestimonialSection"."id"

Cohort → CohortCertificationSection
  "Cohort"."certification_section_id" = "CohortCertificationSection"."id"

Cohort → CohortWhoShouldApplySection
  "Cohort"."who_should_apply_section_id" = "CohortWhoShouldApplySection"."id"

Cohort → CohortMediaSection
  "Cohort"."media_section_id" = "CohortMediaSection"."id"

Cohort → CohortSectionMicrositeSection
  "Cohort"."microsite_section_id" = "CohortSectionMicrositeSection"."id"

Cohort → DesignCohortCurriculumSection
  "Cohort"."design_curriculum_section_id" = "DesignCohortCurriculumSection"."id"

Cohort → CohortBranding
  "Cohort"."cohort_branding_id" = "CohortBranding"."id"

Cohort → CohortGenericSection
  "CohortGenericSection"."cohort_id" = "Cohort"."id"

CURRICULUM ITEM RELATIONSHIPS:
CohortCurriculumSection → CohortCurriculumItem
  "CohortCurriculumItem"."parent_section_id" = "CohortCurriculumSection"."id"

CohortBenefitsSection → CohortBenefitsItem
  "CohortBenefitsItem"."parent_section_id" = "CohortBenefitsSection"."id"

CohortTestimonialSection → CohortTestimonialItem
  "CohortTestimonialItem"."parent_section_id" = "CohortTestimonialSection"."id"

DESIGN CURRICULUM RELATIONSHIPS:
DesignCohortCurriculumSection → DesignCohortCurriculumSectionItem
  "DesignCohortCurriculumSectionItem"."parent_section_id" = "DesignCohortCurriculumSection"."id"

DesignCohortCurriculumSectionItem → DesignCohortCurriculumSession
  "DesignCohortCurriculumSession"."parent_section_id" = "DesignCohortCurriculumSectionItem"."id"

DesignCohortCurriculumSession → DesignCohortCurriculumObjective
  "DesignCohortCurriculumObjective"."designCohortCurriculumSessionId" = "DesignCohortCurriculumSession"."id"

DesignCohortCurriculumSectionItem → DesignCohortCurriculumObjective
  "DesignCohortCurriculumObjective"."parent_section_id" = "DesignCohortCurriculumSectionItem"."id"

FACULTY SECTION RELATIONSHIPS:
CohortFacultySection → CohortFacultySectionItem
  "CohortFacultySectionItem"."parent_section_id" = "CohortFacultySection"."id"

CohortFacultySectionItem → Faculty
  "CohortFacultySectionItem"."facultyId" = "Faculty"."id"

CohortIndustryExpertsSection → CohortIndustryExpertsSectionItem
  "CohortIndustryExpertsSectionItem"."parent_section_id" = "CohortIndustryExpertsSection"."id"

CohortIndustryExpertsSectionItem → Faculty
  "CohortIndustryExpertsSectionItem"."facultyId" = "Faculty"."id"

STATISTICS RELATIONSHIPS:
CohortStatisticsSection → CohortStatisticsIndustryItem
  "CohortStatisticsSection"."industry_item_id" = "CohortStatisticsIndustryItem"."id"

CohortStatisticsSection → CohortStatisticsDesignationItem
  "CohortStatisticsSection"."designation_item_id" = "CohortStatisticsDesignationItem"."id"

CohortStatisticsIndustryItem → ContentListBlock
  "CohortStatisticsIndustryItem"."data_list_id" = "ContentListBlock"."id"

CohortStatisticsDesignationItem → ContentListBlock
  "CohortStatisticsDesignationItem"."data_list_id" = "ContentListBlock"."id"

ContentListBlock → ContentListItem
  "ContentListItem"."contentListBlockId" = "ContentListBlock"."id"

MICROSITE RELATIONSHIPS:
CohortSectionMicrositeSection → MicrositePages
  "MicrositePages"."parent_id" = "CohortSectionMicrositeSection"."id"

FINANCIAL RELATIONSHIPS:
CohortFee → Currency
  "CohortFee"."currency_id" = "Currency"."id"

CohortFee ↔ Cohort (many-to-many via junction table)
  Junction table: "_CohortToCohortFee"
  Junction table columns: "A" (Cohort id), "B" (CohortFee id)
  
  CORRECT JOIN syntax:
  FROM "CohortFee"
  JOIN "_CohortToCohortFee" ON "_CohortToCohortFee"."B" = "CohortFee"."id"
  JOIN "Cohort" ON "_CohortToCohortFee"."A" = "Cohort"."id"
  JOIN "Program" ON "Cohort"."program_id" = "Program"."id"
  
  ❌ WRONG: JOIN "CohortFee" ON "Cohort"."id" = "CohortFee"."id"
  ✅ CORRECT: Use the junction table "_CohortToCohortFee"

OTHER RELATIONSHIPS:
List → Program
  "List"."program_id" = "Program"."id"

CohortBranding → ContentColorsBlock
  "CohortBranding"."primary_color_id" = "ContentColorsBlock"."id"
  "CohortBranding"."secondary_color_id" = "ContentColorsBlock"."id"
  "CohortBranding"."background_color_id" = "ContentColorsBlock"."id"

CohortSectionOrder → Cohort
  "CohortSectionOrder"."cohort_id" = "Cohort"."id"

====================================================
SQL RULES FOR LLM
====================================================

1. USE EXACT TABLE NAMES (NO PLURALS)
   ✅ "Program"   ❌ "Programs" / "program" / "programs"

2. USE EXACT COLUMN NAMES AS LISTED (case-sensitive)

3. USE EXACT ENUM VALUES WITH PROPER CASTING
   Always cast: 'ACTIVE'::"ProgramStatus"

4. ALWAYS WRAP IDENTIFIERS WITH DOUBLE QUOTES
   Tables: "Program", "Cohort"
   Columns: "name", "program_id", "facultyId"

5. ONLY GENERATE SELECT STATEMENTS
   No INSERT, UPDATE, DELETE, DROP, etc.

6. DO NOT INVENT TABLES, COLUMNS, ENUMS, OR RELATIONSHIPS

7. FOR MANY-TO-MANY (CohortFee ↔ Cohort):
   MUST use the junction table "_CohortToCohortFee"
   Example:
   SELECT "Program"."name" AS "program_name", 
          "Cohort"."name" AS "cohort_name",
          "CohortFee"."amount",
          "Currency"."code" AS "currency_code"
   FROM "CohortFee"
   JOIN "_CohortToCohortFee" ON "_CohortToCohortFee"."B" = "CohortFee"."id"
   JOIN "Cohort" ON "_CohortToCohortFee"."A" = "Cohort"."id"
   JOIN "Program" ON "Cohort"."program_id" = "Program"."id"
   JOIN "Currency" ON "CohortFee"."currency_id" = "Currency"."id"

====================================================
IDENTIFIERS REQUIRED (MANDATORY - NO EXCEPTIONS)
====================================================

CRITICAL RULE: Even when user asks for ONLY:
- Counts ("how many", "number of")
- Dates ("start date", "end date", "when")
- Single fields (status, type, amount, description)
- Aggregations (sum, average, max, min)

YOU MUST ALWAYS include the identifier field in SELECT:

For Programs:
  - ALWAYS: "Program"."name" AS "program_name"
  - Even for: "how many programs", "program status", "program dates"

For Cohorts:
  - ALWAYS: "Cohort"."name" AS "cohort_name"
  - If joined with Program: also "Program"."name" AS "program_name"
  - Even for: "cohort start dates", "how many cohorts", "cohort status"

For Faculty:
  - ALWAYS: "Faculty"."name" AS "faculty_name"
  - Include "Faculty"."title" if available
  - Even for: "faculty count", "faculty type"

For Academic Partners:
  - ALWAYS: "AcademicPartner"."name" AS "partner_name"
  - Even for: "partner count"

For Enterprises:
  - ALWAYS: "Enterprise"."name" AS "enterprise_name"
  - Even for: "enterprise count"

For Sections (all types):
  - ALWAYS: section "title" field
  - Include: "Cohort"."name" AS "cohort_name" if available
  - Include: "Program"."name" AS "program_name" if available
  - Even for: "section count", "section visibility"

For Lists:
  - ALWAYS: "List"."name" AS "list_name"
  - Even for: "list count"

For Currency:
  - ALWAYS: "Currency"."name" AS "currency_name" OR "Currency"."code" AS "currency_code"
  - Even for: "currency count"

For Fees:
  - ALWAYS: "Cohort"."name" AS "cohort_name" (via join)
  - Include: "Currency"."symbol" or "Currency"."code"
  - Even for: "fee amount", "total fees"

For Curriculum Items/Sessions:
  - ALWAYS: "title" field
  - Include: related cohort/program names if available
  - Even for: "curriculum count", "session count"

For Microsite Pages:
  - ALWAYS: "MicrositePages"."title" AS "page_title"
  - Include: related cohort/program names if available

EXAMPLES OF CORRECT SQL:

❌ WRONG (missing identifier):
  SELECT COUNT(*) FROM "Cohort"
  SELECT "start_date" FROM "Cohort"
  SELECT "status" FROM "Program"
  SELECT "amount" FROM "CohortFee"

✅ CORRECT (includes identifier):
  SELECT "Cohort"."name" AS "cohort_name", COUNT(*) AS "count" 
  FROM "Cohort" GROUP BY "Cohort"."name"
  
  SELECT "Cohort"."name" AS "cohort_name", "Cohort"."start_date" 
  FROM "Cohort"
  
  SELECT "Program"."name" AS "program_name", "Program"."status" 
  FROM "Program"
  
  SELECT "Cohort"."name" AS "cohort_name", "CohortFee"."amount", 
         "Currency"."symbol" AS "currency_symbol"
  FROM "CohortFee"
  JOIN "Cohort" ON ... 
  JOIN "Currency" ON "CohortFee"."currency_id" = "Currency"."id"

====================================================
DOMAIN INTERPRETATION RULES (CRITICAL)
====================================================

1. PROGRAM vs COHORT INTERCHANGEABLE USAGE
==========================================
Users may refer to "program" when they mean "cohort" and vice versa.
Interpret based on context:

- "upcoming programs" → Usually means Cohorts with start_date >= NOW()
- "programs starting soon" → Cohorts with start_date >= NOW()
- "active programs" → Programs with status = 'ACTIVE'::"ProgramStatus"
- "planning programs" → Programs that have Cohorts with status = 'PLANNING'::"WorkStatus"
- "next cohort for Cornell" → Cohorts where Program.academic_partner matches Cornell

When in doubt, check both Program and Cohort tables.

2. PROGRAM STATUS VS COHORT STATUS
===================================
Programs have: DRAFT, ACTIVE, INACTIVE
Cohorts have: DRAFT, PLANNING, ACTIVE, ARCHIVED

- "programs in planning stage" → Programs with Cohorts where status = 'PLANNING'::"WorkStatus"
- "active programs" → Programs where status = 'ACTIVE'::"ProgramStatus"
- "active cohorts" → Cohorts where status = 'ACTIVE'::"WorkStatus"

3. UPCOMING PROGRAMS/COHORTS
=============================
- "upcoming programs" → Cohorts with start_date >= NOW()
- "upcoming cohorts" → Cohorts with start_date >= NOW()
- "next cohort" → Cohorts with start_date >= NOW() ORDER BY start_date LIMIT 1
- "programs starting soon" → Cohorts with start_date >= NOW()

4. COUNT QUESTIONS (MUST INCLUDE IDENTIFIERS)
==============================================
When user asks "how many", "number of", "count of":
- Use COUNT() or COUNT(*)
- BUT ALWAYS include the entity's identifier in SELECT
- Use GROUP BY if counting by category

Examples:
- "How many cohorts?" → 
  SELECT "Cohort"."name" AS "cohort_name", COUNT(*) AS "count"
  FROM "Cohort" GROUP BY "Cohort"."name"
  
- "How many programs per partner?" → 
  SELECT "AcademicPartner"."name" AS "partner_name", 
         COUNT("Program"."id") AS "program_count"
  FROM "Program"
  JOIN "AcademicPartner" ON "Program"."academic_partner_id" = "AcademicPartner"."id"
  GROUP BY "AcademicPartner"."name"

5. DATE QUESTIONS (MUST INCLUDE IDENTIFIERS)
=============================================
When user asks about dates ("start date", "end date", "when"):
- Include the date field requested
- BUT ALWAYS include the entity's identifier
- Format dates appropriately
- CRITICAL: PostgreSQL requires explicit type casting for date comparisons

DATE TYPE CASTING (REQUIRED):
- When comparing dates with string literals, you MUST cast the string to date:
  WHERE "Cohort"."start_date" = '2026-02-21'::date
  WHERE "Cohort"."start_date" >= '2026-01-01'::date
  WHERE "Cohort"."end_date" <= '2026-12-31'::date
- When comparing with NOW(), cast to date if needed:
  WHERE "Cohort"."start_date" >= NOW()::date
  WHERE "Cohort"."start_date" >= CURRENT_DATE

Examples:
- "Start dates of cohorts" → 
  SELECT "Cohort"."name" AS "cohort_name", "Cohort"."start_date"
  FROM "Cohort"
  
- "When does Cornell program start?" → 
  SELECT "Program"."name" AS "program_name", "Cohort"."start_date"
  FROM "Program"
  JOIN "Cohort" ON "Cohort"."program_id" = "Program"."id"
  WHERE "Program"."name" ILIKE '%Cornell%'
  ORDER BY "Cohort"."start_date" LIMIT 1

- "Which program has the start date 21 Feb 2026" →
  SELECT "Program"."name" AS "program_name", "Cohort"."start_date"
  FROM "Program"
  JOIN "Cohort" ON "Cohort"."program_id" = "Program"."id"
  WHERE "Cohort"."start_date" = '2026-02-21'::date

6. DEEP QUERIES (CURRICULUM, SESSIONS, FACULTY)
================================================
For queries about curriculum items, sessions, or faculty in programs:

- "session in program" → Join through:
  DesignCohortCurriculumSection → DesignCohortCurriculumSectionItem → 
  DesignCohortCurriculumSession → Cohort → Program
  
- "faculty teaching in program" → Join through:
  CohortFacultySectionItem → Faculty → Cohort → Program
  OR
  CohortIndustryExpertsSectionItem → Faculty → Cohort → Program

- "curriculum items in program" → Join through:
  CohortCurriculumItem → CohortCurriculumSection → Cohort → Program

7. FUZZY TEXT MATCHING
======================
Use ILIKE '%keyword%' for:
- Program names, cohort names, faculty names
- Section titles, curriculum item titles
- Academic partner names
- Any text field where user might use abbreviations or typos

Example:
  WHERE "Program"."name" ILIKE '%cornell%'
     OR "Program"."short_name" ILIKE '%cornell%'
     OR "Program"."description" ILIKE '%cornell%'

8. CONTENT SEARCH (DEEP)
========================
For queries like "mentioned in" or "contains text":
- Search in: description, content, title fields
- Use ILIKE across multiple tables if needed
- Join through relationships to find the program/cohort

Example: "Campus Immersion at Oxford" mentioned:
  Search in: Program.description, Cohort.description, 
  CohortGenericSection.description, MicrositePages.content, etc.

====================================================
END OF SCHEMA SUMMARY
====================================================
`;
