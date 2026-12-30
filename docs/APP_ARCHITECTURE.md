# TasteHub App Architecture

## Product scope

TasteHub is a single-business, vegetarian food ordering and meal-subscription platform for Kannuru, Bengaluru. The first release serves one kitchen and one operating area. It is not a marketplace.

Existing business settings to preserve:
- Meal windows: breakfast 06:00–10:00, lunch 12:00–14:00, snacks 15:00–18:00, dinner 19:00–21:00.
- Delivery charge: ₹20.
- Society pickup: free.
- Payment methods: cash and online payment.
- Subscription service period: 30 service days.
- Menu categories: breakfast, lunch, snacks and dinner.

Prices, item availability, delivery zones, service dates and subscription terms must be editable in the admin panel. Do not hard-code menu prices or assume every item is available every day.

## Architecture decision

Use a progressive enhancement of the existing TasteHub website and admin panel. The current repository is a static HTML/CSS/JavaScript site with an existing admin page and Firebase-related product direction. Do not replace it with a new framework until the current Firebase integration and deployment paths have been audited.

| Layer | Initial implementation | Responsibility |
|---|---|---|
| Customer experience | Responsive web app + PWA | Menu, cart, checkout, subscriptions, account, rewards |
| Admin experience | Existing admin page, progressively expanded | Menu, orders, subscriptions, coupons, delivery and reports |
| Delivery experience | Role-protected mobile web screen | Assigned deliveries and status updates |
| Identity | Firebase Authentication | Customer, admin and delivery-person sign-in |
| Data | Cloud Firestore | Menu, orders, subscriptions, promotions and loyalty ledger |
| Media | Firebase Storage | Menu and offer images |
| Trusted business logic | Cloud Functions | Price calculation, order creation, payment verification, coupon and points rules |
| Push | Firebase Cloud Messaging | Order and subscription notifications |
| Android | Trusted Web Activity (TWA) after PWA validation | Publish the same web app as an Android package |

## Application areas

### Customer
- Browse categories and available menu items.
- View item details, price and portion.
- Add items to cart and select delivery or society pickup.
- Select a service date and meal slot.
- Apply an eligible coupon.
- Place cash or online orders.
- View order status and order history.
- Buy and manage meal subscriptions.
- View loyalty points and reward history.

### Admin
- Manage menu items, categories, prices, images and availability.
- Set meal windows, delivery charge and pickup settings.
- Review and update orders.
- Create, pause and renew subscription plans.
- Create coupons with dates, usage limits and eligibility rules.
- Review loyalty transactions.
- Assign deliveries and inspect delivery status.
- View operational totals and exportable order records.

### Delivery
- View only assigned deliveries.
- Access customer delivery instructions and required contact details.
- Update accepted, picked-up, out-for-delivery and delivered statuses.
- Record delivery completion. Do not expose the full customer database.

## Order lifecycle

cart → pending payment / placed cash → confirmed → preparing → ready for pickup / out for delivery → completed

Cancellation and refund states must be explicit. A customer-facing status must be updated from trusted server-side or authorized staff actions, not from arbitrary client writes.

## Security and integrity

- Use Firebase Authentication and role claims or a protected staff-role document.
- Never rely on a hidden admin URL or a client-side password check for authorization.
- Firestore rules must deny access by default and grant only role-appropriate access.
- Customers may read their own profile, orders, subscriptions and loyalty ledger.
- Delivery users may read only deliveries assigned to their UID and the minimum linked order fields needed to fulfil them.
- Only authorized staff may manage menu, coupons, plans and order state.
- Clients must not write final order totals, payment status, reward balances or coupon redemption counts.
- Recalculate prices, delivery fees, discounts and reward eligibility in trusted server-side functions.
- Verify payment gateway signatures on the server before marking an online order paid.
- Keep secrets and payment keys out of browser code and Git.
- Validate all input and rate-limit sensitive operations.

## Suggested repository evolution

Keep the existing public site working while the new app is introduced. Organize new code incrementally:
- app/ - customer and staff application modules, only after the existing entry points are audited.
- functions/ - trusted server-side operations.
- docs/ - architecture, data model and operational decisions.
- public/ or the existing static root - PWA manifest, icons and service worker after confirming current deployment layout.

Do not move or delete existing files as part of the foundation stage.

## Delivery milestones

1. Foundation: audit current entry points and Firebase configuration; document schema, roles and security boundaries.
2. Customer ordering: menu, cart, service date, delivery/pickup and order creation.
3. Admin operations: menu and order management using role-based access.
4. Subscriptions: plan catalogue, customer subscription lifecycle and service-day tracking.
5. Delivery: assignment and status workflow.
6. Promotions and loyalty: server-validated coupon and points ledger.
7. PWA and Android: offline-safe shell, install prompt, push notifications, TWA packaging and device testing.
8. Production readiness: payment verification, backups, monitoring, privacy notice, terms and operational testing.

## Acceptance criteria for the first customer release

- A customer can place an order for a valid service date and meal window.
- The server calculates the order total from current menu prices and settings.
- Pickup orders have no delivery fee; delivery orders use the configured fee.
- An order is visible to authorized staff and not to other customers.
- Staff can progress the order through the defined lifecycle.
- Unauthenticated or unauthorized users cannot access staff functions.