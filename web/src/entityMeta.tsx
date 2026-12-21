import {
  IconAlertTriangle, IconBuilding, IconBuildingBank, IconBuildingCommunity, IconBuildingStore, IconBriefcase,
  IconClipboardCheck, IconClipboardList, IconCreditCard, IconDevices, IconFileCertificate, IconHierarchy2, IconHistory,
  IconLayoutDashboard, IconMapPin, IconPackage, IconRoute, IconSchool, IconServer, IconShieldCheck,
  IconTransfer, IconUserCircle, IconUserCog, IconUsers, type Icon,
} from "@tabler/icons-react";

export const ENTITY_ICON: Record<string, Icon> = {
  "merchant-profiles": IconBuildingStore,
  "acquiring-banks": IconBuildingBank,
  "payment-channels": IconCreditCard,
  locations: IconMapPin,
  processors: IconTransfer,
  products: IconPackage,
  systems: IconServer,
  assets: IconDevices,
  risks: IconAlertTriangle,
  policies: IconFileCertificate,
  projects: IconRoute,
  "third-parties": IconBriefcase,
  reviews: IconShieldCheck,
  trainings: IconSchool,
  "pci-requests": IconClipboardList,
  "business-units": IconHierarchy2,
  team: IconUsers,
};

export const PAGE_ICON = {
  dashboard: IconLayoutDashboard,
  assessments: IconClipboardCheck,
  users: IconUserCog,
  audit: IconHistory,
  orgProfile: IconBuilding,
  organisations: IconBuildingCommunity,
  account: IconUserCircle,
};
