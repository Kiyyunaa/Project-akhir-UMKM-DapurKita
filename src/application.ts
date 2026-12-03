import express, { Application, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import authRoutes from "./routes/auth.routes";
import userRoutes from "./routes/user.routes";
import categoryRoutes from "./routes/category.routes";
import productRoutes from "./routes/product.routes";
import orderRoutes from "./routes/order.routes";
import paymentRoutes from "./routes/payment.routes";
import expenseRoutes from "./routes/expense.routes";
import dashboardRoutes from "./routes/dashboard.routes";
import notificationRoutes from "./routes/notification.routes";
import addressRoutes from "./routes/address.routes";
import { errorMiddleware } from "./middlewares/error.middleware";

const app: Application = express();

// Pengaturan proxy berdasarkan lingkungan
const trustProxy = process.env.TRUST_PROXY?.trim();

if (trustProxy && trustProxy !== "0" && trustProxy !== "false") {
  const proxyHops = Number(trustProxy);

  if (!Number.isInteger(proxyHops) || proxyHops < 1) {
    throw new Error("TRUST_PROXY harus berupa jumlah proxy yang valid.");
  }

  app.set("trust proxy", proxyHops);
}

// Keamanan HTTP
app.use(helmet());

// CORS
const allowedOrigins = (
  process.env.CLIENT_URL || "http://localhost:3000"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Mengizinkan aplikasi native seperti Flutter
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error("Asal permintaan tidak diizinkan oleh server."));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// Batas ukuran permintaan
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// Pembatasan percobaan masuk dan registrasi
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    message: "Terlalu banyak percobaan. Silakan coba lagi nanti.",
  },
});

app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);

// Titik akhir cek status API
app.get("/", (_req: Request, res: Response) => {
  return res.status(200).json({
    message: "API DapurKita berhasil berjalan.",
  });
});

// Rute API
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/addresses", addressRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/products", productRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/expenses", expenseRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/notifications", notificationRoutes);

// Titik akhir 404
app.use((_req: Request, res: Response) => {
  return res.status(404).json({
    message: "Titik akhir tidak ditemukan.",
  });
});

// Penanganan galat global
app.use(errorMiddleware);

export default app;
