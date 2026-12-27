/** Цитата для карточки «Мысль дня» (BE-270). */
export interface Quote {
  id: string;
  text: string;
  /** null — автор не указан. */
  author: string | null;
  createdAt: Date;
}
