/** Цитата для карточки «Мысль дня» (BE-270). */
export interface Quote {
  id: string;
  text: string;
  /** null — перевода нет, клиент показывает русский текст. */
  textEn: string | null;
  /** null — автор не указан. */
  author: string | null;
  authorEn: string | null;
  createdAt: Date;
}

export type QuoteFields = Pick<Quote, "text" | "textEn" | "author" | "authorEn">;
