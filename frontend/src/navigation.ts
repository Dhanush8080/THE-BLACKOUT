import {
  Activity,
  ClipboardCheck,
  Clock3,
  Database,
  Flame,
  Layers3,
  Radio,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { SectionId } from "./types/api";

export interface NavItem {
  id: SectionId;
  label: string;
  shortDesc: string;
  eyebrow: string;
  icon: typeof Activity;
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: "overview",
    label: "Mission Overview",
    shortDesc: "Readiness & brief",
    eyebrow: "SYNTHETIC BENCHMARK / CONTROL ROOM",
    icon: Activity,
  },
  {
    id: "forecast",
    label: "Fire Forecast",
    shortDesc: "64×64 maps & trust",
    eyebrow: "WILDFIRE ENGINE / PARTICLE FILTER",
    icon: Flame,
  },
  {
    id: "containment",
    label: "Containment",
    shortDesc: "Crew planner & replay",
    eyebrow: "WILDFIRE ENGINE / STRATEGY SIMULATOR",
    icon: ShieldAlert,
  },
  {
    id: "evaluation",
    label: "Benchmark Evaluation",
    shortDesc: "Contract & CAL01 scoring",
    eyebrow: "STAGE 7 / OFFLINE EVALUATION FRAMEWORK",
    icon: ClipboardCheck,
  },
  {
    id: "sensors",
    label: "Sensor Intelligence",
    shortDesc: "Sources & analytics",
    eyebrow: "DATA SOURCES / SENSOR ANALYTICS",
    icon: Radio,
  },
  {
    id: "quality",
    label: "Data Quality",
    shortDesc: "Raw vs cleaned audit",
    eyebrow: "QUALITY ASSURANCE / VALIDATION & SENTINELS",
    icon: ShieldCheck,
  },
  {
    id: "scenarios",
    label: "Scenario Data",
    shortDesc: "Splits & truth labels",
    eyebrow: "BENCHMARK DESIGN / CALIBRATION & BLIND",
    icon: Layers3,
  },
  {
    id: "checkpoints",
    label: "Checkpoint Timeline",
    shortDesc: "Cutoffs & availability",
    eyebrow: "SIMULATION SCHEDULE / PACKET AVAILABILITY",
    icon: Clock3,
  },
  {
    id: "inventory",
    label: "Dataset Inventory",
    shortDesc: "Manifest & schema",
    eyebrow: "DATA MANAGEMENT / FILE REGISTRY",
    icon: Database,
  },
];
