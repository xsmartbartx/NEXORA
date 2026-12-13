import type { PlatformPillar } from "@nexora/registry";

/**
 * Static site structure: platform pillars and solutions. The global bar and
 * footer come from @nexora/chrome (built from the registry); nothing here
 * duplicates registry data.
 */

export const platformPillarSlugs: PlatformPillar[] = ["ai", "security", "cloud"];

export interface Solution {
  slug: string;
  title: string;
  description: string;
  pillars: PlatformPillar[];
}

export const solutions: Solution[] = [
  {
    slug: "ai-development",
    title: "AI Development",
    description:
      "Ship AI features on a governed, observable model layer instead of a loose API key.",
    pillars: ["ai"],
  },
  {
    slug: "cloud-security",
    title: "Cloud Security",
    description: "Know your cloud posture continuously instead of at audit time.",
    pillars: ["security", "cloud"],
  },
  {
    slug: "ai-security",
    title: "AI Security",
    description:
      "Apply the same rigor to model access and AI output that you apply to production systems.",
    pillars: ["ai", "security"],
  },
  {
    slug: "automation",
    title: "Automation",
    description:
      "Let infrastructure and security work run itself, with a human in the loop where it matters.",
    pillars: ["cloud", "ai"],
  },
];

export function getSolution(slug: string): Solution | undefined {
  return solutions.find((s) => s.slug === slug);
}
