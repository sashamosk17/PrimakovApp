export const sections = [
  { id: "dashboard", icon: "dashboard" },
  { id: "users", icon: "school" },
  { id: "schedule", icon: "calendar_month" },
  { id: "canteen", icon: "restaurant_menu" },
  { id: "requests", icon: "pending_actions" },
  { id: "ratings", icon: "star" },
  { id: "surveys", icon: "assignment" },
  { id: "announcements", icon: "campaign" },
  { id: "stories", icon: "auto_stories" },
  { id: "quotes", icon: "format_quote" },
  { id: "houses", icon: "shield" },
  { id: "boarding", icon: "hotel" },
  { id: "audit", icon: "shield_person" },
];

export function resolveSection(hash: string, requestsOnly: boolean) {
  if (requestsOnly) return "requests";
  return sections.find(section => "#" + section.id === hash)?.id ?? "dashboard";
}
