/** Блюдо из общего списка столовой (BE-290). null — не указано. */
export interface DishFields {
  name: string;
  nameEn: string | null;
  description: string | null;
  descriptionEn: string | null;
  category: string | null;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  weight: number | null;
  price: number | null;
  imageUrl: string | null;
  isVegetarian: boolean;
  isVegan: boolean;
  allergens: string[];
}

export interface Dish extends DishFields {
  id: string;
}
