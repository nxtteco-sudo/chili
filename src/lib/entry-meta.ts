import { Droplet, FlaskConical, Package, SprayCan, Sprout, TriangleAlert, type LucideIcon } from "lucide-react";
import { RECORD_LABEL, RECORD_MALAY } from "./labels";
import type { RecordKind } from "./types";

type Meta = { label: string; malay: string; icon: LucideIcon; dot: string; soft: string; text: string };

const look: Record<RecordKind, Omit<Meta, "label" | "malay">> = {
  supply: { icon: Package, dot: "bg-accent", soft: "bg-accent-soft", text: "text-accent" },
  stock_ab: { icon: FlaskConical, dot: "bg-baja", soft: "bg-baja-soft", text: "text-baja" },
  drip: { icon: Droplet, dot: "bg-water", soft: "bg-water-soft", text: "text-water" },
  polybag: { icon: Sprout, dot: "bg-good", soft: "bg-good-soft", text: "text-good" },
  spray: { icon: SprayCan, dot: "bg-spray", soft: "bg-spray-soft", text: "text-spray" },
  problem: { icon: TriangleAlert, dot: "bg-problem", soft: "bg-problem-soft", text: "text-problem" },
};

export const ENTRY_META = Object.fromEntries(
  (Object.keys(look) as RecordKind[]).map((k) => [k, { ...look[k], label: RECORD_LABEL[k], malay: RECORD_MALAY[k] }]),
) as Record<RecordKind, Meta>;
