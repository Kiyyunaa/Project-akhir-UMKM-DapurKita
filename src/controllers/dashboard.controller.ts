import type { Request, Response } from "express";
import db from "../database/database";
import { expenseCategoryFromDb, orderStatusFromDb } from "../database/mappers";
import { logError } from "../middlewares/error.middleware";

// Subkueri untuk menghitung total modal (HPP) dari potret item pesanan
const TOTAL_CAPITAL = `COALESCE((
  SELECT SUM(ii.harga_modal * ii.kuantitas)
  FROM item_pesanan ii WHERE ii.pesanan_id = o.id
), 0)`;

function isValidDateString(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// 12 bulan kalender berturut-turut yang berakhir pada bulan acuan.
function last12MonthPeriods(anchor: string): string[] {
  const match = /^(\d{4})-(\d{2})$/.exec(anchor);
  if (!match) return [];

  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return [];

  const periods: string[] = [];

  for (let i = 11; i >= 0; i--) {
    const date = new Date(Date.UTC(year, month - 1 - i, 1));
    periods.push(
      `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`
    );
  }

  return periods;
}

// Deretan tanggal inklusif dari awal sampai akhir (dipakai grafik harian).
function dayPeriodsBetween(start: string, end: string): string[] {
  const startDate = new Date(`${start}T00:00:00Z`);
  const endDate = new Date(`${end}T00:00:00Z`);

  if (
    Number.isNaN(startDate.getTime()) ||
    Number.isNaN(endDate.getTime()) ||
    startDate.toISOString().slice(0, 10) !== start ||
    endDate.toISOString().slice(0, 10) !== end
  ) {
    return [];
  }

  const periods: string[] = [];
  const cursor = new Date(startDate.getTime());

  while (cursor <= endDate && periods.length < 400) {
    periods.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return periods;
}

// 1. Analisis Keuangan & Laba (Omzet, Modal, Laba Kotor, Operasional, Laba Bersih)
export async function getFinancialAnalytics(req: Request, res: Response) {
  try {
    const { start_date, end_date } = req.query;

    if (start_date !== undefined && !isValidDateString(start_date)) {
      return res.status(400).json({
        message: "start_date harus berformat YYYY-MM-DD.",
      });
    }
    if (end_date !== undefined && !isValidDateString(end_date)) {
      return res.status(400).json({
        message: "end_date harus berformat YYYY-MM-DD.",
      });
    }

    let orderFilter = "o.status != 'dibatalkan'";
    let expenseFilter = "1=1";
    const orderParams: any[] = [];
    const expenseParams: any[] = [];

    if (start_date) {
      orderFilter += " AND DATE(o.dibuat_pada) >= ?";
      expenseFilter += " AND e.tanggal_pengeluaran >= ?";
      orderParams.push(start_date);
      expenseParams.push(start_date);
    }
    if (end_date) {
      orderFilter += " AND DATE(o.dibuat_pada) <= ?";
      expenseFilter += " AND e.tanggal_pengeluaran <= ?";
      orderParams.push(end_date);
      expenseParams.push(end_date);
    }

    // Hitung Omzet (Pendapatan Kotor) & Total Modal (HPP)
    const [orderRows]: any = await db.query(
      `SELECT
         COALESCE(SUM(o.total_jumlah), 0) AS total_revenue,
         COALESCE(SUM(${TOTAL_CAPITAL}), 0) AS total_cogs,
         COUNT(o.id) AS total_orders
       FROM pesanan o
       WHERE ${orderFilter}`,
      orderParams
    );

    // Hitung Total Biaya Operasional (Pengeluaran)
    const [expenseRows]: any = await db.query(
      `SELECT
         COALESCE(SUM(e.jumlah), 0) AS total_expenses,
         COUNT(e.id) AS total_entries
       FROM pengeluaran e
       WHERE ${expenseFilter}`,
      expenseParams
    );

    const totalRevenue = Number(orderRows[0].total_revenue);
    const totalCOGS = Number(orderRows[0].total_cogs);
    const grossProfit = totalRevenue - totalCOGS; // Laba Kotor = Omzet - Modal
    const totalExpenses = Number(expenseRows[0].total_expenses);
    const netProfit = grossProfit - totalExpenses; // Laba Bersih = Laba Kotor - Operasional

    // Rincian Pengeluaran per Kategori
    const [expenseByCategory]: any = await db.query(
      `SELECT e.kategori_pengeluaran AS category, COALESCE(SUM(e.jumlah), 0) AS amount
       FROM pengeluaran e
       WHERE ${expenseFilter}
       GROUP BY e.kategori_pengeluaran`,
      expenseParams
    );

    // Distribusi Status Pesanan
    const [orderStatusStats]: any = await db.query(
      "SELECT o.status, COUNT(o.id) AS count FROM pesanan o GROUP BY o.status"
    );

    // Statistik Produk
    const [productStats]: any = await db.query(
      `SELECT
         COUNT(id) AS total_products,
         SUM(CASE WHEN stok <= 5 THEN 1 ELSE 0 END) AS low_stock_count
       FROM produk`
    );

    return res.status(200).json({
      message: "Berhasil memuat analitik keuangan.",
      data: {
        summary: {
          gross_revenue: totalRevenue,               // Pendapatan Kotor (Omzet)
          total_cogs: totalCOGS,                     // Total Modal (HPP)
          gross_profit: grossProfit,                 // Laba Kotor
          total_operational_expenses: totalExpenses, // Biaya Operasional
          net_profit: netProfit,                     // Laba Bersih
          total_orders: Number(orderRows[0].total_orders),
        },
        expense_by_category: expenseByCategory.map((item: any) => ({
          ...item,
          category: expenseCategoryFromDb[item.category] ?? item.category,
        })),
        order_status_distribution: orderStatusStats.map((item: any) => ({
          ...item,
          status: orderStatusFromDb[item.status] ?? item.status,
        })),
        product_overview: {
          total_products: Number(productStats[0].total_products),
          low_stock_products: Number(productStats[0].low_stock_count || 0),
        },
      },
    });
  } catch (error) {
    logError("Gagal mengambil analitik keuangan:", error);
    return res.status(500).json({
      message: "Terjadi kesalahan saat memuat analitik dasbor.",
    });
  }
}

// 2. Data Grafik Penjualan Harian & Bulanan
export async function getSalesChart(req: Request, res: Response) {
  try {
    const type = req.query.type === "monthly" ? "monthly" : "daily";

    if (type === "monthly") {
      // Bulan diambil dari tanggal basis data agar konsisten dengan DATE_FORMAT
      // pada kueri di bawah (tidak bergantung zona waktu Node).
      const [clock]: any = await db.query(
        `SELECT DATE_FORMAT(CURDATE(), '%Y-%m') AS period`
      );
      const anchor =
        String(clock[0]?.period ?? "") || new Date().toISOString().slice(0, 7);
      const periods = last12MonthPeriods(anchor);

      const [orders]: any = await db.query(
        `SELECT
           DATE_FORMAT(o.dibuat_pada, '%Y-%m') AS period,
           COALESCE(SUM(o.total_jumlah), 0) AS revenue,
           COALESCE(SUM(${TOTAL_CAPITAL}), 0) AS cogs
         FROM pesanan o
         WHERE o.status != 'dibatalkan'
         GROUP BY period
         ORDER BY period DESC
         LIMIT 12`
      );

      const [expenses]: any = await db.query(
        `SELECT
           DATE_FORMAT(e.tanggal_pengeluaran, '%Y-%m') AS period,
           COALESCE(SUM(e.jumlah), 0) AS expense
         FROM pengeluaran e
         GROUP BY period
         ORDER BY period DESC
         LIMIT 12`
      );

      const orderMap = new Map<string, { revenue: number; cogs: number }>();
      orders.forEach((o: any) => {
        orderMap.set(String(o.period), {
          revenue: Number(o.revenue),
          cogs: Number(o.cogs),
        });
      });

      const expMap = new Map<string, number>();
      expenses.forEach((e: any) => {
        expMap.set(String(e.period), Number(e.expense));
      });

      const chartData = periods.map((period) => {
        const rev = orderMap.get(period)?.revenue ?? 0;
        const cogs = orderMap.get(period)?.cogs ?? 0;
        const exp = expMap.get(period) ?? 0;
        const gross = rev - cogs;
        return {
          period,
          revenue: rev,
          cogs,
          gross_profit: gross,
          expenses: exp,
          net_profit: gross - exp,
        };
      });

      return res.status(200).json({
        message: "Berhasil memuat grafik bulanan.",
        data: chartData,
      });
    }

    // Default: Harian (14 hari terakhir)
    const [clock]: any = await db.query(
      `SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS period,
              DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 14 DAY), '%Y-%m-%d') AS start_period`
    );
    const end =
      String(clock[0]?.period ?? "") || new Date().toISOString().slice(0, 10);
    const start =
      String(clock[0]?.start_period ?? "") ||
      new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
    const periods = dayPeriodsBetween(start, end);

    const [dailyOrders]: any = await db.query(
      `SELECT
         DATE_FORMAT(o.dibuat_pada, '%Y-%m-%d') AS period,
         COALESCE(SUM(o.total_jumlah), 0) AS revenue,
         COALESCE(SUM(${TOTAL_CAPITAL}), 0) AS cogs
       FROM pesanan o
       WHERE o.status != 'dibatalkan' AND o.dibuat_pada >= DATE_SUB(CURDATE(), INTERVAL 14 DAY)
       GROUP BY period
       ORDER BY period ASC`
    );

    const [dailyExpenses]: any = await db.query(
      `SELECT
         DATE_FORMAT(e.tanggal_pengeluaran, '%Y-%m-%d') AS period,
         COALESCE(SUM(e.jumlah), 0) AS expense
       FROM pengeluaran e
       WHERE e.tanggal_pengeluaran >= DATE_SUB(CURDATE(), INTERVAL 14 DAY)
       GROUP BY period
       ORDER BY period ASC`
    );

    const orderMap = new Map<string, { revenue: number; cogs: number }>();
    dailyOrders.forEach((o: any) => {
      orderMap.set(String(o.period), {
        revenue: Number(o.revenue),
        cogs: Number(o.cogs),
      });
    });

    const expMap = new Map<string, number>();
    dailyExpenses.forEach((e: any) => {
      expMap.set(String(e.period), Number(e.expense));
    });

    const chartData = periods.map((key) => {
      const rev = orderMap.get(key)?.revenue ?? 0;
      const cogs = orderMap.get(key)?.cogs ?? 0;
      const exp = expMap.get(key) ?? 0;
      const gross = rev - cogs;
      const net = gross - exp;
      return {
        period: key,
        revenue: rev,
        cogs,
        gross_profit: gross,
        expenses: exp,
        net_profit: net,
      };
    });

    return res.status(200).json({
      message: "Berhasil memuat grafik harian.",
      data: chartData,
    });
  } catch (error) {
    logError("Gagal mengambil grafik penjualan:", error);
    return res.status(500).json({
      message: "Terjadi kesalahan saat memuat grafik penjualan.",
    });
  }
}
