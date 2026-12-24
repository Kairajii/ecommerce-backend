import { Router } from "express";
import { verifyJWT, loginLimiter, checkoutLimiter } from "../middlewares";
import {
  login,
  getMe,
  getCategories,
  getProducts,
  getProductBySlug,
  checkout,
  validateCart,
  verifyOrderPayment,
  trackOrder,
  getDashboard,
  createCategory,
  deleteCategory,
  listProducts,
  getProduct,
  addProduct,
  editProduct,
  archiveProduct,
  setVariantStock,
  listOrders,
  getOrder,
  changeOrderStatus,
  refundOrderPayment,
} from "../controllers";

export const authRoutes = Router();
authRoutes.post("/login", loginLimiter, login);
authRoutes.get("/me", verifyJWT, getMe);

// Public storefront
export const storeRoutes = Router();
storeRoutes.get("/categories", getCategories);
storeRoutes.get("/products", getProducts);
storeRoutes.get("/products/:slug", getProductBySlug);
storeRoutes.post("/cart/validate", validateCart);
storeRoutes.post("/orders/checkout", checkoutLimiter, checkout);
storeRoutes.post("/orders/verify", checkoutLimiter, verifyOrderPayment);
storeRoutes.get("/orders/:orderNumber", trackOrder);

// Admin panel - every route below needs a valid admin token
export const adminRoutes = Router();
adminRoutes.use(verifyJWT);

adminRoutes.get("/dashboard", getDashboard);

adminRoutes.post("/categories", createCategory);
adminRoutes.delete("/categories/:id", deleteCategory);

adminRoutes.get("/products", listProducts);
adminRoutes.post("/products", addProduct);
adminRoutes.get("/products/:id", getProduct);
adminRoutes.put("/products/:id", editProduct);
adminRoutes.delete("/products/:id", archiveProduct);
adminRoutes.patch("/variants/:variantId/stock", setVariantStock);

adminRoutes.get("/orders", listOrders);
adminRoutes.get("/orders/:id", getOrder);
adminRoutes.patch("/orders/:id/status", changeOrderStatus);
adminRoutes.post("/orders/:id/refund", refundOrderPayment);
