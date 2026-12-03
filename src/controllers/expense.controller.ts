import type { Request, Response } from "express";
import db from "../database/database";
import { expenseCategoryToDb, mapExpenseRow } from "../database/mappers";
import { logError } from "../middlewares/error.middleware";

const EXPENSE_SELECT = `
  e.id,
  e.judul AS title,
  e.kategori_pengeluaran AS category,
  e.jumlah AS amount,
  e.deskripsi AS description,
  e.tanggal_pengeluaran AS expense_date,
  e.pengguna_id AS created_by,
  e.dibuat_pada AS created_at,
  e.diperbarui_pada AS updated_at,
  u.nama_pengguna AS created_by_name
`;

function getValidId(value: string | string[]): number | null {
  if (typeof value !== "string") {
    return null;
  }

  const id = Number(value);

  return Number.isInteger(id) && id > 0 ? id : null;
}


function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}


// 1. Ambil Semua Biaya Operasional

export async function getAllExpenses(req: Request, res: Response) {
  try {
    const { start_date, end_date, category } = req.query;

    // Pastikan semua filter berupa string
    if (
      (start_date !== undefined && typeof start_date !== "string") ||
      (end_date !== undefined && typeof end_date !== "string") ||
      (category !== undefined && typeof category !== "string")
    ) {
      return res.status(400).json({
        message: "Filter pengeluaran tidak valid.",
      });
    }

    // Setelah pemeriksaan, gunakan variabel bertipe string
    const startDate = start_date as string | undefined;
    const endDate = end_date as string | undefined;
    const categoryFilter = category as string | undefined;

    const validCategories = Object.keys(expenseCategoryToDb);

    if (
      categoryFilter &&
      !validCategories.includes(categoryFilter)
    ) {
      return res.status(400).json({
        message: "Kategori pengeluaran tidak valid.",
      });
    }

    // Validasi tanggal kalender
    if (
      (startDate && !isValidDate(startDate)) ||
      (endDate && !isValidDate(endDate))
    ) {
      return res.status(400).json({
        message: "Tanggal filter tidak valid. Gunakan format YYYY-MM-DD.",
      });
    }

    if (
      startDate &&
      endDate &&
      startDate > endDate
    ) {
      return res.status(400).json({
        message: "Tanggal awal tidak boleh melebihi tanggal akhir.",
      });
    }

    let sql = `
      SELECT ${EXPENSE_SELECT}
      FROM pengeluaran e
      LEFT JOIN pengguna u ON e.pengguna_id = u.id
      WHERE 1=1
    `;

    const params: any[] = [];

    if (startDate) {
      sql += " AND e.tanggal_pengeluaran >= ?";
      params.push(startDate);
    }

    if (endDate) {
      sql += " AND e.tanggal_pengeluaran <= ?";
      params.push(endDate);
    }

    if (categoryFilter) {
      const categoryKey =
        categoryFilter as keyof typeof expenseCategoryToDb;

      sql += " AND e.kategori_pengeluaran = ?";
      params.push(expenseCategoryToDb[categoryKey]);
    }

    sql += " ORDER BY e.tanggal_pengeluaran DESC, e.id DESC";

    const [rows]: any = await db.query(sql, params);

    return res.status(200).json({
      message: "Berhasil mengambil data biaya operasional.",
      data: rows.map(mapExpenseRow),
    });
  } catch (error) {
    logError("Gagal mengambil data biaya operasional:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan pada server saat mengambil data biaya operasional.",
    });
  }
}

// 2. Ambil Detail Biaya Operasional
export async function getExpenseById(req: Request, res: Response) {
  try {
    const id = getValidId(req.params.id);

    if (!id) {
      return res.status(400).json({
        message: "ID pengeluaran tidak valid.",
      });
    }

    const [rows]: any = await db.execute(
      `SELECT ${EXPENSE_SELECT}
       FROM pengeluaran e
       LEFT JOIN pengguna u ON e.pengguna_id = u.id
       WHERE e.id = ? LIMIT 1`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        message: "Data pengeluaran tidak ditemukan.",
      });
    }

    return res.status(200).json({
      message: "Berhasil mengambil detail pengeluaran.",
      data: mapExpenseRow(rows[0]),
    });
  } catch (error) {
    logError("Gagal mengambil detail pengeluaran:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan pada server.",
    });
  }
}

// 3. Tambah Biaya Operasional
export async function createExpense(req: Request, res: Response) {
  try {
    const adminId = req.user!.id;
    const { title, category, amount, description, expense_date } = req.body;
    const dbCategory = expenseCategoryToDb[category] || "lainnya";

    const [result]: any = await db.execute(
      `INSERT INTO pengeluaran
       (judul, kategori_pengeluaran, jumlah, deskripsi, tanggal_pengeluaran, pengguna_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [title, dbCategory, amount, description ?? null, expense_date, adminId]
    );

    const [rows]: any = await db.execute(
      `SELECT ${EXPENSE_SELECT}
       FROM pengeluaran e
       LEFT JOIN pengguna u ON e.pengguna_id = u.id
       WHERE e.id = ? LIMIT 1`,
      [result.insertId]
    );

    return res.status(201).json({
      message: "Biaya operasional berhasil dicatat.",
      data: mapExpenseRow(rows[0]),
    });
  } catch (error) {
    logError("Gagal mencatat biaya operasional:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat mencatat biaya operasional.",
    });
  }
}

// 4. Perbarui Biaya Operasional
export async function updateExpense(req: Request, res: Response) {
  try {
    const id = getValidId(req.params.id);

    if (!id) {
      return res.status(400).json({
        message: "ID pengeluaran tidak valid.",
      });
    }

    const { title, category, amount, description, expense_date } = req.body;

    const [existingRows]: any = await db.execute(
      "SELECT id FROM pengeluaran WHERE id = ? LIMIT 1",
      [id]
    );

    if (existingRows.length === 0) {
      return res.status(404).json({
        message: "Data pengeluaran tidak ditemukan.",
      });
    }

    const updates: string[] = [];
    const params: any[] = [];

    if (title !== undefined) {
      updates.push("judul = ?");
      params.push(title);
    }

    if (category !== undefined) {
      updates.push("kategori_pengeluaran = ?");
      params.push(expenseCategoryToDb[category]);
    }

    if (amount !== undefined) {
      updates.push("jumlah = ?");
      params.push(amount);
    }

    if (description !== undefined) {
      updates.push("deskripsi = ?");
      params.push(description === "" ? null : description);
    }

    if (expense_date !== undefined) {
      updates.push("tanggal_pengeluaran = ?");
      params.push(expense_date);
    }

    if (updates.length > 0) {
      params.push(id);

      await db.execute(
        `UPDATE pengeluaran SET ${updates.join(", ")} WHERE id = ?`,
        params
      );
    }

    const [rows]: any = await db.execute(
      `SELECT ${EXPENSE_SELECT}
       FROM pengeluaran e
       LEFT JOIN pengguna u ON e.pengguna_id = u.id
       WHERE e.id = ? LIMIT 1`,
      [id]
    );

    return res.status(200).json({
      message: "Biaya operasional berhasil diperbarui.",
      data: mapExpenseRow(rows[0]),
    });
  } catch (error) {
    logError("Gagal memperbarui biaya operasional:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat memperbarui biaya operasional.",
    });
  }
}

// 5. Hapus Biaya Operasional
export async function deleteExpense(req: Request, res: Response) {
  try {
    const id = getValidId(req.params.id);

    if (!id) {
      return res.status(400).json({
        message: "ID pengeluaran tidak valid.",
      });
    }

    const [result]: any = await db.execute(
      "DELETE FROM pengeluaran WHERE id = ?",
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({
        message: "Data pengeluaran tidak ditemukan.",
      });
    }

    return res.status(200).json({
      message: "Biaya operasional berhasil dihapus.",
    });
  } catch (error) {
    logError("Gagal menghapus biaya operasional:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat menghapus biaya operasional.",
    });
  }
}
