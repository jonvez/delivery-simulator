import { useMemo } from 'react';
import { useOrders } from '@/hooks/useOrders';
import { useDrivers } from '@/hooks/useDrivers';
import { useAssignOrder } from '@/hooks/useAssignOrder';
import { useReviewPlanogram } from '@/hooks/useReviewPlanogram';
import { OrderCard } from './OrderCard';
import { anchorIdForStop } from '@/lib/focusAnchor';
import type { Order, ReviewPlanogramInput } from '@/types/order';
import { OrderStatus } from '@/types/order';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

/**
 * Component for displaying all orders grouped by status
 * Story 3.5: Added driver assignment capability for PENDING orders
 * Story 3.6: Added driver reassignment capability for ASSIGNED/IN_TRANSIT orders
 */

const statusSections = [
  {
    status: OrderStatus.PENDING,
    title: 'Scheduled Stops',
    description: 'Stops waiting to be assigned to a rep',
  },
  {
    status: OrderStatus.ASSIGNED,
    title: 'Assigned Stops',
    description: 'Stops assigned to a rep but not yet en route',
  },
  {
    status: OrderStatus.IN_TRANSIT,
    title: 'En Route',
    description: 'Stops currently being delivered',
  },
  {
    status: OrderStatus.DELIVERED,
    title: 'Delivered',
    description: 'Recently completed stops',
  },
];

interface OrderListProps {
  /** Limit the rendered status sections (default: all four). */
  statuses?: OrderStatus[];
  /** Hide the built-in "Stops" header + total, when a parent supplies its own heading. */
  hideHeader?: boolean;
  /** Notify a parent after a mutation here (assign / planogram) so it can refresh sibling data. */
  onChanged?: () => void;
}

const ALL_STATUSES: OrderStatus[] = statusSections.map((s) => s.status);

export function OrderList({ statuses = ALL_STATUSES, hideHeader = false, onChanged }: OrderListProps = {}) {
  const { orders, loading, error, refetch } = useOrders();
  const { drivers } = useDrivers();
  const { assignOrder, loading: assigning } = useAssignOrder();
  const { reviewPlanogram, loading: reviewingPlanogram } = useReviewPlanogram();

  const handleAssignOrder = async (orderId: string, driverId: string) => {
    const result = await assignOrder(orderId, driverId);
    if (result) {
      // Refresh orders to show updated assignment
      refetch();
      onChanged?.();
    }
  };

  const handleReviewPlanogram = async (orderId: string, input: ReviewPlanogramInput) => {
    const result = await reviewPlanogram(orderId, input);
    if (result) {
      // Refresh so the saved review reflects on reload
      refetch();
      onChanged?.();
    }
  };

  // Group orders by status
  const groupedOrders = useMemo(() => {
    const groups: Record<OrderStatus, Order[]> = {
      [OrderStatus.PENDING]: [],
      [OrderStatus.ASSIGNED]: [],
      [OrderStatus.IN_TRANSIT]: [],
      [OrderStatus.DELIVERED]: [],
    };

    orders.forEach((order) => {
      groups[order.status].push(order);
    });

    return groups;
  }, [orders]);

  if (loading) {
    return (
      <Card>
        <CardContent className="pt-6">
          <div className="flex items-center justify-center py-8">
            <div className="text-muted-foreground">Loading stops...</div>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="pt-6">
          <div className="space-y-4">
            <div className="p-4 bg-red-50 border border-red-200 rounded-md">
              <p className="text-red-800 text-sm font-medium">{error}</p>
            </div>
            <Button onClick={refetch} variant="outline" size="sm">
              Retry
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (orders.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Stops</CardTitle>
          <CardDescription>No stops yet. Create your first stop above.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={refetch} variant="outline" size="sm">
            Refresh
          </Button>
        </CardContent>
      </Card>
    );
  }

  const visibleSections = statusSections.filter(({ status }) => statuses.includes(status));
  const visibleCount = visibleSections.reduce(
    (total, { status }) => total + groupedOrders[status].length,
    0
  );

  return (
    <div className="space-y-8">
      {!hideHeader && (
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold">Stops</h2>
            <p className="text-muted-foreground">
              Total: {orders.length} stop{orders.length !== 1 ? 's' : ''}
            </p>
          </div>
          <Button onClick={refetch} variant="outline" size="sm">
            Refresh
          </Button>
        </div>
      )}

      {visibleCount === 0 && (
        <p className="text-sm text-muted-foreground">No stops in this view right now.</p>
      )}

      {visibleSections.map(({ status, title, description }) => {
        const statusOrders = groupedOrders[status];

        if (statusOrders.length === 0) {
          return null;
        }

        return (
          <div key={status} className="space-y-4">
            <div>
              <h3 className="text-lg font-semibold">{title}</h3>
              <p className="text-sm text-muted-foreground">{description}</p>
              <p className="text-sm font-medium mt-1">
                {statusOrders.length} stop{statusOrders.length !== 1 ? 's' : ''}
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {statusOrders.map((order) => (
                // Anchor wrapper for "Needs attention" jump-links (see focusAnchor)
                <div key={order.id} id={anchorIdForStop(order.id)}>
                  <OrderCard
                    order={order}
                    availableDrivers={
                      (status === OrderStatus.PENDING ||
                       status === OrderStatus.ASSIGNED ||
                       status === OrderStatus.IN_TRANSIT)
                        ? drivers.filter(d => d.isAvailable)
                        : []
                    }
                    onAssignDriver={handleAssignOrder}
                    assigning={assigning}
                    onReviewPlanogram={handleReviewPlanogram}
                    reviewingPlanogram={reviewingPlanogram}
                  />
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
