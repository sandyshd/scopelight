// Single source of truth for every register in the app.
// The API builds validation, queries and Excel import from this; the UI builds
// list pages, forms and detail pages from it. Adding a register = one entry here
// plus a Prisma model.

export type FieldType =
  | "text"
  | "textarea"
  | "number"
  | "date"
  | "bool"
  | "select"
  | "email"
  | "ref"
  | "multiref"
  | "sharedref" // link to one row of shared data (SHARED_DATA), not to a register
  | "sharedmultiref";

export interface FieldDef {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: string[]; // for select
  ref?: string; // entity key for ref / multiref; SHARED_DATA key for sharedref / sharedmultiref
  help?: string;
  list?: boolean; // show as column in register list
  importable?: boolean; // allowed in Excel/CSV import (default true for scalar types)
  default?: string | number; // used when left blank (column is NOT NULL in the database)
  section?: string; // form / detail grouping; defaults by type
}

export interface EntityDef {
  key: string; // URL segment + API path
  model: string; // Prisma delegate name
  label: string;
  plural: string;
  group: "Scope" | "Registers" | "Assurance" | "Organisation";
  titleField: string;
  description: string;
  fields: FieldDef[];
  importable?: boolean;
  legacy: string; // legacy screens this replaces (traceability)
}

/**
 * Reference data every organisation shares, such as the PCI DSS requirement list.
 * Its rows have no orgId, so links to it check that the row exists instead of
 * checking the organisation.
 */
export interface SharedDef {
  key: string;
  model: string; // Prisma delegate name
  label: string;
  plural: string;
  titleField: string;
}

const yes = true;

export const SAQ_TYPES = ["A", "A-EP", "B", "B-IP", "C", "C-VT", "P2PE", "SPoC", "D-Merchant", "D-Service Provider"];
export const CHANNEL_TYPES = ["E-commerce", "Mail / Telephone order (MOTO)", "Card present (POS)", "Unattended terminal", "Mobile", "Other"];
export const ASSET_TYPES = ["POS terminal", "PIN pad", "Server", "Workstation", "Network device", "Firewall", "Database", "Application", "Mobile device", "Paper records", "Other"];
export const RISK_ASSESSMENT = ["Not started", "In progress", "Completed"];

export const ENTITIES: EntityDef[] = [
  // ---------------- Scope ----------------
  {
    key: "merchant-profiles", model: "merchantProfile", label: "Merchant profile", plural: "Merchant profiles",
    group: "Scope", titleField: "merchantLevel",
    description: "PCI merchant level, transaction volume and acquiring bank.",
    legacy: "PCI Speed of Light set-up > PCI Merchant Profile tab",
    fields: [
      { name: "merchantLevel", label: "PCI merchant level", type: "select", options: ["Level 1", "Level 2", "Level 3", "Level 4"], required: yes, list: yes },
      { name: "transactionLevel", label: "Transaction level", type: "text", list: yes, help: "Annual card transactions, free text" },
      { name: "description", label: "Merchant description", type: "textarea", list: yes },
      { name: "acquiringBankId", label: "Acquiring bank", type: "ref", ref: "acquiring-banks", list: yes },
    ],
  },
  {
    key: "acquiring-banks", model: "acquiringBank", label: "Acquiring bank", plural: "Acquiring banks",
    group: "Scope", titleField: "name", importable: yes,
    description: "Banks that acquire your card transactions.",
    legacy: "Register new acquiring bank popup",
    fields: [
      { name: "name", label: "Bank name", type: "text", required: yes, list: yes },
      { name: "contactName", label: "Contact name", type: "text", list: yes },
      { name: "email", label: "Email", type: "email", list: yes },
      { name: "phone", label: "Phone", type: "text" },
      { name: "address", label: "Address", type: "textarea" },
      { name: "active", label: "Active", type: "bool", list: yes },
    ],
  },
  {
    key: "payment-channels", model: "paymentChannel", label: "Payment channel", plural: "Payment channels",
    group: "Scope", titleField: "name", importable: yes,
    description: "Each way you take card payments, with its MID, SAQ and AOC.",
    legacy: "PCI_Scope.aspx, PaymentChannelDetails.aspx, Payment Channel tab",
    fields: [
      { name: "name", label: "Payment channel", type: "text", required: yes, list: yes, section: "Channel" },
      { name: "channelType", label: "Channel type", type: "select", options: CHANNEL_TYPES, required: yes, list: yes, section: "Channel" },
      { name: "acquiringBankId", label: "Acquiring bank", type: "ref", ref: "acquiring-banks", list: yes, section: "Channel" },
      { name: "merchantId", label: "Merchant ID (MID)", type: "text", list: yes, section: "Channel" },
      { name: "saqType", label: "SAQ type", type: "select", options: SAQ_TYPES, list: yes, section: "Validation" },
      { name: "aocType", label: "AOC type", type: "select", options: ["Merchant", "Service provider"], section: "Validation" },
      { name: "aocExpiry", label: "AOC valid until", type: "date", list: yes, section: "Validation" },
      { name: "description", label: "Description", type: "textarea", section: "Channel" },
      { name: "locations", label: "Locations", type: "multiref", ref: "locations" },
      { name: "processors", label: "Processors", type: "multiref", ref: "processors" },
      { name: "products", label: "Products", type: "multiref", ref: "products" },
      { name: "systems", label: "Systems", type: "multiref", ref: "systems" },
      { name: "thirdParties", label: "Third parties", type: "multiref", ref: "third-parties" },
    ],
  },
  {
    key: "locations", model: "location", label: "Location", plural: "Locations",
    group: "Scope", titleField: "name", importable: yes,
    description: "Stores, offices and data centres in PCI scope.",
    legacy: "PCILocation.aspx, PCILocationMultipleUpload.aspx",
    fields: [
      { name: "name", label: "Location", type: "text", required: yes, list: yes },
      { name: "locationType", label: "Type", type: "select", options: ["Store", "Office", "Data centre", "Warehouse", "Call centre", "Other"], list: yes },
      { name: "address", label: "Address", type: "textarea" },
      { name: "city", label: "City", type: "text", list: yes },
      { name: "country", label: "Country", type: "text", list: yes },
    ],
  },
  {
    key: "processors", model: "processor", label: "Payment processor", plural: "Payment processors",
    group: "Scope", titleField: "name", importable: yes,
    description: "Processors and gateways that handle your card data.",
    legacy: "PaymentProcessor.aspx, PaymentProcessorThirdPartyRegistration.aspx",
    fields: [
      { name: "name", label: "Processor", type: "text", required: yes, list: yes, section: "Processor" },
      { name: "contactName", label: "Contact", type: "text", list: yes, section: "Processor" },
      { name: "email", label: "Email", type: "email", section: "Processor" },
      { name: "pciCompliant", label: "PCI compliant", type: "bool", list: yes, section: "PCI compliance" },
      { name: "aocExpiry", label: "AOC valid until", type: "date", list: yes, section: "PCI compliance" },
    ],
  },
  {
    key: "products", model: "product", label: "Product", plural: "Products",
    group: "Scope", titleField: "name", importable: yes,
    description: "Payment products and applications in scope.",
    legacy: "PCIProduct.aspx",
    fields: [
      { name: "name", label: "Product", type: "text", required: yes, list: yes },
      { name: "vendor", label: "Vendor", type: "text", list: yes },
      { name: "description", label: "Description", type: "textarea", list: yes },
    ],
  },
  {
    key: "systems", model: "systemRef", label: "System", plural: "Systems",
    group: "Scope", titleField: "name", importable: yes,
    description: "Reference systems that store, process or transmit card data.",
    legacy: "ReferenceSystem.aspx",
    fields: [
      { name: "name", label: "System", type: "text", required: yes, list: yes },
      { name: "description", label: "Description", type: "textarea", list: yes },
      { name: "storesCardData", label: "Stores card data", type: "bool", list: yes },
    ],
  },

  // ---------------- Registers ----------------
  {
    key: "assets", model: "asset", label: "Asset", plural: "Assets",
    group: "Registers", titleField: "name", importable: yes,
    description: "Every device, system and record in PCI scope.",
    legacy: "AssetRegister.aspx, AssetRegistration.aspx, AssetDetails.aspx, AssetMultipleUpload.aspx",
    fields: [
      { name: "assetCode", label: "Asset ID", type: "text", list: yes, section: "Identification" },
      { name: "name", label: "Asset name", type: "text", required: yes, list: yes, section: "Identification" },
      { name: "assetType", label: "Asset type", type: "select", options: ASSET_TYPES, required: yes, list: yes, section: "Identification" },
      { name: "description", label: "Description", type: "textarea", section: "Identification" },
      { name: "channelId", label: "Payment channel", type: "ref", ref: "payment-channels", list: yes, section: "Scope and ownership" },
      { name: "locationId", label: "Location", type: "ref", ref: "locations", list: yes, section: "Scope and ownership" },
      { name: "businessUnitId", label: "PCI unit", type: "ref", ref: "business-units", list: yes, section: "Scope and ownership" },
      { name: "owner", label: "Owner", type: "text", list: yes, section: "Scope and ownership" },
      { name: "ipAddress", label: "IP address", type: "text", section: "Device details" },
      { name: "serialNumber", label: "Serial number", type: "text", section: "Device details" },
      { name: "model", label: "Make / model", type: "text", section: "Device details" },
      { name: "terminalType", label: "Terminal type", type: "text", section: "Device details" },
      { name: "p2peCapable", label: "P2PE capable", type: "bool", section: "Device details" },
      { name: "supplier", label: "Supplier", type: "text", section: "Device details" },
      { name: "contractStatus", label: "Contract status", type: "select", options: ["Owned", "Leased", "Under contract", "Expired"], section: "Device details" },
      { name: "quantity", label: "Quantity", type: "number", default: 1, section: "Device details" },
      { name: "processorId", label: "Processor", type: "ref", ref: "processors", section: "Scope and ownership" },
      { name: "productId", label: "Product", type: "ref", ref: "products", section: "Scope and ownership" },
      { name: "systemId", label: "System", type: "ref", ref: "systems", section: "Scope and ownership" },
      { name: "thirdPartyId", label: "Third party", type: "ref", ref: "third-parties", section: "Scope and ownership" },
      { name: "riskAssessmentStatus", label: "Risk assessment", type: "select", options: RISK_ASSESSMENT, list: yes, section: "Risk assessment" },
      { name: "riskComment", label: "Risk comment", type: "textarea", section: "Risk assessment" },
      { name: "policies", label: "Policies", type: "multiref", ref: "policies" },
      { name: "projects", label: "Projects", type: "multiref", ref: "projects" },
      { name: "comment", label: "Comment", type: "textarea", section: "Risk assessment" },
    ],
  },
  {
    key: "risks", model: "risk", label: "Risk", plural: "Risks",
    group: "Registers", titleField: "name", importable: yes,
    description: "Risks to cardholder data, with owners, ratings and resolutions.",
    legacy: "RiskRegister.aspx, RiskRegistration.aspx, RiskDetails.aspx, RiskResolution.aspx",
    fields: [
      { name: "name", label: "Risk", type: "text", required: yes, list: yes, section: "Risk" },
      { name: "rating", label: "Rating", type: "select", options: ["HIGH", "MEDIUM", "LOW"], required: yes, list: yes, section: "Risk" },
      { name: "status", label: "Status", type: "select", options: ["OPEN", "IN_PROGRESS", "RESOLVED"], list: yes, default: "OPEN", section: "Risk" },
      { name: "owner", label: "Risk owner", type: "text", list: yes, section: "Risk" },
      { name: "resolveBy", label: "Resolve by", type: "date", list: yes, section: "Risk" },
      { name: "businessUnitId", label: "PCI unit", type: "ref", ref: "business-units", list: yes, section: "Risk" },
      { name: "description", label: "Description", type: "textarea", section: "Risk" },
      { name: "resolution", label: "Resolution", type: "textarea", section: "Resolution" },
      { name: "assets", label: "Assets", type: "multiref", ref: "assets" },
      { name: "channels", label: "Payment channels", type: "multiref", ref: "payment-channels" },
      { name: "policies", label: "Policies", type: "multiref", ref: "policies" },
      { name: "projects", label: "Projects", type: "multiref", ref: "projects" },
      { name: "thirdParties", label: "Third parties", type: "multiref", ref: "third-parties" },
    ],
  },
  {
    key: "policies", model: "policy", label: "Policy", plural: "Policies",
    group: "Registers", titleField: "name", importable: yes,
    description: "Security policies mapped to PCI DSS requirements.",
    legacy: "PolicyRegister.aspx, PolicyRegistration.aspx, PolicyDetails.aspx",
    fields: [
      { name: "name", label: "Policy", type: "text", required: yes, list: yes, section: "Policy" },
      { name: "requirements", label: "PCI DSS requirements", type: "sharedmultiref", ref: "requirements", list: yes, help: "The requirements this policy covers", section: "Policy" },
      { name: "version", label: "Version", type: "text", list: yes, section: "Policy" },
      { name: "owner", label: "Owner", type: "text", list: yes, section: "Policy" },
      { name: "status", label: "Status", type: "select", options: ["Draft", "Approved", "Retired"], list: yes, default: "Draft", section: "Review cycle" },
      { name: "lastReviewed", label: "Last reviewed", type: "date", list: yes, section: "Review cycle" },
      { name: "nextReview", label: "Next review", type: "date", section: "Review cycle" },
      { name: "description", label: "Description", type: "textarea", section: "Policy" },
      { name: "channels", label: "Payment channels", type: "multiref", ref: "payment-channels" },
      { name: "locations", label: "Locations", type: "multiref", ref: "locations" },
    ],
  },
  {
    key: "projects", model: "project", label: "Project", plural: "Projects",
    group: "Registers", titleField: "name", importable: yes,
    description: "Remediation and compliance projects.",
    legacy: "ProjectRegister.aspx, ProjectRegistration.aspx, ProjectDetails.aspx",
    fields: [
      { name: "name", label: "Project", type: "text", required: yes, list: yes, section: "Project" },
      { name: "owner", label: "Owner", type: "text", list: yes, section: "Project" },
      { name: "status", label: "Status", type: "select", options: ["Planned", "In progress", "Completed", "On hold"], list: yes, default: "Planned", section: "Progress" },
      { name: "percentComplete", label: "% complete", type: "number", list: yes, default: 0, section: "Progress" },
      { name: "startDate", label: "Start", type: "date", section: "Progress" },
      { name: "dueDate", label: "Due", type: "date", list: yes, section: "Progress" },
      { name: "description", label: "Description", type: "textarea", section: "Project" },
    ],
  },
  {
    key: "third-parties", model: "thirdParty", label: "Third party", plural: "Third parties",
    group: "Registers", titleField: "name", importable: yes,
    description: "Service providers and their PCI compliance status.",
    legacy: "ThirdPartyRegister.aspx, ThirdPartyDetails.aspx, ThirdPartyProductServicesDetails.aspx",
    fields: [
      { name: "name", label: "Company", type: "text", required: yes, list: yes, section: "Company" },
      { name: "supplierType", label: "Supplier type", type: "select", options: ["Payment gateway", "Hosting", "Managed IT", "Call centre", "Software vendor", "Other"], list: yes, section: "Company" },
      { name: "services", label: "Products / services", type: "textarea", list: yes, section: "Company" },
      { name: "contactName", label: "Contact", type: "text", section: "Contact" },
      { name: "email", label: "Email", type: "email", section: "Contact" },
      { name: "phone", label: "Phone", type: "text", section: "Contact" },
      { name: "pciCompliant", label: "PCI compliant", type: "bool", list: yes, section: "PCI compliance" },
      { name: "aocExpiry", label: "AOC valid until", type: "date", list: yes, section: "PCI compliance" },
    ],
  },

  // ---------------- Assurance ----------------
  {
    key: "reviews", model: "review", label: "QSA / ASV review", plural: "QSA / ASV reviews",
    group: "Assurance", titleField: "title",
    description: "Assessor (QSA) audits and approved scanning vendor (ASV) scans.",
    legacy: "QSARegister.aspx, ASVRegister.aspx, QSAReview.aspx, ASVReview.aspx",
    fields: [
      { name: "kind", label: "Type", type: "select", options: ["QSA", "ASV"], required: yes, list: yes, section: "Review" },
      { name: "title", label: "Title", type: "text", required: yes, list: yes, section: "Review" },
      { name: "company", label: "Company", type: "text", list: yes, section: "Review" },
      { name: "assessor", label: "Assessor", type: "text", section: "Review" },
      { name: "reviewDate", label: "Review date", type: "date", list: yes, section: "Outcome" },
      { name: "nextDue", label: "Next due", type: "date", list: yes, section: "Outcome" },
      { name: "result", label: "Result", type: "select", options: ["Pending", "Pass", "Fail"], list: yes, default: "Pending", section: "Outcome" },
      { name: "notes", label: "Notes", type: "textarea", section: "Outcome" },
    ],
  },
  {
    key: "trainings", model: "training", label: "Training record", plural: "Training & awareness",
    group: "Assurance", titleField: "title", importable: yes,
    description: "PCI security awareness training per person.",
    legacy: "PCITrainingAndAwarenessRegister.aspx",
    fields: [
      { name: "title", label: "Training", type: "text", required: yes, list: yes },
      { name: "attendee", label: "Attendee", type: "text", required: yes, list: yes },
      { name: "status", label: "Status", type: "select", options: ["Assigned", "Completed", "Overdue"], list: yes, default: "Assigned" },
      { name: "dueDate", label: "Due", type: "date", list: yes },
      { name: "completedAt", label: "Completed", type: "date", list: yes },
    ],
  },
  {
    key: "pci-requests", model: "pciRequest", label: "PCI request", plural: "PCI requests",
    group: "Assurance", titleField: "title",
    description: "Requests for new MIDs, channels or scope changes.",
    legacy: "PCIRequest.aspx, PCIRequestRegister.aspx, NewPCIScopeRequestRegister.aspx",
    fields: [
      { name: "title", label: "Request", type: "text", required: yes, list: yes },
      { name: "requestType", label: "Type", type: "select", options: ["New MID", "New payment channel", "Scope change", "Other"], required: yes, list: yes },
      { name: "requestedBy", label: "Requested by", type: "text", list: yes },
      { name: "status", label: "Status", type: "select", options: ["Submitted", "Approved", "Rejected", "Completed"], list: yes, default: "Submitted" },
      { name: "description", label: "Details", type: "textarea" },
    ],
  },

  // ---------------- Organisation ----------------
  {
    key: "business-units", model: "businessUnit", label: "PCI unit", plural: "PCI units",
    group: "Organisation", titleField: "name", importable: yes,
    description: "Business units and sub units responsible for PCI.",
    legacy: "CustomerDepartment.aspx, OrganisationTree.aspx",
    fields: [
      { name: "name", label: "PCI unit", type: "text", required: yes, list: yes },
      { name: "parentId", label: "Parent unit", type: "ref", ref: "business-units", list: yes },
      { name: "owner", label: "Owner", type: "text", list: yes },
      { name: "description", label: "Description", type: "textarea" },
    ],
  },
  {
    key: "team", model: "teamMember", label: "PCI team member", plural: "PCI team",
    group: "Organisation", titleField: "name", importable: yes,
    description: "People accountable for PCI compliance.",
    legacy: "PCI team set-up",
    fields: [
      { name: "name", label: "Name", type: "text", required: yes, list: yes },
      { name: "pciRole", label: "PCI role", type: "select", options: ["PCI lead", "IT security", "Finance", "Operations", "Legal", "Executive sponsor", "Other"], required: yes, list: yes },
      { name: "email", label: "Email", type: "email", list: yes },
      { name: "phone", label: "Phone", type: "text", list: yes },
    ],
  },
];

export const ENTITY_BY_KEY: Record<string, EntityDef> = Object.fromEntries(ENTITIES.map((e) => [e.key, e]));

export const SHARED_DATA: SharedDef[] = [
  { key: "requirements", model: "requirement", label: "PCI DSS requirement", plural: "PCI DSS requirements", titleField: "number" },
];

export const SHARED_BY_KEY: Record<string, SharedDef> = Object.fromEntries(SHARED_DATA.map((s) => [s.key, s]));

// ---------------- Assessments ----------------

/** What an assessment validates against: one SAQ, or a Report on Compliance (ROC). */
export const ASSESSMENT_TYPES = [...SAQ_TYPES, "ROC"];
export const ASSESSMENT_STATUSES = ["In progress", "Completed"];

export const RESPONSE_STATUSES = ["In Place", "In Place with CCW", "Not Applicable", "Not Tested", "Not in Place"] as const;
export type ResponseStatus = (typeof RESPONSE_STATUSES)[number];

/**
 * The answers an assessment type allows. Only the two SAQ D questionnaires and a ROC
 * allow Not Tested: every other v4.0.1 SAQ says all its requirements must be tested.
 */
export const responseStatusesFor = (type: string): ResponseStatus[] =>
  RESPONSE_STATUSES.filter((s) => s !== "Not Tested" || type === "ROC" || type.startsWith("D-"));

/** Answers that need a written explanation, and the SAQ appendix the explanation goes in. */
export const EXPLANATION_FOR: Partial<Record<ResponseStatus, string>> = {
  "In Place with CCW": "Appendix B: compensating controls worksheet",
  "Not Applicable": "Appendix C: why the requirement does not apply",
  "Not Tested": "Appendix D: why the requirement was not tested",
};

/** Short names for the principal requirements, used to group an assessment's responses. */
export const PRINCIPAL_LABELS: Record<string, string> = {
  "1": "Network security controls",
  "2": "Secure configurations",
  "3": "Protect stored account data",
  "4": "Protect card data in transit",
  "5": "Protect against malware",
  "6": "Secure systems and software",
  "7": "Restrict access by business need",
  "8": "Identify users and authenticate access",
  "9": "Restrict physical access",
  "10": "Log and monitor access",
  "11": "Test security regularly",
  "12": "Policies and security programme",
  A1: "Multi-tenant service providers",
  A2: "SSL and early TLS on POS terminals",
  A3: "Designated entities",
};
