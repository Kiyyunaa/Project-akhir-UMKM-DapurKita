import bcrypt from "bcrypt";
import db from "../database";
import { logError } from "../../middlewares/error.middleware";

export async function seedAdmin(): Promise<void> {
  const email =
    process.env.ADMIN_EMAIL?.trim() ||
    process.env.admin_email?.trim();

  const password =
    process.env.ADMIN_PASSWORD ||
    process.env.admin_password;

  const name =
    process.env.ADMIN_NAME?.trim() ||
    process.env.admin_name?.trim() ||
    "Super Admin DapurKita";

  if (!email || !password) {
    throw new Error(
      "ADMIN_EMAIL dan ADMIN_PASSWORD wajib dikonfigurasi."
    );
  }

  if (password.trim().length === 0) {
    throw new Error("ADMIN_PASSWORD tidak boleh kosong.");
  }

  try {
    const [rows]: any = await db.execute(
      "SELECT id FROM pengguna WHERE email = ? LIMIT 1",
      [email]
    );

    if (rows.length > 0) {
      console.log("Akun admin sudah tersedia.");
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    await db.execute(
      `INSERT INTO pengguna (nama_pengguna, email, kata_sandi, peran, aktif)
       VALUES (?, ?, ?, 'admin', TRUE)`,
      [name, email, hashedPassword]
    );

    console.log("Akun admin berhasil dibuat.");
  } catch (error) {
    logError("Gagal menjalankan pengisian data awal admin:", error);
    throw error;
  }
}
