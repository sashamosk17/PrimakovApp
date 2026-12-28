import { Pool, PoolClient } from "pg";

export interface UnlinkedDish {
  name: string;
  description?: string | null;
  category?: string | null;
  calories?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fat?: number | null;
  weight?: number | null;
  price?: number | null;
  imageUrl?: string | null;
  isVegetarian?: boolean;
  isVegan?: boolean;
  allergens?: readonly string[] | null;
}

/** id блюда списка с таким названием; нет такого — блюдо добавляется. Так у каждого пункта меню есть блюдо (BE-290). */
export async function linkDish(client: Pool | PoolClient, dish: UnlinkedDish): Promise<string> {
  const { rows } = await client.query(
    `INSERT INTO dishes (id, name, description, category, calories, protein, carbs, fat, weight, price, image_url,
                         is_vegetarian, is_vegan, allergens)
     VALUES (gen_random_uuid(), btrim($1), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     ON CONFLICT (lower(name)) WHERE archived_at IS NULL DO UPDATE SET name = dishes.name
     RETURNING id`,
    [
      dish.name, dish.description || null, dish.category || null, dish.calories ?? null, dish.protein ?? null, dish.carbs ?? null,
      dish.fat ?? null, dish.weight ?? null, dish.price ?? null, dish.imageUrl || null, dish.isVegetarian ?? false,
      dish.isVegan ?? false, dish.allergens ?? [],
    ]
  );
  return rows[0].id;
}
