import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowDownToLine, ArrowUpFromLine, Loader2, Info, AlertTriangle, CheckCircle2, History } from "lucide-react";
import { useState, useEffect } from "react";
import { useToast } from "@/hooks/use-toast";
import { SuccessAnimation } from "@/components/wallet/SuccessAnimation";
import { BalanceCardSkeleton } from "@/components/wallet/SkeletonLoader";
import { motion, AnimatePresence } from "framer-motion";
import AssetLogo from "@/components/AssetLogo";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useHotWalletAddress } from "@/hooks/useTradingBalances";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { transferERC20, transferBNB } from "@/lib/wallet/onchainTransfer";
import { getStoredWallet, setWalletStorageUserId, storeWallet } from "@/utils/walletStorage";
import { ethers } from "ethers";
import { useWeb3 } from "@/contexts/Web3Context";
import { useEncryptedWalletBackup } from "@/hooks/useEncryptedWalletBackup";
import PinEntryDialog from "@/components/profile/PinEntryDialog";
import { useOnchainBalances } from "@/hooks/useOnchainBalances";
import { KycLockedBanner } from "@/components/kyc/KycLockedBanner";
import { useKycGate } from "@/hooks/useKycGate";
import { handleKycError } from "@/lib/kycErrorHandler";

type TransferDirection = "to_trading" | "to_wallet";

interface AssetBalance {
  symbol: string;
  name: string;
  logoUrl?: string;
  tradingAvailable: number;
  tradingLocked: number;
  tradingTotal: number;
  walletBalance: number; // from onchain_balances
  assetId: string;
}

const TransferScreen = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { wallet, refreshWallet } = useWeb3();
  const { retrieveBackup, backupStatus, checkBackupExists } = useEncryptedWalletBackup();
  const { data: dynamicHotWalletAddress } = useHotWalletAddress();
  const { balances: liveOnchainBalances, isLoading: onchainLoading, refetch: refetchOnchain } = useOnchainBalances();
  
  const [selectedAsset, setSelectedAsset] = useState("");
  const [direction, setDirection] = useState<TransferDirection>("to_trading");
  const [amount, setAmount] = useState("");
  const [showSuccess, setShowSuccess] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [showPinDialog, setShowPinDialog] = useState(false);

  // Check if encrypted backup exists on mount
  useEffect(() => {
    checkBackupExists();
  }, [checkBackupExists]);

  // Auto-sync on-chain balances to DB when user wants to transfer to trading
  useEffect(() => {
    if (direction !== "to_trading") return;
    
    const syncOnchainBalances = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      
      setIsSyncing(true);
      try {
        await supabase.functions.invoke('sync-bep20-balances', {
          body: { userIds: [user.id] }
        });
        // Refetch after sync so onchain_balances DB table is fresh
        refetchTrading();
        refetchOnchain();
      } catch (err) {
        console.warn('[TransferScreen] sync-bep20-balances failed:', err);
      } finally {
        setIsSyncing(false);
      }
    };

    syncOnchainBalances();
  }, [direction]);

  // Fetch all tradable assets with balances
  const { data: tradingAssets = [], isLoading: tradingLoading, refetch: refetchTrading } = useQuery({
    queryKey: ['transfer-assets-custodial'],
    queryFn: async (): Promise<AssetBalance[]> => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return [];

      const { data: dbAssets } = await supabase
        .from('assets')
        .select('id, symbol, name, logo_url')
        .or('network.ilike.%bep20%,network.ilike.%bsc%')
        .eq('is_active', true)
        .eq('trading_enabled', true);

      if (!dbAssets?.length) return [];

      const { data: tradingBalances } = await supabase
        .from('wallet_balances')
        .select('asset_id, available, locked, total')
        .eq('user_id', user.id);

      // Also fetch onchain_balances (wallet balance) for to_trading transfers
      const { data: onchainBalances } = await supabase
        .from('onchain_balances')
        .select('asset_id, balance')
        .eq('user_id', user.id);

      const tradingMap = new Map((tradingBalances || []).map(b => [b.asset_id, b]));
      const onchainMap = new Map((onchainBalances || []).map(b => [b.asset_id, b]));

      const results: AssetBalance[] = [];
      for (const asset of dbAssets) {
        const trading = tradingMap.get(asset.id);
        const onchain = onchainMap.get(asset.id);
        results.push({
          symbol: asset.symbol,
          name: asset.name,
          logoUrl: asset.logo_url,
          tradingAvailable: trading?.available || 0,
          tradingLocked: trading?.locked || 0,
          tradingTotal: trading?.total || 0,
          walletBalance: onchain?.balance || 0,
          assetId: asset.id,
        });
      }

      return results.sort((a, b) => {
        if (a.tradingTotal > 0 && b.tradingTotal === 0) return -1;
        if (a.tradingTotal === 0 && b.tradingTotal > 0) return 1;
        return a.symbol.localeCompare(b.symbol);
      });
    },
    refetchInterval: 15000
  });

  // Set default asset
  useEffect(() => {
    if (tradingAssets.length > 0 && !selectedAsset) {
      const withBalance = tradingAssets.find(a => a.tradingTotal > 0);
      setSelectedAsset(withBalance?.symbol || tradingAssets[0]?.symbol || '');
    }
  }, [tradingAssets, selectedAsset]);

  // Reset on direction change
  useEffect(() => {
    setAmount("");
    setTransferError(null);
  }, [direction]);

  const currentTradingAsset = tradingAssets.find(a => a.symbol === selectedAsset);
  const tradingAvailable = currentTradingAsset?.tradingAvailable || 0;
  // Use LIVE RPC on-chain balance (not stale DB) for accurate validation
  const liveWalletBalance = liveOnchainBalances.find(b => b.symbol === selectedAsset)?.balance || 0;
  const walletBalance = liveWalletBalance > 0 ? liveWalletBalance : (currentTradingAsset?.walletBalance || 0);
  // Use wallet balance for to_trading, trading balance for to_wallet
  const availableBalance = direction === "to_trading" ? walletBalance : tradingAvailable;

  // Robust private key resolution — STRICT signer ↔ displayed-wallet integrity.
  // Uses centralized resolver; NO unsafe legacy fallbacks (ipg_wallet_data,
  // unscoped cryptoflow_wallet) for authenticated users — those caused the
  // signer-mismatch withdrawal failure on shared devices.
  const resolvePrivateKey = async (): Promise<string | null> => {
    const { resolveAuthenticatedSigner } = await import('@/lib/wallet/signerResolver');
    const resolution = await resolveAuthenticatedSigner(wallet, {
      assetSymbol: selectedAsset,
      amountRequested: parseFloat(amount || '0'),
    });
    if (resolution.ok === true) return resolution.signer.privateKey;

    const { describeSignerFailure } = await import('@/lib/wallet/signerResolver');
    const failure = resolution.failure;
    const message = describeSignerFailure(failure);
    if (failure.kind === 'mismatch') {
      toast({
        title: 'Wallet Mismatch Detected',
        description: message,
        variant: 'destructive',
        duration: 12000,
      });
    }
    // Other failure kinds (no_local_key etc.) fall through to PIN-unlock flow upstream
    return null;
  };

  // Unlock from encrypted server backup via PIN
  const unlockFromBackupAndTransfer = async (pin: string): Promise<boolean> => {
    try {
      const phrase = await retrieveBackup(pin);
      if (!phrase) return false;

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return false;

      const normalized = phrase.trim().toLowerCase().replace(/\s+/g, " ");
      const derivedWallet = ethers.Wallet.fromPhrase(normalized);

      // Persist locally for future use
      setWalletStorageUserId(user.id);
      storeWallet({
        address: derivedWallet.address,
        seedPhrase: normalized,
        privateKey: "",
        network: "mainnet",
        balance: "0",
      }, user.id);
      await refreshWallet();

      // Now retry the transfer with the derived key
      await executeTransfer(derivedWallet.privateKey);
      return true;
    } catch (e: any) {
      toast({ title: "Unlock Failed", description: e.message || "Invalid PIN", variant: "destructive" });
      return false;
    }
  };

  // Execute on-chain transfer with a given private key
  const executeTransfer = async (privateKey: string) => {
    const amountNum = parseFloat(amount);
    if (!currentTradingAsset) return;

    // Original Trading Hot Wallet address (dedicated for trading deposits only)
    const hotWalletAddress = dynamicHotWalletAddress;
    if (!hotWalletAddress) {
      throw new Error("Trading Hot Wallet not configured. Please contact support.");
    }

    // Get contract address for the asset (NULL means native BNB)
    const { data: assetData } = await supabase
      .from('assets')
      .select('contract_address, decimals, symbol')
      .eq('id', currentTradingAsset.assetId)
      .single();

    if (!assetData) {
      throw new Error("Asset configuration not found.");
    }

    const isNativeBNB = !assetData.contract_address;
    const decimals = assetData.decimals || 18;

    toast({
      title: "Sending Transaction",
      description: `Broadcasting ${amountNum} ${selectedAsset} to trading hot wallet...`,
    });

    // Branch: native BNB vs BEP20
    const result = isNativeBNB
      ? await transferBNB(privateKey, hotWalletAddress, amountNum.toString())
      : await transferERC20(
          privateKey,
          assetData.contract_address!,
          hotWalletAddress,
          amountNum.toString(),
          decimals
        );

    if (!result.success) {
      throw new Error(result.error || "On-chain transfer failed");
    }

    const txHash = result.txHash!;

    toast({
      title: "Transfer Sent!",
      description: `TX: ${txHash.slice(0, 10)}... — Verifying on-chain & crediting trading balance...`,
    });

    // Record IBT row immediately (idempotent via partial unique index on tx_hash)
    const refId = `IBT-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    const { data: { user: authUser } } = await supabase.auth.getUser();

    if (authUser) {
      await supabase.from('internal_balance_transfers').upsert({
        user_id: authUser.id,
        asset_id: currentTradingAsset.assetId,
        asset_symbol: selectedAsset,
        direction: 'to_trading',
        amount: amountNum,
        fee: 0,
        net_amount: amountNum,
        status: 'pending',
        status_detail: 'Transaction broadcast — verifying on-chain',
        tx_hash: txHash,
        reference_id: refId,
      } as any, { onConflict: 'tx_hash', ignoreDuplicates: true } as any);
    }

    // Use credit-trading-deposit (verifies tx on-chain, idempotent by tx_hash)
    const senderAddress = result.signerAddress || wallet?.address || '';
    let creditStatus: 'success' | 'pending' = 'pending';
    let creditMsg = 'Waiting for blockchain confirmation';

    try {
      const { data: creditResult, error: creditError } = await supabase.functions.invoke(
        'credit-trading-deposit',
        {
          body: {
            tx_hash: txHash,
            asset_id: currentTradingAsset.assetId,
            amount: amountNum,
            from_address: senderAddress,
          },
        }
      );

      if (!creditError && creditResult?.success) {
        creditStatus = 'success';
        creditMsg = creditResult.message || 'Credited to trading balance';
      } else {
        const detail = creditResult?.details || creditError?.message || '';
        if (/not found|not yet|confirm/i.test(detail)) {
          creditMsg = 'Tx broadcast — pending confirmations (monitor will credit shortly)';
        } else if (detail) {
          creditMsg = detail;
        }
        console.warn('[TransferScreen] credit-trading-deposit pending:', detail);
      }
    } catch (e: any) {
      console.warn('[TransferScreen] credit-trading-deposit error:', e?.message);
    }

    // Update IBT with final status
    if (authUser) {
      await supabase
        .from('internal_balance_transfers')
        .update({
          status: creditStatus,
          status_detail: creditMsg,
        })
        .eq('tx_hash', txHash)
        .eq('user_id', authUser.id);
    }

    queryClient.invalidateQueries({ queryKey: ['internal-transfer-history'] });

    toast({
      title: creditStatus === 'success' ? 'Trading Balance Updated' : 'Deposit Pending Confirmation',
      description: creditStatus === 'success'
        ? `${amountNum} ${selectedAsset} credited to your trading balance.`
        : creditMsg,
    });

    // Background sync of on-chain balances
    try {
      if (authUser) {
        await supabase.functions.invoke('sync-bep20-balances', { body: { userIds: [authUser.id] } });
      }
    } catch (syncErr) {
      console.warn('[TransferScreen] Post-transfer sync failed:', syncErr);
    }

    // Invalidate all balance queries immediately
    queryClient.invalidateQueries({ queryKey: ['transfer-assets-custodial'] });
    queryClient.invalidateQueries({ queryKey: ['trading-balances'] });
    queryClient.invalidateQueries({ queryKey: ['wallet-balances'] });
    queryClient.invalidateQueries({ queryKey: ['user-balance'] });
    queryClient.invalidateQueries({ queryKey: ['onchain-balances-all'] });

    setShowSuccess(true);
  };

  // Transfer handler — on-chain for "to_trading", withdrawal request for "to_wallet"
  const handleTransfer = async () => {
    if (!amount || !currentTradingAsset) {
      toast({ title: "Invalid Request", description: "Please enter an amount", variant: "destructive" });
      return;
    }

    const amountNum = parseFloat(amount);
    if (isNaN(amountNum) || amountNum <= 0) {
      toast({ title: "Invalid Amount", description: "Please enter a valid amount", variant: "destructive" });
      return;
    }

    if (amountNum > availableBalance) {
      toast({
        title: "Insufficient Balance",
        description: direction === "to_trading"
          ? `Wallet balance: ${walletBalance.toFixed(6)} ${selectedAsset}`
          : `Trading available: ${tradingAvailable.toFixed(6)} ${selectedAsset}`,
        variant: "destructive"
      });
      return;
    }

    setIsProcessing(true);
    setTransferError(null);

    try {
      if (direction === "to_trading") {
        // === KYC PRE-CHECK (before user spends gas) ===
        const { data: kycRow } = await supabase
          .from('kyc_profiles_new')
          .select('final_status')
          .eq('user_id', (await supabase.auth.getUser()).data.user?.id || '')
          .maybeSingle();
        if (kycRow?.final_status !== 'approved') {
          setIsProcessing(false);
          toast({
            title: 'KYC Approval Required',
            description: 'Complete document, face and admin mobile verification to move funds into Trading Balance.',
            variant: 'destructive',
          });
          // Re-use centralized KYC error UX
          handleKycError(new Error('KYC_REQUIRED'));
          return;
        }

        // === ON-CHAIN TRANSFER to hot wallet ===
        const privateKey = await resolvePrivateKey();
        if (!privateKey) {
          // If encrypted backup exists, prompt for PIN
          if (backupStatus.exists) {
            setShowPinDialog(true);
            setIsProcessing(false);
            return;
          }
          throw new Error("Wallet private key not found. Please re-import your wallet.");
        }

        await executeTransfer(privateKey);

      } else {
        // === WITHDRAWAL REQUEST — with pre-flight solvency check ===
        
        // Step 1: Check circuit breaker status
        const { data: cbData } = await supabase
          .from('withdrawal_circuit_breaker')
          .select('is_frozen, asset_symbol')
          .eq('asset_symbol', selectedAsset)
          .eq('is_frozen', true)
          .maybeSingle();

        if (cbData?.is_frozen) {
          throw new Error(`Withdrawals for ${selectedAsset} are temporarily frozen for safety. Please try again later.`);
        }

        // Step 2: Submit withdrawal — server does final atomic validation
        const { data: withdrawResult, error: withdrawError } = await supabase.functions.invoke(
          'request-custodial-withdrawal',
          {
            body: {
              asset_symbol: selectedAsset,
              amount: amountNum,
              device_id: localStorage.getItem('device_id') || '',
              // NOTE: to_address intentionally omitted — server derives from user's registered wallet
            },
          }
        );

        if (withdrawError || !withdrawResult?.success) {
          throw new Error(withdrawResult?.error || withdrawError?.message || "Withdrawal request failed");
        }

        // Record in internal_balance_transfers for history with liquidity-aware status
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const refId = `IBT-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
          const liquidityStatus = withdrawResult.liquidity_status || 'unknown';
          const ibtStatusDetail = withdrawResult.status_detail || 'Queued for hot wallet processing';

          await supabase.from('internal_balance_transfers').insert({
            user_id: user.id,
            asset_id: currentTradingAsset.assetId,
            asset_symbol: selectedAsset,
            direction: 'to_wallet',
            amount: amountNum,
            fee: withdrawResult.fee || 0,
            net_amount: amountNum - (withdrawResult.fee || 0),
            status: 'pending',
            status_detail: ibtStatusDetail,
            linked_withdrawal_id: withdrawResult.withdrawal_id || null,
            reference_id: refId,
            notes: withdrawResult.withdrawal_id ? `withdrawal_id:${withdrawResult.withdrawal_id}` : undefined,
            balance_after: withdrawResult.new_balance ?? null,
          } as any);
        }
        queryClient.invalidateQueries({ queryKey: ['internal-transfer-history'] });

        toast({
          title: withdrawResult.liquidity_status === 'awaiting_liquidity' 
            ? "Withdrawal Queued" 
            : "Withdrawal Submitted",
          description: withdrawResult.message || `${selectedAsset} will be sent to your wallet shortly.`,
          variant: withdrawResult.liquidity_status === 'awaiting_liquidity' ? 'default' : 'default',
        });

        setShowSuccess(true);
      }

      // Refresh balances
      queryClient.invalidateQueries({ queryKey: ['transfer-assets-custodial'] });
      queryClient.invalidateQueries({ queryKey: ['trading-balances'] });
      queryClient.invalidateQueries({ queryKey: ['wallet-balances'] });
      queryClient.invalidateQueries({ queryKey: ['user-balance'] });
      queryClient.invalidateQueries({ queryKey: ['onchain-balances-all'] });

      // Trigger on-chain balance sync after a short delay to reflect withdrawal
      if (direction === "to_wallet") {
        setTimeout(async () => {
          try {
            await supabase.functions.invoke('sync-bep20-balances');
            queryClient.invalidateQueries({ queryKey: ['onchain-balances-all'] });
            queryClient.invalidateQueries({ queryKey: ['wallet-balances'] });
            queryClient.invalidateQueries({ queryKey: ['transfer-assets-custodial'] });
          } catch (e) {
            console.warn('Post-withdrawal sync failed:', e);
          }
        }, 5000);
      }
    } catch (err: any) {
      const msg = err.message || "Transfer failed";
      if (!handleKycError(err)) {
        setTransferError(msg);
        toast({ title: "Transfer Failed", description: msg, variant: "destructive" });
      } else {
        setTransferError("KYC approval required to transfer to wallet.");
      }
    } finally {
      setIsProcessing(false);
    }
  };

  if (showSuccess) {
    return (
      <div className="min-h-screen bg-background px-6 py-8">
        <div className="max-w-sm mx-auto w-full space-y-6">
          <SuccessAnimation
            title="Transfer Complete!"
            subtitle={`${amount} ${selectedAsset} has been ${direction === "to_trading" ? "added to" : "removed from"} your trading balance`}
          />

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.6 }}
          >
            <Card className="bg-card shadow-lg border border-border">
              <CardContent className="p-4 space-y-3">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Type</span>
                  <span className="font-medium text-foreground">
                    {direction === "to_trading" ? "Deposit to Trading" : "Withdraw to Wallet"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Amount</span>
                  <span className="font-medium text-foreground">{amount} {selectedAsset}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Status</span>
                  <span className="font-medium text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Completed
                  </span>
                </div>
              </CardContent>
            </Card>
          </motion.div>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.8 }}
            className="space-y-3"
          >
            <Button onClick={() => navigate("/app/wallet")} className="w-full" size="lg">
              Back to Wallet
            </Button>
            <Button
              variant="outline"
              onClick={() => navigate("/app/wallet/transfer-history")}
              className="w-full"
              size="lg"
            >
              View Transfer History
            </Button>
            <Button 
              variant="ghost" 
              onClick={() => {
                setShowSuccess(false);
                setAmount("");
                setTransferError(null);
                refetchTrading();
              }} 
              className="w-full" 
              size="lg"
            >
              Make Another Transfer
            </Button>
          </motion.div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background px-6 py-8">
      <div className="max-w-sm mx-auto w-full space-y-6">
        {/* KYC gate banner — visible when withdrawing to wallet requires KYC */}
        {direction === "to_wallet" && <KycLockedBanner action="withdraw to your wallet" compact />}
        {/* Header */}
        <motion.div 
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center space-x-4"
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate("/app/home")}
            className="p-2"
          >
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <h1 className="text-2xl font-bold text-foreground flex-1">Transfer Funds</h1>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate("/app/wallet/transfer-history")}
          >
            <History className="w-4 h-4" />
            History
          </Button>
        </motion.div>

        {/* Info */}
        <Alert className="bg-primary/10 border-primary/20">
          <Info className="h-4 w-4 text-primary" />
          <AlertDescription className="text-xs">
            {direction === "to_trading" ? (
              <p><strong>On-Chain Transfer</strong>: Tokens are sent from your wallet to the platform hot wallet on BSC. Trading balance is credited once the transaction confirms. Gas fees apply.</p>
            ) : (
              <p><strong>Hot Wallet Withdrawal</strong>: Tokens are sent from the platform hot wallet back to your wallet on BSC.</p>
            )}
          </AlertDescription>
        </Alert>

        <AnimatePresence mode="wait">
          {tradingLoading ? (
            <motion.div
              key="loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-4"
            >
              <BalanceCardSkeleton />
              <BalanceCardSkeleton />
            </motion.div>
          ) : (
            <motion.div
              key="form"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="space-y-4"
            >
              <>
                  {/* Direction Tabs */}
                  <div className="flex bg-muted rounded-lg p-1">
                    <button
                      onClick={() => setDirection("to_trading")}
                      className={`flex-1 py-2 px-4 rounded-md text-sm font-medium transition-all ${
                        direction === "to_trading"
                          ? "bg-background shadow text-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <ArrowDownToLine className="w-4 h-4 inline mr-2" />
                      Deposit
                    </button>
                    <button
                      onClick={() => setDirection("to_wallet")}
                      className={`flex-1 py-2 px-4 rounded-md text-sm font-medium transition-all ${
                        direction === "to_wallet"
                          ? "bg-background shadow text-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <ArrowUpFromLine className="w-4 h-4 inline mr-2" />
                      Withdraw
                    </button>
                  </div>

                  {/* Transfer Form */}
                  <Card className="bg-card shadow-lg border border-border">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base text-foreground flex items-center gap-2">
                        {direction === "to_trading" ? (
                          <ArrowDownToLine className="w-4 h-4 text-primary" />
                        ) : (
                          <ArrowUpFromLine className="w-4 h-4 text-primary" />
                        )}
                        {direction === "to_trading" ? "Transfer to Trading" : "Withdraw to Wallet"}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {/* Asset Selection */}
                      <Select value={selectedAsset} onValueChange={setSelectedAsset}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select asset" />
                        </SelectTrigger>
                        <SelectContent>
                          {tradingAssets.map((asset) => (
                            <SelectItem key={asset.symbol} value={asset.symbol}>
                              <div className="flex items-center gap-2">
                                <AssetLogo symbol={asset.symbol} logoUrl={asset.logoUrl} size="sm" />
                                <span>{asset.symbol}</span>
                                <span className="text-muted-foreground ml-2">
                                  ({direction === "to_trading" 
                                    ? `${(liveOnchainBalances.find(b => b.symbol === asset.symbol)?.balance ?? asset.walletBalance).toFixed(4)} in wallet`
                                    : `${asset.tradingAvailable.toFixed(4)} available`})
                                </span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      {/* Amount Input */}
                      <div className="space-y-2">
                        <div className="relative">
                          <Input
                            type="number"
                            placeholder="0.00"
                            value={amount}
                            onChange={(e) => {
                              setAmount(e.target.value);
                              setTransferError(null);
                            }}
                            className="pr-20 text-lg"
                            step="any"
                          />
                          <Button
                            variant="ghost"
                            size="sm"
                            className="absolute right-2 top-1/2 -translate-y-1/2 h-7 text-xs"
                            onClick={() => setAmount(availableBalance.toString())}
                            disabled={availableBalance <= 0}
                          >
                            MAX
                          </Button>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {direction === "to_trading" ? "Wallet" : "Trading"} balance: {isSyncing ? "syncing..." : `${availableBalance.toFixed(6)} ${selectedAsset}`}
                        </p>
                      </div>

                      {/* Error Display */}
                      {transferError && (
                        <div className="flex items-center gap-2 p-3 rounded-lg bg-destructive/10 text-destructive">
                          <AlertTriangle className="h-4 w-4 flex-shrink-0" />
                          <span className="text-sm">{transferError}</span>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Transfer Button */}
                  <Button
                    className="w-full"
                    size="lg"
                    onClick={handleTransfer}
                    disabled={
                      isProcessing ||
                      !amount ||
                      parseFloat(amount) <= 0 ||
                      !selectedAsset ||
                      parseFloat(amount) > availableBalance
                    }
                  >
                    {isProcessing ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Processing...
                      </>
                    ) : (
                      <>
                        {direction === "to_trading" ? (
                          <ArrowDownToLine className="w-4 h-4 mr-2" />
                        ) : (
                          <ArrowUpFromLine className="w-4 h-4 mr-2" />
                        )}
                        {direction === "to_trading" ? "Transfer" : "Withdraw"} {amount ? `${amount} ${selectedAsset}` : ''} {direction === "to_trading" ? "to Trading" : "to Wallet"}
                      </>
                    )}
                  </Button>

                  {/* Current Trading Balances */}
                  <Card className="bg-card shadow-lg border border-border">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm text-muted-foreground">Your Trading Balances</CardTitle>
                    </CardHeader>
                    <CardContent>
                      {tradingAssets.filter(a => a.tradingTotal > 0.000001).length === 0 ? (
                        <div className="text-center py-4">
                          <p className="text-sm text-muted-foreground">No trading balance</p>
                          <p className="text-xs text-muted-foreground mt-1">
                            Deposit funds to start trading
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {tradingAssets.filter(a => a.tradingTotal > 0.000001).map(asset => (
                            <div key={asset.symbol} className="flex items-center justify-between py-2 border-b border-border/50 last:border-0">
                              <div className="flex items-center gap-2">
                                <AssetLogo symbol={asset.symbol} logoUrl={asset.logoUrl} size="sm" />
                                <span className="font-medium text-foreground">{asset.symbol}</span>
                              </div>
                              <div className="text-right">
                                <div className="font-mono text-sm text-foreground">
                                  {asset.tradingTotal.toFixed(4)}
                                </div>
                                {asset.tradingLocked > 0 && (
                                  <div className="text-xs text-amber-400">
                                    {asset.tradingLocked.toFixed(4)} locked
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* PIN Entry Dialog for encrypted backup unlock */}
      <PinEntryDialog
        open={showPinDialog}
        onOpenChange={setShowPinDialog}
        onSubmit={async (pin) => {
          const success = await unlockFromBackupAndTransfer(pin);
          if (success) setShowPinDialog(false);
          return success;
        }}
        title="Unlock Wallet"
        description="Enter your PIN to decrypt your wallet and sign the transaction."
      />
    </div>
  );
};

export default TransferScreen;
