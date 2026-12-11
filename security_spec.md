# Travel Order Monitoring System — Security Specification

## 1. Data Invariants
1. **Authentication & Verification**: All reads and writes to `/travelOrders/{orderId}` require a signed-in Firebase Auth user with `request.auth.token.email_verified == true`. No anonymous or public access is permitted.
2. **Ownership & Admin Scoping**:
   - Every `TravelOrder` document must have `ownerId == request.auth.uid` on creation.
   - `list` and `get` queries are restricted by `resource.data.ownerId == request.auth.uid || isAdmin()`.
   - `ownerId` and `createdAt` are immutable after creation.
3. **Strict Schema & Bounds**:
   - Required & allowed keys enforced via `hasAll` and `hasOnly` (zero shadow/ghost fields).
   - `toNumber` matches `^\d{2}-\d{4,}$` (7–12 chars).
   - `entryDate`, `travelStartDate`, `travelEndDate` match `^\d{4}-\d{2}-\d{2}$` (10 chars) and `travelEndDate >= travelStartDate`.
   - `classification` is strictly in `['Regular', 'Split', 'Vista']`.
   - `status` is strictly in `['Pending', 'Approved', 'Travelled', 'Report submitted', 'Cancelled']`.
   - `name` (1..120), `destination` (1..160), `remarks` (0..500).
4. **Server Timestamps**: `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
5. **Path Hardening**: `{orderId}` must match `^[a-zA-Z0-9_\-]+$` and length `<= 128`.

6. **Unique TO numbers**: `/toNumberLocks/{toNumber}` holds `{orderId, ownerId}`. It can be created (by its owner, or by an admin on another user's behalf) but never updated, so a TO # can only be reserved once across all users. The client writes the reservation in the same transaction or batch as the order; deleting an order or changing its TO # releases the old reservation (owner or admin only). Reservations can be read one at a time by any verified user but never listed.
7. **TO counters**: `/toCounters/{yy}` holds `{last: int}`, written only inside transactions. Auto-numbering starts after the counter and skips any reserved number.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read/list on `/travelOrders`.
2. Unverified email user (`email_verified: false`) attempting create/read, even with matching admin email.
3. Creating a `TravelOrder` with `ownerId` spoofed to another user's UID.
4. Creating a `TravelOrder` with an extra ghost field (e.g. `isAdmin: true`).
5. Creating a `TravelOrder` with invalid `toNumber` (e.g. `"INVALID"` or missing `-`).
6. Creating a `TravelOrder` where `travelEndDate < travelStartDate`.
7. Creating a `TravelOrder` with an unrecognized `classification` (e.g. `"VIP"`).
8. Creating a `TravelOrder` with an unrecognized `status` (e.g. `"Deleted"`).
9. Creating a `TravelOrder` with client-forged `createdAt` timestamp instead of `request.time`.
10. Injecting a 1KB+ oversized `destination` or `remarks` string, or invalid `orderId` path characters.
11. Updating a `TravelOrder` owned by another non-admin user, or modifying immutable `ownerId` / `createdAt`.
12. Writing to `/admins/{uid}` from a client SDK to escalate privileges.
