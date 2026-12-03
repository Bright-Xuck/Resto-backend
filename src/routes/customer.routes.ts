import { Router } from "express";
import {
	getMyAddresses,
	createMyAddress,
	deleteMyAddress,
	getMyProfile,
	updateMyAddress,
	updateMyProfile,
} from "../controllers/customerProfile.controller.ts";
import {
	addMyFavourite,
	createOrderReview,
	deleteMyFavourite,
	getFavourites,
	getMenuItemById,
	getRestaurantById,
	getRestaurantMenu,
	getRestaurantReviews,
	getRestaurants,
} from "../controllers/customerCatalog.controller.ts";
import {
	addCartItem,
	clearMyCart,
	deleteCartItem,
	getMyCart,
	switchCartRestaurant,
	updateCartItem,
} from "../controllers/customerCart.controller.ts";
import {
	cancelMyOrder,
	checkoutCart,
	getMyOrderById,
	getMyOrders,
	getMyPaymentReceipt,
	getMyPayments,
	verifyMyPayment,
} from "../controllers/customerOrder.controller.ts";
import {
	createMySupportTicket,
	getMyNotifications,
	getMySupportTicketById,
	getMySupportTickets,
	getPolicies,
	getPolicyBySlug,
	getSupportContactInfo,
	markAllMyNotificationsRead,
	markMyNotificationRead,
} from "../controllers/customerSupport.controller.ts";
import { authenticate } from "../middlewares/authenticate.ts";
import { requireIdempotency } from "../middlewares/idempotency.ts";
import { customerOnly } from "../middlewares/RBA.ts";

const router = Router();

// ---------- public catalogue, reviews and policies ----------

// Lists approved restaurants with search and filters.
router.get("/restaurants", getRestaurants);

// Returns one restaurant with its menu.
router.get("/restaurants/:id", getRestaurantById);

// Returns one restaurant's menu with an optional search term.
router.get("/restaurants/:id/menu", getRestaurantMenu);

// Returns one restaurant's reviews and rating summary.
router.get("/restaurants/:id/reviews", getRestaurantReviews);

// Returns one visible menu item with its options.
router.get("/menu-items/:id", getMenuItemById);

// Lists the available policy pages.
router.get("/policies", getPolicies);

// Returns one policy page by slug.
router.get("/policies/:slug", getPolicyBySlug);

// ---------- profile and addresses ----------

// Returns the signed-in customer's profile.
router.get("/me", authenticate, customerOnly, getMyProfile);

// Updates the customer's name or language.
router.patch("/me", authenticate, customerOnly, updateMyProfile);

// Lists the customer's saved addresses.
router.get("/me/addresses", authenticate, customerOnly, getMyAddresses);

// Saves a new address.
router.post("/me/addresses", authenticate, customerOnly, createMyAddress);

// Edits a saved address.
router.patch("/me/addresses/:id", authenticate, customerOnly, updateMyAddress);

// Removes a saved address.
router.delete("/me/addresses/:id", authenticate, customerOnly, deleteMyAddress);

// ---------- cart ----------

// Returns the active cart.
router.get("/cart", authenticate, customerOnly, getMyCart);

// Adds an item, or asks the customer to confirm a restaurant switch.
router.post("/cart/items", authenticate, customerOnly, addCartItem);

// Confirms clearing the cart for a different restaurant.
router.post("/cart/switch", authenticate, customerOnly, switchCartRestaurant);

// Changes a cart line's quantity or options.
router.patch("/cart/items/:id", authenticate, customerOnly, updateCartItem);

// Removes one cart line.
router.delete("/cart/items/:id", authenticate, customerOnly, deleteCartItem);

// Empties the whole cart.
router.delete("/cart", authenticate, customerOnly, clearMyCart);

// ---------- checkout, orders and payments ----------

// Places an order and starts the online payment.
router.post(
	"/checkout",
	authenticate,
	customerOnly,
	requireIdempotency,
	checkoutCart,
);

// Lists the customer's orders.
router.get("/orders", authenticate, customerOnly, getMyOrders);

// Returns one order with its tracking timeline.
router.get("/orders/:id", authenticate, customerOnly, getMyOrderById);

// Cancels an order before the restaurant accepts it.
router.post(
	"/orders/:id/cancel",
	authenticate,
	customerOnly,
	requireIdempotency,
	cancelMyOrder,
);

// Reviews one of the customer's completed orders.
router.post("/orders/:id/review", authenticate, customerOnly, createOrderReview);

// Lists the customer's payments.
router.get("/payments", authenticate, customerOnly, getMyPayments);

// Returns a receipt for one payment.
router.get("/payments/:id/receipt", authenticate, customerOnly, getMyPaymentReceipt);

// Re-checks a pending payment with Fapshi.
router.post("/payments/:id/verify", authenticate, customerOnly, verifyMyPayment);

// ---------- notifications ----------

// Lists the customer's notifications.
router.get("/notifications", authenticate, customerOnly, getMyNotifications);

// Marks every notification as read. Declared before :id so "read-all" is not
// treated as a notification id.
router.post(
	"/notifications/read-all",
	authenticate,
	customerOnly,
	markAllMyNotificationsRead,
);

// Marks one notification as read.
router.patch(
	"/notifications/:id/read",
	authenticate,
	customerOnly,
	markMyNotificationRead,
);

// ---------- support and policies ----------

// Returns the support phone, email and hours.
router.get("/support/contact", authenticate, customerOnly, getSupportContactInfo);

// Opens a support ticket.
router.post(
	"/support",
	authenticate,
	customerOnly,
	requireIdempotency,
	createMySupportTicket,
);

// Lists the customer's support tickets.
router.get("/support", authenticate, customerOnly, getMySupportTickets);

// Returns one of the customer's support tickets.
router.get("/support/:id", authenticate, customerOnly, getMySupportTicketById);

// ---------- favourites ----------

// Lists saved restaurants and menu items.
router.get("/favourites", authenticate, customerOnly, getFavourites);

// Saves a restaurant or menu item.
router.post("/favourites", authenticate, customerOnly, addMyFavourite);

// Removes one favourite.
router.delete("/favourites/:id", authenticate, customerOnly, deleteMyFavourite);

export default router;
