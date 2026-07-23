/**
 * Цолны анхдагч seed ӨГӨГДӨЛ (цэвэр — @ alias-гүй тул script-ууд relative-ээр импортлож болно).
 * Бүх НЭР/БОСГО зөвхөн анхдагч — админ дараа засна. tier нэр цол бүрд ӨӨР.
 */
import type { BadgeAutoMetric } from "./metric-defs";

// Tier түвшний өнгө токен (globals.css). Хүрэл/Мөнгө/Алт/Очир = зөвхөн ӨНГӨ.
export const TIER_COLOR: Record<number, string> = {
  1: "var(--badge-bronze)",
  2: "var(--badge-silver)",
  3: "var(--badge-gold)",
  4: "var(--badge-diamond)",
};

export type SeedTier = { level: number; name: string; threshold: number; color?: string; icon?: string };

// Tier чимэглэлийн анхдагч (tier_level → lucide нэр). t1 чимэглэлгүй.
export const TIER_DECO_ICON: Record<number, string | undefined> = {
  1: undefined,
  2: "Star",
  3: "Award",
  4: "Crown",
};
export type SeedBadge = {
  key:          string;
  name:         string;
  description:  string;
  icon:         string;
  metricSource: "auto" | "manual";
  autoMetric:   BadgeAutoMetric | null;
  tiers:        SeedTier[];
};

export const BADGE_SEED: readonly SeedBadge[] = [
  {
    key: "tenure", name: "Тууштай зүтгэл", icon: "TreePine",
    description: "Байгууллагад тууштай ажилласан хугацаа",
    metricSource: "auto", autoMetric: "tenure_years",
    tiers: [
      { level: 1, name: "Шинэ мөчир", threshold: 1 },
      { level: 2, name: "Бат үндэс",  threshold: 3 },
      { level: 3, name: "Их мод",     threshold: 7 },
      { level: 4, name: "Мөнх хуш",   threshold: 15 },
    ],
  },
  {
    key: "position_tenure", name: "Албан тушаалын туршлага", icon: "Landmark",
    description: "Одоогийн албан тушаалд ажилласан хугацаа",
    metricSource: "auto", autoMetric: "position_years",
    tiers: [
      { level: 1, name: "Суурьшсан",   threshold: 1 },
      { level: 2, name: "Тогтсон",     threshold: 3 },
      { level: 3, name: "Туршлагатан", threshold: 5 },
      { level: 4, name: "Ахмад",       threshold: 10 },
    ],
  },
  {
    key: "quiz_master", name: "Мэдлэгийн эрэл", icon: "GraduationCap",
    description: "Тэнцсэн тестийн тоо",
    metricSource: "auto", autoMetric: "quiz_passed_count",
    tiers: [
      { level: 1, name: "Сурагч",    threshold: 1 },
      { level: 2, name: "Мэдлэгтэн", threshold: 5 },
      { level: 3, name: "Мэргэшсэн", threshold: 15 },
      { level: 4, name: "Эрдэмтэн",  threshold: 30 },
    ],
  },
  {
    key: "briefing", name: "Аюулгүйн сахилга", icon: "ShieldCheck",
    description: "Аюулгүй ажиллагааны заавартай танилцсан тоо",
    metricSource: "auto", autoMetric: "briefing_ack_count",
    tiers: [
      { level: 1, name: "Сонор",      threshold: 10 },
      { level: 2, name: "Сэрэмжтэй",  threshold: 30 },
      { level: 3, name: "Хамгаалагч", threshold: 90 },
      { level: 4, name: "Манаач",     threshold: 180 },
    ],
  },
  {
    key: "kudos_received", name: "Хамт олны хайр", icon: "Heart",
    description: "Хамт олноос хүлээн авсан магтаал",
    metricSource: "auto", autoMetric: "kudos_received",
    tiers: [
      { level: 1, name: "Хүндлэгдсэн", threshold: 1 },
      { level: 2, name: "Дурлагдсан",  threshold: 5 },
      { level: 3, name: "Хайрлагдсан", threshold: 15 },
      { level: 4, name: "Од",          threshold: 30 },
    ],
  },
  {
    key: "kudos_given", name: "Талархагч зүрх", icon: "HandHeart",
    description: "Бусдад илгээсэн магтаал",
    metricSource: "auto", autoMetric: "kudos_given",
    tiers: [
      { level: 1, name: "Сайхан сэтгэл", threshold: 1 },
      { level: 2, name: "Урамшуулагч",   threshold: 5 },
      { level: 3, name: "Дэмжигч",       threshold: 15 },
      { level: 4, name: "Гэрэлт зүрх",   threshold: 30 },
    ],
  },
  {
    key: "service", name: "Тусархаг гар", icon: "HelpingHand",
    description: "Гүйцэтгэж дуусгасан үйлчилгээний хүсэлт",
    metricSource: "auto", autoMetric: "service_completed",
    tiers: [
      { level: 1, name: "Туслагч", threshold: 3 },
      { level: 2, name: "Найдвар", threshold: 15 },
      { level: 3, name: "Тулгуур", threshold: 40 },
      { level: 4, name: "Аврагч",  threshold: 80 },
    ],
  },
  {
    key: "engagement", name: "Идэвхтэй санал", icon: "Megaphone",
    description: "Оролцсон судалгаа болон 360° үнэлгээ",
    metricSource: "auto", autoMetric: "survey_review_count",
    tiers: [
      { level: 1, name: "Оролцогч",   threshold: 2 },
      { level: 2, name: "Идэвхтэн",   threshold: 8 },
      { level: 3, name: "Дуу хоолой", threshold: 20 },
      { level: 4, name: "Тэргүүлэгч", threshold: 40 },
    ],
  },
  // ── Тусгай ────────────────────────────────────────────────────
  {
    key: "year_best", name: "Оны шилдэг ажилтан", icon: "Trophy",
    description: "Онцгой хувь нэмэр — гараар олгоно",
    metricSource: "manual", autoMetric: null,
    tiers: [{ level: 1, name: "Шилдэг", threshold: 0, color: "var(--badge-gold)" }],
  },
  {
    key: "new_member", name: "Шинэ гишүүн", icon: "Sparkles",
    description: "Байгууллагад орсноос 30 хоног өнгөрсөн",
    metricSource: "auto", autoMetric: "new_member",
    tiers: [{ level: 1, name: "Гишүүн", threshold: 1, color: "var(--badge-silver)" }],
  },
];
