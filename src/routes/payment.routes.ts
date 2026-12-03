import { Router } from "express";
import { uploadPaymentProof,updatePaymentStatus,getPaymentByOrderId,} from "../controllers/payment.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import {adminMiddleware,userMiddleware,} from "../middlewares/role.middleware";
import { upload } from "../middlewares/upload.middleware";
import { validateImage } from "../middlewares/image-validation.middleware";
import { validateMiddleware } from "../middlewares/validate.middleware";
import { updatePaymentStatusSchema } from "../validations/payment.validation";

const router = Router();

router.use(authMiddleware);

// Unggah bukti pembayaran oleh Pengguna
router.post("/:orderId/proof",userMiddleware,upload.single("proof"),validateImage,uploadPaymentProof);

// Melihat pembayaran berdasarkan pesanan
router.get("/:orderId", getPaymentByOrderId);

// Mengubah status pembayaran oleh Admin
router.patch("/:orderId/status",adminMiddleware,validateMiddleware(updatePaymentStatusSchema),updatePaymentStatus);

export default router;
