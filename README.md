# Ecommerce Backend (API)

Node.js + Express + TypeScript + MongoDB (Mongoose). Handles the catalogue (products, variants, stock), orders,
Razorpay test-mode payments and admin authentication.

## Setup

```bash
npm install
cp .env.example .env     # fill in DB_URI, JWT_SECRET and the Razorpay TEST keys
npm run seed             # creates the admin user, categories and sample products
npm run dev              # http://localhost:8080
```

Scripts: `dev`, `build`, `start`, `seed`, `test:stock` (concurrency test, see below).

## Structure

```
src/
  config/        env (validated), database, cors, razorpay client
  constants/     order statuses, shipping rules
  models/        Admin, Category, Product, Variant, Order
  validators/    zod schemas for every request
  middlewares/   JWT auth, rate limits, error handling
  services/      stock, product and order/payment logic
  controllers/   thin request handlers
  routes/        public store routes, auth routes, admin routes
  tasks/         background job that releases stock of unpaid orders
  scripts/       seed + stock race test
```

## How the important rules are enforced

**Stock never goes below zero.** Variants are their own collection. Taking stock is one atomic update:
`updateOne({ _id, stock: { $gte: qty } }, { $inc: { stock: -qty } })`. If two people buy the last item at the same
moment, MongoDB applies the updates one after the other, so only one matches. If a cart has several lines and a later
line fails, the earlier lines are put back. The schema also has `min: 0` as a second safety net.
`npm run test:stock` fires 25 simultaneous buyers at a variant with 3 units and checks exactly 3 succeed.

**Prices are verified on the server.** The browser sends only `variantId` and `quantity`. Names, prices, shipping and the
total are read from the database. The Razorpay order is created for the server-calculated amount.

**Payment status is verified on the server.** After payment the browser sends Razorpay's ids and signature to
`POST /api/orders/verify`. The server (1) checks the HMAC signature, (2) fetches the payment from Razorpay and checks
its status, order id and amount match, and only then (3) marks the order paid. A signed webhook
(`POST /api/payments/webhook`) does the same check, so a customer who closes the tab after paying is still confirmed.
Marking paid is idempotent, so the browser call and the webhook can both arrive safely.

**Unpaid orders don't hold stock forever.** Checkout holds the items for `ORDER_HOLD_MINUTES` (15). A job runs every
minute and cancels expired unpaid orders, returning the stock exactly once. If a payment arrives after the hold
expired, the server tries to take the stock again, and if it is gone the order is flagged `refund_pending`.

**Test mode only.** The server refuses to start unless `RAZORPAY_KEY_ID` starts with `rzp_test_`.

## Security

bcrypt password hashes, JWT bearer tokens (8h), admin looked up on every request (disabled admins lose access
immediately), login rate limit (10 / 15 min), checkout rate limit, helmet, CORS allow-list, zod validation on all input,
regex-escaped search, generic login error, customers can only look up an order with the matching email.

## API summary

Public: `GET /api/categories`, `GET /api/products`, `GET /api/products/:slug`, `POST /api/cart/validate`,
`POST /api/orders/checkout`, `POST /api/orders/verify`, `GET /api/orders/:orderNumber?email=`.
Auth: `POST /api/auth/login`, `GET /api/auth/me`.
Admin (Bearer token): `GET /api/admin/dashboard`, products CRUD (`/api/admin/products`), stock
(`PATCH /api/admin/variants/:id/stock`), orders (`/api/admin/orders`, `PATCH .../:id/status`, `POST .../:id/refund` for cancelled paid orders), categories.

## Webhook setup (Razorpay dashboard, test mode)

URL `https://<your-api>/api/payments/webhook`, events `payment.captured` and `order.paid`, and put the secret you choose
in `RAZORPAY_WEBHOOK_SECRET`. Locally you can skip it, the browser verify call is enough.

## Assumptions and unfinished

- Money is stored in paise (integers). Shipping is Rs 80, free above Rs 999 (`src/constants/order.ts`). No tax/GST lines.
- Product images are URLs entered in the admin panel; there is no file upload yet (would use Cloudinary or S3).
- No customer accounts: checkout is as a guest, and orders are looked up by order number + email.
- Refunds are done by hand in the Razorpay dashboard; the order is flagged `refund_pending` so you can find it.
- No transactional emails yet (order confirmation, shipped).
- Single admin role. Add more admins by inserting into the `admins` collection (see `src/scripts/seed.ts`).
