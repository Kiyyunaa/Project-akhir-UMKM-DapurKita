import { Router } from "express";
import {getAllProducts,getProductById,createProduct,updateProduct,deleteProduct,} from "../controllers/product.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { adminMiddleware } from "../middlewares/role.middleware";
import { upload } from "../middlewares/upload.middleware";
import { validateImage } from "../middlewares/image-validation.middleware";
import { validateMiddleware } from "../middlewares/validate.middleware";
import {createProductSchema,updateProductSchema,} from "../validations/product.validation";

const router = Router();

// Titik akhir publik
router.get("/", getAllProducts);
router.get("/:id", getProductById);

// Titik akhir khusus Admin
router.post(
  "/",
  authMiddleware,
  adminMiddleware,
  upload.single("image"),
  validateImage,
  validateMiddleware(createProductSchema),
  createProduct
);

router.put(
  "/:id",
  authMiddleware,
  adminMiddleware,
  upload.single("image"),
  validateImage,
  validateMiddleware(updateProductSchema),
  updateProduct
);

router.delete("/:id", authMiddleware, adminMiddleware, deleteProduct);

export default router;
