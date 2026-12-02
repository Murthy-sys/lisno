export type SalesDesignHandoffFieldKind = "select" | "radio" | "boolean" | "multi" | "messaging";

export interface SalesDesignHandoffField {
  key: string;
  label: string;
  kind: SalesDesignHandoffFieldKind;
  options?: readonly string[];
  mustBeYes?: boolean;
}

export interface SalesDesignHandoffSection {
  title: string;
  fields: readonly SalesDesignHandoffField[];
  remarksKey: string;
}

export const SALES_DESIGN_HANDOFF_SECTIONS: readonly SalesDesignHandoffSection[] = [
  {
    title: "Client persona",
    remarksKey: "persona_remarks",
    fields: [
      { key: "family_type", label: "Family type", kind: "select", options: ["Single", "Couple", "Couple + kids", "Joint family", "Senior couple"] },
      { key: "members_count", label: "Members at home", kind: "select", options: ["1–2", "3–4", "5–6", "7+"] },
      { key: "has_kids", label: "Kids at home", kind: "boolean" },
      { key: "has_elderly", label: "Elderly at home", kind: "boolean" },
      { key: "has_pets", label: "Pets", kind: "boolean" },
      { key: "profession", label: "Profession of the main decision-maker", kind: "select", options: ["Salaried", "Business owner", "Professional", "Retired", "Other"] },
      { key: "decision_maker", label: "Final decision-maker", kind: "radio", options: ["Self", "Spouse", "Joint", "Parents", "Other"] },
      { key: "key_influencer", label: "Key influencer", kind: "select", options: ["None", "Spouse", "Parents", "Children", "Friend or architect"] },
      { key: "pref_channel", label: "Preferred channel", kind: "radio", options: ["Call", "WhatsApp", "Email", "In-person"] },
      { key: "pref_contact_time", label: "Preferred contact time", kind: "select", options: ["Morning", "Afternoon", "Evening", "Weekends only"] },
      { key: "comm_style", label: "Communication style", kind: "radio", options: ["Brief & quick", "Detailed", "Visual (needs 3D)"] },
      { key: "client_nature", label: "Client nature", kind: "select", options: ["Timeline-driven", "Budget-sensitive", "Detail-oriented", "Quality-first", "Easy-going"] },
      { key: "past_bad_experience", label: "Past bad interior experience", kind: "boolean" }
    ]
  },
  {
    title: "Requirements & brief",
    remarksKey: "brief_remarks",
    fields: [
      { key: "property_type", label: "Property type", kind: "radio", options: ["Apartment", "Villa", "Independent house"] },
      { key: "configuration", label: "Configuration", kind: "select", options: ["1 BHK", "2 BHK", "3 BHK", "4 BHK", "5+ BHK"] },
      { key: "rooms_in_scope", label: "Rooms in scope", kind: "multi", options: ["Foyer", "Living", "Dining", "Kitchen", "Master bed", "Bed 2", "Bed 3", "Kids", "Puja", "Study", "Utility", "Balcony"] },
      { key: "possession_status", label: "Possession status", kind: "radio", options: ["Ready", "Under construction", "Occupied (renovation)"] },
      { key: "move_in_deadline", label: "Move-in deadline", kind: "select", options: ["< 2 months", "2–4 months", "4–6 months", "Flexible"] },
      { key: "design_style", label: "Design style", kind: "select", options: ["Modern", "Contemporary", "Minimal", "Classic", "Indian traditional", "Neo-classical", "Not decided"] },
      { key: "colour_palette", label: "Colour palette", kind: "radio", options: ["Light", "Warm", "Dark", "Mixed"] },
      { key: "refs_shared", label: "Reference images shared", kind: "boolean" },
      { key: "room_reqs_captured", label: "Room-wise requirements captured", kind: "boolean" },
      { key: "vastu", label: "Vastu", kind: "radio", options: ["Strict", "Preferred", "Not required"] },
      { key: "promises_documented", label: "All Sales promises documented", kind: "boolean", mustBeYes: true }
    ]
  },
  {
    title: "Site photos & references",
    remarksKey: "site_remarks",
    fields: [
      { key: "site_photos", label: "Site photos or video", kind: "boolean", mustBeYes: true },
      { key: "floor_plan", label: "Builder floor plan", kind: "radio", options: ["Received", "Not available"] },
      { key: "mep_layout", label: "Electrical & plumbing layout", kind: "radio", options: ["Received", "Not available"] },
      { key: "society_rules_known", label: "Society rules and work timings known", kind: "boolean" }
    ]
  },
  {
    title: "Handover",
    remarksKey: "handover_remarks",
    fields: [
      { key: "intro_call_done", label: "Joint intro call done", kind: "boolean", mustBeYes: true },
      { key: "groups_created", label: "Client & internal groups created", kind: "messaging" }
    ]
  }
];

export const SALES_DESIGN_HANDOFF_STATEMENTS = {
  sales: "Everything I know about the client and all commitments made are listed above.",
  designer: "I have collected all information needed and am ready to start design. From this point, design, client coordination and approvals are my responsibility."
} as const;
