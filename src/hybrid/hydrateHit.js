// src/hybrid/hydrateHit.js
// Convert a semantic_index hit → hydrated Prisma object used for refined SQL

export default async function hydrateHit(hit, prisma) {
  if (!hit || !hit.type || !hit.ref_id) return null;

  const refId = hit.ref_id;

  // 1. Normalize semantic_index.type → Prisma model mapping
  const typeMap = {
    program: "program",
    Program: "program",

    cohort: "cohort",
    Cohort: "cohort",

    faculty: "faculty",
    Faculty: "faculty",

    academic_partner: "academicPartner",
    AcademicPartner: "academicPartner",

    enterprise: "enterprise",
    Enterprise: "enterprise",

    microsite_page: "micrositePages",
    MicrositePages: "micrositePages",

    curriculum_item: "cohortCurriculumItem",
    CohortCurriculumItem: "cohortCurriculumItem",

    benefit_item: "cohortBenefitsItem",
    CohortBenefitsItem: "cohortBenefitsItem",

    testimonial_item: "cohortTestimonialItem",
    CohortTestimonialItem: "cohortTestimonialItem",

    content_list: "contentListBlock",
    ContentListBlock: "contentListBlock",

    generic_section: "cohortGenericSection",
    CohortGenericSection: "cohortGenericSection",

    cohort_faculty_section_item: "cohortFacultySectionItem",
    CohortFacultySectionItem: "cohortFacultySectionItem",

    cohort_industry_experts_section_item: "cohortIndustryExpertsSectionItem",
    CohortIndustryExpertsSectionItem: "cohortIndustryExpertsSectionItem",

    cohort_section_order: "cohortSectionOrder",
    CohortSectionOrder: "cohortSectionOrder",

    cohort_curriculum_section: "cohortCurriculumSection",
    CohortCurriculumSection: "cohortCurriculumSection",

    cohort_benefits_section: "cohortBenefitsSection",
    CohortBenefitsSection: "cohortBenefitsSection",

    cohort_testimonial_section: "cohortTestimonialSection",
    CohortTestimonialSection: "cohortTestimonialSection",

    list: "list",
    List: "list",

    cohort_branding: "cohortBranding",
    CohortBranding: "cohortBranding",

    cohort_media_section: "cohortMediaSection",
    CohortMediaSection: "cohortMediaSection",

    content_colors_block: "contentColorsBlock",
    ContentColorsBlock: "contentColorsBlock",

    cohort_section_microsite_section: "cohortSectionMicrositeSection",
    CohortSectionMicrositeSection: "cohortSectionMicrositeSection",

    cohort_overview_section: "cohortOverviewSection",
    CohortOverviewSection: "cohortOverviewSection",

    design_cohort_curriculum_section: "designCohortCurriculumSection",
    DesignCohortCurriculumSection: "designCohortCurriculumSection",

    design_cohort_curriculum_section_item: "designCohortCurriculumSectionItem",
    DesignCohortCurriculumSectionItem: "designCohortCurriculumSectionItem",

    design_cohort_curriculum_objective: "designCohortCurriculumObjective",
    DesignCohortCurriculumObjective: "designCohortCurriculumObjective",

    design_cohort_curriculum_session: "designCohortCurriculumSession",
    DesignCohortCurriculumSession: "designCohortCurriculumSession",

    cohort_statistics_section: "cohortStatisticsSection",
    CohortStatisticsSection: "cohortStatisticsSection",

    cohort_statistics_work_experience_item: "cohortStatisticsWorkExperienceItem",
    CohortStatisticsWorkExperienceItem: "cohortStatisticsWorkExperienceItem",

    cohort_statistics_industry_item: "cohortStatisticsIndustryItem",
    CohortStatisticsIndustryItem: "cohortStatisticsIndustryItem",

    cohort_statistics_designation_item: "cohortStatisticsDesignationItem",
    CohortStatisticsDesignationItem: "cohortStatisticsDesignationItem",

    cohort_statistics_company_item: "cohortStatisticsCompanyItem",
    CohortStatisticsCompanyItem: "cohortStatisticsCompanyItem",

    cohort_faculty_section: "cohortFacultySection",
    CohortFacultySection: "cohortFacultySection",

    cohort_industry_experts_section: "cohortIndustryExpertsSection",
    CohortIndustryExpertsSection: "cohortIndustryExpertsSection",

    cohort_certification_section: "cohortCertificationSection",
    CohortCertificationSection: "cohortCertificationSection",

    cohort_who_should_apply_section: "cohortWhoShouldApplySection",
    CohortWhoShouldApplySection: "cohortWhoShouldApplySection",

    content_action_block: "contentActionBlock",
    ContentActionBlock: "contentActionBlock",

    content_list_item: "contentListItem",
    ContentListItem: "contentListItem",

    cohort_fee: "cohortFee",
    CohortFee: "cohortFee",

    currency: "currency",
    Currency: "currency",

    faculty_subject_area: "facultySubjectArea",
    FacultySubjectArea: "facultySubjectArea",

    faculty_sub_subject_area: "facultySubSubjectArea",
    FacultySubSubjectArea: "facultySubSubjectArea",

    faculty_code: "facultyCode",
    FacultyCode: "facultyCode",

  };

  const normalized = typeMap[hit.type] || hit.type;

  // Helper wrapper for consistent structure
  const wrap = (data) => ({
    _type: normalized,
    _id: refId,
    _score: hit.score ?? null,
    data,
  });

  try {
    switch (normalized) {
      /* ---------------------------------------------
         PROGRAM
      --------------------------------------------- */
      case "program":
        return wrap(
          await prisma.program.findUnique({
            where: { id: refId },
            select: {
              id: true,
              name: true,
              program_key: true,
              short_name: true,
              description: true,
              status: true,
              type: true,
              academic_partner: {
                select: { id: true, name: true, display_name: true },
              },
              enterprise: {
                select: { id: true, name: true },
              },
              cohorts: {
                select: {
                  id: true,
                  name: true,
                  cohort_key: true,
                  status: true,
                  start_date: true,
                  end_date: true,
                  location: true,
                },
              },
            },
          })
        );

      /* ---------------------------------------------
         COHORT
      --------------------------------------------- */
      case "cohort":
        return wrap(
          await prisma.cohort.findUnique({
            where: { id: refId },
            select: {
              id: true,
              name: true,
              cohort_key: true,
              status: true,
              start_date: true,
              end_date: true,
              location: true,
              program: {
                select: {
                  id: true,
                  name: true,
                  program_key: true,
                  type: true,
                },
              },
            },
          })
        );

      /* ---------------------------------------------
         FACULTY
      --------------------------------------------- */
      case "faculty":
        return wrap(
          await prisma.faculty.findUnique({
            where: { id: refId },
            select: {
              id: true,
              name: true,
              preferred_name: true,
              title: true,
              email: true,
              phone: true,
              description: true,
              faculty_type: true,
              academic_partner: {
                select: { id: true, name: true, display_name: true },
              },
            },
          })
        );

      /* ---------------------------------------------
         ACADEMIC PARTNER
      --------------------------------------------- */
      case "academicPartner":
        return wrap(
          await prisma.academicPartner.findUnique({
            where: { id: refId },
            select: {
              id: true,
              name: true,
              display_name: true,
              description: true,
              address: true,
            },
          })
        );

      /* ---------------------------------------------
         ENTERPRISE
      --------------------------------------------- */
      case "enterprise":
        return wrap(
          await prisma.enterprise.findUnique({
            where: { id: refId },
            select: {
              id: true,
              name: true,
              description: true,
              note: true,
              address: true,
            },
          })
        );

      /* ---------------------------------------------
         MICROSITE PAGES
      --------------------------------------------- */
      case "micrositePages":
        return wrap(
          await prisma.micrositePages.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              slug: true,
              content: true,
              is_active: true,
              parent_id: true,
            },
          })
        );

      /* ---------------------------------------------
         CURRICULUM ITEM
      --------------------------------------------- */
      case "cohortCurriculumItem":
        return wrap(
          await prisma.cohortCurriculumItem.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              description: true,
              parent_section_id: true,
            },
          })
        );

      /* ---------------------------------------------
         BENEFITS ITEM
      --------------------------------------------- */
      case "cohortBenefitsItem":
        return wrap(
          await prisma.cohortBenefitsItem.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              description: true,
              icon_image_url: true,
              parent_section_id: true,
            },
          })
        );

      /* ---------------------------------------------
         TESTIMONIAL ITEM
      --------------------------------------------- */
      case "cohortTestimonialItem":
        return wrap(
          await prisma.cohortTestimonialItem.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              quote: true,
              user_name: true,
              user_designation: true,
              user_company: true,
              parent_section_id: true,
            },
          })
        );

      /* ---------------------------------------------
         CONTENT LIST BLOCK
      --------------------------------------------- */
      case "contentListBlock":
        return wrap(
          await prisma.contentListBlock.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              description: true,
              items: true, // ContentListItem[]
            },
          })
        );

      /* ---------------------------------------------
         GENERIC SECTION
      --------------------------------------------- */
      case "cohortGenericSection":
        return wrap(
          await prisma.cohortGenericSection.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              description: true,
              top_description: true,
              bottom_description: true,
              cohort_id: true,
            },
          })
        );

              /* ---------------------------------------------
         COHORT FACULTY SECTION ITEM
      --------------------------------------------- */
      case "cohortFacultySectionItem":
        return wrap(
          await prisma.cohortFacultySectionItem.findUnique({
            where: { id: refId },
            select: {
              id: true,
              position: true,
              facultyId: true,
              parent_section_id: true,
              faculty: {
                select: {
                  id: true,
                  name: true,
                  preferred_name: true,
                  title: true,
                  academic_partner: {
                    select: { id: true, name: true, display_name: true },
                  },
                },
              },
            },
          })
        );

      /* ---------------------------------------------
         COHORT INDUSTRY EXPERTS SECTION ITEM
      --------------------------------------------- */
      case "cohortIndustryExpertsSectionItem":
        return wrap(
          await prisma.cohortIndustryExpertsSectionItem.findUnique({
            where: { id: refId },
            select: {
              id: true,
              position: true,
              facultyId: true,
              parent_section_id: true,
              faculty: {
                select: {
                  id: true,
                  name: true,
                  preferred_name: true,
                  title: true,
                  academic_partner: {
                    select: { id: true, name: true, display_name: true },
                  },
                },
              },
            },
          })
        );

      /* ---------------------------------------------
         COHORT SECTION ORDER (minimal)
      --------------------------------------------- */
      case "cohortSectionOrder":
        return wrap(
          await prisma.cohortSectionOrder.findUnique({
            where: { id: refId },
            select: {
              id: true,
              cohort_id: true,
              section_type: true,
              section_position: true,
              section_id: true,
            },
          })
        );

      /* ---------------------------------------------
         COHORT CURRICULUM SECTION (fallback)
      --------------------------------------------- */
      case "cohortCurriculumSection":
        return wrap(
          await prisma.cohortCurriculumSection.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              created_at: true,
            },
          })
        );

      /* ---------------------------------------------
         COHORT BENEFITS SECTION (fallback)
      --------------------------------------------- */
      case "cohortBenefitsSection":
        return wrap(
          await prisma.cohortBenefitsSection.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              created_at: true,
            },
          })
        );

      /* ---------------------------------------------
         COHORT TESTIMONIAL SECTION (fallback)
      --------------------------------------------- */
      case "cohortTestimonialSection":
        return wrap(
          await prisma.cohortTestimonialSection.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
            },
          })
        );

      /* ---------------------------------------------
         LIST
      --------------------------------------------- */
      case "list":
        return wrap(
          await prisma.list.findUnique({
            where: { id: refId },
            select: {
              id: true,
              name: true,
              program_id: true,
              Program: {
                select: { id: true, name: true },
              },
            },
          })
        );

      /* ---------------------------------------------
         COHORT BRANDING
      --------------------------------------------- */
      case "cohortBranding":
        return wrap(
          await prisma.cohortBranding.findUnique({
            where: { id: refId },
            select: {
              id: true,
              font_name: true,
              default_border_radius: true,
            },
          })
        );

      /* ---------------------------------------------
         COHORT MEDIA SECTION
      --------------------------------------------- */
      case "cohortMediaSection":
        return wrap(
          await prisma.cohortMediaSection.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              description: true,
              banner_image_url: true,
              brochure_url: true,
              university_logo_url: true,
              university_banner_url: true,
            },
          })
        );

      /* ---------------------------------------------
         CONTENT COLORS BLOCK
      --------------------------------------------- */
      case "contentColorsBlock":
        return wrap(
          await prisma.contentColorsBlock.findUnique({
            where: { id: refId },
            select: {
              id: true,
              background_color: true,
              text_color: true,
              color_type: true,
            },
          })
        );

      /* ---------------------------------------------
         COHORT SECTION MICROSITE SECTION
      --------------------------------------------- */
      case "cohortSectionMicrositeSection":
        return wrap(
          await prisma.cohortSectionMicrositeSection.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              description: true,
              custom_domain: true,
              cohort_enrollment_link: true,
              top_description: true,
              bottom_description: true,
            },
          })
        );

      /* ---------------------------------------------
         COHORT OVERVIEW SECTION
      --------------------------------------------- */
      case "cohortOverviewSection":
        return wrap(
          await prisma.cohortOverviewSection.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              description: true,
              top_description: true,
              bottom_description: true,
              section_width: true,
            },
          })
        );

      /* ---------------------------------------------
         DESIGN COHORT CURRICULUM SECTION
      --------------------------------------------- */
      case "designCohortCurriculumSection":
        return wrap(
          await prisma.designCohortCurriculumSection.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              overview: true,
              top_description: true,
              bottom_description: true,
            },
          })
        );

      /* ---------------------------------------------
         DESIGN COHORT CURRICULUM SECTION ITEM
      --------------------------------------------- */
      case "designCohortCurriculumSectionItem":
        return wrap(
          await prisma.designCohortCurriculumSectionItem.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              overview: true,
              position: true,
              parent_section_id: true,
            },
          })
        );

      /* ---------------------------------------------
         DESIGN COHORT CURRICULUM OBJECTIVE
      --------------------------------------------- */
      case "designCohortCurriculumObjective":
        return wrap(
          await prisma.designCohortCurriculumObjective.findUnique({
            where: { id: refId },
            select: {
              id: true,
              description: true,
              position: true,
              parent_section_id: true,
              designCohortCurriculumSessionId: true,
            },
          })
        );

      /* ---------------------------------------------
         DESIGN COHORT CURRICULUM SESSION
      --------------------------------------------- */
      case "designCohortCurriculumSession":
        return wrap(
          await prisma.designCohortCurriculumSession.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              overview: true,
              position: true,
              parent_section_id: true,
            },
          })
        );

      /* ---------------------------------------------
         COHORT STATISTICS SECTION
      --------------------------------------------- */
      case "cohortStatisticsSection":
        return wrap(
          await prisma.cohortStatisticsSection.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              top_description: true,
              bottom_description: true,
              section_width: true,
            },
          })
        );

      /* ---------------------------------------------
         COHORT STATISTICS WORK EXPERIENCE ITEM
      --------------------------------------------- */
      case "cohortStatisticsWorkExperienceItem":
        return wrap(
          await prisma.cohortStatisticsWorkExperienceItem.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              description: true,
              chart_image_url: true,
            },
          })
        );

      /* ---------------------------------------------
         COHORT STATISTICS INDUSTRY ITEM
      --------------------------------------------- */
      case "cohortStatisticsIndustryItem":
        return wrap(
          await prisma.cohortStatisticsIndustryItem.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              description: true,
              data_list_id: true,
            },
          })
        );

      /* ---------------------------------------------
         COHORT STATISTICS DESIGNATION ITEM
      --------------------------------------------- */
      case "cohortStatisticsDesignationItem":
        return wrap(
          await prisma.cohortStatisticsDesignationItem.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              description: true,
              data_list_id: true,
            },
          })
        );

      /* ---------------------------------------------
         COHORT STATISTICS COMPANY ITEM
      --------------------------------------------- */
      case "cohortStatisticsCompanyItem":
        return wrap(
          await prisma.cohortStatisticsCompanyItem.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              top_description: true,
              bottom_description: true,
              image_url: true,
              section_width: true,
            },
          })
        );

      /* ---------------------------------------------
         COHORT FACULTY SECTION
      --------------------------------------------- */
      case "cohortFacultySection":
        return wrap(
          await prisma.cohortFacultySection.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              top_description: true,
              bottom_description: true,
              section_width: true,
            },
          })
        );

      /* ---------------------------------------------
         COHORT INDUSTRY EXPERTS SECTION
      --------------------------------------------- */
      case "cohortIndustryExpertsSection":
        return wrap(
          await prisma.cohortIndustryExpertsSection.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              top_description: true,
              bottom_description: true,
              section_width: true,
            },
          })
        );

      /* ---------------------------------------------
         COHORT CERTIFICATION SECTION
      --------------------------------------------- */
      case "cohortCertificationSection":
        return wrap(
          await prisma.cohortCertificationSection.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              top_description: true,
              bottom_description: true,
              certificate_image_url: true,
            },
          })
        );

      /* ---------------------------------------------
         COHORT WHO SHOULD APPLY SECTION
      --------------------------------------------- */
      case "cohortWhoShouldApplySection":
        return wrap(
          await prisma.cohortWhoShouldApplySection.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              description: true,
              top_description: true,
              bottom_description: true,
              section_width: true,
            },
          })
        );

      /* ---------------------------------------------
         CONTENT ACTION BLOCK
      --------------------------------------------- */
      case "contentActionBlock":
        return wrap(
          await prisma.contentActionBlock.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              text: true,
              url: true,
              target: true,
            },
          })
        );

      /* ---------------------------------------------
         CONTENT LIST ITEM
      --------------------------------------------- */
      case "contentListItem":
        return wrap(
          await prisma.contentListItem.findUnique({
            where: { id: refId },
            select: {
              id: true,
              title: true,
              description: true,
              contentListBlockId: true,
            },
          })
        );

      /* ---------------------------------------------
         COHORT FEE
      --------------------------------------------- */
      case "cohortFee":
        return wrap(
          await prisma.cohortFee.findUnique({
            where: { id: refId },
            select: {
              id: true,
              amount: true,
              currency_id: true,
              currency: {
                select: { id: true, name: true, symbol: true, code: true },
              },
            },
          })
        );

      /* ---------------------------------------------
         CURRENCY
      --------------------------------------------- */
      case "currency":
        return wrap(
          await prisma.currency.findUnique({
            where: { id: refId },
            select: {
              id: true,
              name: true,
              symbol: true,
              code: true,
            },
          })
        );

      /* ---------------------------------------------
         FACULTY SUBJECT AREA
      --------------------------------------------- */
      case "facultySubjectArea":
        return wrap(
          await prisma.facultySubjectArea.findUnique({
            where: { id: refId },
            select: {
              id: true,
              name: true,
              description: true,
            },
          })
        );

      /* ---------------------------------------------
         FACULTY SUB SUBJECT AREA
      --------------------------------------------- */
      case "facultySubSubjectArea":
        return wrap(
          await prisma.facultySubSubjectArea.findUnique({
            where: { id: refId },
            select: {
              id: true,
              name: true,
              description: true,
              subject_area_id: true,
            },
          })
        );

      /* ---------------------------------------------
         FACULTY CODE
      --------------------------------------------- */
      case "facultyCode":
        return wrap(
          await prisma.facultyCode.findUnique({
            where: { id: refId },
            select: {
              id: true,
              name: true,
              description: true,
            },
          })
        );

      /* ---------------------------------------------
         UNKNOWN TYPE → raw
      --------------------------------------------- */
      default:
        return {
          _type: "unknown",
          _id: refId,
          _score: hit.score ?? null,
          raw: hit,
          warning: `No hydration handler for type "${normalized}"`,
        };
    }
  } catch (err) {
    return {
      _type: normalized,
      _id: refId,
      _score: hit.score ?? null,
      error: err.message,
      raw: hit,
    };
  }
}
