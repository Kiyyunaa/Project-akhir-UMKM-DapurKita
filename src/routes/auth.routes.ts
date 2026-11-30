import { Router } from "express";
import {register,login,getProfile,updateProfile,logout,} from "../controllers/auth.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { validateMiddleware } from "../middlewares/validate.middleware";
import { registerSchema, loginSchema } from "../validations/auth.validation";
import { updateProfileSchema } from "../validations/user.validation";

const router = Router();

router.post("/register", validateMiddleware(registerSchema), register);
router.post("/login", validateMiddleware(loginSchema), login);
router.get("/profile", authMiddleware, getProfile);
router.put("/profile",authMiddleware,validateMiddleware(updateProfileSchema),updateProfile);
router.post("/logout", authMiddleware, logout);

export default router;
