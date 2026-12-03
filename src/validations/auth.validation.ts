import { z } from "zod";

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(50, "Nama maksimal 50 karakter"),
  email: z.string().trim().email("Format email tidak valid").max(100, "Email maksimal 100 karakter"),
  password: z.string().min(6, "Kata sandi minimal 6 karakter"),
  phone: z.string().trim().max(20, "Nomor telepon maksimal 20 karakter").optional(),
  address: z.string().trim().max(16000, "Alamat terlalu panjang").optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Format email tidak valid").max(100),
  password: z.string().min(1, "Kata sandi wajib diisi"),
});