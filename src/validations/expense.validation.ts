import { z } from "zod";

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

export const expenseSchema = z.object({
  title: z.string().trim().min(2, "Judul pengeluaran minimal 2 karakter"),
  category: expenseCategorySchema.default("other"),
  amount: z.coerce.number().positive("Nominal pengeluaran harus lebih dari 0"),
  description: z.string().optional(),
  expense_date: expenseDateSchema.default(
    () => new Date().toISOString().split("T")[0]
  ),
});

export const updateExpenseSchema = z
  .object({
    title: z.string().trim().min(2).optional(),
    category: expenseCategorySchema.optional(),
    amount: z.coerce.number().positive().optional(),
    description: z.string().optional(),
    expense_date: expenseDateSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Minimal satu data harus diisi untuk diperbarui",
  });