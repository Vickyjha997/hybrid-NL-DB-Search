import pkg from './generated/prisma/index.js';
const { PrismaClient } = pkg;

const prisma = new PrismaClient();


async function main() {
  console.log("🌱 Seeding database...");

  // 1. Create Academic Partners
  const mit = await prisma.academicPartner.create({
    data: {
      name: "MIT",
      display_name: "Massachusetts Institute of Technology",
      description: "Top engineering and executive education institute.",
      address: "Cambridge, MA, USA"
    }
  });

  const stanford = await prisma.academicPartner.create({
    data: {
      name: "Stanford University",
      display_name: "Stanford",
      description: "Leading institution in technology and leadership.",
      address: "Stanford, CA, USA"
    }
  });

  // 2. Create Enterprises
  const google = await prisma.enterprise.create({
    data: {
      name: "Google",
      description: "Tech giant offering custom programs for leadership."
    }
  });

  const microsoft = await prisma.enterprise.create({
    data: {
      name: "Microsoft",
      description: "Enterprise offering cutting-edge cloud and AI programs."
    }
  });

  // 3. Create Programs
  const aiLeadership = await prisma.program.create({
    data: {
      name: "AI Leadership Program",
      description: "Learn AI-driven decision making and strategic leadership.",
      program_key: "AI-LEAD-001",
      short_name: "AI Leadership",
      status: "ACTIVE",
      type: "OPEN",
      academic_partner_id: mit.id,
      enterprise_id: google.id
    }
  });

  const dataEngineering = await prisma.program.create({
    data: {
      name: "Advanced Data Engineering",
      description: "Deep-dive into data pipelines, cloud architecture, and ML systems.",
      program_key: "DE-ADV-001",
      short_name: "Data Eng",
      status: "ACTIVE",
      type: "OPEN",
      academic_partner_id: stanford.id,
      enterprise_id: microsoft.id
    }
  });

  // 4. Create Faculty
  const faculty1 = await prisma.faculty.create({
    data: {
      name: "Dr. Alice Johnson",
      email: "alice@mit.edu",
      phone: "111-222-3333",
      faculty_type: "PROFESSOR_TIER_1",
      description: "Expert in AI leadership, ML strategy and innovation.",
      academic_partner_id: mit.id
    }
  });

  const faculty2 = await prisma.faculty.create({
    data: {
      name: "Dr. Bob Smith",
      email: "bob@stanford.edu",
      phone: "222-333-4444",
      faculty_type: "PROFESSOR_TIER_1",
      description: "Cloud systems architect and data engineering specialist.",
      academic_partner_id: stanford.id
    }
  });

  // 5. Create Cohorts
  await prisma.cohort.create({
    data: {
      name: "AI Leadership Cohort 1",
      description: "Cohort designed for working professionals focusing on AI strategy.",
      cohort_key: "AI-COHORT-1",
      cohort_num: 1,
      status: "ACTIVE",
      program_id: aiLeadership.id,
      start_date: new Date("2025-06-01"),
      end_date: new Date("2025-12-01")
    }
  });

  await prisma.cohort.create({
    data: {
      name: "Data Engineering Cohort 1",
      description: "Hands-on cohort teaching end-to-end data pipeline development.",
      cohort_key: "DE-COHORT-1",
      cohort_num: 1,
      status: "ACTIVE",
      program_id: dataEngineering.id,
      start_date: new Date("2025-03-01"),
      end_date: new Date("2025-09-01")
    }
  });

  console.log("🌱 Seeding complete!");
}

main()
  .catch((e) => console.error(e))
  .finally(async () => {
    await prisma.$disconnect();
  });
