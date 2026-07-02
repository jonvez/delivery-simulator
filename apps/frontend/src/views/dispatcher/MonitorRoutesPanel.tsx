import { useMemo } from 'react';
import { ChevronRight } from 'lucide-react';
import { ActiveStopsMap } from '@/components/ActiveStopsMap';
import { OrderList } from '@/components/OrderList';
import { focusAnchor, anchorIdForStop } from '@/lib/focusAnchor';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import type { Order } from '@/types/order';
import { OrderStatus } from '@/types/order';

/**
 * MonitorRoutesPanel — the during-the-day job: is the day on track? An exceptions strip,
 * the live route map, and the full status board.
 */
export function MonitorRoutesPanel({ orders }: { orders: Order[] }) {
  const exceptions = useMemo(() => {
    const items: { id: string; label: string; reason: string }[] = [];
    for (const order of orders) {
      if (order.status === OrderStatus.PENDING) {
        items.push({ id: order.id, label: order.customerName, reason: 'Still unassigned' });
      } else if (order.status === OrderStatus.IN_TRANSIT && !order.planogramReviewed) {
        items.push({
          id: order.id,
          label: order.customerName,
          reason: 'En route — planogram not yet reviewed',
        });
      }
    }
    return items;
  }, [orders]);

  return (
    <div className="space-y-8">
      {exceptions.length > 0 && (
        <Card className="border-amber-300">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              Needs attention
              <Badge variant="secondary">{exceptions.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            {exceptions.map((e) => (
              // Jump to the stop's card in the Status board below, where the fix lives
              // (Assign controls for unassigned stops, planogram review for en-route ones).
              <button
                key={e.id}
                type="button"
                onClick={() => focusAnchor(anchorIdForStop(e.id))}
                aria-label={`Go to stop for ${e.label}`}
                className="w-full flex items-center justify-between gap-4 text-sm text-left border-b last:border-0 py-2 last:pb-0 rounded-sm px-1 -mx-1 hover:bg-muted/60 cursor-pointer group"
              >
                <span className="font-medium">{e.label}</span>
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  {e.reason}
                  <ChevronRight className="h-4 w-4 shrink-0 opacity-40 group-hover:opacity-100" />
                </span>
              </button>
            ))}
          </CardContent>
        </Card>
      )}

      <ActiveStopsMap orders={orders} />

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold">Status board</h2>
          <p className="text-sm text-muted-foreground">
            Every stop, grouped by where it is in the day.
          </p>
        </div>
        <OrderList hideHeader />
      </section>
    </div>
  );
}
