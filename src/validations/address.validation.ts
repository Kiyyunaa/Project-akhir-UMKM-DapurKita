
import { z } from "zod";

export const createAddressSchema = z.object({
  recipient_name: z.string().trim().min(2, "Nama penerima minimal 2 karakter").max(100),
  phone: z.string().trim().min(8, "Nomor telepon minimal 8 karakter").max(20),
  detail_address: z.string().trim().min(5, "Detail alamat minimal 5 karakter"),
  province: z.string().trim().optional(),
  city: z.string().trim().optional(),
  district: z.string().trim().optional(),
  postal_code: z.string().trim().max(10).optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  is_primary: z.boolean().optional().default(false),
});

export const updateAddressSchema = createAddressSchema
  .partial()
  .omit({ is_primary: true })
  .refine(
    (data) => Object.keys(data).length > 0,
    "Minimal satu data alamat harus diisi."
  );
