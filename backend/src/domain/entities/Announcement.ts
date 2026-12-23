export interface Announcement {
  id: string;
  title: string;
  description: string;
  content?: string;
  imageUrl?: string;
  date: Date;
  category: "EVENT" | "NEWS" | "MAINTENANCE" | "IMPORTANT" | string;
  createdAt: Date;
  /** null — учётка автора стёрта (BE-68). */
  authorId: string | null;
}
