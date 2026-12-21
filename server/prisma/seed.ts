// Demo data. Every organisation, person, figure, MID, supplier, bank and compliance finding below is fictional:
// keep it that way and never use a real company's name. The only real names are products a merchant would list
// (PIN pad and firewall models, Apple Pay). Dates are relative to today so dashboards stay realistic.
import "../src/lib/env.js";
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/db.js";
import { latestStandard, matchRequirements } from "../src/lib/policyRequirements.js";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "DemoPass2026!";
const day = 86400000;
const d = (offsetDays: number) => new Date(Date.now() + offsetDays * day);

type Kind = "pos" | "ecom" | "moto";
interface Channel { kind: Kind; name: string; saq: string; desc?: string }
interface Site { name: string; short: string; city: string }
interface Profile {
  key: string; // email domain: <key>.demo
  name: string;
  industry: string;
  country: string;
  address: string;
  phone?: string;
  level: string;
  volume: string;
  description: string;
  /** [PCI lead, IT security, Finance, Executive sponsor, Site operations, Digital, Analyst, Site manager] */
  people: [string, string, string, string, string, string, string, string];
  hq: string; // city
  dc: string; // city
  contact: string; // city of contact centre
  siteType: string; // Store / Branch / Customer centre / Event venue
  sites: [Site, Site];
  channels: [Channel, Channel, Channel];
  banks: [string, string];
  bankContacts: [string, string];
}

const UK_BANKS: [string, string] = ["Albion Merchant Services", "Thameside Acquiring"];
const NL_BANKS: [string, string] = ["Lowmoor Acquiring", "Polder Merchant Bank"];
const ES_BANKS: [string, string] = ["Meseta Merchant Services", "Costa Azul Acquiring"];
const DE_BANKS: [string, string] = ["Rheinbrück Acquiring", "Elbtal Merchant Services"];
const NORDIC_BANKS: [string, string] = ["Nordlys Acquiring", "Fjordline Merchant Bank"];
const US_BANKS: [string, string] = ["Wrenfield Merchant Bank", "Lakeshore Acquiring"];

const telecomChannels = (brand: string): [Channel, Channel, Channel] => [
  { kind: "pos", name: `${brand} retail stores`, saq: "B-IP", desc: "Handset sales and top-ups at the till" },
  { kind: "ecom", name: "Online shop", saq: "A", desc: "Hosted payment page; card data never touches our servers" },
  { kind: "moto", name: "Bill payments by phone", saq: "C-VT", desc: "Agents take card payments for overdue bills" },
];
const deviceChannels = (brand: string): [Channel, Channel, Channel] => [
  { kind: "pos", name: `${brand} flagship stores`, saq: "B-IP", desc: "Card-present sales in brand stores" },
  { kind: "ecom", name: "Online store", saq: "A", desc: "Direct-to-consumer web store, hosted checkout" },
  { kind: "moto", name: "Telesales and repairs line", saq: "C-VT", desc: "Card payments for out-of-warranty repairs" },
];
const bankChannels = (branchName: string): [Channel, Channel, Channel] => [
  { kind: "pos", name: branchName, saq: "B-IP", desc: "Debit card repayments over the counter" },
  { kind: "ecom", name: "Online card repayments", saq: "A", desc: "Customers repay loans and credit cards by debit card" },
  { kind: "moto", name: "Collections call centre", saq: "C-VT", desc: "Agent-assisted repayments, pause-and-resume recording" },
];

const PROFILES: Profile[] = [
  {
    key: "wexmoor", name: "Wexmoor Bank", industry: "Banking", country: "United Kingdom", address: "Cheapside, London", phone: "+44 20 7946 0100",
    level: "Level 1", volume: "22 million card-not-present repayments a year", description: "Retail bank taking card repayments in branches, online and by phone",
    people: ["Charlotte Hughes", "Oliver Bennett", "Emily Carter", "James Whitaker", "Henry Walsh", "Sophie Turner", "George Fletcher", "Lucy Harper"],
    hq: "London", dc: "Swindon", contact: "Sunderland", siteType: "Branch",
    sites: [{ name: "Branch 014 - Holborn", short: "Branch 014", city: "London" }, { name: "Branch 027 - Leeds Briggate", short: "Branch 027", city: "Leeds" }],
    channels: bankChannels("Branch counter payments"), banks: UK_BANKS, bankContacts: ["Helen Ward", "Ian Cole"],
  },
  {
    key: "corvane", name: "Corvane Mobile", industry: "Telecommunications", country: "United Kingdom", address: "Milton Keynes, Buckinghamshire", phone: "+44 20 7946 0210",
    level: "Level 1", volume: "9 million Visa / Mastercard transactions a year", description: "Mobile operator: high-street stores, online shop and bill payments by phone",
    people: ["Thomas Reid", "Hannah Brooks", "William Grant", "Amelia Ward", "Edward Collins", "Grace Holloway", "Daniel Price", "Isabel Hart"],
    hq: "Milton Keynes", dc: "Basingstoke", contact: "Stockport", siteType: "Store",
    sites: [{ name: "Store 112 - Oxford Street", short: "Store 112", city: "London" }, { name: "Store 245 - Bristol Cabot Circus", short: "Store 245", city: "Bristol" }],
    channels: telecomChannels("Corvane"), banks: UK_BANKS, bankContacts: ["Helen Ward", "Ian Cole"],
  },
  {
    key: "norrvik", name: "Norrvik Electronics", industry: "Consumer electronics", country: "Sweden", address: "Uppsala",
    level: "Level 2", volume: "1.1 million card transactions a year", description: "Handset maker selling direct through brand stores, online and a repairs line",
    people: ["Erik Lindqvist", "Astrid Johansson", "Lars Nilsson", "Karin Berg", "Johan Eriksson", "Elin Larsson", "Anders Holm", "Ingrid Sjöberg"],
    hq: "Uppsala", dc: "Stockholm", contact: "Örebro", siteType: "Store",
    sites: [{ name: "Store 003 - Drottninggatan", short: "Store 003", city: "Stockholm" }, { name: "Store 008 - Nordstan", short: "Store 008", city: "Gothenburg" }],
    channels: deviceChannels("Norrvik"), banks: NORDIC_BANKS, bankContacts: ["Maja Lund", "Per Ekström"],
  },
  {
    key: "kaamos", name: "Kaamos Networks", industry: "Telecommunications equipment", country: "Finland", address: "Turku",
    level: "Level 2", volume: "1.8 million card transactions a year", description: "Brand stores, online store and a telesales and repairs line",
    people: ["Mikko Virtanen", "Aino Korhonen", "Juha Nieminen", "Laura Mäkinen", "Antti Laine", "Emilia Heikkinen", "Ville Koskinen", "Sanna Järvinen"],
    hq: "Turku", dc: "Lahti", contact: "Jyväskylä", siteType: "Store",
    sites: [{ name: "Store 001 - Helsinki Aleksanterinkatu", short: "Store 001", city: "Helsinki" }, { name: "Store 006 - Tampere Koskikeskus", short: "Store 006", city: "Tampere" }],
    channels: deviceChannels("Kaamos"), banks: NORDIC_BANKS, bankContacts: ["Maja Lund", "Per Ekström"],
  },
  {
    key: "larkhaven", name: "Larkhaven Devices", industry: "Consumer electronics", country: "USA", address: "Minneapolis, Minnesota", phone: "+1 612 555 0140",
    level: "Level 2", volume: "2.3 million Visa / Mastercard transactions a year", description: "Brand stores, online store and a repairs line across the US",
    people: ["Michael Turner", "Jennifer Collins", "Ryan Mitchell", "Ashley Brooks", "Kevin Murphy", "Megan Sullivan", "Brian Foster", "Rachel Coleman"],
    hq: "Minneapolis", dc: "Omaha", contact: "Tulsa", siteType: "Store",
    sites: [{ name: "Store 021 - Nicollet Mall", short: "Store 021", city: "Minneapolis" }, { name: "Store 044 - Union Square", short: "Store 044", city: "San Francisco" }],
    channels: deviceChannels("Larkhaven"), banks: US_BANKS, bankContacts: ["Nina Ross", "Carl Jensen"],
  },
  {
    key: "alborada", name: "Alborada Telecom", industry: "Telecommunications", country: "Spain", address: "Málaga",
    level: "Level 1", volume: "11 million card transactions a year", description: "Mobile and broadband operator: stores, online shop and bill payments by phone",
    people: ["Javier Morales", "Lucía Fernández", "Carlos Navarro", "Elena Ruiz", "Pablo Ortega", "Marta Gil", "Diego Romero", "Carmen Vidal"],
    hq: "Málaga", dc: "Zaragoza", contact: "Sevilla", siteType: "Store",
    sites: [{ name: "Tienda 017 - Gran Vía", short: "Tienda 017", city: "Madrid" }, { name: "Tienda 052 - Passeig de Gràcia", short: "Tienda 052", city: "Barcelona" }],
    channels: telecomChannels("Alborada"), banks: ES_BANKS, bankContacts: ["Raúl Prieto", "Sofía Herrera"],
  },
  {
    key: "sablewood", name: "Sablewood Networks", industry: "Networking technology", country: "USA", address: "Austin, Texas", phone: "+1 512 555 0170",
    level: "Level 3", volume: "180,000 e-commerce transactions a year", description: "Online training and merchandise store, event payments and telesales",
    people: ["Andrew Hayes", "Laura Simmons", "Matthew Reed", "Katherine Wells", "Jason Parker", "Nicole Bennett", "Tyler Morgan", "Heather Lawson"],
    hq: "Austin", dc: "Phoenix", contact: "Salt Lake City", siteType: "Event venue",
    sites: [{ name: "Venue 01 - Austin convention centre", short: "Venue 01", city: "Austin" }, { name: "Venue 02 - Amsterdam RAI", short: "Venue 02", city: "Amsterdam" }],
    channels: [
      { kind: "pos", name: "Conference event payments", saq: "B-IP", desc: "Card-present sales at customer events" },
      { kind: "ecom", name: "Online training store", saq: "A", desc: "Course and exam vouchers, hosted checkout" },
      { kind: "moto", name: "Telesales", saq: "C-VT", desc: "Card payments for training bundles by phone" },
    ],
    banks: US_BANKS, bankContacts: ["Nina Ross", "Carl Jensen"],
  },
  {
    key: "fenmoor", name: "Fenmoor Water", industry: "Utilities", country: "United Kingdom", address: "Lincoln, Lincolnshire", phone: "+44 20 7946 0330",
    level: "Level 1", volume: "6.5 million bill payments a year", description: "Water utility taking bill payments online, by phone and at customer centres",
    people: ["Rebecca Lawson", "Matthew Cooper", "Victoria Hammond", "Richard Ellis", "Laura Pearson", "Samuel Knight", "Jessica Moore", "Alexander Dunn"],
    hq: "Lincoln", dc: "Nottingham", contact: "Grimsby", siteType: "Customer centre",
    sites: [{ name: "Customer centre - Lincoln", short: "Lincoln centre", city: "Lincoln" }, { name: "Customer centre - Grantham", short: "Grantham centre", city: "Grantham" }],
    channels: [
      { kind: "pos", name: "Customer centre card payments", saq: "B-IP", desc: "Walk-in bill payments" },
      { kind: "ecom", name: "Online bill payments", saq: "A", desc: "Pay-your-bill page, hosted checkout" },
      { kind: "moto", name: "Billing contact centre", saq: "C-VT", desc: "Agent-assisted bill payments and payment plans" },
    ],
    banks: UK_BANKS, bankContacts: ["Helen Ward", "Ian Cole"],
  },
  {
    key: "calderbrook", name: "Calderbrook Finance", industry: "Consumer credit", country: "United Kingdom", address: "Leicester, Leicestershire", phone: "+44 20 7946 0440",
    level: "Level 2", volume: "3.2 million card repayments a year", description: "Credit card provider taking debit card repayments online and by phone",
    people: ["Natalie Brennan", "Christopher Shaw", "Eleanor Fisher", "Jonathan Pike", "Abigail Rowe", "Benjamin Marsh", "Olivia Barker", "Harriet Doyle"],
    hq: "Leicester", dc: "Derby", contact: "Leicester", siteType: "Branch",
    sites: [{ name: "Customer hub - Leicester", short: "Leicester hub", city: "Leicester" }, { name: "Customer hub - Plymouth", short: "Plymouth hub", city: "Plymouth" }],
    channels: bankChannels("Customer hub payments"), banks: UK_BANKS, bankContacts: ["Helen Ward", "Ian Cole"],
  },
  {
    key: "hartwell", name: "Hartwell Lowe", industry: "Merchant banking", country: "United Kingdom", address: "Fenchurch Street, London", phone: "+44 20 7946 0550",
    level: "Level 3", volume: "420,000 card repayments a year", description: "Merchant bank taking card repayments for motor and premium finance",
    people: ["Alistair Montgomery", "Fiona Douglas", "Peter Hargreaves", "Caroline Ashby", "Rupert Lyle", "Imogen Sinclair", "Hugo Pennington", "Eloise Carrington"],
    hq: "London", dc: "Chelmsford", contact: "Peterborough", siteType: "Branch",
    sites: [{ name: "Office 02 - Fenchurch Street", short: "Office 02", city: "London" }, { name: "Office 09 - Manchester", short: "Office 09", city: "Manchester" }],
    channels: bankChannels("Office counter payments"), banks: UK_BANKS, bankContacts: ["Helen Ward", "Ian Cole"],
  },
  {
    key: "lindwerk", name: "Lindwerk Telekom", industry: "Telecommunications", country: "Germany", address: "Stuttgart",
    level: "Level 2", volume: "2.6 million card transactions a year", description: "Broadband provider: shops, online orders and billing line",
    people: ["Lukas Becker", "Anna Schmidt", "Felix Wagner", "Lena Hoffmann", "Jonas Richter", "Mia Schneider", "Tobias Krüger", "Clara Weber"],
    hq: "Stuttgart", dc: "Frankfurt", contact: "Mannheim", siteType: "Store",
    sites: [{ name: "Shop 011 - Königstraße", short: "Shop 011", city: "Stuttgart" }, { name: "Shop 034 - Hohe Straße", short: "Shop 034", city: "Cologne" }],
    channels: telecomChannels("Lindwerk"), banks: DE_BANKS, bankContacts: ["Stefan Vogel", "Julia Brandt"],
  },
  {
    key: "dommeldal", name: "Dommeldal Bank", industry: "Banking", country: "Netherlands", address: "Eindhoven",
    level: "Level 1", volume: "14 million card-not-present payments a year", description: "Bank taking card repayments in branches, online and by phone",
    people: ["Daan de Vries", "Sanne Jansen", "Pieter Bakker", "Lotte Visser", "Bram Smit", "Femke Mulder", "Joost van Dijk", "Anouk Meijer"],
    hq: "Eindhoven", dc: "Arnhem", contact: "Groningen", siteType: "Branch",
    sites: [{ name: "Kantoor 012 - Eindhoven Centrum", short: "Kantoor 012", city: "Eindhoven" }, { name: "Kantoor 031 - Lijnbaan", short: "Kantoor 031", city: "Rotterdam" }],
    channels: bankChannels("Branch counter payments"), banks: NL_BANKS, bankContacts: ["Wouter Kok", "Iris de Graaf"],
  },
];

const pick = <T,>(arr: T[], v: number) => arr[v % arr.length];

/** The PCI DSS requirement list, loaded before seeding (empty if it has not been loaded). */
interface Req { id: number; number: string; saqTypes: string[] }

async function seedOrg(p: Profile, v: number, hash: string, reqs: Req[], extraUsers: { email: string; name: string; role: "AUDITOR" }[] = []) {
  const [lead, sec, fin, sponsor, ops, digital, analyst, siteMgr] = p.people;
  const mail = (name: string) => `${name.split(" ")[0].toLowerCase().normalize("NFD").replace(/[^a-z]/g, "")}@${p.key}.demo`;

  const org = await prisma.organization.create({
    data: {
      name: p.name, industry: p.industry, contactName: lead, contactEmail: `pci@${p.key}.demo`, phone: p.phone, address: `${p.address}, ${p.country}`,
      users: {
        create: [
          { email: `merchant@${p.key}.demo`, name: lead, role: "MERCHANT_ADMIN", passwordHash: hash },
          { email: `analyst@${p.key}.demo`, name: analyst, role: "MERCHANT_USER", passwordHash: hash },
          ...extraUsers.map((u) => ({ ...u, passwordHash: hash })),
        ],
      },
    },
  });
  const O = { orgId: org.id };

  // Organisation
  const front = await prisma.businessUnit.create({ data: { ...O, name: p.siteType === "Store" ? "Retail stores" : `${p.siteType} network`, owner: ops } });
  const digi = await prisma.businessUnit.create({ data: { ...O, name: "Digital channels", owner: digital } });
  const it = await prisma.businessUnit.create({ data: { ...O, name: "IT operations", owner: sec } });
  await prisma.businessUnit.create({ data: { ...O, name: "Customer operations", owner: fin } });
  await prisma.businessUnit.create({ data: { ...O, name: `${p.sites[0].city} region`, parentId: front.id, owner: siteMgr } });

  await prisma.teamMember.createMany({
    data: [
      { ...O, name: lead, pciRole: "PCI lead", email: mail(lead) },
      { ...O, name: sec, pciRole: "IT security", email: mail(sec) },
      { ...O, name: fin, pciRole: "Finance", email: mail(fin) },
      { ...O, name: sponsor, pciRole: "Executive sponsor", email: mail(sponsor) },
      { ...O, name: digital, pciRole: "Digital channels", email: mail(digital) },
    ],
  });

  // Scope
  const bank = await prisma.acquiringBank.create({ data: { ...O, name: p.banks[0], contactName: p.bankContacts[0], email: `merchants@${p.banks[0].split(" ")[0].toLowerCase()}.demo` } });
  const bank2 = await prisma.acquiringBank.create({ data: { ...O, name: p.banks[1], contactName: p.bankContacts[1], email: `support@${p.banks[1].split(" ")[0].toLowerCase()}.demo` } });
  await prisma.merchantProfile.create({ data: { ...O, merchantLevel: p.level, transactionLevel: p.volume, description: p.description, acquiringBankId: bank.id } });

  const [hq, dc, site1, site2, callc] = await Promise.all([
    prisma.location.create({ data: { ...O, name: "Head office", locationType: "Office", city: p.hq, country: p.country } }),
    prisma.location.create({ data: { ...O, name: "Primary data centre", locationType: "Data centre", city: p.dc, country: p.country } }),
    prisma.location.create({ data: { ...O, name: p.sites[0].name, locationType: p.siteType, city: p.sites[0].city, country: p.country } }),
    prisma.location.create({ data: { ...O, name: p.sites[1].name, locationType: p.siteType, city: p.sites[1].city, country: p.sites[1].city === "Amsterdam" ? "Netherlands" : p.country } }),
    prisma.location.create({ data: { ...O, name: "Customer contact centre", locationType: "Call centre", city: p.contact, country: p.country } }),
  ]);

  const proc1 = await prisma.processor.create({ data: { ...O, name: "Ledgerwick Processing", contactName: "Nina Ross", pciCompliant: true, aocExpiry: d(210 - v * 9) } });
  const proc2 = await prisma.processor.create({ data: { ...O, name: "SwiftGate Payments", contactName: "Omar Said", pciCompliant: true, aocExpiry: d(25 + v * 11) } });

  const prodPos = await prisma.product.create({ data: { ...O, name: "StoreTill POS 8", vendor: "TillWorks", description: "Point of sale software" } });
  const prodWeb = await prisma.product.create({ data: { ...O, name: "Hosted payment page", vendor: "SwiftGate", description: "iFrame checkout, card data never touches our servers" } });

  const sysOms = await prisma.systemRef.create({ data: { ...O, name: p.industry.includes("Bank") || p.industry === "Consumer credit" || p.industry === "Merchant banking" ? "Loan account platform" : p.industry === "Utilities" ? "Customer billing system" : "Order management system", description: "Stores account history and payment tokens only", storesCardData: false } });
  const sysTel = await prisma.systemRef.create({ data: { ...O, name: "Contact centre telephony", description: "Pause-and-resume call recording", storesCardData: false } });

  const ccCompliant = v % 3 !== 0;
  const tpHost = await prisma.thirdParty.create({ data: { ...O, name: "Fernhollow Hosting", supplierType: "Hosting", services: "Web hosting and WAF", contactName: "Eva Grant", email: "eva@fernhollow.demo", pciCompliant: true, aocExpiry: d(160 - v * 7) } });
  const tpIt = await prisma.thirdParty.create({ data: { ...O, name: "Ironvale Managed IT", supplierType: "Managed IT", services: "Firewall management, patching", pciCompliant: true, aocExpiry: d(40 + v * 13) } });
  const tpCc = await prisma.thirdParty.create({ data: { ...O, name: "VoiceLine Contact Centre", supplierType: "Call centre", services: "Overflow phone payments", pciCompliant: ccCompliant, aocExpiry: d(ccCompliant ? 120 + v * 5 : -20 - v) } });

  const mid = (n: number) => `MID-${4400 + v * 37}${String(n).padStart(3, "0")}`;
  const [cPos, cWeb, cMoto] = p.channels;
  const chPos = await prisma.paymentChannel.create({
    data: {
      ...O, name: cPos.name, description: cPos.desc, channelType: "Card present (POS)", merchantId: mid(21), saqType: cPos.saq, aocType: "Merchant", aocExpiry: d(190 - v * 15), acquiringBankId: bank.id,
      locations: { connect: [{ id: site1.id }, { id: site2.id }] }, processors: { connect: [{ id: proc1.id }] }, products: { connect: [{ id: prodPos.id }] }, systems: { connect: [{ id: sysOms.id }] }, thirdParties: { connect: [{ id: tpIt.id }] },
    },
  });
  const chWeb = await prisma.paymentChannel.create({
    data: {
      ...O, name: cWeb.name, description: cWeb.desc, channelType: "E-commerce", merchantId: mid(77), saqType: cWeb.saq, aocType: "Merchant", aocExpiry: d(300 - v * 20), acquiringBankId: bank2.id,
      locations: { connect: [{ id: dc.id }] }, processors: { connect: [{ id: proc2.id }] }, products: { connect: [{ id: prodWeb.id }] }, systems: { connect: [{ id: sysOms.id }] }, thirdParties: { connect: [{ id: tpHost.id }] },
    },
  });
  const chMoto = await prisma.paymentChannel.create({
    data: {
      ...O, name: cMoto.name, description: cMoto.desc, channelType: "Mail / Telephone order (MOTO)", merchantId: mid(93), saqType: cMoto.saq, aocType: "Merchant", aocExpiry: d(v % 2 ? 90 + v * 8 : -12 - v), acquiringBankId: bank.id,
      locations: { connect: [{ id: callc.id }] }, processors: { connect: [{ id: proc1.id }] }, systems: { connect: [{ id: sysTel.id }] }, thirdParties: { connect: [{ id: tpCc.id }] },
    },
  });

  // Policies, linked to the requirements they cover
  const covers = (numbers: string) => ({ connect: matchRequirements(numbers, reqs).ids.map((id) => ({ id })) });
  const polInfosec = await prisma.policy.create({ data: { ...O, name: "Information security policy", requirements: covers("12.1"), version: `${3 + (v % 3)}.${v % 4}`, owner: sec, status: "Approved", lastReviewed: d(-120 + v * 4), nextReview: d(245 + v * 4), channels: { connect: [{ id: chPos.id }, { id: chWeb.id }, { id: chMoto.id }] } } });
  const polAccess = await prisma.policy.create({ data: { ...O, name: "Access control policy", requirements: covers("7.1, 7.2, 8.1, 8.2, 8.3"), version: "3.0", owner: sec, status: "Approved", lastReviewed: d(-200), nextReview: d(30 - v * 4) } });
  const polDevice = await prisma.policy.create({ data: { ...O, name: "POS device inspection procedure", requirements: covers("9.5"), version: "1.3", owner: ops, status: "Approved", lastReviewed: d(-60), nextReview: d(305), channels: { connect: [{ id: chPos.id }] }, locations: { connect: [{ id: site1.id }, { id: site2.id }] } } });
  const irOverdue = v % 2 === 0;
  const polIr = await prisma.policy.create({ data: { ...O, name: "Incident response plan", requirements: covers("12.10"), version: "2.1", owner: lead, status: "Approved", lastReviewed: d(irOverdue ? -400 : -100), nextReview: d(irOverdue ? -35 : 265) } });
  const polVendor = await prisma.policy.create({ data: { ...O, name: "Vendor management policy", requirements: covers("12.8"), version: "0.9", owner: fin, status: v % 4 === 3 ? "Approved" : "Draft" } });

  // Projects
  const p2pePct = 20 + ((v * 17) % 75);
  const prjP2pe = await prisma.project.create({ data: { ...O, name: `Roll out P2PE terminals to all ${p.siteType.toLowerCase()} sites`, owner: ops, status: "In progress", percentComplete: p2pePct, startDate: d(-90), dueDate: d(45 - v * 3) } });
  const prjSeg = await prisma.project.create({ data: { ...O, name: "Network segmentation test", owner: sec, status: v % 3 === 1 ? "Completed" : "Planned", percentComplete: v % 3 === 1 ? 100 : 0, startDate: d(10), dueDate: d(60) } });
  const prjCc = await prisma.project.create({ data: { ...O, name: "Replace contact centre provider", owner: fin, status: ccCompliant ? "On hold" : "In progress", percentComplete: 10 + v * 6, startDate: d(-40), dueDate: d(-5 + v * 4) } });

  // Assets
  const s1 = p.sites[0].short, s2 = p.sites[1].short;
  const ip = (n: number) => `10.${20 + v}.${n}`;
  const assetRows = [
    { assetCode: `POS-${s1.replace(/\D/g, "") || "01"}-01`, name: `${s1} PIN pad 1`, assetType: "PIN pad", channelId: chPos.id, locationId: site1.id, businessUnitId: front.id, owner: siteMgr, serialNumber: `PP8-${22931 + v * 101}`, model: "Ingenico Lane/3000", p2peCapable: true, riskAssessmentStatus: "Completed", processorId: proc1.id, productId: prodPos.id },
    { assetCode: `POS-${s1.replace(/\D/g, "") || "01"}-02`, name: `${s1} PIN pad 2`, assetType: "PIN pad", channelId: chPos.id, locationId: site1.id, businessUnitId: front.id, owner: siteMgr, serialNumber: `PP8-${22932 + v * 101}`, model: "Ingenico Lane/3000", p2peCapable: true, riskAssessmentStatus: "Completed", processorId: proc1.id },
    { assetCode: `POS-${s2.replace(/\D/g, "") || "02"}-01`, name: `${s2} till`, assetType: "POS terminal", channelId: chPos.id, locationId: site2.id, businessUnitId: front.id, owner: siteMgr, serialNumber: `TW-${88120 + v * 7}`, model: "TillWorks T8", riskAssessmentStatus: "In progress", productId: prodPos.id },
    { assetCode: "NET-DC-FW1", name: "Data centre firewall", assetType: "Firewall", channelId: chWeb.id, locationId: dc.id, businessUnitId: it.id, owner: sec, ipAddress: `${ip(0)}.1`, model: "Palo Alto PA-3220", riskAssessmentStatus: "Completed", thirdPartyId: tpIt.id },
    { assetCode: "NET-S1-SW", name: `${s1} switch`, assetType: "Network device", channelId: chPos.id, locationId: site1.id, businessUnitId: it.id, owner: sec, ipAddress: `${ip(14)}.2`, riskAssessmentStatus: "Completed" },
    { assetCode: "SRV-APP-01", name: `${sysOms.name} server`, assetType: "Server", channelId: chWeb.id, locationId: dc.id, businessUnitId: digi.id, owner: digital, ipAddress: `${ip(5)}.20`, riskAssessmentStatus: "Completed", systemId: sysOms.id },
    { assetCode: "APP-WEB", name: `${cWeb.name} front end`, assetType: "Application", channelId: chWeb.id, locationId: dc.id, businessUnitId: digi.id, owner: digital, riskAssessmentStatus: v % 2 ? "Completed" : "In progress", productId: prodWeb.id, thirdPartyId: tpHost.id },
    { assetCode: "WS-CC-01", name: `Contact centre agent PCs (x${12 + v * 3})`, assetType: "Workstation", channelId: chMoto.id, locationId: callc.id, businessUnitId: front.id, owner: fin, quantity: 12 + v * 3, riskAssessmentStatus: pick(["Not started", "In progress", "Completed"], v), thirdPartyId: tpCc.id },
    { assetCode: "PAP-HQ", name: "Signed chargeback forms archive", assetType: "Paper records", channelId: chMoto.id, locationId: hq.id, businessUnitId: front.id, owner: fin, riskAssessmentStatus: "Not started" },
  ];
  const assets = [];
  for (const a of assetRows) {
    assets.push(
      await prisma.asset.create({
        data: { ...O, ...a, policies: { connect: a.assetType === "PIN pad" ? [{ id: polDevice.id }] : [{ id: polAccess.id }] }, projects: { connect: a.assetType === "PIN pad" || a.assetType === "POS terminal" ? [{ id: prjP2pe.id }] : [] } },
      }),
    );
  }

  // Risks
  if (!ccCompliant) {
    await prisma.risk.create({ data: { ...O, name: "Contact centre provider AOC expired", description: "VoiceLine has not supplied a current Attestation of Compliance.", rating: "HIGH", status: "OPEN", owner: fin, resolveBy: d(14), businessUnitId: front.id, thirdParties: { connect: [{ id: tpCc.id }] }, channels: { connect: [{ id: chMoto.id }] }, projects: { connect: [{ id: prjCc.id }] }, assets: { connect: [{ id: assets[7].id }] } } });
  }
  await prisma.risk.create({ data: { ...O, name: `Legacy till without P2PE at ${s2}`, description: `${p.sites[1].name} still runs a non-P2PE terminal, keeping it in full scope.`, rating: "MEDIUM", status: p2pePct > 80 ? "RESOLVED" : "IN_PROGRESS", owner: ops, resolveBy: d(45), ...(p2pePct > 80 ? { resolution: "Terminal replaced with P2PE device.", resolvedAt: d(-7) } : {}), businessUnitId: front.id, assets: { connect: [{ id: assets[2].id }] }, projects: { connect: [{ id: prjP2pe.id }] }, channels: { connect: [{ id: chPos.id }] } } });
  if (irOverdue) {
    await prisma.risk.create({ data: { ...O, name: "Incident response plan overdue for review", rating: "MEDIUM", status: "OPEN", owner: lead, resolveBy: d(-3), policies: { connect: [{ id: polIr.id }] } } });
  }
  if (v % 3 !== 1) {
    await prisma.risk.create({ data: { ...O, name: "Segmentation not tested this year", rating: "LOW", status: "OPEN", owner: sec, resolveBy: d(60), projects: { connect: [{ id: prjSeg.id }] }, assets: { connect: [{ id: assets[3].id }] } } });
  }
  await prisma.risk.create({ data: { ...O, name: `Shared admin account on ${s1} switch`, rating: "HIGH", status: "RESOLVED", owner: sec, resolution: "Individual accounts created via RADIUS; shared account disabled.", resolvedAt: d(-30 - v), policies: { connect: [{ id: polAccess.id }] }, assets: { connect: [{ id: assets[4].id }] } } });
  if (v % 4 === 2) {
    await prisma.risk.create({ data: { ...O, name: "Card numbers found in call recordings", description: "Sample of recordings shows pause-and-resume not always used by agents.", rating: "HIGH", status: "IN_PROGRESS", owner: fin, resolveBy: d(21), channels: { connect: [{ id: chMoto.id }] }, assets: { connect: [{ id: assets[7].id }] } } });
  }

  // Assurance
  const qsaResult = pick(["Pass", "Pass", "Pending", "Pass", "Fail"], v);
  await prisma.review.createMany({
    data: [
      { ...O, kind: "QSA", title: "Annual PCI DSS v4.0.1 assessment", company: "AuditCo Security", assessor: "Alex Morgan", reviewDate: d(-150 + v * 6), nextDue: d(215 + v * 6), result: qsaResult, notes: qsaResult === "Fail" ? "Two requirements not in place; remediation plan agreed." : "ROC issued; compensating controls documented." },
      { ...O, kind: "ASV", title: "Q3 external vulnerability scan", company: "Pinewatch ASV", reviewDate: d(-70 + v * 2), nextDue: d(20 + v * 2), result: v % 5 === 3 ? "Fail" : "Pass" },
      { ...O, kind: "ASV", title: "Q2 external vulnerability scan", company: "Pinewatch ASV", reviewDate: d(-160), nextDue: d(-70), result: "Pass" },
    ],
  });
  await prisma.training.createMany({
    data: [
      { ...O, title: "PCI awareness 2026", attendee: siteMgr, status: "Completed", dueDate: d(-60), completedAt: d(-75) },
      { ...O, title: "PCI awareness 2026", attendee: analyst, status: "Completed", dueDate: d(-60), completedAt: d(-70) },
      { ...O, title: "PCI awareness 2026", attendee: digital, status: "Completed", dueDate: d(-60), completedAt: d(-90) },
      { ...O, title: "PCI awareness 2026", attendee: fin, status: v % 2 ? "Completed" : "Overdue", dueDate: d(-60), ...(v % 2 ? { completedAt: d(-62) } : {}) },
      { ...O, title: "POS tamper inspection", attendee: `${s1} staff`, status: "Completed", dueDate: d(-30), completedAt: d(-31) },
      { ...O, title: "POS tamper inspection", attendee: `${s2} staff`, status: "Assigned", dueDate: d(15) },
    ],
  });
  await prisma.pciRequest.createMany({
    data: [
      { ...O, title: `MID for new ${p.siteType.toLowerCase()} site`, requestType: "New MID", requestedBy: ops, status: "Approved", decidedAt: d(-10) },
      { ...O, title: `Add Apple Pay to ${cWeb.name.toLowerCase()}`, requestType: "Scope change", requestedBy: digital, status: "Submitted" },
    ],
  });

  // An assessment in progress for the card-present channel: part answered, with evidence
  const saq = reqs.filter((r) => r.saqTypes.includes(cPos.saq));
  if (saq.length) {
    const answered = Math.round(saq.length * (0.45 + (v % 5) * 0.1));
    const evidenceFor = (n: string) =>
      n.startsWith("9.5") ? polDevice : n.startsWith("12.10") ? polIr : n.startsWith("12.8") ? polVendor : n.startsWith("12.1.") ? polInfosec : /^[78]\./.test(n) ? polAccess : null;
    await prisma.assessment.create({
      data: {
        ...O,
        standardId: (await latestStandard())!.id,
        name: `SAQ ${cPos.saq} ${new Date().getFullYear()}`,
        type: cPos.saq,
        assessor: lead,
        periodStart: d(-60),
        periodEnd: d(305),
        channels: { connect: [{ id: chPos.id }] },
        responses: {
          create: saq.map((r, i) => {
            if (i >= answered) return { requirementId: r.id };
            const by = { updatedBy: `analyst@${p.key}.demo` };
            if (r.number.startsWith("9.4.")) {
              return { requirementId: r.id, ...by, status: "Not Applicable", justification: `No paper or electronic media with card data is kept at ${p.siteType.toLowerCase()} sites; terminals send card data straight to the processor.` };
            }
            if (i % 9 === 4) return { requirementId: r.id, ...by, status: "Not in Place", owner: sec, dueDate: d(30 + i) };
            const policy = evidenceFor(r.number);
            return {
              requirementId: r.id, ...by, status: "In Place", owner: pick([sec, ops, lead], i), lastTested: d(-20 - i),
              ...(policy ? { evidence: { create: [{ orgId: org.id, entityType: "policies", entityId: policy.id, addedBy: by.updatedBy }] } } : {}),
            };
          }),
        },
      },
    });
  }

  return org;
}

async function main() {
  if (process.argv.includes("--reset")) {
    await prisma.organization.deleteMany({});
    await prisma.user.deleteMany({});
    await prisma.auditLog.deleteMany({});
  }
  if (await prisma.user.count()) {
    console.log("Database already has users; skipping seed (use --reset to wipe and reseed).");
    return;
  }
  const hash = await bcrypt.hash(DEMO_PASSWORD, 12);
  const standard = await latestStandard();
  const reqs: Req[] = standard
    ? await prisma.requirement.findMany({ where: { standardId: standard.id }, select: { id: true, number: true, saqTypes: true }, orderBy: { position: "asc" } })
    : [];
  if (!reqs.length) console.log("The PCI DSS requirement list is not loaded (npm run db:standards), so policies get no requirement links and there are no assessments.");

  await prisma.user.create({ data: { email: "admin@scopelight.demo", name: "Platform Admin", role: "PLATFORM_ADMIN", passwordHash: hash } });

  for (const [i, profile] of PROFILES.entries()) {
    // The read-only QSA login is attached to the first organisation.
    const extra = i === 0 ? [{ email: "qsa@auditco.demo", name: "Alex Morgan (QSA)", role: "AUDITOR" as const }] : [];
    const org = await seedOrg(profile, i, hash, reqs, extra);
    console.log(`Seeded ${org.name} (merchant@${profile.key}.demo)`);
  }

  // Never print a password that was set on purpose: it would end up in the cloud log.
  const shown = process.env.DEMO_PASSWORD ? "the DEMO_PASSWORD you set" : DEMO_PASSWORD;
  console.log(`Seeded ${PROFILES.length} demo organisations. Sign in with merchant@${PROFILES[0].key}.demo / ${shown}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
