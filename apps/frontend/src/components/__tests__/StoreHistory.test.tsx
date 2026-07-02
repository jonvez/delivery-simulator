import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { StoreHistory } from '../StoreHistory';
import * as useStoreHistoryModule from '../../hooks/useStoreHistory';
import * as useCreateOrderModule from '../../hooks/useCreateOrder';
import type { StoreAccountAggregate } from '../../types/storeHistory';
import { OrderStatus } from '../../types/order';

// Mock the hooks
vi.mock('../../hooks/useStoreHistory');
vi.mock('../../hooks/useCreateOrder');

describe('StoreHistory (Per-Account view)', () => {
  const mockRefetch = vi.fn();

  const mockAccounts: StoreAccountAggregate[] = [
    {
      storeAccount: 'QuickStop #1',
      storeAddress: '123 Bedford Ave, Brooklyn, NY 11249',
      storePhone: '+15551112222',
      totalStops: 3,
      totalDrops: 2,
      lastVisit: '2026-02-10T15:00:00Z',
      history: [
        {
          id: 'h1',
          status: OrderStatus.PENDING,
          createdAt: '2026-02-12T10:00:00Z',
          deliveredAt: null,
          repName: null,
        },
        {
          id: 'h2',
          status: OrderStatus.DELIVERED,
          createdAt: '2026-02-10T10:00:00Z',
          deliveredAt: '2026-02-10T15:00:00Z',
          repName: 'Sarah Johnson',
        },
      ],
    },
    {
      storeAccount: 'Corner Market',
      storeAddress: '456 Atlantic Ave, Brooklyn, NY 11217',
      storePhone: '+15553334444',
      totalStops: 1,
      totalDrops: 0,
      lastVisit: null,
      history: [
        {
          id: 'h3',
          status: OrderStatus.ASSIGNED,
          createdAt: '2026-02-11T10:00:00Z',
          deliveredAt: null,
          repName: 'Mike Chen',
        },
      ],
    },
  ];

  const mockCreateOrder = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(useStoreHistoryModule, 'useStoreHistory').mockReturnValue({
      accounts: mockAccounts,
      loading: false,
      error: null,
      refetch: mockRefetch,
    });
    mockCreateOrder.mockResolvedValue({ id: 'new-stop' });
    vi.spyOn(useCreateOrderModule, 'useCreateOrder').mockReturnValue({
      createOrder: mockCreateOrder,
      loading: false,
      error: null,
      success: false,
      resetState: vi.fn(),
    });
  });

  it('renders a loading state', () => {
    vi.spyOn(useStoreHistoryModule, 'useStoreHistory').mockReturnValue({
      accounts: [],
      loading: true,
      error: null,
      refetch: mockRefetch,
    });

    render(<StoreHistory />);
    expect(screen.getByText(/loading store accounts/i)).toBeInTheDocument();
  });

  it('renders an error state with a retry button', () => {
    vi.spyOn(useStoreHistoryModule, 'useStoreHistory').mockReturnValue({
      accounts: [],
      loading: false,
      error: 'Failed to fetch store accounts',
      refetch: mockRefetch,
    });

    render(<StoreHistory />);
    expect(screen.getByText('Failed to fetch store accounts')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(mockRefetch).toHaveBeenCalled();
  });

  it('renders an empty state when there are no store accounts', () => {
    vi.spyOn(useStoreHistoryModule, 'useStoreHistory').mockReturnValue({
      accounts: [],
      loading: false,
      error: null,
      refetch: mockRefetch,
    });

    render(<StoreHistory />);
    expect(screen.getByText(/no store accounts yet/i)).toBeInTheDocument();
  });

  it('renders each store account name and address', () => {
    render(<StoreHistory />);

    expect(screen.getByText('QuickStop #1')).toBeInTheDocument();
    expect(screen.getByText('123 Bedford Ave, Brooklyn, NY 11249')).toBeInTheDocument();
    expect(screen.getByText('Corner Market')).toBeInTheDocument();
    expect(screen.getByText('456 Atlantic Ave, Brooklyn, NY 11217')).toBeInTheDocument();
  });

  it('shows total drops and total stops per account using DSD vocabulary', () => {
    render(<StoreHistory />);

    // Drops (delivered) and total stops are surfaced per account.
    expect(screen.getByText('2')).toBeInTheDocument(); // QuickStop drops
    expect(screen.getAllByText(/drops/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/stops/i).length).toBeGreaterThan(0);
  });

  it('shows the assigned rep per history stop, and "Unassigned" for scheduled ones', () => {
    render(<StoreHistory />);

    expect(screen.getByText('Sarah Johnson')).toBeInTheDocument(); // delivered stop's rep
    expect(screen.getByText('Mike Chen')).toBeInTheDocument(); // assigned stop's rep
    expect(screen.getByText('Unassigned')).toBeInTheDocument(); // pending stop, no rep yet
  });

  it('shows the last visit date, and "No visits yet" when never delivered', () => {
    render(<StoreHistory />);

    // QuickStop #1 has a last-visit date rendered (year present).
    expect(screen.getAllByText(/2026/).length).toBeGreaterThan(0);
    // Corner Market has never been visited.
    expect(screen.getByText(/no visits yet/i)).toBeInTheDocument();
  });

  describe('Request delivery (#30 — the AM → dispatch hand-off)', () => {
    // An account whose stops are ALL delivered, so a new request is allowed.
    const settledAccount: StoreAccountAggregate = {
      storeAccount: 'Settled Deli',
      storeAddress: '789 Court St, Brooklyn, NY 11231',
      storePhone: '+15556667777',
      totalStops: 1,
      totalDrops: 1,
      lastVisit: '2026-02-01T15:00:00Z',
      history: [
        {
          id: 'h9',
          status: OrderStatus.DELIVERED,
          createdAt: '2026-02-01T10:00:00Z',
          deliveredAt: '2026-02-01T15:00:00Z',
          repName: 'David Rodriguez',
        },
      ],
    };

    it('disables the button when the store already has an open stop', () => {
      render(<StoreHistory />);

      // Both default mock accounts have open (PENDING/ASSIGNED) stops.
      const disabled = screen.getAllByRole('button', { name: /visit already scheduled/i });
      expect(disabled).toHaveLength(2);
      disabled.forEach((b) => expect(b).toBeDisabled());
    });

    it('creates a Scheduled stop from the account fields and refetches', async () => {
      vi.spyOn(useStoreHistoryModule, 'useStoreHistory').mockReturnValue({
        accounts: [settledAccount],
        loading: false,
        error: null,
        refetch: mockRefetch,
      });

      render(<StoreHistory />);

      const btn = screen.getByRole('button', { name: /request delivery/i });
      expect(btn).toBeEnabled();
      fireEvent.click(btn);

      await waitFor(() => {
        expect(mockCreateOrder).toHaveBeenCalledWith({
          customerName: 'Settled Deli',
          customerPhone: '+15556667777',
          deliveryAddress: '789 Court St, Brooklyn, NY 11231',
        });
        expect(mockRefetch).toHaveBeenCalled();
      });
    });

    it('does not refetch when the request fails', async () => {
      mockCreateOrder.mockResolvedValue(null);
      vi.spyOn(useStoreHistoryModule, 'useStoreHistory').mockReturnValue({
        accounts: [settledAccount],
        loading: false,
        error: null,
        refetch: mockRefetch,
      });

      render(<StoreHistory />);
      fireEvent.click(screen.getByRole('button', { name: /request delivery/i }));

      await waitFor(() => expect(mockCreateOrder).toHaveBeenCalled());
      expect(mockRefetch).not.toHaveBeenCalled();
    });
  });
});
