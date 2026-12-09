import type { DesignStageType } from "./design-workflow.js";
import { CLIENT_KICKOFF_DAYS, KEY_COLLECTION_DAYS } from "./design-workflow-timing.js";

export interface DesignStageInstructions {
  objective: string | null;
  owner: string;
  trigger: string;
  start: string;
  completion: string[];
  sla: {
    enabled: boolean;
    bands: Array<{ label: string; description: string; tone: "success" | "warning" | "danger" | "neutral" }>;
    clockOwner: string | null;
    clockRule: string;
    pauseRule: string;
  };
  dependencies: string[];
  clientExperience: string[];
  clientMessage: string | null;
  managerReminders: string[];
  requirements: string[];
}

const reminderRules = [
  "The Line Manager sees open SLAs.",
  "Remind one day before the activity enters Yellow; after Yellow begins, remind every 3 hours until the activity is complete."
];
const calendarRule = "All days count, including weekends. Each stage receives its full allowance when the preceding stage is complete; day ranges are measured from this stage's start.";
const accessPause = "When the Client reports that site access prevents measurement, affected stage clocks pause until access is restored.";

/** The supplied stage rules; initial payment is the single mapping/finance-closure event. */
const instructions: Partial<Record<DesignStageType, DesignStageInstructions>> = {
  internal_kickoff: {
    objective: "The Designer acknowledges receipt of the design flow and project information, including the scope, existing furniture, lights and other important inputs.",
    owner: "Designer",
    trigger: "After estimate approval, Super Admin verifies the receipt and marks Initial payment received. This starts the countdown immediately (the same payment mapping / finance closure event).",
    start: "Immediately after initial-payment confirmation.",
    completion: ["Acknowledge receipt of the design flow and project scope.", "Conduct the internal meeting and record its date.", "Complete and save Internal Kick off after Sales and the Designer acknowledge the Sales to Design handoff."],
    sla: {
      enabled: true,
      bands: [
        { label: "On track", description: "Within 3 days", tone: "success" },
        { label: "Yellow", description: "3 to 4 days", tone: "warning" },
        { label: "Late", description: "4 to 5 days", tone: "warning" },
        { label: "Overdue", description: "Beyond 5 days", tone: "danger" }
      ],
      clockOwner: "Designer · Lisno",
      clockRule: `${calendarRule} This stage has no independent pause.`,
      pauseRule: accessPause
    },
    dependencies: ["Complete and save Internal Kick off to start Client Kick off and its countdown."],
    clientExperience: ["The Client sees the internal-process period; this time belongs to Lisno."],
    clientMessage: "Hi there, thanks for confirming the order. Now we are aligning all internal processes which is roughly a 3 days process and soon you will have designer calendar request.",
    managerReminders: reminderRules,
    requirements: ["The Sales team accepts the common meeting calendar.", "Include any existing furniture, lights and important scope inputs in the handover checklist."]
  },
  client_kickoff: {
    objective: null,
    owner: "Client · Designer coordination",
    trigger: "The Designer completes and saves Internal Kick off.",
    start: "Immediately after Internal Kick off is complete.",
    completion: ["The Client completes Client Kick off after the meeting and confirms the recorded Internal Kick off evidence.", "Authorized Sales Manager or Super Admin completing on behalf must attach representation evidence."],
    sla: {
      enabled: true,
      bands: [
        { label: "On track", description: `Within ${CLIENT_KICKOFF_DAYS} days`, tone: "success" },
        { label: "Yellow", description: "2 to 3 days", tone: "warning" },
        { label: "Late", description: "3 to 4 days", tone: "warning" },
        { label: "Overdue", description: "Beyond 4 days", tone: "danger" }
      ],
      clockOwner: "Designer, then Client where applicable",
      clockRule: `${calendarRule} After the request is sent, the Designer owns time through day ${CLIENT_KICKOFF_DAYS}. If the Client chooses a later meeting, time beyond the allowance belongs to the Client. The clock stops when kick-off is completed.`,
      pauseRule: accessPause
    },
    dependencies: ["Internal Kick off must be complete and the Client must have chosen an execution option.", "Complete Client Kick off to open Key Collection."],
    clientExperience: ["The Client can complete the kick-off task after Internal Kick off and execution choice; a separate Designer request is not required to close it.", "The first checkpoint records kick-off completion and elapsed time.", "The Client can share preferred availability, such as weekends, when confirming the meeting time."],
    clientMessage: "Congratulations, we have officially kick started.",
    managerReminders: ["The Line Manager sees Project Kick off progress.", ...reminderRules],
    requirements: ["The Designer can send an optional meeting request; the Client then confirms the meeting time.", "Confirm the completed Internal Kick off. Review the checklist if a document was previously uploaded."]
  },
  key_collection: {
    objective: null,
    owner: "Automatic · Client and Designer confirmations",
    trigger: "Client Kick off is complete.",
    start: "A confirmed appointment starts its own countdown. Otherwise the stage starts after Client Kick off is complete.",
    completion: ["Client confirms keys handed over.", "Designer confirms keys received; both confirmations are required."],
    sla: {
      enabled: true, bands: [], clockOwner: "Client and Designer",
      clockRule: `The stage has ${KEY_COLLECTION_DAYS} calendar days. A confirmed Key Collection appointment uses its saved deadline.`,
      pauseRule: "A confirmed appointment keeps counting during a site access pause."
    },
    dependencies: ["Client Kick off must be complete first.", "Both key handover and receipt are required before On Site Actual Measurement starts."],
    clientExperience: ["Client handover and Designer receipt are recorded separately."],
    clientMessage: null,
    managerReminders: [],
    requirements: ["Notify the Client when the key handover check becomes available."]
  },
  site_measurement: {
    objective: null,
    owner: "Designer · assigned measurement taker",
    trigger: "The Client has handed over the keys and the Designer has confirmed receipt after both kick-off stages are complete.",
    start: "After both key handover and receipt are confirmed.",
    completion: ["Assign a measurement taker from the project’s design team.", "Assigned Designer records measurement completion and uploads site photos or videos. An as-built sketch is optional.", "Client-reported access issues pause the workflow; restore access before completing measurement."],
    sla: {
      enabled: true,
      bands: [
        { label: "On track", description: "Within the measurement allowance", tone: "success" },
        { label: "Yellow", description: "Up to 2 working days beyond the allowance", tone: "warning" },
        { label: "Late", description: "2 to 3 working days beyond the allowance", tone: "warning" },
        { label: "Overdue", description: "More than 3 working days beyond the allowance", tone: "danger" }
      ],
      clockOwner: "Designer",
      clockRule: "The allowance is 15% of the accepted Design Workdays. The clock counts local weekdays after both key confirmations.",
      pauseRule: accessPause
    },
    dependencies: ["Internal Kick off, Client Kick off and both key confirmations must be complete first.", "Client site access is required.", "Complete measurement to open Collection of existing furniture dimensions."],
    clientExperience: ["Measurement is ongoing after access is cleared and closes once completed.", "Not taking on-site actual measurements will hamper all technical drawing submissions and halt drawing preparation."],
    clientMessage: "Congratulations, we are on the right path.",
    managerReminders: ["The Line Manager continues to receive measurement SLA reports.", ...reminderRules],
    requirements: ["The measurement taker must belong to the allocated project design team.", "Upload site photos or videos as measurement evidence. Attach an as-built sketch if available."]
  },
  existing_furniture_dimensions: {
    objective: null,
    owner: "Client",
    trigger: "On Site Actual Measurement is complete. The Designer submits room requirements, furniture dimensions and supporting evidence for Client approval.",
    start: "After On Site Actual Measurement is complete.",
    completion: ["Designer selects required rooms and enters dimensions for their selected estimate items with a supporting document.", "Client reviews and approves the requirements and submitted dimensions together, or sends them back with a reason.", "Only Client-approved current dimensions complete a required room. Returned dimensions must be corrected and resubmitted."],
    sla: { enabled: false, bands: [], clockOwner: null, clockRule: "No SLA or time bands apply to furniture dimensions.", pauseRule: "Missing dimensions affect the relevant room layouts; they do not create an extra project SLA." },
    dependencies: ["Furniture layouts for affected rooms need the existing furniture dimensions.", "Final submissions may include only rooms whose required dimensions have Client approval."],
    clientExperience: ["Review the submitted furniture requirements, measurements and document, then approve them together or send them back with a correction reason.", "Uploading dimensions does not approve them. A separate Client decision is required for each current submission."],
    clientMessage: null,
    managerReminders: [],
    requirements: ["Enter a positive whole number for point items, or positive length, width and height for other items, with an active configured UOM for every selected approved-estimate item in each required room."]
  },
  space_planning_tentative_look_feel: {
    objective: "Prepare space planning with tentative look and feel for Client review.",
    owner: "Assigned Designer",
    trigger: "Initial payment, both kick-off stages, both key confirmations and on-site measurement are complete, and site access is available.",
    start: "After initial payment, both kick-offs, both key confirmations and measurement are complete, with site access available.",
    completion: ["Upload the design, finish extraction and review the required drawing mappings.", "Submit at least one active drawing with a current revision for Client review.", "Before submission, Client must accept the furniture scope and approve the current dimensions for required rooms in the submission.", "Complete the linked space-planning tasks for every floor, with submission prerequisites cleared."],
    sla: {
      enabled: true,
      bands: [
        { label: "On track", description: "Within the upload allowance", tone: "success" },
        { label: "Yellow", description: "Up to 1 working day beyond the allowance", tone: "warning" },
        { label: "Late", description: "1 to 2 working days beyond the allowance", tone: "warning" },
        { label: "Overdue", description: "More than 2 working days beyond the allowance", tone: "danger" }
      ],
      clockOwner: "Designer",
      clockRule: "This stage receives the remaining Design Workdays after both kick-offs, key collection and measurement are allocated. It counts local weekdays and stops when the Designer submits for Client review.",
      pauseRule: "The timer, upload and submission pause while site access is unavailable."
    },
    dependencies: ["Initial payment, both kick-offs, key handover and receipt, and actual measurement must be complete.", "The Client must accept the existing-furniture scope and approve current dimensions for required rooms included in a submission."],
    clientExperience: ["The Client reviews the submitted drawings and can approve them or request changes.", "The Designer updates requested changes and resubmits the drawings for review."],
    clientMessage: null,
    managerReminders: [],
    requirements: ["Upload the space-planning design and wait for extraction to finish.", "Review the extracted drawings and complete their required mappings.", "Include at least one active drawing with a current revision when submitting for Client review."]
  }
};

export function instructionsForStage(type: DesignStageType, workflowVersion?: 2 | 3): DesignStageInstructions | undefined {
  const value = instructions[type];
  if (!value) return undefined;
  const result = structuredClone(value);
  if (workflowVersion !== 3) return result;
  if (type === "internal_kickoff") {
    result.trigger = "The Client approves the Designer-revised quotation. Estimation is complete and operational design can begin.";
    result.start = "After Client approval of the Designer-revised quotation.";
  }
  if (type === "client_kickoff") {
    result.completion.unshift("Confirm whether existing furniture is present. For selected rooms, confirm self-entered dimensions or approve dimensions submitted with Designer assistance.");
  }
  if (type === "site_measurement") {
    result.owner = "Secondary Designers";
    result.dependencies = result.dependencies.filter(dependency => !dependency.includes("open Collection of existing furniture dimensions"));
    result.completion = ["Select the Secondary Designers in Design team; no separate measurement assignment is needed.",
      "Any assigned Secondary Designer can complete the shared measurement task and upload site photos or videos. An as-built sketch is optional.",
      "Client-reported access issues pause the workflow; restore access before completing measurement."];
    result.requirements = ["An active Secondary Designer must be assigned in Design team.",
      "Upload at least one site photo or video to complete measurement. An as-built sketch is optional."];
  }
  if (type === "existing_furniture_dimensions") {
    result.trigger = "The Client confirms existing furniture during Client kickoff.";
    result.start = "Once Client kickoff opens, select the applicable rooms and confirm their furniture details.";
    result.completion = ["Client confirms whether existing furniture is present.",
      "If furniture is present, the Client selects rooms and confirms dimensions or requests Lisno assistance.",
      "Assisted measurements require Client approval. Returned dimensions must be corrected and resubmitted."];
    result.clientExperience = ["Choose whether Lisno assistance is needed. Additional charges are to be determined; no amount is charged by this choice.",
      "Without assistance, enter existing furniture names, dimensions or counts and confirm the details."];
    result.requirements = ["Furniture items do not need to appear in the quotation.",
      "Use positive dimensions or whole counts with a configured UOM.", "The Designer attaches supporting evidence for assisted measurements."];
  }
  if (type === "space_planning_tentative_look_feel") {
    result.trigger = "The Designer-revised quotation is approved, both kick-off stages, key confirmations and site measurement are complete, and site access is available.";
    result.start = "After quotation approval, both kick-offs, key confirmations and measurement are complete, with site access available.";
    result.dependencies = ["Keep the approved quotation locked while completing design work.", "The Client must confirm existing furniture details and approve assisted measurements for required rooms."];
  }
  return result;
}
