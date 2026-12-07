-- Settings
CREATE TABLE public.withdrawal_security_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  multisig_threshold_usd numeric NOT NULL DEFAULT 500,
  multisig_required_approvals int NOT NULL DEFAULT 2,
  new_device_required_approvals int NOT NULL DEFAULT 1,
  cooldown_hours int NOT NULL DEFAULT 72,
  new_account_days int NOT NULL DEFAULT 30,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
GRANT SELECT, UPDATE ON public.withdrawal_security_settings TO authenticated;
GRANT ALL ON public.withdrawal_security_settings TO service_role;
ALTER TABLE public.withdrawal_security_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read wss" ON public.withdrawal_security_settings FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'::app_role));
CREATE POLICY "Admins update wss" ON public.withdrawal_security_settings FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin'::app_role)) WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));
INSERT INTO public.withdrawal_security_settings (id) VALUES (1);

-- 1. KYC self-approval constraint
ALTER TABLE public.kyc_profiles_new ADD CONSTRAINT kyc_no_self_approval CHECK (final_approved_by IS NULL OR final_approved_by <> user_id) NOT VALID;

-- 2. Status audit trail
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS banned_at timestamptz, ADD COLUMN IF NOT EXISTS unbanned_at timestamptz;

CREATE TABLE public.account_status_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  field text NOT NULL,
  previous_status text,
  new_status text,
  admin_id uuid,
  actor_role text,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_asa_user ON public.account_status_audit(user_id, created_at DESC);
CREATE INDEX idx_asa_created ON public.account_status_audit(created_at DESC);
GRANT SELECT ON public.account_status_audit TO authenticated;
GRANT SELECT, INSERT ON public.account_status_audit TO service_role;
ALTER TABLE public.account_status_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read status audit" ON public.account_status_audit FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'::app_role));

CREATE OR REPLACE FUNCTION public.block_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Audit records are immutable'; END $$;
CREATE TRIGGER trg_asa_immutable BEFORE UPDATE OR DELETE ON public.account_status_audit FOR EACH ROW EXECUTE FUNCTION public.block_audit_mutation();

CREATE OR REPLACE FUNCTION public.jwt_role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('request.jwt.claims', true),'')::jsonb->>'role' $$;

-- No silent undos: allow direct DB/service/admin changes, log blocked user attempts
CREATE OR REPLACE FUNCTION public.protect_profiles_sensitive_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r text := public.jwt_role();
BEGIN
  IF r IS NULL OR r = 'service_role' OR public.has_role(auth.uid(), 'admin'::app_role) THEN RETURN NEW; END IF;
  IF NEW.kyc_status IS DISTINCT FROM OLD.kyc_status OR NEW.is_kyc_approved IS DISTINCT FROM OLD.is_kyc_approved
     OR NEW.withdrawal_locked IS DISTINCT FROM OLD.withdrawal_locked OR NEW.account_status IS DISTINCT FROM OLD.account_status
     OR NEW.is_suspended IS DISTINCT FROM OLD.is_suspended OR NEW.suspension_reason IS DISTINCT FROM OLD.suspension_reason
     OR NEW.suspended_at IS DISTINCT FROM OLD.suspended_at OR NEW.suspended_by IS DISTINCT FROM OLD.suspended_by
     OR NEW.banned_at IS DISTINCT FROM OLD.banned_at OR NEW.unbanned_at IS DISTINCT FROM OLD.unbanned_at THEN
    INSERT INTO security_block_events(user_id, action, reason, endpoint)
      VALUES (auth.uid(), 'profile_status_change', 'NON_ADMIN_STATUS_CHANGE_REVERTED', 'profiles');
  END IF;
  NEW.kyc_status := OLD.kyc_status; NEW.is_kyc_approved := OLD.is_kyc_approved;
  NEW.withdrawal_locked := OLD.withdrawal_locked; NEW.account_status := OLD.account_status;
  NEW.is_suspended := OLD.is_suspended; NEW.suspension_reason := OLD.suspension_reason;
  NEW.suspended_at := OLD.suspended_at; NEW.suspended_by := OLD.suspended_by;
  NEW.banned_at := OLD.banned_at; NEW.unbanned_at := OLD.unbanned_at;
  RETURN NEW;
END $$;

-- 4. Session kill switch (sets banned_at / unbanned_at)
CREATE OR REPLACE FUNCTION public.profile_is_restricted(_susp boolean, _status text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(_susp,false) OR COALESCE(_status,'active') IN ('banned','frozen','suspended','held') $$;

CREATE OR REPLACE FUNCTION public.profile_ban_timestamps() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE was boolean := public.profile_is_restricted(OLD.is_suspended, OLD.account_status);
        now_r boolean := public.profile_is_restricted(NEW.is_suspended, NEW.account_status);
BEGIN
  IF now_r AND NOT was THEN NEW.banned_at := now();
  ELSIF was AND NOT now_r THEN NEW.unbanned_at := now(); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_zz_profile_ban_timestamps BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.profile_ban_timestamps();

CREATE OR REPLACE FUNCTION public.log_profile_status_changes() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE rsn text := COALESCE(NULLIF(current_setting('app.status_reason', true),''), NEW.suspension_reason);
        actor uuid := auth.uid(); r text := COALESCE(public.jwt_role(), current_user);
BEGIN
  IF NEW.is_suspended IS DISTINCT FROM OLD.is_suspended THEN
    INSERT INTO account_status_audit(user_id, field, previous_status, new_status, admin_id, actor_role, reason) VALUES (NEW.user_id,'is_suspended',OLD.is_suspended::text,NEW.is_suspended::text,actor,r,rsn); END IF;
  IF NEW.withdrawal_locked IS DISTINCT FROM OLD.withdrawal_locked THEN
    INSERT INTO account_status_audit(user_id, field, previous_status, new_status, admin_id, actor_role, reason) VALUES (NEW.user_id,'withdrawal_locked',OLD.withdrawal_locked::text,NEW.withdrawal_locked::text,actor,r,rsn); END IF;
  IF NEW.account_status IS DISTINCT FROM OLD.account_status THEN
    INSERT INTO account_status_audit(user_id, field, previous_status, new_status, admin_id, actor_role, reason) VALUES (NEW.user_id,'account_status',OLD.account_status,NEW.account_status,actor,r,rsn); END IF;
  IF NEW.kyc_status IS DISTINCT FROM OLD.kyc_status THEN
    INSERT INTO account_status_audit(user_id, field, previous_status, new_status, admin_id, actor_role, reason) VALUES (NEW.user_id,'kyc_status',OLD.kyc_status::text,NEW.kyc_status::text,actor,r,rsn); END IF;
  IF NEW.banned_at IS DISTINCT FROM OLD.banned_at AND NEW.banned_at IS NOT NULL THEN
    DELETE FROM auth.sessions WHERE user_id = NEW.user_id;
    INSERT INTO account_status_audit(user_id, field, previous_status, new_status, admin_id, actor_role, reason) VALUES (NEW.user_id,'sessions','active','revoked_all',actor,r,rsn);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_log_profile_status_changes AFTER UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.log_profile_status_changes();

CREATE OR REPLACE FUNCTION public.log_kyc_status_changes() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP='INSERT' OR NEW.final_status IS DISTINCT FROM OLD.final_status THEN
    INSERT INTO account_status_audit(user_id, field, previous_status, new_status, admin_id, actor_role, reason)
    VALUES (NEW.user_id, 'kyc_final_status', CASE WHEN TG_OP='UPDATE' THEN OLD.final_status::text END, NEW.final_status::text,
      COALESCE(auth.uid(), NEW.final_approved_by), COALESCE(public.jwt_role(), current_user),
      COALESCE(NULLIF(current_setting('app.status_reason', true),''), NEW.review_notes));
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_log_kyc_status_changes AFTER INSERT OR UPDATE ON public.kyc_profiles_new FOR EACH ROW EXECUTE FUNCTION public.log_kyc_status_changes();

-- Backfill banned_at for currently restricted accounts
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
UPDATE public.profiles SET banned_at = COALESCE(suspended_at, now()) WHERE public.profile_is_restricted(is_suspended, account_status) AND banned_at IS NULL;

-- Eligibility: add session revocation + cooldowns
CREATE OR REPLACE FUNCTION public.withdrawal_cooldown_reason(_user_id uuid) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE s record; v_created timestamptz; v_unban timestamptz;
BEGIN
  SELECT * INTO s FROM withdrawal_security_settings WHERE id=1;
  IF public.has_role(_user_id,'admin'::app_role) THEN RETURN NULL; END IF;
  SELECT created_at INTO v_created FROM auth.users WHERE id=_user_id;
  SELECT unbanned_at INTO v_unban FROM profiles WHERE user_id=_user_id;
  IF v_unban IS NOT NULL AND v_unban > now() - make_interval(hours => s.cooldown_hours) THEN RETURN 'COOLDOWN_RECENTLY_UNBANNED'; END IF;
  IF v_created > now() - make_interval(days => s.new_account_days)
     AND v_created > now() - make_interval(hours => s.cooldown_hours)
     AND NOT EXISTS (SELECT 1 FROM custodial_withdrawals WHERE user_id=_user_id AND status='completed') THEN
    RETURN 'COOLDOWN_NEW_ACCOUNT';
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.withdrawal_cooldown_reason(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.withdrawal_cooldown_reason(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.withdrawal_block_reason(_user_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE p record; v_ban timestamptz; v_iat bigint; claims jsonb;
BEGIN
  IF _user_id IS NULL THEN RETURN 'NO_USER'; END IF;
  SELECT banned_until INTO v_ban FROM auth.users WHERE id = _user_id;
  IF v_ban IS NOT NULL AND v_ban > now() THEN RETURN 'AUTH_BANNED'; END IF;
  SELECT is_suspended, withdrawal_locked, account_status, banned_at INTO p FROM public.profiles WHERE user_id = _user_id;
  IF NOT FOUND THEN RETURN 'NO_PROFILE'; END IF;
  IF COALESCE(p.is_suspended,false) THEN RETURN 'SUSPENDED'; END IF;
  IF COALESCE(p.withdrawal_locked,false) THEN RETURN 'WITHDRAWAL_LOCKED'; END IF;
  IF COALESCE(p.account_status,'active') IN ('held','suspended','banned','frozen') THEN RETURN 'ACCOUNT_' || upper(p.account_status); END IF;
  BEGIN claims := NULLIF(current_setting('request.jwt.claims', true),'')::jsonb; EXCEPTION WHEN others THEN claims := NULL; END;
  IF claims->>'sub' = _user_id::text AND p.banned_at IS NOT NULL THEN
    v_iat := NULLIF(claims->>'iat','')::bigint;
    IF v_iat IS NOT NULL AND to_timestamp(v_iat) < p.banned_at THEN RETURN 'SESSION_REVOKED'; END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM public.account_holds h WHERE h.user_id = _user_id AND COALESCE(h.new_status,'') IN ('held','suspended','banned','frozen')
             AND NOT EXISTS (SELECT 1 FROM public.account_holds h2 WHERE h2.user_id=_user_id AND h2.created_at > h.created_at)) THEN
    RETURN 'ACCOUNT_HOLD';
  END IF;
  IF NOT public.has_role(_user_id,'admin'::app_role) AND NOT public.is_kyc_approved(_user_id) THEN RETURN 'KYC_NOT_APPROVED'; END IF;
  RETURN NULL;
END $$;

-- 3/6/7. Review queue
ALTER TABLE public.custodial_withdrawals DROP CONSTRAINT custodial_withdrawals_status_check;
ALTER TABLE public.custodial_withdrawals ADD CONSTRAINT custodial_withdrawals_status_check
  CHECK (status = ANY (ARRAY['awaiting_review','pending','processing','completed','failed','cancelled']));
ALTER TABLE public.custodial_withdrawals
  ADD COLUMN IF NOT EXISTS usd_value numeric,
  ADD COLUMN IF NOT EXISTS review_reasons text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS required_approvals int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS screened_at timestamptz,
  ADD COLUMN IF NOT EXISTS client_ip text,
  ADD COLUMN IF NOT EXISTS device_id text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
CREATE INDEX IF NOT EXISTS idx_cw_awaiting ON public.custodial_withdrawals(created_at DESC) WHERE status='awaiting_review';

CREATE TABLE public.withdrawal_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  withdrawal_id uuid NOT NULL REFERENCES public.custodial_withdrawals(id) ON DELETE CASCADE,
  admin_id uuid NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approve','reject')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (withdrawal_id, admin_id)
);
CREATE INDEX idx_wa_wid ON public.withdrawal_approvals(withdrawal_id);
GRANT SELECT ON public.withdrawal_approvals TO authenticated;
GRANT ALL ON public.withdrawal_approvals TO service_role;
ALTER TABLE public.withdrawal_approvals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read approvals" ON public.withdrawal_approvals FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'::app_role));
CREATE TRIGGER trg_wa_immutable BEFORE UPDATE OR DELETE ON public.withdrawal_approvals FOR EACH ROW EXECUTE FUNCTION public.block_audit_mutation();

CREATE OR REPLACE FUNCTION public.asset_usd_price(_asset_id uuid) RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE sym text; px numeric;
BEGIN
  SELECT upper(symbol) INTO sym FROM assets WHERE id=_asset_id;
  IF sym IN ('USDT','USDI','USDC','BUSD') THEN RETURN 1; END IF;
  SELECT current_price INTO px FROM market_prices WHERE upper(symbol) = sym || '/USDT' AND current_price > 0 ORDER BY updated_at DESC NULLS LAST LIMIT 1;
  IF px IS NULL THEN SELECT current_price INTO px FROM market_prices WHERE upper(symbol) = sym || '/USDI' AND current_price > 0 ORDER BY updated_at DESC NULLS LAST LIMIT 1; END IF;
  RETURN px;
END $$;

CREATE OR REPLACE FUNCTION public.screen_withdrawal_on_insert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s record; px numeric; c text;
BEGIN
  c := public.withdrawal_cooldown_reason(NEW.user_id);
  IF c IS NOT NULL THEN
    INSERT INTO security_block_events(user_id, action, reason, endpoint, details) VALUES (NEW.user_id,'withdrawal',c,'custodial_withdrawals', jsonb_build_object('amount',NEW.amount));
    RAISE EXCEPTION 'WITHDRAWAL_COOLDOWN: New or recently restored accounts must wait before their first withdrawal (%).', c USING ERRCODE='check_violation';
  END IF;
  SELECT * INTO s FROM withdrawal_security_settings WHERE id=1;
  px := public.asset_usd_price(NEW.asset_id);
  NEW.usd_value := CASE WHEN px IS NULL THEN NULL ELSE round(NEW.amount * px, 2) END;
  NEW.review_reasons := '{}'; NEW.required_approvals := 0;
  IF px IS NULL THEN
    NEW.review_reasons := array_append(NEW.review_reasons,'PRICE_UNKNOWN'); NEW.required_approvals := s.multisig_required_approvals;
  ELSIF NEW.usd_value >= s.multisig_threshold_usd THEN
    NEW.review_reasons := array_append(NEW.review_reasons,'LARGE_AMOUNT'); NEW.required_approvals := s.multisig_required_approvals;
  END IF;
  NEW.status := 'awaiting_review'; NEW.screened_at := NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_zz_screen_withdrawal BEFORE INSERT ON public.custodial_withdrawals FOR EACH ROW EXECUTE FUNCTION public.screen_withdrawal_on_insert();

CREATE OR REPLACE FUNCTION public.guard_withdrawal_review_release() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.status='awaiting_review' AND NEW.status IN ('pending','processing','completed')
     AND COALESCE(current_setting('app.withdrawal_review_release', true),'') <> 'on' THEN
    RAISE EXCEPTION 'WITHDRAWAL_UNDER_REVIEW: release only through admin review' USING ERRCODE='insufficient_privilege';
  END IF;
  IF NEW.status='awaiting_review' AND OLD.status <> 'awaiting_review' THEN
    RAISE EXCEPTION 'Cannot move a withdrawal back to review';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_guard_review_release BEFORE UPDATE ON public.custodial_withdrawals FOR EACH ROW EXECUTE FUNCTION public.guard_withdrawal_review_release();

CREATE OR REPLACE FUNCTION public.screen_custodial_withdrawal(p_withdrawal_id uuid, p_ip text, p_device_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE w record; s record; reasons text[]; req int; known_ip boolean; known_dev boolean;
BEGIN
  SELECT * INTO w FROM custodial_withdrawals WHERE id=p_withdrawal_id FOR UPDATE;
  IF NOT FOUND OR w.status <> 'awaiting_review' OR w.screened_at IS NOT NULL THEN RETURN jsonb_build_object('success',false,'error','not_screenable'); END IF;
  SELECT * INTO s FROM withdrawal_security_settings WHERE id=1;
  reasons := w.review_reasons; req := w.required_approvals;
  known_ip := NULLIF(p_ip,'') IS NOT NULL AND EXISTS (SELECT 1 FROM login_history WHERE user_id=w.user_id AND ip_address=p_ip AND created_at < now() - interval '1 minute');
  known_dev := NULLIF(p_device_id,'') IS NOT NULL AND EXISTS (SELECT 1 FROM login_history WHERE user_id=w.user_id AND device_id=p_device_id AND created_at < now() - interval '1 minute');
  IF NOT known_dev THEN reasons := array_append(reasons,'NEW_DEVICE'); END IF;
  IF NOT known_ip THEN reasons := array_append(reasons,'NEW_IP'); END IF;
  IF NOT (known_ip AND known_dev) THEN req := GREATEST(req, s.new_device_required_approvals); END IF;
  PERFORM set_config('app.withdrawal_review_release','on',true);
  UPDATE custodial_withdrawals SET client_ip=p_ip, device_id=p_device_id, screened_at=now(), review_reasons=reasons, required_approvals=req,
    status = CASE WHEN req=0 THEN 'pending' ELSE 'awaiting_review' END, updated_at=now()
  WHERE id=p_withdrawal_id;
  PERFORM set_config('app.withdrawal_review_release','off',true);
  IF req > 0 THEN
    INSERT INTO admin_notifications(type,title,message,priority,metadata,related_user_id,related_resource_id)
    VALUES ('withdrawal_review','Withdrawal needs ' || req || ' admin approval(s)',
      'Withdrawal ' || w.amount || ' (≈$' || COALESCE(w.usd_value::text,'?') || ') flagged: ' || array_to_string(reasons,', '),
      'high', jsonb_build_object('withdrawal_id',w.id,'reasons',reasons), w.user_id, w.id);
  END IF;
  RETURN jsonb_build_object('success',true,'under_review', req>0, 'required_approvals', req, 'reasons', reasons);
END $$;
REVOKE EXECUTE ON FUNCTION public.screen_custodial_withdrawal(uuid,text,text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.screen_custodial_withdrawal(uuid,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_review_withdrawal(p_withdrawal_id uuid, p_decision text, p_note text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE w record; n int; me uuid := auth.uid();
BEGIN
  IF NOT public.has_role(me,'admin'::app_role) THEN RAISE EXCEPTION 'Admin only'; END IF;
  IF p_decision NOT IN ('approve','reject') THEN RAISE EXCEPTION 'Invalid decision'; END IF;
  SELECT * INTO w FROM custodial_withdrawals WHERE id=p_withdrawal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Withdrawal not found'; END IF;
  IF w.status <> 'awaiting_review' THEN RAISE EXCEPTION 'Withdrawal is not awaiting review (status %)', w.status; END IF;
  IF w.user_id = me THEN RAISE EXCEPTION 'You cannot review your own withdrawal'; END IF;
  INSERT INTO withdrawal_approvals(withdrawal_id, admin_id, decision, note) VALUES (p_withdrawal_id, me, p_decision, p_note);
  IF p_decision = 'reject' THEN
    PERFORM public.refund_custodial_withdrawal(p_withdrawal_id, 'Rejected by admin review' || COALESCE(': ' || p_note,''));
    UPDATE custodial_withdrawals SET reviewed_at=now() WHERE id=p_withdrawal_id;
    RETURN jsonb_build_object('success',true,'status','rejected');
  END IF;
  SELECT count(*) INTO n FROM withdrawal_approvals WHERE withdrawal_id=p_withdrawal_id AND decision='approve';
  IF n >= GREATEST(w.required_approvals,1) THEN
    PERFORM set_config('app.withdrawal_review_release','on',true);
    UPDATE custodial_withdrawals SET status='pending', reviewed_at=now(), screened_at=COALESCE(screened_at, now()), updated_at=now() WHERE id=p_withdrawal_id;
    PERFORM set_config('app.withdrawal_review_release','off',true);
    RETURN jsonb_build_object('success',true,'status','released','approvals',n);
  END IF;
  RETURN jsonb_build_object('success',true,'status','awaiting_more','approvals',n,'required',w.required_approvals);
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_review_withdrawal(uuid,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_withdrawal(uuid,text,text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_withdrawal_review_queue() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(),'admin'::app_role) THEN RAISE EXCEPTION 'Admin only'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(x ORDER BY x->>'created_at' DESC) FROM (
    SELECT jsonb_build_object('id',w.id,'user_id',w.user_id,'email',p.email,'amount',w.amount,'symbol',a.symbol,'usd_value',w.usd_value,
      'to_address',w.to_address,'created_at',w.created_at,'review_reasons',w.review_reasons,'required_approvals',w.required_approvals,
      'screened',w.screened_at IS NOT NULL,'client_ip',w.client_ip,'device_id',w.device_id,
      'approvals',COALESCE((SELECT jsonb_agg(jsonb_build_object('admin_id',ap.admin_id,'email',pa.email,'decision',ap.decision,'at',ap.created_at))
         FROM withdrawal_approvals ap LEFT JOIN profiles pa ON pa.user_id=ap.admin_id WHERE ap.withdrawal_id=w.id),'[]'::jsonb)) x
    FROM custodial_withdrawals w LEFT JOIN profiles p ON p.user_id=w.user_id LEFT JOIN assets a ON a.id=w.asset_id
    WHERE w.status='awaiting_review') q), '[]'::jsonb);
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_withdrawal_review_queue() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_withdrawal_review_queue() TO authenticated, service_role;