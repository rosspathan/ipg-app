/**
 * Request Custodial Withdrawal Edge Function — HARDENED v2
 *
 * FIXES vs previous version:
 *  1. Allowlist + cooling-off is now MANDATORY (was skipped when list empty).
 *  2. If screening RPC fails, the withdrawal is CANCELLED (was left 'pending').
 *  3. Per-user rate limit: max 5 withdrawal requests / rolling hour.
 *  4. Destination still derived only from registered wallet (never request body).
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function jsonResponse(body: Record<string, any>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
function errorResponse(error: string, details?: Record<string, any>) {
  return jsonResponse({ success: false, error, ...details });
}

interface WithdrawalRequest {
  asset_symbol: string;
  amount: number;
}

const BSC_RPC_URLS = [
  "https://bsc-rpc.publicnode.com",
  "https://bsc-dataseed1.binance.org",
  "https://bsc-dataseed2.binance.org",
];
const BALANCE_OF_SELECTOR = "0x70a08231";
const MIN_GAS_RESERVE_BNB = 0.01;
const MAX_REQUESTS_PER_HOUR = 5;

async function rpcCall(url: string, method: string, params: any[]): Promise<any> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`RPC ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error.message || JSON.stringify(data.error));
  return data.result;
}
async function tryRpc(method: string, params: any[]): Promise<any> {
  for (const url of BSC_RPC_URLS) {
    try {
      return await rpcCall(url, method, params);
    } catch {
      continue;
    }
  }
  throw new Error("All BSC RPC endpoints failed");
}
async function getOnChainTokenBalance(contractAddress: string, walletAddress: string): Promise<bigint> {
  const paddedAddr = "0x000000000000000000000000" + walletAddress.slice(2).toLowerCase();
  const data = BALANCE_OF_SELECTOR + paddedAddr.slice(2);
  const result = await tryRpc("eth_call", [{ to: contractAddress, data }, "latest"]);
  return BigInt(result || "0x0");
}
async function getBnbBalance(walletAddress: string): Promise<bigint> {
  const result = await tryRpc("eth_getBalance", [walletAddress, "latest"]);
  return BigInt(result || "0x0");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return errorResponse("Unauthorized", { reason: "missing_auth" });

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser();
    if (authError || !user)
      return errorResponse("Invalid authentication. Please log in again.", { reason: "auth_failed" });

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    const clientIp = (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "")
      .split(",")[0]
      .trim();
    const userAgent = req.headers.get("user-agent") || "";
    let sessionId: string | null = null;
    try {
      sessionId =
        JSON.parse(atob(authHeader.replace("Bearer ", "").split(".")[1].replace(/-/g, "+").replace(/_/g, "/")))
          .session_id ?? null;
    } catch {
      /* ignore */
    }
    const logBlock = (reason: string, details: Record<string, unknown> = {}) =>
      adminClient
        .from("security_block_events")
        .insert({
          user_id: user.id,
          action: "withdrawal_request",
          reason,
          endpoint: "request-custodial-withdrawal",
          ip_address: clientIp,
          user_agent: userAgent,
          session_id: sessionId,
          details,
        })
        .then(
          () => {},
          () => {},
        );

    // LIVE BAN / FREEZE GATE
    {
      const { data: blockReason, error: brErr } = await adminClient.rpc("withdrawal_block_reason", {
        _user_id: user.id,
      });
      if (brErr)
        return errorResponse("Could not verify account status. Please try again.", { reason: "status_check_failed" });
      if (blockReason) {
        await logBlock(String(blockReason));
        return errorResponse("Withdrawals are locked for your account. Please contact support.", {
          reason: "ACCOUNT_LOCKED",
        });
      }
    }

    // KYC GATE
    {
      const { data: kycOk, error: kycErr } = await adminClient.rpc("is_kyc_approved", { _user_id: user.id });
      if (kycErr)
        return errorResponse("Could not verify KYC status. Please try again.", { reason: "kyc_check_failed" });
      if (!kycOk) {
        await logBlock("KYC_NOT_APPROVED");
        return errorResponse("KYC approval is required before withdrawals.", { reason: "KYC_REQUIRED" });
      }
    }

    // FREEZE GATE
    {
      const { data: prof } = await adminClient
        .from("profiles")
        .select("withdrawal_locked, is_suspended")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!prof || prof.withdrawal_locked || prof.is_suspended)
        return errorResponse("Withdrawals are locked for your account. Please contact support.", {
          reason: "ACCOUNT_LOCKED",
        });
    }

    // 🆕 RATE LIMIT (max 5 requests / rolling hour)
    {
      const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const { count } = await adminClient
        .from("custodial_withdrawals")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .gte("created_at", since);
      if ((count ?? 0) >= MAX_REQUESTS_PER_HOUR) {
        await logBlock("RATE_LIMITED");
        return errorResponse("Too many withdrawal requests. Please wait before trying again.", {
          reason: "rate_limited",
        });
      }
    }

    const body: WithdrawalRequest = await req.json();
    const { asset_symbol, amount } = body;

    if (!asset_symbol || !amount || amount <= 0)
      return errorResponse("Invalid request parameters. Amount must be positive.", { reason: "invalid_params" });

    const { data: asset, error: assetError } = await adminClient
      .from("assets")
      .select(
        "id, symbol, contract_address, decimals, withdraw_enabled, min_withdraw_amount, max_withdraw_amount, withdraw_fee",
      )
      .eq("symbol", asset_symbol)
      .eq("is_active", true)
      .single();
    if (assetError || !asset)
      return errorResponse(`Asset ${asset_symbol} not found or inactive.`, { reason: "asset_not_found" });
    if (!asset.withdraw_enabled)
      return errorResponse(`Withdrawals are currently disabled for ${asset_symbol}.`, {
        reason: "withdrawals_disabled",
      });
    if (asset.min_withdraw_amount && amount < asset.min_withdraw_amount)
      return errorResponse(`Minimum withdrawal is ${asset.min_withdraw_amount} ${asset_symbol}.`, {
        reason: "below_minimum",
      });
    if (asset.max_withdraw_amount && amount > asset.max_withdraw_amount)
      return errorResponse(`Maximum withdrawal is ${asset.max_withdraw_amount} ${asset_symbol}.`, {
        reason: "above_maximum",
      });

    // CIRCUIT BREAKER
    const { data: cbRow } = await adminClient
      .from("withdrawal_circuit_breaker")
      .select("is_frozen")
      .eq("asset_symbol", asset_symbol)
      .eq("is_frozen", true)
      .maybeSingle();
    if (cbRow?.is_frozen)
      return errorResponse(`Withdrawals for ${asset_symbol} are temporarily frozen for safety.`, {
        reason: "circuit_breaker",
      });

    // ON-CHAIN LIQUIDITY
    const { data: hotWallet } = await adminClient
      .from("platform_hot_wallet")
      .select("address")
      .eq("is_active", true)
      .eq("chain", "BSC")
      .eq("label", "Trading Hot Wallet")
      .maybeSingle();
    let liquidityStatus: "sufficient" | "awaiting_liquidity" | "unknown" = "unknown";
    let onChainBalance = 0,
      pendingOutbound = 0,
      availableLiquidity = 0;
    if (hotWallet?.address && asset.contract_address) {
      try {
        const rawBalance = await getOnChainTokenBalance(asset.contract_address, hotWallet.address);
        const decimals = asset.decimals || 18;
        onChainBalance = Number(rawBalance) / Math.pow(10, decimals);
        const { data: pendingData } = await adminClient
          .from("custodial_withdrawals")
          .select("amount")
          .eq("status", "pending")
          .in("asset_id", [asset.id]);
        pendingOutbound = (pendingData || []).reduce((s: number, w: any) => s + Number(w.amount || 0), 0);
        availableLiquidity = onChainBalance - pendingOutbound;
        const bnbNum = Number(await getBnbBalance(hotWallet.address)) / 1e18;
        if (bnbNum < MIN_GAS_RESERVE_BNB) liquidityStatus = "awaiting_liquidity";
        else if (availableLiquidity < amount) liquidityStatus = "awaiting_liquidity";
        else liquidityStatus = "sufficient";
      } catch (rpcErr: any) {
        return errorResponse(`Unable to verify hot wallet liquidity for ${asset_symbol}. Try again in a few minutes.`, {
          reason: "rpc_unavailable",
        });
      }
    }

    // DESTINATION from registered wallet only
    let destinationAddress: string | null = null;
    const { data: profile } = await adminClient
      .from("profiles")
      .select("bsc_wallet_address, wallet_address")
      .eq("user_id", user.id)
      .single();
    destinationAddress = profile?.bsc_wallet_address || profile?.wallet_address || null;
    if (!destinationAddress) {
      const { data: userWallet } = await adminClient
        .from("wallets_user")
        .select("address")
        .eq("user_id", user.id)
        .eq("is_primary", true)
        .single();
      destinationAddress = userWallet?.address || null;
    }
    if (!destinationAddress)
      return errorResponse("No withdrawal address found. Please set up your wallet first.", { reason: "no_wallet" });
    if (!destinationAddress.match(/^0x[a-fA-F0-9]{40}$/))
      return errorResponse("Invalid withdrawal address format.", { reason: "invalid_address" });

    // 🆕 MANDATORY allowlist + cooling-off (no more skip-when-empty)
    const { data: allowlistEntries } = await adminClient
      .from("allowlist_addresses")
      .select("id, address, enabled, activated_at, activation_delay_hours, created_at")
      .eq("user_id", user.id)
      .eq("chain", "BSC")
      .eq("enabled", true);
    const matchedEntry = (allowlistEntries || []).find(
      (e) => e.address.toLowerCase() === destinationAddress!.toLowerCase(),
    );
    if (!matchedEntry) {
      await logBlock("NOT_ALLOWLISTED", { address: destinationAddress });
      return errorResponse(
        "This withdrawal address is not in your approved allowlist. Add it and wait for activation.",
        { reason: "not_allowlisted" },
      );
    }
    const activatedAt = matchedEntry.activated_at ? new Date(matchedEntry.activated_at) : null;
    const delayHours = matchedEntry.activation_delay_hours ?? 24;
    if (!activatedAt) {
      await adminClient
        .from("allowlist_addresses")
        .update({ activated_at: new Date().toISOString() })
        .eq("id", matchedEntry.id);
      return errorResponse(`New address requires a ${delayHours}-hour cooling-off period before withdrawals.`, {
        reason: "cooling_off",
      });
    }
    if (new Date() < new Date(activatedAt.getTime() + delayHours * 60 * 60 * 1000)) {
      const remainingHours = Math.ceil((activatedAt.getTime() + delayHours * 3600000 - Date.now()) / 3600000);
      return errorResponse(`Address is still in cooling-off period. ${remainingHours}h remaining.`, {
        reason: "cooling_off_active",
      });
    }

    const fee = asset.withdraw_fee || 0;

    const { data: result, error: rpcError } = await adminClient.rpc("execute_withdrawal_request", {
      p_user_id: user.id,
      p_asset_id: asset.id,
      p_amount: amount,
      p_fee: fee,
      p_to_address: destinationAddress,
    });
    if (rpcError)
      return errorResponse(rpcError.message || "Withdrawal processing failed.", {
        reason: "rpc_error",
        code: rpcError.code,
      });
    if (!result?.success) return errorResponse(result?.error || "Withdrawal failed.", { reason: "validation_failed" });

    if (result.withdrawal_id) {
      await adminClient.rpc("annotate_withdrawal_audit", {
        p_withdrawal_id: result.withdrawal_id,
        p_endpoint: "request-custodial-withdrawal",
        p_ip: clientIp,
        p_user_agent: userAgent,
        p_session_id: sessionId,
      });
    }

    // 🆕 Device/IP screening — on failure CANCEL (never leave pending)
    let underReview = false;
    let reviewReasons: string[] = [];
    if (result.withdrawal_id) {
      const deviceId = typeof (body as any).device_id === "string" ? String((body as any).device_id).slice(0, 100) : "";
      const { data: screen, error: screenErr } = await adminClient.rpc("screen_custodial_withdrawal", {
        p_withdrawal_id: result.withdrawal_id,
        p_ip: clientIp,
        p_device_id: deviceId,
      });
      if (screenErr) {
        console.error("[request-custodial-withdrawal] screening error — cancelling for safety:", screenErr);
        await adminClient
          .from("custodial_withdrawals")
          .update({ status: "cancelled", updated_at: new Date().toISOString() })
          .eq("id", result.withdrawal_id);
        await adminClient
          .rpc("refund_custodial_withdrawal", {
            p_withdrawal_id: result.withdrawal_id,
            p_reason: "Security screening failed; please retry.",
          })
          .catch(() => {});
        return errorResponse("Withdrawal could not be screened for safety. Please try again.", {
          reason: "screening_failed",
        });
      }
      underReview = !!screen?.under_review;
      reviewReasons = screen?.reasons || [];
    }

    let statusDetail = "Queued for hot wallet processing";
    let userMessage = "Withdrawal request submitted. It will be processed shortly.";
    if (underReview) {
      statusDetail = "Awaiting security review";
      userMessage = "Withdrawal submitted. For your safety it needs an admin security review before it is sent.";
    } else if (liquidityStatus === "awaiting_liquidity") {
      statusDetail = "Awaiting hot wallet liquidity";
      userMessage = `Withdrawal accepted but temporarily queued — the hot wallet is being replenished for ${asset_symbol}.`;
    }

    if (result.withdrawal_id && liquidityStatus === "awaiting_liquidity") {
      await adminClient.from("admin_notifications").insert({
        type: "withdrawal_liquidity",
        title: `Withdrawal queued: awaiting ${asset_symbol} liquidity`,
        message: `User ${user.id} withdrawal of ${amount} ${asset_symbol} accepted but hot wallet has insufficient liquidity.`,
        priority: "high",
        metadata: {
          user_id: user.id,
          withdrawal_id: result.withdrawal_id,
          asset_symbol,
          amount,
          on_chain_balance: onChainBalance,
          pending_outbound: pendingOutbound,
          available_liquidity: availableLiquidity,
        },
        related_user_id: user.id,
        related_resource_id: result.withdrawal_id,
      });
    }

    return jsonResponse({
      success: true,
      withdrawal_id: result.withdrawal_id,
      amount: result.amount,
      fee: result.fee,
      new_balance: result.new_available,
      to_address: destinationAddress,
      status: underReview ? "awaiting_review" : "pending",
      under_review: underReview,
      review_reasons: reviewReasons,
      liquidity_status: liquidityStatus,
      status_detail: statusDetail,
      message: userMessage,
    });
  } catch (error: any) {
    console.error("[request-custodial-withdrawal] Error:", error);
    return errorResponse(error.message || "An unexpected error occurred.", { reason: "internal_error" });
  }
});
