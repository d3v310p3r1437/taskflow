/**
 * Client-safe цолны icon registry.
 *
 * icon талбар нь lucide icon-ийн НЭР (жишээ "TreePine") эсвэл эможи хадгалж болно.
 * resolveBadgeIcon нэрийг curated registry-с хайна; олдвол lucide компонент,
 * эс бөгөөс null → рендерлэгч эможи/текстээр буулгана (хуучин өгөгдөл эвдрэхгүй).
 */
import type { LucideIcon } from "lucide-react";
import {
  TreePine, Sprout, Landmark, Anchor, GraduationCap, BookOpen,
  ShieldCheck, HardHat, Heart, HandHeart, Gift, HelpingHand, Wrench,
  Megaphone, MessageCircleHeart, Trophy, Sparkles, UserPlus,
  Star, Stars, Award, Crown, Gem, Medal, Flame, Rocket, Target,
  ThumbsUp, Handshake, Lightbulb, Zap, Mountain, Compass,
} from "lucide-react";

// Бүх ашиглаж болох icon (цөм + чимэглэл + picker)
const REGISTRY: Record<string, LucideIcon> = {
  TreePine, Sprout, Landmark, Anchor, GraduationCap, BookOpen,
  ShieldCheck, HardHat, Heart, HandHeart, Gift, HelpingHand, Wrench,
  Megaphone, MessageCircleHeart, Trophy, Sparkles, UserPlus,
  Star, Stars, Award, Crown, Gem, Medal, Flame, Rocket, Target,
  ThumbsUp, Handshake, Lightbulb, Zap, Mountain, Compass,
};

/** Curated icon → компонент. Олдохгүй бол null (эможи/текст fallback). */
export function resolveBadgeIcon(name: string | null | undefined): LucideIcon | null {
  if (!name) return null;
  return REGISTRY[name] ?? null;
}

// Админ picker-т — цөм цолны icon сонголт
export const BADGE_CORE_ICON_NAMES: readonly string[] = [
  "TreePine", "Sprout", "Landmark", "Anchor", "GraduationCap", "BookOpen",
  "ShieldCheck", "HardHat", "Heart", "HandHeart", "Gift", "HelpingHand",
  "Wrench", "Megaphone", "MessageCircleHeart", "Trophy", "Sparkles",
  "UserPlus", "Medal", "Flame", "Rocket", "Target", "ThumbsUp",
  "Handshake", "Lightbulb", "Zap", "Mountain", "Compass",
];

// Админ picker-т — tier чимэглэл сонголт (хоосон = чимэглэлгүй)
export const BADGE_TIER_ICON_NAMES: readonly string[] = [
  "Star", "Stars", "Award", "Crown", "Gem", "Sparkles", "Medal",
];
