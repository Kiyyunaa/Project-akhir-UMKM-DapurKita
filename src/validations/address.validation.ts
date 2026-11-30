
import { z } from "zod";

const latitudeSchema = z.number()
  .finite()
  .min(-90, "Latitude minimal -90")
  .max(90, "Latitude maksimal 90");

const longitudeSchema = z.number()
  .finite()
  .min(-180, "Longitude minimal -180")
  .max(180, "Longitude maksimal 180");

export const createAddressSchema = z.object({
  recipient_name: z.string()
    .trim()
    .min(2, "Nama penerima minimal 2 karakter")
    .max(100, "Nama penerima maksimal 100 karakter"),

  phone: z.string()
    .trim()
    .min(8, "Nomor telepon minimal 8 karakter")
    .max(20, "Nomor telepon maksimal 20 karakter"),

  detail_address: z.string()
    .trim()
    .min(5, "Detail alamat minimal 5 karakter"),

  province: z.string().trim().max(100).optional(),

  city: z.string().trim().max(100).optional(),

  district: z.string().trim().max(100).optional(),

  postal_code: z.string().trim().max(10).optional(),

  latitude: latitudeSchema.optional(),

  longitude: longitudeSchema.optional(),

  is_primary: z.boolean().optional().default(false),
});

export const updateAddressSchema = createAddressSchema
  .partial()
  .omit({ is_primary: true })
  .refine(
    (data) => Object.keys(data).length > 0,
    "Minimal satu data alamat harus diisi."
  );
