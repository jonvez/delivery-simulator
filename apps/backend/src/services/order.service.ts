import { Order, OrderStatus, Prisma } from '@prisma/client';
import prisma from '../db/client';
import { CreateOrderInput, UpdateOrderInput } from '../schemas/order.schema';
import { geocodeAddress } from '../utils/geocoding';

// Type for order with driver information - Story 3.4
type OrderWithDriver = Prisma.OrderGetPayload<{
  include: { driver: true };
}>;

/**
 * A single stop in a store account's delivery history (Per-Account view).
 * Issue #3 — the DSD account-management lens.
 */
export interface StoreHistoryStop {
  id: string;
  status: OrderStatus;
  createdAt: string;
  deliveredAt: string | null;
  /** Assigned rep's name, or null while the stop is unassigned (#30 feedback). */
  repName: string | null;
}

/**
 * Per-store-account aggregate for the Per-Account view (Issue #3):
 * delivery/stop history, total drops, and last-visit date.
 */
export interface StoreAccountAggregate {
  storeAccount: string;
  storeAddress: string;
  /** Most recent stop's phone — lets the frontend request a new delivery for the account (#30). */
  storePhone: string;
  totalStops: number;
  totalDrops: number;
  lastVisit: string | null;
  history: StoreHistoryStop[];
}

export class OrderService {
  /**
   * Create a new order with status PENDING
   * Story 4.2: Now geocodes the delivery address
   */
  async createOrder(data: CreateOrderInput): Promise<Order> {
    // Geocode the delivery address
    const coordinates = await geocodeAddress(data.deliveryAddress);

    return prisma.order.create({
      data: {
        ...data,
        status: OrderStatus.PENDING,
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
      },
    });
  }

  /**
   * Get all orders with optional status filter
   * Story 3.4: Include driver information
   */
  async getAllOrders(filters?: {
    status?: OrderStatus;
    limit?: number;
    offset?: number;
  }): Promise<OrderWithDriver[]> {
    const where: Prisma.OrderWhereInput = filters?.status
      ? { status: filters.status }
      : {};

    return prisma.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: filters?.limit,
      skip: filters?.offset,
      include: {
        driver: true,
      },
    });
  }

  /**
   * Get a single order by ID
   * Story 3.4: Include driver information
   */
  async getOrderById(id: string): Promise<OrderWithDriver | null> {
    return prisma.order.findUnique({
      where: { id },
      include: {
        driver: true,
      },
    });
  }

  /**
   * Get all orders assigned to a specific driver
   * Story 3.7: Display Driver-Specific Order Views
   */
  async getOrdersByDriverId(driverId: string): Promise<OrderWithDriver[]> {
    return prisma.order.findMany({
      where: {
        driverId,
      },
      orderBy: {
        createdAt: 'desc',
      },
      include: {
        driver: true,
      },
    });
  }

  /**
   * Update an order and automatically set timestamps based on status transitions
   */
  async updateOrder(id: string, data: UpdateOrderInput): Promise<Order> {
    const updateData: Prisma.OrderUpdateInput = { ...data };

    // Automatically set timestamps when status changes
    if (data.status) {
      switch (data.status) {
        case OrderStatus.ASSIGNED:
          updateData.assignedAt = new Date();
          break;
        case OrderStatus.IN_TRANSIT:
          updateData.inTransitAt = new Date();
          break;
        case OrderStatus.DELIVERED:
          updateData.deliveredAt = new Date();
          break;
      }
    }

    return prisma.order.update({
      where: { id },
      data: updateData,
    });
  }

  /**
   * Record a planogram-compliance review for a stop.
   * Issue #4: a rep marks "planogram reviewed" and optionally records notes.
   *
   * `planogramNotes` is only written when present in the payload, so a caller can
   * toggle the reviewed flag without clobbering existing notes. Passing `null`
   * explicitly clears the notes.
   */
  async reviewPlanogram(
    id: string,
    data: { planogramReviewed: boolean; planogramNotes?: string | null }
  ): Promise<Order> {
    const updateData: Prisma.OrderUpdateInput = {
      planogramReviewed: data.planogramReviewed,
    };

    if (data.planogramNotes !== undefined) {
      updateData.planogramNotes = data.planogramNotes;
    }

    return prisma.order.update({
      where: { id },
      data: updateData,
    });
  }

  /**
   * Delete an order
   */
  async deleteOrder(id: string): Promise<Order> {
    return prisma.order.delete({
      where: { id },
    });
  }

  /**
   * Get order count by status
   */
  async getOrderCountByStatus(): Promise<Record<OrderStatus, number>> {
    const counts = await prisma.order.groupBy({
      by: ['status'],
      _count: true,
    });

    const result: Record<OrderStatus, number> = {
      [OrderStatus.PENDING]: 0,
      [OrderStatus.ASSIGNED]: 0,
      [OrderStatus.IN_TRANSIT]: 0,
      [OrderStatus.DELIVERED]: 0,
    };

    counts.forEach((count) => {
      result[count.status] = count._count;
    });

    return result;
  }

  /**
   * Per-Account view aggregation (Issue #3 — DSD account-management lens).
   *
   * Groups all stops by store account (customerName) and returns, per account:
   * full stop history (newest first), total stops, total drops (DELIVERED stops),
   * and last-visit date (most recent deliveredAt). Aggregates existing data only —
   * no schema/migration changes. Accounts are sorted by most recent visit first,
   * with never-visited accounts last.
   */
  async getOrdersByStore(): Promise<StoreAccountAggregate[]> {
    const orders = await prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      // Rep names surface in each account's stop history (#30 feedback).
      include: { driver: true },
    });

    // Group by store account name. Map preserves first-seen (newest) ordering,
    // which we rely on for picking the most recent store address.
    const byAccount = new Map<string, OrderWithDriver[]>();
    for (const order of orders) {
      const existing = byAccount.get(order.customerName);
      if (existing) {
        existing.push(order);
      } else {
        byAccount.set(order.customerName, [order]);
      }
    }

    const aggregates: StoreAccountAggregate[] = [];

    for (const [storeAccount, unsortedOrders] of byAccount) {
      // Sort each account's stops newest-first by creation time so the result is
      // deterministic regardless of the query's row order.
      const accountOrders = [...unsortedOrders].sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
      );

      let totalDrops = 0;
      let lastVisitMs: number | null = null;

      for (const order of accountOrders) {
        if (order.status === OrderStatus.DELIVERED) {
          totalDrops += 1;
        }
        if (order.deliveredAt) {
          const ms = order.deliveredAt.getTime();
          if (lastVisitMs === null || ms > lastVisitMs) {
            lastVisitMs = ms;
          }
        }
      }

      aggregates.push({
        storeAccount,
        // Most recent stop's address + phone (first element, newest-first ordering).
        storeAddress: accountOrders[0].deliveryAddress,
        storePhone: accountOrders[0].customerPhone,
        totalStops: accountOrders.length,
        totalDrops,
        lastVisit: lastVisitMs !== null ? new Date(lastVisitMs).toISOString() : null,
        history: accountOrders.map((order) => ({
          id: order.id,
          status: order.status,
          createdAt: order.createdAt.toISOString(),
          deliveredAt: order.deliveredAt ? order.deliveredAt.toISOString() : null,
          repName: order.driver?.name ?? null,
        })),
      });
    }

    // Sort accounts by most recent visit first; never-visited accounts go last.
    aggregates.sort((a, b) => {
      if (a.lastVisit === null && b.lastVisit === null) {
        return a.storeAccount.localeCompare(b.storeAccount);
      }
      if (a.lastVisit === null) return 1;
      if (b.lastVisit === null) return -1;
      return b.lastVisit.localeCompare(a.lastVisit);
    });

    return aggregates;
  }

  /**
   * Assign an order to a driver
   * Story 3.5: Implement Order Assignment to Drivers
   * Story 3.6: Extended to support reassignment of ASSIGNED/IN_TRANSIT orders
   */
  async assignOrderToDriver(orderId: string, driverId: string): Promise<OrderWithDriver> {
    // Get the current order
    const currentOrder = await prisma.order.findUnique({
      where: { id: orderId },
    });

    if (!currentOrder) {
      throw new Error('Order not found');
    }

    // Verify driver exists and is available
    const driver = await prisma.driver.findUnique({
      where: { id: driverId },
    });

    if (!driver) {
      throw new Error('Driver not found');
    }

    if (!driver.isAvailable) {
      throw new Error('Driver is not available for assignment');
    }

    // Check if this is a reassignment (order already has a driver)
    const isReassignment = currentOrder.driverId !== null;

    // Don't allow reassignment of delivered orders
    if (currentOrder.status === OrderStatus.DELIVERED) {
      throw new Error('Cannot reassign a delivered order');
    }

    // For reassignment, keep the current status (ASSIGNED or IN_TRANSIT)
    // For initial assignment, set status to ASSIGNED
    const updateData: Prisma.OrderUpdateInput = {
      driver: {
        connect: { id: driverId },
      },
    };

    // Only set status to ASSIGNED and update assignedAt for initial assignments
    if (!isReassignment) {
      updateData.status = OrderStatus.ASSIGNED;
      updateData.assignedAt = new Date();
    }

    // Update order with driver assignment
    return prisma.order.update({
      where: { id: orderId },
      data: updateData,
      include: {
        driver: true,
      },
    });
  }
}

export const orderService = new OrderService();
