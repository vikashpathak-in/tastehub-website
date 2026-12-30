# TasteHub Firestore Data Model

This is the proposed logical schema for the single-business TasteHub app. Confirm existing collection names and migrate carefully before applying rules or changing production data.

## Collections

### settings/business
Business configuration: business name, service area, meal windows, delivery fee, pickup availability, service-day policy, support contact and order cut-off settings.

### menuItems/{itemId}
- name, description, category (breakfast/lunch/snacks/dinner)
- pricePaise (integer), portion, imagePath
- isPublished, isAvailable, availableServiceDates (optional)
- createdAt, updatedAt

Store money as integer paise to avoid floating-point rounding. Display INR in the UI.

### customers/{uid}
- displayName, phone, email (optional)
- defaultAddress (optional), createdAt, updatedAt
- Do not store authentication passwords in Firestore.

### orders/{orderId}
- customerUid, items[] (itemId, nameSnapshot, quantity, unitPricePaise)
- serviceDate, mealSlot, fulfilmentType (delivery/pickup)
- deliveryAddressSnapshot (delivery only)
- subtotalPaise, discountPaise, deliveryFeePaise, totalPaise
- couponId (optional), paymentMethod, paymentStatus
- orderStatus, assignedDeliveryUid (optional)
- createdAt, updatedAt

Create orders through a trusted callable/server function. The server reads current menu prices and settings and creates immutable item snapshots.

### subscriptionPlans/{planId}
Plan name, description, meal entitlements, service-day count, pricePaise, category restrictions, publication state and timestamps. Do not assume a plan price or meal count until configured by the business.

### subscriptions/{subscriptionId}
Customer UID, plan ID and plan snapshot, start/end dates, service days remaining, pause/renewal state, payment state and timestamps. Store consumed service days as individual records or a controlled usage ledger to prevent duplicate deductions.

### deliveries/{deliveryId}
Order ID, assigned delivery UID, minimal fulfilment details, delivery status, status timestamps and completion evidence where appropriate.

### coupons/{couponId}
Code, discount type/value, minimum order value, applicable categories, start/end timestamps, total and per-customer usage limits, enabled state.

### couponRedemptions/{redemptionId}
Coupon ID, customer UID, order ID, discount amount and timestamp. Enforce limits in a trusted transaction.

### loyaltyLedger/{entryId}
Customer UID, type (earn/redeem/adjust/reversal), points delta, source order ID, reason and timestamp. Treat the ledger as the source of truth; do not let clients directly edit a points balance.

### users/{uid}
Staff role and account state only where required. Roles are assigned by trusted administrators. Never allow a user to grant themselves an admin or delivery role.

## Access model

| Resource | Customer | Delivery staff | Admin |
|---|---|---|---|
| Published menu | Read | Read | Read/write |
| Own profile | Read/write limited fields | Read own staff profile | Read/update staff |
| Own orders | Read | Assigned order only | Read/update |
| Subscriptions | Own records | No access by default | Manage |
| Deliveries | No access | Assigned only | Manage |
| Coupons | Read active public offers | Read active public offers | Manage |
| Loyalty ledger | Own read | No access | Read/adjust via trusted workflow |
| Business settings | Read public fields | Read fulfilment fields | Manage |

## Required server-side operations

1. createOrder: authenticate customer, validate service date/slot, fetch current item prices, validate availability, calculate totals and create order.
2. verifyPayment: verify gateway signature and payment reference before updating payment state.
3. redeemCoupon: validate eligibility and usage limits in a transaction.
4. awardLoyaltyPoints: write an idempotent ledger entry after an eligible completed order.
5. redeemLoyaltyPoints: validate balance and write a controlled redemption entry.
6. assignDelivery: admin-only assignment.
7. updateDeliveryStatus: assigned delivery staff or admin only.
8. consumeSubscriptionServiceDay: validate active subscription and prevent duplicate deductions.

## Migration cautions

- First inspect the live Firestore collections, current rules and existing admin functions.
- Map existing fields to this model before renaming or deleting anything.
- Back up production data before migrations.
- Deploy rules only after testing customer, delivery and admin flows in the Firebase Emulator Suite.
- Do not put Firebase service-account credentials or payment secrets in the repository.