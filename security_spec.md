# Travel Order Monitoring System — Security Specification

## 1. Data Invariants
1. **No sign-in (open access)**: Since Dec 2026 the app has no login. Anyone who can reach the database, which in practice means anyone with the site URL, can read, create, edit and delete every travel order. This was a deliberate choice for a shared office monitoring tool. The rules below only keep the data well-formed.
2. **Ownership**: `ownerId` is still stored (new orders get `"shared"`) and stays immutable after creation, together with `createdAt`.
3. **Strict Schema & Bounds**:
   - Required & allowed keys enforced via `hasAll` and `hasOnly` (zero shadow/ghost fields).
   - `toNumber` matches `^\d{2}-\d{4,}$` (7–12 chars).
   - `entryDate`, `travelStartDate`, `travelEndDate` match `^\d{4}-\d{2}-\d{2}$` (10 chars) and `travelEndDate >= travelStartDate`.
   - `classification` is strictly in `['Regular', 'Split', 'Vista']`.
   - `status` is strictly in `['Pending', 'Approved', 'Travelled', 'Report submitted', 'Cancelled']`.
   - `name` (1..120), `destination` (1..500; several places are separated by `; `), `remarks` (0..500).
4. **Server Timestamps**: `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
5. **Path Hardening**: `{orderId}` must match `^[a-zA-Z0-9_\-]+$` and length `<= 128`.

6. **Unique TO numbers**: `/toNumberLocks/{toNumber}` holds `{orderId, ownerId}`. It can be created but never updated, so a TO # can only be reserved once. The client writes the reservation in the same transaction or batch as the order; deleting an order or changing its TO # releases the old reservation. Reservations can be read one at a time but never listed.
7. **TO counters**: `/toCounters/{yy}` holds `{last: int}`, written only inside transactions. Auto-numbering starts after the counter and skips any reserved number.

## 2. Payloads that must still return PERMISSION_DENIED
1. Creating a `TravelOrder` with an extra ghost field (e.g. `isAdmin: true`).
2. Creating a `TravelOrder` with invalid `toNumber` (e.g. `"INVALID"` or missing `-`).
3. Creating a `TravelOrder` where `travelEndDate < travelStartDate`.
4. Creating a `TravelOrder` with an unrecognized `classification` (e.g. `"VIP"`) or `status` (e.g. `"Deleted"`).
5. Creating a `TravelOrder` with a client-forged `createdAt` timestamp instead of `request.time`.
6. An oversized `destination` (over 500) or `remarks` (over 500), or invalid `orderId` path characters.
7. Changing the immutable `ownerId` / `createdAt` of an existing order.
8. Overwriting an existing `/toNumberLocks/{toNumber}` reservation, or listing reservations.
9. Any access to `/admins` or to other collections.
