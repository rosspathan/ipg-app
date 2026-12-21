-- Remove the selected effectively-public read policies.
DROP POLICY IF EXISTS "Templates readable" ON public.program_milestone_templates;
DROP POLICY IF EXISTS "Users can view loan settings" ON public.bsk_loan_settings;
DROP POLICY IF EXISTS "Users can view BSK settings" ON public.bsk_admin_settings;
DROP POLICY IF EXISTS "Anyone can view program flags" ON public.program_flags;
DROP POLICY IF EXISTS "Everyone can read mobile linking settings" ON public.mobile_linking_settings;
DROP POLICY IF EXISTS "Users can view draw results" ON public.draw_results;
DROP POLICY IF EXISTS "Users can view referral config" ON public.referral_admin_config;
DROP POLICY IF EXISTS "Users can view global settings" ON public.referral_global_settings;
DROP POLICY IF EXISTS "Users can view rate snapshots" ON public.bsk_rate_snapshots;
DROP POLICY IF EXISTS "Users can view BSK rates" ON public.bsk_rates;
DROP POLICY IF EXISTS "Anyone can read BSK rate history" ON public.bsk_rate_history;
DROP POLICY IF EXISTS "Users can view active BSK rates" ON public.bsk_rate_history;
DROP POLICY IF EXISTS "Users can view bonus assets" ON public.bonus_assets;
DROP POLICY IF EXISTS "Users can view active bonus_assets" ON public.bonus_assets;
DROP POLICY IF EXISTS "Users can view draw prizes" ON public.draw_prizes;
DROP POLICY IF EXISTS "Users can view bonus_prices" ON public.bonus_prices;
DROP POLICY IF EXISTS "Users can view badge settings" ON public.badge_system_settings;
DROP POLICY IF EXISTS "Users can view badge card config" ON public.badge_card_config;
DROP POLICY IF EXISTS "Users can view team referral settings" ON public.team_referral_settings;
DROP POLICY IF EXISTS "Users can view ad mining settings" ON public.ad_mining_settings;
DROP POLICY IF EXISTS "Anyone can read staking config" ON public.crypto_staking_config;
DROP POLICY IF EXISTS "config readable by authenticated" ON public.scratch_card_config;
DROP POLICY IF EXISTS "Users can view IPG settings" ON public.ipg_admin_settings;

-- Safe, fixed-column reads for signed-in product features.
CREATE OR REPLACE FUNCTION public.get_bsk_loan_settings()
RETURNS TABLE (
  min_amount_bsk numeric,
  max_amount_bsk numeric,
  default_tenor_weeks integer,
  interest_type text,
  default_interest_rate_weekly numeric,
  origination_fee_percent numeric,
  kyc_required boolean,
  schedule_denomination text,
  system_enabled boolean,
  completion_bonus_enabled boolean,
  completion_bonus_percent numeric,
  completion_bonus_destination text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT s.min_amount_bsk, s.max_amount_bsk, s.default_tenor_weeks,
    s.interest_type, s.default_interest_rate_weekly, s.origination_fee_percent,
    s.kyc_required, s.schedule_denomination, s.system_enabled,
    s.completion_bonus_enabled, s.completion_bonus_percent, s.completion_bonus_destination
  FROM public.bsk_loan_settings s
  ORDER BY s.created_at DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_mobile_linking_settings()
RETURNS TABLE (
  id uuid, host text, ref_base_path text, capture_stage text, lock_policy text,
  allow_sponsor_change_before_lock boolean, self_referral_block boolean,
  code_length integer, android_package_name_release text,
  sha256_fingerprints_release text[], android_package_name_debug text,
  sha256_fingerprints_debug text[], custom_scheme text,
  play_store_fallback_url text, whatsapp_template text,
  created_at timestamptz, updated_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT s.id, s.host, s.ref_base_path, s.capture_stage, s.lock_policy,
    s.allow_sponsor_change_before_lock, s.self_referral_block, s.code_length,
    s.android_package_name_release, s.sha256_fingerprints_release,
    s.android_package_name_debug, s.sha256_fingerprints_debug, s.custom_scheme,
    s.play_store_fallback_url, s.whatsapp_template, s.created_at, s.updated_at
  FROM public.mobile_linking_settings s
  ORDER BY s.created_at DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_latest_bsk_rate()
RETURNS TABLE (rate_inr_per_bsk numeric, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT r.rate_inr_per_bsk, r.created_at
  FROM public.bsk_rates r
  ORDER BY r.created_at DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_bonus_assets()
RETURNS TABLE (
  id uuid, symbol text, name text, contract_address text, network text,
  decimals integer, status text, description text,
  created_at timestamptz, updated_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT a.id, a.symbol, a.name, a.contract_address, a.network, a.decimals,
    a.status, a.description, a.created_at, a.updated_at
  FROM public.bonus_assets a
  ORDER BY a.symbol;
$$;

CREATE OR REPLACE FUNCTION public.get_bonus_prices()
RETURNS TABLE (
  id uuid, asset_id uuid, price numeric, base_symbol text, recorded_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT p.id, p.asset_id, p.price, p.base_symbol, p.recorded_at
  FROM public.bonus_prices p
  ORDER BY p.recorded_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.get_team_referral_settings()
RETURNS TABLE (
  id uuid, enabled boolean, trigger_event text,
  spillover_to_next_eligible_upline boolean, direct_referral_percent numeric,
  cooloff_hours integer, bsk_inr_rate numeric, region_enabled jsonb,
  daily_cap_per_earner numeric, weekly_cap_per_earner numeric,
  per_downline_event_cap numeric, created_at timestamptz, updated_at timestamptz,
  direct_commission_percent numeric, min_referrer_badge_required text,
  eligibility_policy text, retro_window_hours integer, commission_scope text,
  payout_destination text, apply_requirement_to_vip_milestones boolean,
  cooloff_hours_for_clawback integer, max_daily_direct_commission_bsk numeric,
  level_percentages jsonb, max_levels integer
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT s.id, s.enabled, s.trigger_event, s.spillover_to_next_eligible_upline,
    s.direct_referral_percent, s.cooloff_hours, s.bsk_inr_rate, s.region_enabled,
    s.daily_cap_per_earner, s.weekly_cap_per_earner, s.per_downline_event_cap,
    s.created_at, s.updated_at, s.direct_commission_percent,
    s.min_referrer_badge_required, s.eligibility_policy, s.retro_window_hours,
    s.commission_scope, s.payout_destination, s.apply_requirement_to_vip_milestones,
    s.cooloff_hours_for_clawback, s.max_daily_direct_commission_bsk,
    s.level_percentages, s.max_levels
  FROM public.team_referral_settings s
  ORDER BY s.created_at DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_ad_mining_settings()
RETURNS TABLE (
  id uuid, free_daily_enabled boolean, free_daily_reward_bsk numeric,
  allow_multiple_subscriptions boolean, missed_day_policy public.missed_day_policy,
  carry_forward_days integer, auto_credit_no_inventory boolean,
  daily_reset_timezone text, max_free_per_day integer,
  max_subscription_payout_per_day_per_tier numeric,
  created_at timestamptz, updated_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT s.id, s.free_daily_enabled, s.free_daily_reward_bsk,
    s.allow_multiple_subscriptions, s.missed_day_policy, s.carry_forward_days,
    s.auto_credit_no_inventory, s.daily_reset_timezone, s.max_free_per_day,
    s.max_subscription_payout_per_day_per_tier, s.created_at, s.updated_at
  FROM public.ad_mining_settings s
  ORDER BY s.created_at DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_crypto_staking_config()
RETURNS TABLE (
  id uuid, admin_hot_wallet_address text, staking_fee_percent numeric,
  unstaking_fee_percent numeric, min_stake_amount numeric, is_active boolean,
  created_at timestamptz, updated_at timestamptz,
  staking_token_contract text, staking_token_symbol text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT c.id, c.admin_hot_wallet_address, c.staking_fee_percent,
    c.unstaking_fee_percent, c.min_stake_amount, c.is_active,
    c.created_at, c.updated_at, c.staking_token_contract, c.staking_token_symbol
  FROM public.crypto_staking_config c
  ORDER BY c.created_at DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_scratch_card_config()
RETURNS TABLE (
  is_enabled boolean, launch_phase integer, min_reward_bsk numeric,
  max_reward_bsk numeric, require_kyc boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT c.is_enabled, c.launch_phase, c.min_reward_bsk, c.max_reward_bsk, c.require_kyc
  FROM public.scratch_card_config c
  ORDER BY c.created_at ASC
  LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION public.get_bsk_loan_settings() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_mobile_linking_settings() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_latest_bsk_rate() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_bonus_assets() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_bonus_prices() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_team_referral_settings() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_ad_mining_settings() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_crypto_staking_config() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_scratch_card_config() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_bsk_loan_settings() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_mobile_linking_settings() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_latest_bsk_rate() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_bonus_assets() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_bonus_prices() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_team_referral_settings() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_ad_mining_settings() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_crypto_staking_config() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_scratch_card_config() TO authenticated, service_role;

-- Replace dynamic SQL with an explicit allow-list and static report queries.
CREATE OR REPLACE FUNCTION public.admin_get_recon_view(p_view text)
RETURNS SETOF jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_allowed text[] := ARRAY[
    'admin_recon_ledger_sources_by_asset','admin_recon_unexplained_drift_by_asset',
    'admin_recon_unexplained_drift_by_user','admin_recon_orphan_wallet_balances',
    'admin_recon_orphan_ledger_entries','admin_recon_bsk_liability_funding',
    'admin_recon_hot_wallet_solvency','admin_recon_rewards_by_source',
    'admin_recon_usdt_drift_forensics','admin_recon_balances_by_asset',
    'admin_recon_deposits_by_asset','admin_recon_solvency_by_asset',
    'admin_recon_user_asset_summary','admin_recon_withdrawals_by_asset',
    'admin_manual_review_deposits'
  ];
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'permission denied: admin role required';
  END IF;
  IF NOT (p_view = ANY(v_allowed)) THEN
    RAISE EXCEPTION 'view not allowed: %', p_view;
  END IF;

  PERFORM public.log_admin_action(
    'admin_recon_view_query','recon_view',p_view,NULL,
    jsonb_build_object('view',p_view)
  );

  CASE p_view
    WHEN 'admin_recon_ledger_sources_by_asset' THEN
      RETURN QUERY SELECT to_jsonb(t) FROM public.admin_recon_ledger_sources_by_asset t;
    WHEN 'admin_recon_unexplained_drift_by_asset' THEN
      RETURN QUERY SELECT to_jsonb(t) FROM public.admin_recon_unexplained_drift_by_asset t;
    WHEN 'admin_recon_unexplained_drift_by_user' THEN
      RETURN QUERY SELECT to_jsonb(t) FROM public.admin_recon_unexplained_drift_by_user t;
    WHEN 'admin_recon_orphan_wallet_balances' THEN
      RETURN QUERY SELECT to_jsonb(t) FROM public.admin_recon_orphan_wallet_balances t;
    WHEN 'admin_recon_orphan_ledger_entries' THEN
      RETURN QUERY SELECT to_jsonb(t) FROM public.admin_recon_orphan_ledger_entries t;
    WHEN 'admin_recon_bsk_liability_funding' THEN
      RETURN QUERY SELECT to_jsonb(t) FROM public.admin_recon_bsk_liability_funding t;
    WHEN 'admin_recon_hot_wallet_solvency' THEN
      RETURN QUERY SELECT to_jsonb(t) FROM public.admin_recon_hot_wallet_solvency t;
    WHEN 'admin_recon_rewards_by_source' THEN
      RETURN QUERY SELECT to_jsonb(t) FROM public.admin_recon_rewards_by_source t;
    WHEN 'admin_recon_usdt_drift_forensics' THEN
      RETURN QUERY SELECT to_jsonb(t) FROM public.admin_recon_usdt_drift_forensics t;
    WHEN 'admin_recon_balances_by_asset' THEN
      RETURN QUERY SELECT to_jsonb(t) FROM public.admin_recon_balances_by_asset t;
    WHEN 'admin_recon_deposits_by_asset' THEN
      RETURN QUERY SELECT to_jsonb(t) FROM public.admin_recon_deposits_by_asset t;
    WHEN 'admin_recon_solvency_by_asset' THEN
      RETURN QUERY SELECT to_jsonb(t) FROM public.admin_recon_solvency_by_asset t;
    WHEN 'admin_recon_user_asset_summary' THEN
      RETURN QUERY SELECT to_jsonb(t) FROM public.admin_recon_user_asset_summary t;
    WHEN 'admin_recon_withdrawals_by_asset' THEN
      RETURN QUERY SELECT to_jsonb(t) FROM public.admin_recon_withdrawals_by_asset t;
    WHEN 'admin_manual_review_deposits' THEN
      RETURN QUERY SELECT to_jsonb(t) FROM public.admin_manual_review_deposits t;
  END CASE;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_get_recon_view(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_recon_view(text) TO authenticated, service_role;