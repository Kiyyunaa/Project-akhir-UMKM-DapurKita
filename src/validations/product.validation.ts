
import { z } from "zod";

const MAX_DECIMAL = 9999999999.99;
const MAX_INT = 2147483647;

const numberField = z.preprocess(
  (value) => {
    if (typeof value === "string" && value.trim() === "") {
      return undefined;
    }

    return value;
  },
  z.coerce.number()
);

const booleanField = z.preprocess((value) => {
  if (value === "true" || value === "1" || value === 1 || value === true) {
    return true;
  }

  if (value === "false" || value === "0" || value === 0 || value === false) {
    return false;
  }

  return value;
}, z.boolean());

const priceField = numberField.pipe(
  z.number()
    .finite()
    .min(0, "Harga minimal 0")
    .max(MAX_DECIMAL, "Harga melebihi batas maksimum")
);

const stockField = numberField.pipe(
  z.number()
    .int("Stok harus berupa bilangan bulat")
    .min(0, "Stok minimal 0")
    .max(MAX_INT, "Stok melebihi batas maksimum")
);

export const createProductSchema = z.object({
  category_id: numberField.pipe(
    z.number().int().positive("Kategori harus dipilih")
  ),

  name: z.string()
    .trim()
    .min(2, "Nama produk minimal 2 karakter")
    .max(100, "Nama produk maksimal 100 karakter"),

  description: z.string().optional(),

  capital_price: priceField,

  selling_price: priceField,

  stock: stockField.default(0),

  is_available: booleanField.optional().default(true),
});

export const updateProductSchema = z.object({
  category_id: numberField.pipe(
    z.number().int().positive("Kategori harus dipilih")
  ).optional(),

  name: z.string()
    .trim()
    .min(2, "Nama produk minimal 2 karakter")
    .max(100, "Nama produk maksimal 100 karakter")
    .optional(),

  description: z.string().optional(),

  capital_price: priceField.optional(),

  selling_price: priceField.optional(),

  stock: stockField.optional(),

  is_available: booleanField.optional(),
});
