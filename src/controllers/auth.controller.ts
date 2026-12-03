import type { Request, Response } from "express";
import bcrypt from "bcrypt";
import db from "../database/database";
import { generateToken } from "../config/jwt";
import { mapUserRow, roleToDb } from "../database/mappers";
import { disconnectUserSockets } from "../sockets/notification.socket";
import { logError } from "../middlewares/error.middleware";

// Ambil alamat utama pengguna (skema menyimpan alamat di tabel terpisah)
async function getPrimaryAddress(userId: number): Promise<string | null> {
  const [rows]: any = await db.execute(
    "SELECT detail_alamat AS address FROM alamat WHERE pengguna_id = ? AND utama = TRUE LIMIT 1",
    [userId]
  );
  return rows[0]?.address ?? null;
}

// 1. Registrasi Akun Pengguna Baru (Peran otomatis 'user')

export async function register(req: Request, res: Response) {
  let connection: Awaited<ReturnType<typeof db.getConnection>> | null = null;
  let transactionStarted = false;

  try {
    const { name, email, password, phone, address } = req.body;

    connection = await db.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    // Cek email yang sudah terdaftar
    const [existing]: any = await connection.execute(
      "SELECT id FROM pengguna WHERE email = ? LIMIT 1",
      [email]
    );

    if (existing.length > 0) {
      await connection.rollback();
      transactionStarted = false;

      return res.status(409).json({
        message: "Email sudah terdaftar. Silakan gunakan email lain.",
      });
    }

    // Hash kata sandi
    const hashedPassword = await bcrypt.hash(password, 10);

    // Simpan akun pengguna
    const [result]: any = await connection.execute(
      `INSERT INTO pengguna
       (nama_pengguna, email, kata_sandi, telepon, peran, aktif)
       VALUES (?, ?, ?, ?, ?, TRUE)`,
      [name, email, hashedPassword, phone || null, roleToDb("user")]
    );

    const userId = result.insertId;

    // Simpan alamat utama jika tersedia
    if (address) {
      await connection.execute(
        `INSERT INTO alamat
         (pengguna_id, nama_penerima, telepon, detail_alamat, utama)
         VALUES (?, ?, ?, ?, TRUE)`,
        [userId, name, phone || "", address]
      );
    }

    // Buat token sebelum transaksi diselesaikan
   const token = generateToken({
  id: userId,
  role: "user",
  name,
  email,
  token_version: 0,
});
    await connection.commit();
    transactionStarted = false;

    return res.status(201).json({
      message: "Registrasi berhasil.",
      data: {
        id: userId,
        name,
        email,
        phone,
        address: address || null,
        role: "user",
      },
      token,
    });
    } catch (error: any) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        logError("Gagal membatalkan transaksi registrasi:", rollbackError);
      }
    }

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        message: "Email sudah terdaftar. Silakan gunakan email lain.",
      });
    }

    logError("Gagal registrasi:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan pada server saat registrasi.",
    });
  } finally {
    connection?.release();
  }
}
// 2. Masuk Akun (Pengguna & Admin)

export async function login(req: Request, res: Response) {
  try {
    const { email, password } = req.body;

    // Cari akun berdasarkan email
    const [users]: any = await db.execute(
  `SELECT id, nama_pengguna AS name, email,
          kata_sandi AS password, peran, telepon AS phone,
          aktif, token_version
   FROM pengguna
   WHERE email = ?
   LIMIT 1`,
  [email]
);

    if (users.length === 0) {
      return res.status(401).json({
        message: "Email atau kata sandi tidak valid.",
      });
    }

    const user = mapUserRow(users[0]);

    // Periksa status akun
    if (!user.aktif) {
      return res.status(403).json({
        message: "Akun Anda sedang dinonaktifkan.",
      });
    }

    // Periksa kata sandi
    const passwordValid = await bcrypt.compare(password, user.password);

    if (!passwordValid) {
      return res.status(401).json({
        message: "Email atau kata sandi tidak valid.",
      });
    }

    // Ambil alamat utama
    const address = await getPrimaryAddress(user.id);

    // Buat JWT
    const token = generateToken({
  id: user.id,
  role: user.role,
  name: user.name,
  email: user.email,
  token_version: user.token_version,
});

    return res.status(200).json({
      message: "Masuk berhasil.",
      data: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        address,
        role: user.role,
      },
      token,
    });
  } catch (error) {
    logError("Gagal masuk:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan pada server saat masuk.",
    });
  }
}


// 3. Mengambil Profil Pengguna yang Sedang Masuk
export async function getProfile(req: Request, res: Response) {
  try {
    const userId = req.user!.id;

    const [users]: any = await db.execute(
      `SELECT p.id, p.nama_pengguna AS name, p.email, p.telepon AS phone,
              p.peran, p.dibuat_pada AS created_at,
              a.detail_alamat AS address
       FROM pengguna p
       LEFT JOIN alamat a ON a.pengguna_id = p.id AND a.utama = TRUE
       WHERE p.id = ? LIMIT 1`,
      [userId]
    );

    if (users.length === 0) {
      return res.status(404).json({
        message: "Pengguna tidak ditemukan.",
      });
    }

    return res.status(200).json({
      message: "Berhasil mengambil profil.",
      data: mapUserRow(users[0]),
    });
  } catch (error) {
    logError("Gagal mengambil profil:", error);
    return res.status(500).json({
      message: "Terjadi kesalahan pada server.",
    });
  }
}

// 4. Perbarui Profil Pengguna

export async function updateProfile(req: Request, res: Response) {
  const connection = await db.getConnection();
  let transactionStarted = false;

  try {
    const userId = req.user!.id;
    const { name, phone, address } = req.body;

    await connection.beginTransaction();
    transactionStarted = true;

    const [userRows]: any = await connection.execute(
      `SELECT nama_pengguna, telepon
       FROM pengguna
       WHERE id = ?
       LIMIT 1
       FOR UPDATE`,
      [userId]
    );

    if (userRows.length === 0) {
      await connection.rollback();
      transactionStarted = false;

      return res.status(404).json({
        message: "Pengguna tidak ditemukan.",
      });
    }

    const currentUser = userRows[0];

    await connection.execute(
      `UPDATE pengguna
       SET nama_pengguna = COALESCE(?, nama_pengguna),
           telepon = COALESCE(?, telepon)
       WHERE id = ?`,
      [name ?? null, phone ?? null, userId]
    );

    if (address !== undefined) {
      const [updated]: any = await connection.execute(
        `UPDATE alamat
         SET detail_alamat = ?,
             nama_penerima = ?,
             telepon = ?
         WHERE pengguna_id = ? AND utama = TRUE`,
        [
          address,
          name ?? currentUser.nama_pengguna,
          phone ?? currentUser.telepon ?? "",
          userId,
        ]
      );

      if (updated.affectedRows === 0) {
        await connection.execute(
          `INSERT INTO alamat
           (pengguna_id, nama_penerima, telepon, detail_alamat, utama)
           VALUES (?, ?, ?, ?, TRUE)`,
          [
            userId,
            name ?? currentUser.nama_pengguna,
            phone ?? currentUser.telepon ?? "",
            address,
          ]
        );
      }
    }

    const [users]: any = await connection.execute(
      `SELECT
         p.id,
         p.nama_pengguna AS name,
         p.email,
         p.telepon AS phone,
         p.peran,
         a.detail_alamat AS address
       FROM pengguna p
       LEFT JOIN alamat a
         ON a.pengguna_id = p.id AND a.utama = TRUE
       WHERE p.id = ?
       LIMIT 1`,
      [userId]
    );

    await connection.commit();
    transactionStarted = false;

    return res.status(200).json({
      message: "Profil berhasil diperbarui.",
      data: mapUserRow(users[0]),
    });
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        logError("Gagal membatalkan transaksi perbarui profil:", rollbackError);
      }
    }

    logError("Gagal memperbarui profil:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan pada server saat memperbarui profil.",
    });
  } finally {
    connection.release();
  }
}

// 5. Keluar: invalidasi seluruh token lama pengguna.
export async function logout(req: Request, res: Response) {
  try {
    const userId = req.user!.id;

    await db.execute(
      "UPDATE pengguna SET token_version = token_version + 1 WHERE id = ?",
      [userId]
    );

    // Sesi sudah dicabut di DB; putuskan socket lama agar tidak menerima notifikasi.
    disconnectUserSockets(userId);

    return res.status(200).json({
      message: "Keluar berhasil.",
    });
  } catch (error) {
    logError("Gagal keluar:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan pada server saat keluar.",
    });
  }
}
