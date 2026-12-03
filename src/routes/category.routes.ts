import { Router } from "express";
import {getAllCategories,getCategoryById,createCategory,updateCategory,deleteCategory,} from "../controllers/category.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { adminMiddleware } from "../middlewares/role.middleware";
import { validateMiddleware } from "../middlewares/validate.middleware";
import {categorySchema,updateCategorySchema,} from "../validations/category.validation";
import { upload } from "../middlewares/upload.middleware";
import { validateImage } from "../middlewares/image-validation.middleware";

const router = Router();

// Titik akhir publik
router.get("/", getAllCategories);
router.get("/:id", getCategoryById);

// Titik akhir khusus Admin
router.post("/",authMiddleware,adminMiddleware,upload.single("image"),validateImage,validateMiddleware(categorySchema),createCategory);

router.put("/:id",authMiddleware,adminMiddleware,upload.single("image"),validateImage,validateMiddleware(updateCategorySchema),updateCategory);

router.delete("/:id", authMiddleware, adminMiddleware, deleteCategory);

export default router;
