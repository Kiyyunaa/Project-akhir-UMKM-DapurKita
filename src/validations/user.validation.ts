
import { z } from "zod";

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2, "Nama minimal 2 karakter").max(50, "Nama maksimal 50 karakter").optional(),
    phone: z.string().trim().min(8, "Nomor telepon minimal 8 karakter").max(20, "Nomor telepon maksimal 20 karakter").optional(),
    address: z.string().trim().min(1, "Alamat tidak boleh kosong").max(16000, "Alamat terlalu panjang").optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.phone !== undefined ||
      data.address !== undefined,
    {
      message: "Minimal satu data profil harus diisi.",
    }
  );

export const updatePasswordSchema = z.object({
  old_password: z.string().min(1, "Kata sandi lama wajib diisi"),
  new_password: z.string().min(6, "Kata sandi baru minimal 6 karakter"),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpdatePasswordInput = z.infer<typeof updatePasswordSchema>;
