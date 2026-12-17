import { CaseStudy } from "../../src/models/CaseStudy.js";

export async function readyCaseStudy(projectId: string, consent: "yes" | "no" | "unknown" = "no") {
  return CaseStudy.findOneAndUpdate(
    { projectId },
    {
      $setOnInsert: { _id: "study-" + projectId },
      $set: {
        version: 2,
        propertyKey: "2bhk",
        localityKey: "central",
        before: "before",
        after: "after",
        details: {
          propertyType: "2 BHK",
          area: 950,
          builder: "",
          locality: "Central",
          tier: "Premium",
          scope: "Kitchen",
          valuePaise: 12000000,
          quote: "Completed",
          ready: true,
          consent,
          plannedStart: "2024-01-01",
          plannedEnd: "2024-01-10",
          actualStart: "2024-01-01",
          actualEnd: "2024-01-11",
        },
      },
    },
    { upsert: true, returnDocument: "after" },
  );
}
