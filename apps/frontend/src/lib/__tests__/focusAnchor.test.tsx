import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { focusAnchor, anchorIdForStop, anchorIdForAccount } from '@/lib/focusAnchor';
import { MonitorRoutesPanel } from '@/views/dispatcher/MonitorRoutesPanel';
import { AccountManagerView } from '@/views/AccountManagerView';
import * as storeHistoryHook from '@/hooks/useStoreHistory';
import type { Order } from '@/types/order';
import { OrderStatus } from '@/types/order';

// Heavy children aren't under test — the "Needs attention" jump-links are.
vi.mock('@/components/ActiveStopsMap', () => ({
  ActiveStopsMap: () => <div data-testid="map" />,
}));
vi.mock('@/components/OrderList', () => ({
  OrderList: () => <div data-testid="order-list" />,
}));
vi.mock('@/components/StoreHistory', () => ({
  StoreHistory: () => <div data-testid="store-history" />,
}));
vi.mock('@/hooks/useStoreHistory');

function order(status: OrderStatus, id: string, name: string, reviewed = false): Order {
  return {
    id,
    customerName: name,
    customerPhone: '+1',
    deliveryAddress: 'Addr',
    orderDetails: null,
    status,
    latitude: null,
    longitude: null,
    planogramReviewed: reviewed,
    planogramNotes: null,
    driverId: null,
    driver: null,
    createdAt: '2026-01-01T00:00:00Z',
    assignedAt: null,
    inTransitAt: null,
    deliveredAt: null,
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

describe('focusAnchor', () => {
  beforeEach(() => {
    // jsdom has no scrollIntoView
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('scrolls the target into view and flashes a highlight ring', () => {
    vi.useFakeTimers();
    const el = document.createElement('div');
    el.id = 'target-1';
    document.body.appendChild(el);

    focusAnchor('target-1');

    expect(el.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
    expect(el.classList.contains('ring-2')).toBe(true);
    vi.advanceTimersByTime(2500);
    expect(el.classList.contains('ring-2')).toBe(false);
  });

  it('is a no-op when the target does not exist', () => {
    expect(() => focusAnchor('missing')).not.toThrow();
  });

  it('encodes store-account names into stable ids', () => {
    expect(anchorIdForAccount('Atlantic Gas & Go')).toBe('account-Atlantic%20Gas%20%26%20Go');
    expect(anchorIdForStop('abc123')).toBe('stop-abc123');
  });
});

describe('MonitorRoutesPanel — needs-attention jump-links', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('renders each exception as a button that jumps to the stop anchor', () => {
    const pending = order(OrderStatus.PENDING, 'p1', 'Corner Mart');
    const enroute = order(OrderStatus.IN_TRANSIT, 't1', 'Gas & Go');

    // Simulate the status board's anchor target being on the page.
    const anchor = document.createElement('div');
    anchor.id = anchorIdForStop('p1');
    document.body.appendChild(anchor);

    render(<MonitorRoutesPanel orders={[pending, enroute]} />);

    const row = screen.getByRole('button', { name: /go to stop for corner mart/i });
    fireEvent.click(row);
    expect(anchor.scrollIntoView).toHaveBeenCalled();

    expect(screen.getByRole('button', { name: /go to stop for gas & go/i })).toBeInTheDocument();
    anchor.remove();
  });
});

describe('AccountManagerView — at-risk jump-links', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('renders each at-risk tile as a button that jumps to the account anchor', () => {
    vi.spyOn(storeHistoryHook, 'useStoreHistory').mockReturnValue({
      accounts: [
        {
          storeAccount: 'Sunset Park Quick Mart',
          storeAddress: 'Addr',
          storePhone: '+15550000000',
          totalDrops: 0,
          totalStops: 1,
          lastVisit: null,
          history: [],
        },
      ],
      loading: false,
      error: null,
      refetch: vi.fn(),
    });

    const anchor = document.createElement('div');
    anchor.id = anchorIdForAccount('Sunset Park Quick Mart');
    document.body.appendChild(anchor);

    render(<AccountManagerView />);

    const tile = screen.getByRole('button', {
      name: /go to account history for sunset park quick mart/i,
    });
    fireEvent.click(tile);
    expect(anchor.scrollIntoView).toHaveBeenCalled();
    anchor.remove();
  });
});
