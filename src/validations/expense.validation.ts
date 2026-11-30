
import { z } from "zod";

const MAX_DECIMAL = 9999999999.99;

function getJakartaDate(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  return `${year}-${month}-${day}`;
}

const expenseDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);

    return (
      !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, "Tanggal pengeluaran tidak valid");

const expenseCategorySchema = z.enum([
  "raw_material",
  "packaging",
  "fuel",
  "utility",
  "other",
]);

const expenseAmountSchema = z.coerce
  .number()
  .finite()
  .positive("Nominal pengeluaran harus lebih dari 0")
  .max(MAX_DECIMAL, "Nominal pengeluaran melebihi batas maksimum");

export const expenseSchema = z.object({
  title: z.string()
    .trim()
    .min(2, "Judul pengeluaran minimal 2 karakter")
    .max(150, "Judul pengeluaran maksimal 150 karakter"),

  category: expenseCategorySchema.default("other"),

  amount: expenseAmountSchema,

  description: z.string().optional(),

  expense_date: expenseDateSchema.default(getJakartaDate),
});

export const updateExpenseSchema = z
  .object({
    title: z.string()
      .trim()
      .min(2)
      .max(150, "Judul pengeluaran maksimal 150 karakter")
      .optional(),

    category: expenseCategorySchema.optional(),

    amount: expenseAmountSchema.optional(),

    description: z.string().optional(),

    expense_date: expenseDateSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Minimal satu data harus diisi untuk diperbarui",
  });
