import type { Request, Response } from "express";
import db from "../database/database";
import { logError } from "../middlewares/error.middleware";

// Mengambil seluruh alamat milik pengguna
export async function getMyAddresses(req: Request, res: Response) {
  try {
    const userId = req.user!.id;

    const [rows]: any = await db.execute(
      `SELECT
        id,
        nama_penerima AS recipient_name,
        telepon AS phone,
        detail_alamat AS detail_address,
        provinsi AS province,
        kota AS city,
        kecamatan AS district,
        kode_pos AS postal_code,
        latitude,
        longitude,
        utama AS is_primary,
        dibuat_pada AS created_at,
        diperbarui_pada AS updated_at
       FROM alamat
       WHERE pengguna_id = ?
       ORDER BY utama DESC, id DESC`,
      [userId]);

    return res.status(200).json({
      message: "Berhasil mengambil daftar alamat.",
      data: rows,
    });
  } catch (error) {
    logError("Gagal mengambil daftar alamat:", error);
    return res.status(500).json({
      message: "Terjadi kesalahan saat mengambil alamat.",
    });
  }
}

// Mengambil detail alamat milik pengguna
export async function getAddressById(req: Request, res: Response) {
  try {
    const userId = req.user!.id;
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "ID alamat tidak valid.",
      });
    }

    const [rows]: any = await db.execute(
      `SELECT
        id,
        nama_penerima AS recipient_name,
        telepon AS phone,
        detail_alamat AS detail_address,
        provinsi AS province,
        kota AS city,
        kecamatan AS district,
        kode_pos AS postal_code,
        latitude,
        longitude,
        utama AS is_primary,
        dibuat_pada AS created_at,
        diperbarui_pada AS updated_at
       FROM alamat
       WHERE id = ? AND pengguna_id = ?
       LIMIT 1`,
      [id, userId]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        message: "Alamat tidak ditemukan.",
      });
    }

    return res.status(200).json({
      message: "Berhasil mengambil detail alamat.",
      data: rows[0],
    });
  } catch (error) {
    logError("Gagal mengambil detail alamat:", error);
    return res.status(500).json({
      message: "Terjadi kesalahan saat mengambil detail alamat.",
    });
  }
}

// Menambahkan alamat baru
export async function createAddress(req: Request, res: Response) {
  let connection: Awaited<ReturnType<typeof db.getConnection>> | undefined;
  let transactionStarted = false;

  try {
    connection = await db.getConnection();

    const userId = req.user!.id;
    const {
      recipient_name,
      phone,
      detail_address,
      province,
      city,
      district,
      postal_code,
      latitude,
      longitude,
      is_primary,
    } = req.body;

    await connection.beginTransaction();
    transactionStarted = true;

    await connection.execute(
      "SELECT id FROM pengguna WHERE id = ? FOR UPDATE",
      [userId]
    );

    const [existingAddresses]: any = await connection.execute(
      `SELECT id
       FROM alamat
       WHERE pengguna_id = ?
       LIMIT 1`,
      [userId]
    );

    const shouldBePrimary =
      existingAddresses.length === 0 || Boolean(is_primary);

    const [result]: any = await connection.execute(
      `INSERT INTO alamat (
        pengguna_id,
        nama_penerima,
        telepon,
        detail_alamat,
        provinsi,
        kota,
        kecamatan,
        kode_pos,
        latitude,
        longitude,
        utama
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        recipient_name,
        phone,
        detail_address,
        province || null,
        city || null,
        district || null,
        postal_code || null,
        latitude ?? null,
        longitude ?? null,
        shouldBePrimary,
      ]
    );

    const addressId = result.insertId;

    if (shouldBePrimary) {
      await connection.execute(
        `UPDATE alamat
         SET utama = FALSE
         WHERE pengguna_id = ? AND id != ?`,
        [userId, addressId]
      );
    }

    await connection.commit();
    transactionStarted = false;

    return res.status(201).json({
      message: "Alamat berhasil ditambahkan.",
      data: {
        id: addressId,
        recipient_name,
        phone,
        detail_address,
        province: province || null,
        city: city || null,
        district: district || null,
        postal_code: postal_code || null,
        latitude: latitude ?? null,
        longitude: longitude ?? null,
        is_primary: shouldBePrimary,
      },
    });
  } catch (error) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        logError("Gagal membatalkan transaksi tambah alamat:", rollbackError);
      }
    }

    logError("Gagal menambahkan alamat:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat menambahkan alamat.",
    });
  } finally {
    connection?.release();
  }
}

// Mengubah alamat milik pengguna
export async function updateAddress(req: Request, res: Response) {
  try {
    const userId = req.user!.id;
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "ID alamat tidak valid.",
      });
    }

    const fields: Record<string, string> = {
      recipient_name: "nama_penerima",
      phone: "telepon",
      detail_address: "detail_alamat",
      province: "provinsi",
      city: "kota",
      district: "kecamatan",
      postal_code: "kode_pos",
      latitude: "latitude",
      longitude: "longitude",
    };

    const updates = Object.entries(fields).filter(
      ([key]) => req.body[key] !== undefined
    );

    if (updates.length === 0) {
      return res.status(400).json({
        message: "Tidak ada data alamat yang diubah.",
      });
    }

    const values = updates.map(([key]) => req.body[key] ?? null);

    const setClause = updates
      .map(([, column]) => `${column} = ?`)
      .join(", ");

    const [result]: any = await db.execute(
      `UPDATE alamat SET ${setClause}
       WHERE id = ? AND pengguna_id = ?`,
      [...values, id, userId]
    );

    if (result.affectedRows === 0) {
      const [rows]: any = await db.execute(
        "SELECT id FROM alamat WHERE id = ? AND pengguna_id = ?",
        [id, userId]
      );

      if (rows.length === 0) {
        return res.status(404).json({
          message: "Alamat tidak ditemukan.",
        });
      }
    }

    return res.status(200).json({
      message: "Alamat berhasil diperbarui.",
    });
  } catch (error) {
    logError("Gagal memperbarui alamat:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat memperbarui alamat.",
    });
  }
}

// Menghapus alamat milik pengguna
export async function deleteAddress(req: Request, res: Response) {
  let connection: Awaited<ReturnType<typeof db.getConnection>> | undefined;
  let transactionStarted = false;

  try {
    connection = await db.getConnection();

    const userId = req.user!.id;
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "ID alamat tidak valid.",
      });
    }

    await connection.beginTransaction();
    transactionStarted = true;

    await connection.execute(
      "SELECT id FROM pengguna WHERE id = ? FOR UPDATE",
      [userId]
    );

    const [rows]: any = await connection.execute(
      `SELECT id, utama
       FROM alamat
       WHERE id = ? AND pengguna_id = ?
       FOR UPDATE`,
      [id, userId]
    );

    if (rows.length === 0) {
      await connection.rollback();
      transactionStarted = false;

      return res.status(404).json({
        message: "Alamat tidak ditemukan.",
      });
    }

    const wasPrimary = Boolean(rows[0].utama);

    await connection.execute(
      "DELETE FROM alamat WHERE id = ? AND pengguna_id = ?",
      [id, userId]
    );

    if (wasPrimary) {
      const [remaining]: any = await connection.execute(
        `SELECT id
         FROM alamat
         WHERE pengguna_id = ?
         ORDER BY id ASC
         LIMIT 1`,
        [userId]
      );

      if (remaining.length > 0) {
        await connection.execute(
          `UPDATE alamat
           SET utama = TRUE
           WHERE id = ? AND pengguna_id = ?`,
          [remaining[0].id, userId]
        );
      }
    }

    await connection.commit();
    transactionStarted = false;

    return res.status(200).json({
      message: "Alamat berhasil dihapus.",
    });
  } catch (error) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        logError("Gagal membatalkan transaksi hapus alamat:", rollbackError);
      }
    }

    logError("Gagal menghapus alamat:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat menghapus alamat.",
    });
  } finally {
    connection?.release();
  }
}

// Menjadikan alamat sebagai alamat utama
// Menjadikan alamat sebagai alamat utama
export async function setPrimaryAddress(req: Request, res: Response) {
  let connection: Awaited<ReturnType<typeof db.getConnection>> | undefined;
  let transactionStarted = false;

  try {
    connection = await db.getConnection();

    const userId = req.user!.id;
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "ID alamat tidak valid.",
      });
    }

    await connection.beginTransaction();
    transactionStarted = true;

    await connection.execute(
      "SELECT id FROM pengguna WHERE id = ? FOR UPDATE",
      [userId]
    );

    const [rows]: any = await connection.execute(
      `SELECT id
       FROM alamat
       WHERE id = ? AND pengguna_id = ?
       FOR UPDATE`,
      [id, userId]
    );

    if (rows.length === 0) {
      await connection.rollback();
      transactionStarted = false;

      return res.status(404).json({
        message: "Alamat tidak ditemukan.",
      });
    }

    await connection.execute(
      `UPDATE alamat
       SET utama = FALSE
       WHERE pengguna_id = ?`,
      [userId]
    );

    await connection.execute(
      `UPDATE alamat
       SET utama = TRUE
       WHERE id = ? AND pengguna_id = ?`,
      [id, userId]
    );

    await connection.commit();
    transactionStarted = false;

    return res.status(200).json({
      message: "Alamat utama berhasil diperbarui.",
    });
  } catch (error) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        logError("Gagal membatalkan transaksi ubah alamat utama:", rollbackError);
      }
    }

    logError("Gagal mengubah alamat utama:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat mengubah alamat utama.",
    });
  } finally {
    connection?.release();
  }
}
