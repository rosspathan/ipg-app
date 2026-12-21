import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useMobileLinking } from '@/hooks/useMobileLinking';
import { useScratchCards } from '@/hooks/useScratchCards';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: mocks }));
vi.mock('@/hooks/useAuthUser', () => ({ useAuthUser: () => ({ user: { id: 'user-1' } }) }));

function builder(data: unknown) {
  const result = Promise.resolve({ data, error: null });
  const chain: any = { then: result.then.bind(result) };
  for (const method of ['select', 'order', 'limit', 'eq']) chain[method] = () => chain;
  chain.maybeSingle = () => result;
  return chain;
}

function wrapper({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => vi.clearAllMocks());

describe('Restricted settings reads', () => {
  it('loads mobile linking settings without reading the admin-only table', async () => {
    mocks.rpc.mockReturnValue(builder({ id: 'link-1', custom_scheme: 'ismart' }));
    const { result } = renderHook(() => useMobileLinking(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.custom_scheme).toBe('ismart');
    expect(mocks.rpc).toHaveBeenCalledWith('get_mobile_linking_settings');
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('loads scratch settings through the safe read while keeping cards user-scoped', async () => {
    mocks.rpc.mockReturnValue(builder({ is_enabled: true, launch_phase: 3, min_reward_bsk: 1, max_reward_bsk: 2, require_kyc: true }));
    mocks.from.mockReturnValue(builder([]));
    const { result } = renderHook(() => useScratchCards(), { wrapper });
    await waitFor(() => expect(result.current.config?.launch_phase).toBe(3));
    expect(mocks.rpc).toHaveBeenCalledWith('get_scratch_card_config');
    expect(mocks.from).not.toHaveBeenCalledWith('scratch_card_config');
    expect(mocks.from).toHaveBeenCalledWith('scratch_cards');
  });
});