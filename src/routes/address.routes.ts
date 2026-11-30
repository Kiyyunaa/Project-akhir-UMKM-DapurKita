
import { Router } from "express";
import {
  getMyAddresses,
  getAddressById,
  createAddress,
  updateAddress,
  deleteAddress,
  setPrimaryAddress,
} from "../controllers/address.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { userMiddleware } from "../middlewares/role.middleware";
import { validateMiddleware } from "../middlewares/validate.middleware";
import {createAddressSchema, updateAddressSchema,} from "../validations/address.validation";

const router = Router();

router.use(authMiddleware, userMiddleware);

router.get("/", getMyAddresses);
router.get("/:id", getAddressById);
router.post("/", validateMiddleware(createAddressSchema), createAddress);
router.put("/:id", validateMiddleware(updateAddressSchema), updateAddress);
router.delete("/:id", deleteAddress);
router.patch("/:id/primary", setPrimaryAddress);

export default router;
