export interface ClientKickoffField {
  key: string;
  label: string;
  kind: "select" | "radio" | "boolean" | "multi" | "date";
  options?: readonly string[];
  mustBeYes?: boolean;
  requiredWhenPending?: boolean;
  help?: string;
}

export interface ClientKickoffSection {
  title: string;
  remarksKey: string;
  fields: readonly ClientKickoffField[];
}

export const CLIENT_KICKOFF_UPLOAD_STATUS_OPTIONS = ["Uploaded", "Pending", "Not applicable"] as const;

export const CLIENT_KICKOFF_SECTIONS: readonly ClientKickoffSection[] = [
  {
    title: "Call details",
    remarksKey: "call_remarks",
    fields: [
      { key: "kickoff_mode", label: "Kick-off mode", kind: "radio", options: ["In-person", "Video call", "Phone"] },
      { key: "client_attendees", label: "Client attendees", kind: "multi", options: ["Decision-maker", "Spouse", "Family member", "Architect or friend"] },
      { key: "dm_attended", label: "Decision-maker attended", kind: "boolean", mustBeYes: true },
      { key: "lisno_attendees", label: "Lisno attendees", kind: "multi", options: ["Designer", "Sales", "PM", "Design head"] }
    ]
  },
  {
    title: "Design process explained",
    remarksKey: "process_remarks",
    fields: [
      { key: "stages_explained", label: "Design stages explained", kind: "boolean", mustBeYes: true, help: "Brief → Concept/moodboard → 2D layout → 3D views → Material selection → Final drawings" },
      { key: "revisions_per_stage", label: "Revisions allowed per stage", kind: "select", options: ["1", "2", "3"] },
      { key: "approval_explained", label: "Stage-wise approval in portal explained", kind: "boolean" },
      { key: "change_impact_explained", label: "Time and cost impact of changes after approval explained", kind: "boolean", mustBeYes: true, help: "Cost variations are routed to Sales." },
      { key: "material_process_explained", label: "Material and sample selection process explained", kind: "boolean" }
    ]
  },
  {
    title: "Client portal",
    remarksKey: "portal_remarks",
    fields: [
      { key: "portal_activated", label: "Portal login activated", kind: "boolean", mustBeYes: true },
      { key: "client_logged_in", label: "Client logged in during call", kind: "boolean" },
      { key: "portal_walkthrough", label: "Design section walkthrough completed", kind: "boolean", help: "View designs, comment, approve or reject." },
      { key: "notify_channel", label: "Notification channel", kind: "radio", options: ["WhatsApp", "Email", "Both"] },
      { key: "groups_explained", label: "Project chat groups explained", kind: "boolean" }
    ]
  },
  {
    title: "Mandatory uploads",
    remarksKey: "uploads_remarks",
    fields: [
      { key: "up_site_photos", label: "Site photos or video", kind: "select", options: CLIENT_KICKOFF_UPLOAD_STATUS_OPTIONS },
      { key: "up_floor_plan", label: "Builder floor plan", kind: "select", options: CLIENT_KICKOFF_UPLOAD_STATUS_OPTIONS },
      { key: "up_mep_layout", label: "Electrical and plumbing layout", kind: "select", options: CLIENT_KICKOFF_UPLOAD_STATUS_OPTIONS },
      { key: "up_references", label: "Reference images", kind: "select", options: CLIENT_KICKOFF_UPLOAD_STATUS_OPTIONS },
      { key: "up_society_rules", label: "Society interior guidelines", kind: "select", options: CLIENT_KICKOFF_UPLOAD_STATUS_OPTIONS },
      { key: "up_appliances", label: "Appliance list with sizes", kind: "select", options: CLIENT_KICKOFF_UPLOAD_STATUS_OPTIONS },
      { key: "uploads_due_date", label: "Pending uploads due by", kind: "date", requiredWhenPending: true }
    ]
  },
  {
    title: "Timeline explained",
    remarksKey: "timeline_remarks",
    fields: [
      { key: "timeline_shared", label: "Design timeline shared", kind: "boolean", mustBeYes: true },
      { key: "design_duration", label: "Design duration", kind: "select", options: ["2 weeks", "3 weeks", "4 weeks", "6 weeks"] },
      { key: "approval_turnaround", label: "Client approval turnaround agreed", kind: "select", options: ["24 hours", "48 hours", "72 hours"] },
      { key: "delay_rule_explained", label: "Impact of pending Client inputs on the timeline explained", kind: "boolean" },
      { key: "next_milestone", label: "Next milestone", kind: "select", options: ["Site measurement", "Concept presentation", "2D layout review"] },
      { key: "next_meeting_date", label: "Next meeting date", kind: "date" }
    ]
  }
];

export const CLIENT_KICKOFF_STATEMENTS = {
  designer: "Kick-off completed. Process, portal, uploads and timeline explained to the client.",
  client: "I understand the design process, timeline, approvals and the inputs I need to provide."
} as const;
