/**
 * src/semantic/buildSemanticIndex.js
 *
 * Build semantic search index using pgvector + Gemini embeddings.
 *
 * Requirements:
 * - .env with GEMINI_API_KEY
 * - Prisma client at prisma/generated/prisma/index.js
 * - semantic_index table created in Postgres
 *
 * Run using:
 *   node src/semantic/buildSemanticIndex.js
 */

import pkg from "../../prisma/generated/prisma/index.js";
const { PrismaClient } = pkg;

import dotenv from "dotenv";
dotenv.config();

import { GoogleGenerativeAI } from "@google/generative-ai";

const prisma = new PrismaClient();
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

if (!GEMINI_API_KEY) {
  console.error("❌ ERROR: GEMINI_API_KEY missing in .env");
  process.exit(1);
}

console.log("🔑 Using Gemini API Key:", GEMINI_API_KEY.substring(0, 6) + "...");

// ----------------------------
// 1. GEMINI EMBEDDING FUNCTION
// ----------------------------

const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
const embeddingModel = genAI.getGenerativeModel({ model: "text-embedding-004" });

async function getEmbedding(text) {
  if (!text || text.trim() === "") {
    return new Array(768).fill(0);
  }

  try {
    const result = await embeddingModel.embedContent(text);
    return result.embedding.values;
  } catch (err) {
    console.error("❌ Embedding error:", err?.response?.data ?? err.message ?? err);
    throw err;
  }
}

// ------------------------------------------
// 2. Convert embedding → pgvector PG literal
// ------------------------------------------

function toPgVectorLiteral(arr) {
  return `[${arr.map((v) => Number(v)).join(",")}]`;
}

// ------------------------------------------
// 3. Check if item already indexed
// ------------------------------------------

async function alreadyIndexed(type, ref_id) {
  const rows = await prisma.$queryRawUnsafe(
    `SELECT 1 FROM semantic_index WHERE type = $1 AND ref_id = $2 LIMIT 1`,
    type,
    ref_id
  );
  return rows.length > 0;
}

// ------------------------------------------
// 4. Register embedding in DB
// ------------------------------------------

async function registerEmbedding(type, ref_id, content, embeddingArray) {
  // Escape vector literal
  const vectorLiteral = `'[${embeddingArray.join(",")}]'`;

  const sql = `
    INSERT INTO semantic_index (id, type, ref_id, content, embedding)
    VALUES (gen_random_uuid(), $1, $2, $3, ${vectorLiteral}::vector)
  `;

  await prisma.$executeRawUnsafe(sql, type, ref_id, content);
}


// ------------------------------------------
// 5. FETCHERS: Extract text from XIDE schema
// ------------------------------------------

const fetchers = [
  // ----------------------
  // Programs
  // ----------------------
  async function indexPrograms() {
    const items = [];
    const programs = await prisma.program.findMany({
      include: { academic_partner: true, enterprise: true },
    });

    for (const p of programs) {
      const content = [
        `Program: ${p.name}`,
        p.short_name ? `Short name: ${p.short_name}` : "",
        p.description ?? "",
        `Status: ${p.status}`,
        `Type: ${p.type}`,
        p.academic_partner?.name
          ? `Academic Partner: ${p.academic_partner.name}`
          : "",
        p.enterprise?.name ? `Enterprise: ${p.enterprise.name}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "program", ref_id: p.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohorts
  // ----------------------
  async function indexCohorts() {
    const items = [];
    const cohorts = await prisma.cohort.findMany({
      include: { program: { select: { name: true } } },
    });

    for (const c of cohorts) {
      const content = [
        `Cohort: ${c.name ?? c.cohort_key}`,
        c.description ?? "",
        c.location ?? "",
        c.format ?? "",
        c.program ? `Program: ${c.program.name}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort", ref_id: c.id, content });
    }
    return items;
  },

  // ----------------------
  // Faculty
  // ----------------------
  async function indexFaculty() {
    const items = [];
    const faculty = await prisma.faculty.findMany({
      include: { academic_partner: true },
    });

    for (const f of faculty) {
      const content = [
        `Faculty: ${f.name}`,
        f.title ?? "",
        f.description ?? "",
        f.academic_partner?.name
          ? `Academic Partner: ${f.academic_partner.name}`
          : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "faculty", ref_id: f.id, content });
    }
    return items;
  },

  // ----------------------
  // Academic Partners
  // ----------------------
  async function indexAcademicPartners() {
    const items = [];
    const partners = await prisma.academicPartner.findMany();

    for (const p of partners) {
      const content = [
        `Academic Partner: ${p.name}`,
        p.display_name ?? "",
        p.description ?? "",
        p.address ?? "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "academic_partner", ref_id: p.id, content });
    }
    return items;
  },

  // ----------------------
  // Enterprises
  // ----------------------
  async function indexEnterprises() {
    const items = [];
    const ents = await prisma.enterprise.findMany();

    for (const e of ents) {
      const content = [
        `Enterprise: ${e.name}`,
        e.description ?? "",
        e.note ?? "",
        e.address ?? "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "enterprise", ref_id: e.id, content });
    }
    return items;
  },

  // ----------------------
  // Microsite Pages
  // ----------------------
  async function indexMicrositePages() {
    const items = [];
    const pages = await prisma.micrositePages.findMany();

    for (const p of pages) {
      const content = [
        `Page: ${p.title}`,
        p.slug ?? "",
        p.content ?? "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "microsite_page", ref_id: p.id, content });
    }
    return items;
  },

  // ----------------------
  // Curriculum Items
  // ----------------------
  async function indexCurriculumItems() {
    const items = [];
    const rows = await prisma.cohortCurriculumItem.findMany({
      include: { parent_section: true },
    });

    for (const r of rows) {
      const content = [
        `Curriculum Item: ${r.title}`,
        r.description ?? "",
        r.parent_section
          ? `Parent Section: ${r.parent_section.title}`
          : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "curriculum_item", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Benefits
  // ----------------------
  async function indexBenefitsItems() {
    const items = [];
    const rows = await prisma.cohortBenefitsItem.findMany({
      include: { parent_section: true },
    });

    for (const r of rows) {
      const content = [
        `Benefit: ${r.title}`,
        r.description ?? "",
        r.icon_image_url ? `Icon: ${r.icon_image_url}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "benefit_item", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Testimonials
  // ----------------------
  async function indexTestimonialItems() {
    const items = [];
    const rows = await prisma.cohortTestimonialItem.findMany();

    for (const r of rows) {
      const content = [
        `Testimonial by ${r.user_name}`,
        r.quote ?? "",
        r.user_designation ?? "",
        r.user_company ?? "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "testimonial_item", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Content Lists
  // ----------------------
  async function indexContentLists() {
    const items = [];
    const lists = await prisma.contentListBlock.findMany({
      include: { items: true },
    });

    for (const l of lists) {
      const content = [
        `List: ${l.title}`,
        l.description ?? "",
        ...(l.items || []).map((it) => `${it.title}: ${it.description ?? ""}`),
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "content_list", ref_id: l.id, content });
    }
    return items;
  },

  // ----------------------
  // Generic sections
  // ----------------------
  async function indexGenericSections() {
    const items = [];
    const rows = await prisma.cohortGenericSection.findMany();

    for (const r of rows) {
      const content = [
        `Generic Section: ${r.title}`,
        r.description ?? "",
        r.top_description ?? "",
        r.bottom_description ?? "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "generic_section", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // List
  // ----------------------
  async function indexLists() {
    const items = [];
    const rows = await prisma.list.findMany({
      include: { Program: true },
    });

    for (const r of rows) {
      const content = [
        `List: ${r.name}`,
        r.Program ? `Program: ${r.Program.name}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "list", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohort Branding
  // ----------------------
  async function indexCohortBranding() {
    const items = [];
    const rows = await prisma.cohortBranding.findMany();

    for (const r of rows) {
      const content = [
        `Cohort Branding`,
        r.font_name ? `Font: ${r.font_name}` : "",
        `Default Border Radius: ${r.default_border_radius}`,
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort_branding", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohort Media Section
  // ----------------------
  async function indexCohortMediaSections() {
    const items = [];
    const rows = await prisma.cohortMediaSection.findMany();

    for (const r of rows) {
      const content = [
        `Media Section: ${r.title}`,
        r.description ?? "",
        r.banner_image_url ? `Banner: ${r.banner_image_url}` : "",
        r.brochure_url ? `Brochure: ${r.brochure_url}` : "",
        r.university_logo_url ? `University Logo: ${r.university_logo_url}` : "",
        r.university_banner_url ? `University Banner: ${r.university_banner_url}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort_media_section", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Content Colors Block
  // ----------------------
  async function indexContentColorsBlocks() {
    const items = [];
    const rows = await prisma.contentColorsBlock.findMany();

    for (const r of rows) {
      const content = [
        `Color Block`,
        r.background_color ? `Background: ${r.background_color}` : "",
        `Text Color: ${r.text_color}`,
        r.color_type ? `Color Type: ${r.color_type}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "content_colors_block", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohort Section Microsite Section
  // ----------------------
  async function indexCohortSectionMicrositeSections() {
    const items = [];
    const rows = await prisma.cohortSectionMicrositeSection.findMany();

    for (const r of rows) {
      const content = [
        `Microsite Section: ${r.title}`,
        r.description ?? "",
        r.custom_domain ? `Custom Domain: ${r.custom_domain}` : "",
        r.cohort_enrollment_link ? `Enrollment Link: ${r.cohort_enrollment_link}` : "",
        r.top_description ?? "",
        r.bottom_description ?? "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort_section_microsite_section", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohort Overview Section
  // ----------------------
  async function indexCohortOverviewSections() {
    const items = [];
    const rows = await prisma.cohortOverviewSection.findMany();

    for (const r of rows) {
      const content = [
        `Overview Section: ${r.title}`,
        r.description ?? "",
        r.top_description ?? "",
        r.bottom_description ?? "",
        r.section_width ? `Section Width: ${r.section_width}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort_overview_section", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohort Benefits Section
  // ----------------------
  async function indexCohortBenefitsSections() {
    const items = [];
    const rows = await prisma.cohortBenefitsSection.findMany();

    for (const r of rows) {
      const content = [
        `Benefits Section: ${r.title}`,
        r.top_description ?? "",
        r.bottom_description ?? "",
        r.section_width ? `Section Width: ${r.section_width}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort_benefits_section", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohort Curriculum Section
  // ----------------------
  async function indexCohortCurriculumSections() {
    const items = [];
    const rows = await prisma.cohortCurriculumSection.findMany();

    for (const r of rows) {
      const content = [
        `Curriculum Section: ${r.title}`,
        r.top_description ?? "",
        r.bottom_description ?? "",
        r.section_width ? `Section Width: ${r.section_width}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort_curriculum_section", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Design Cohort Curriculum Section
  // ----------------------
  async function indexDesignCohortCurriculumSections() {
    const items = [];
    const rows = await prisma.designCohortCurriculumSection.findMany();

    for (const r of rows) {
      const content = [
        `Design Curriculum Section: ${r.title}`,
        r.overview ?? "",
        r.top_description ?? "",
        r.bottom_description ?? "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "design_cohort_curriculum_section", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Design Cohort Curriculum Section Item
  // ----------------------
  async function indexDesignCohortCurriculumSectionItems() {
    const items = [];
    const rows = await prisma.designCohortCurriculumSectionItem.findMany({
      include: { parent_section: true },
    });

    for (const r of rows) {
      const content = [
        `Design Curriculum Item: ${r.title}`,
        r.overview ?? "",
        r.parent_section ? `Parent Section: ${r.parent_section.title}` : "",
        `Position: ${r.position}`,
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "design_cohort_curriculum_section_item", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Design Cohort Curriculum Objective
  // ----------------------
  async function indexDesignCohortCurriculumObjectives() {
    const items = [];
    const rows = await prisma.designCohortCurriculumObjective.findMany({
      include: {
        parent_section: true,
        DesignCohortCurriculumSession: true,
      },
    });

    for (const r of rows) {
      const content = [
        `Curriculum Objective: ${r.description}`,
        r.parent_section ? `Parent Section: ${r.parent_section.title}` : "",
        r.DesignCohortCurriculumSession
          ? `Session: ${r.DesignCohortCurriculumSession.title}`
          : "",
        `Position: ${r.position}`,
      ]
        .filter(Boolean)
        .join("\n");

      items.push({
        type: "design_cohort_curriculum_objective",
        ref_id: r.id,
        content,
      });
    }
    return items;
  },

  // ----------------------
  // Design Cohort Curriculum Session
  // ----------------------
  async function indexDesignCohortCurriculumSessions() {
    const items = [];
    const rows = await prisma.designCohortCurriculumSession.findMany({
      include: { parent_section: true },
    });

    for (const r of rows) {
      const content = [
        `Curriculum Session: ${r.title}`,
        r.overview ?? "",
        r.parent_section ? `Parent Section: ${r.parent_section.title}` : "",
        `Position: ${r.position}`,
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "design_cohort_curriculum_session", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohort Statistics Section
  // ----------------------
  async function indexCohortStatisticsSections() {
    const items = [];
    const rows = await prisma.cohortStatisticsSection.findMany();

    for (const r of rows) {
      const content = [
        `Statistics Section: ${r.title}`,
        r.top_description ?? "",
        r.bottom_description ?? "",
        r.section_width ? `Section Width: ${r.section_width}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort_statistics_section", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohort Statistics Work Experience Item
  // ----------------------
  async function indexCohortStatisticsWorkExperienceItems() {
    const items = [];
    const rows = await prisma.cohortStatisticsWorkExperienceItem.findMany();

    for (const r of rows) {
      const content = [
        `Work Experience Stat: ${r.title}`,
        r.description ?? "",
        r.chart_image_url ? `Chart: ${r.chart_image_url}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({
        type: "cohort_statistics_work_experience_item",
        ref_id: r.id,
        content,
      });
    }
    return items;
  },

  // ----------------------
  // Cohort Statistics Industry Item
  // ----------------------
  async function indexCohortStatisticsIndustryItems() {
    const items = [];
    const rows = await prisma.cohortStatisticsIndustryItem.findMany({
      include: { data_list: { include: { items: true } } },
    });

    for (const r of rows) {
      const content = [
        `Industry Stat: ${r.title}`,
        r.description ?? "",
        r.data_list
          ? `Data List: ${r.data_list.title} - ${r.data_list.description ?? ""}`
          : "",
        ...(r.data_list?.items || []).map(
          (it) => `  - ${it.title}: ${it.description ?? ""}`
        ),
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort_statistics_industry_item", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohort Statistics Designation Item
  // ----------------------
  async function indexCohortStatisticsDesignationItems() {
    const items = [];
    const rows = await prisma.cohortStatisticsDesignationItem.findMany({
      include: { data_list: { include: { items: true } } },
    });

    for (const r of rows) {
      const content = [
        `Designation Stat: ${r.title}`,
        r.description ?? "",
        r.data_list
          ? `Data List: ${r.data_list.title} - ${r.data_list.description ?? ""}`
          : "",
        ...(r.data_list?.items || []).map(
          (it) => `  - ${it.title}: ${it.description ?? ""}`
        ),
      ]
        .filter(Boolean)
        .join("\n");

      items.push({
        type: "cohort_statistics_designation_item",
        ref_id: r.id,
        content,
      });
    }
    return items;
  },

  // ----------------------
  // Cohort Statistics Company Item
  // ----------------------
  async function indexCohortStatisticsCompanyItems() {
    const items = [];
    const rows = await prisma.cohortStatisticsCompanyItem.findMany();

    for (const r of rows) {
      const content = [
        `Company Stat: ${r.title}`,
        r.top_description ?? "",
        r.bottom_description ?? "",
        r.image_url ? `Image: ${r.image_url}` : "",
        r.section_width ? `Section Width: ${r.section_width}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort_statistics_company_item", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohort Faculty Section
  // ----------------------
  async function indexCohortFacultySections() {
    const items = [];
    const rows = await prisma.cohortFacultySection.findMany();

    for (const r of rows) {
      const content = [
        `Faculty Section: ${r.title}`,
        r.top_description ?? "",
        r.bottom_description ?? "",
        r.section_width ? `Section Width: ${r.section_width}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort_faculty_section", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohort Faculty Section Item
  // ----------------------
  async function indexCohortFacultySectionItems() {
    const items = [];
    const rows = await prisma.cohortFacultySectionItem.findMany({
      include: {
        faculty: { include: { academic_partner: true } },
        parent_section: true,
      },
    });

    for (const r of rows) {
      const content = [
        `Faculty Section Item`,
        r.faculty ? `Faculty: ${r.faculty.name}` : "",
        r.faculty?.academic_partner
          ? `Academic Partner: ${r.faculty.academic_partner.name}`
          : "",
        r.parent_section ? `Parent Section: ${r.parent_section.title}` : "",
        `Position: ${r.position}`,
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort_faculty_section_item", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohort Industry Experts Section
  // ----------------------
  async function indexCohortIndustryExpertsSections() {
    const items = [];
    const rows = await prisma.cohortIndustryExpertsSection.findMany();

    for (const r of rows) {
      const content = [
        `Industry Experts Section: ${r.title}`,
        r.top_description ?? "",
        r.bottom_description ?? "",
        r.section_width ? `Section Width: ${r.section_width}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort_industry_experts_section", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohort Industry Experts Section Item
  // ----------------------
  async function indexCohortIndustryExpertsSectionItems() {
    const items = [];
    const rows = await prisma.cohortIndustryExpertsSectionItem.findMany({
      include: {
        faculty: { include: { academic_partner: true } },
        parent_section: true,
      },
    });

    for (const r of rows) {
      const content = [
        `Industry Expert Section Item`,
        r.faculty ? `Faculty: ${r.faculty.name}` : "",
        r.faculty?.academic_partner
          ? `Academic Partner: ${r.faculty.academic_partner.name}`
          : "",
        r.parent_section ? `Parent Section: ${r.parent_section.title}` : "",
        `Position: ${r.position}`,
      ]
        .filter(Boolean)
        .join("\n");

      items.push({
        type: "cohort_industry_experts_section_item",
        ref_id: r.id,
        content,
      });
    }
    return items;
  },

  // ----------------------
  // Cohort Certification Section
  // ----------------------
  async function indexCohortCertificationSections() {
    const items = [];
    const rows = await prisma.cohortCertificationSection.findMany();

    for (const r of rows) {
      const content = [
        `Certification Section: ${r.title}`,
        r.top_description ?? "",
        r.bottom_description ?? "",
        r.certificate_image_url ? `Certificate Image: ${r.certificate_image_url}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort_certification_section", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohort Testimonial Section
  // ----------------------
  async function indexCohortTestimonialSections() {
    const items = [];
    const rows = await prisma.cohortTestimonialSection.findMany();

    for (const r of rows) {
      const content = [
        `Testimonial Section: ${r.title}`,
        r.description ?? "",
        r.top_description ?? "",
        r.bottom_description ?? "",
        r.section_width ? `Section Width: ${r.section_width}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort_testimonial_section", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohort Who Should Apply Section
  // ----------------------
  async function indexCohortWhoShouldApplySections() {
    const items = [];
    const rows = await prisma.cohortWhoShouldApplySection.findMany();

    for (const r of rows) {
      const content = [
        `Who Should Apply Section: ${r.title}`,
        r.description ?? "",
        r.top_description ?? "",
        r.bottom_description ?? "",
        r.section_width ? `Section Width: ${r.section_width}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort_who_should_apply_section", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohort Section Order
  // ----------------------
  async function indexCohortSectionOrders() {
    const items = [];
    const rows = await prisma.cohortSectionOrder.findMany({
      include: { cohort: { include: { program: true } } },
    });

    for (const r of rows) {
      const content = [
        `Section Order`,
        r.cohort ? `Cohort: ${r.cohort.name ?? r.cohort.cohort_key}` : "",
        r.cohort?.program ? `Program: ${r.cohort.program.name}` : "",
        `Section Type: ${r.section_type}`,
        `Position: ${r.section_position}`,
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort_section_order", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Content Action Block
  // ----------------------
  async function indexContentActionBlocks() {
    const items = [];
    const rows = await prisma.contentActionBlock.findMany();

    for (const r of rows) {
      const content = [
        `Action Block: ${r.title}`,
        r.text ?? "",
        r.url ? `URL: ${r.url}` : "",
        r.target ? `Target: ${r.target}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "content_action_block", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Content List Item
  // ----------------------
  async function indexContentListItems() {
    const items = [];
    const rows = await prisma.contentListItem.findMany({
      include: { ContentListBlock: true },
    });

    for (const r of rows) {
      const content = [
        `List Item: ${r.title}`,
        r.description ?? "",
        r.ContentListBlock ? `List Block: ${r.ContentListBlock.title}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "content_list_item", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Cohort Fee
  // ----------------------
  async function indexCohortFees() {
    const items = [];
    const rows = await prisma.cohortFee.findMany({
      include: { currency: true, cohorts: { include: { program: true } } },
    });

    for (const r of rows) {
      const content = [
        `Cohort Fee`,
        `Amount: ${r.amount} ${r.currency?.symbol ?? r.currency?.code ?? ""}`,
        r.currency ? `Currency: ${r.currency.name} (${r.currency.code})` : "",
        ...(r.cohorts || []).map(
          (c) => `Cohort: ${c.name ?? c.cohort_key} - ${c.program?.name ?? ""}`
        ),
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "cohort_fee", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Currency
  // ----------------------
  async function indexCurrencies() {
    const items = [];
    const rows = await prisma.currency.findMany();

    for (const r of rows) {
      const content = [
        `Currency: ${r.name}`,
        `Symbol: ${r.symbol}`,
        `Code: ${r.code}`,
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "currency", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Faculty Subject Area
  // ----------------------
  async function indexFacultySubjectAreas() {
    const items = [];
    const rows = await prisma.facultySubjectArea.findMany({
      include: { sub_subject_areas: true },
    });

    for (const r of rows) {
      const content = [
        `Subject Area: ${r.name}`,
        r.description ?? "",
        ...(r.sub_subject_areas || []).map(
          (s) => `Sub-area: ${s.name} - ${s.description ?? ""}`
        ),
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "faculty_subject_area", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Faculty Sub Subject Area
  // ----------------------
  async function indexFacultySubSubjectAreas() {
    const items = [];
    const rows = await prisma.facultySubSubjectArea.findMany({
      include: { subject_area: true },
    });

    for (const r of rows) {
      const content = [
        `Sub Subject Area: ${r.name}`,
        r.description ?? "",
        r.subject_area ? `Subject Area: ${r.subject_area.name}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "faculty_sub_subject_area", ref_id: r.id, content });
    }
    return items;
  },

  // ----------------------
  // Faculty Code
  // ----------------------
  async function indexFacultyCodes() {
    const items = [];
    const rows = await prisma.facultyCode.findMany();

    for (const r of rows) {
      const content = [
        `Faculty Code: ${r.name}`,
        r.description ?? "",
      ]
        .filter(Boolean)
        .join("\n");

      items.push({ type: "faculty_code", ref_id: r.id, content });
    }
    return items;
  },
];

// ------------------------------------------
// 6. MASTER INDEXING FUNCTION
// ------------------------------------------

async function runIndexer({ batchSize = 6, forceReindex = false } = {}) {
  console.log("🚀 Starting semantic indexing...");

  for (const fetcher of fetchers) {
    const items = await fetcher();
    console.log(`📌 Fetcher returned ${items.length} items`);

    for (let i = 0; i < items.length; i += batchSize) {
      const batch = items.slice(i, i + batchSize);
      const embeddings = await Promise.all(
        batch.map((it) => getEmbedding(it.content))
      );

      for (let j = 0; j < batch.length; j++) {
        const it = batch[j];
        const emb = embeddings[j];

        try {
          const exists = await alreadyIndexed(it.type, it.ref_id);

          if (exists && !forceReindex) {
            console.log(`⏭ Skipping (already indexed) ${it.type} / ${it.ref_id}`);
            continue;
          }

          if (exists && forceReindex) {
            await prisma.$executeRawUnsafe(
              `DELETE FROM semantic_index WHERE type = $1 AND ref_id = $2`,
              it.type,
              it.ref_id
            );
          }

          await registerEmbedding(it.type, it.ref_id, it.content, emb);
          console.log(`✅ Indexed ${it.type} / ${it.ref_id}`);
        } catch (err) {
          console.error(`❌ Failed ${it.type}/${it.ref_id}:`, err);
        }
      }
    }
  }

  console.log("🎉 Semantic indexing complete!");
}

// Run the indexer
(async () => {
  try {
    await runIndexer({ batchSize: 6, forceReindex: false });
  } catch (err) {
    console.error("❌ Indexer failed:", err);
  } finally {
    await prisma.$disconnect();
  }
})();
