-- 1. Live withdrawal eligibility (checks auth ban, freeze, KYC every call)
CREATE OR REPLACE FUNCTION public.withdrawal_block_reason(_user_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE p record; v_ban timestamptz;
BEGIN
  IF _user_id IS NULL THEN RETURN 'NO_USER'; END IF;
  SELECT banned_until INTO v_ban FROM auth.users WHERE id = _user_id;
  IF v_ban IS NOT NULL AND v_ban > now() THEN RETURN 'AUTH_BANNED'; END IF;
  SELECT is_suspended, withdrawal_locked, account_status INTO p FROM public.profiles WHERE user_id = _user_id;
  IF NOT FOUND THEN RETURN 'NO_PROFILE'; END IF;
  IF COALESCE(p.is_suspended,false) THEN RETURN 'SUSPENDED'; END IF;
  IF COALESCE(p.withdrawal_locked,false) THEN RETURN 'WITHDRAWAL_LOCKED'; END IF;
  IF COALESCE(p.account_status,'active') IN ('held','suspended','banned','frozen') THEN RETURN 'ACCOUNT_' || upper(p.account_status); END IF;
  IF EXISTS (SELECT 1 FROM public.account_holds h WHERE h.user_id = _user_id AND COALESCE(h.new_status,'') IN ('held','suspended','banned','frozen')
             AND NOT EXISTS (SELECT 1 FROM public.account_holds h2 WHERE h2.user_id=_user_id AND h2.created_at > h.created_at)) THEN
    RETURN 'ACCOUNT_HOLD';
  END IF;
  IF NOT public.has_role(_user_id,'admin'::app_role) AND NOT public.is_kyc_approved(_user_id) THEN RETURN 'KYC_NOT_APPROVED'; END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.withdrawal_block_reason(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.withdrawal_block_reason(uuid) TO service_role;

-- 2. Audit tables
CREATE TABLE public.withdrawal_security_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  withdrawal_id uuid NOT NULL,
  source_table text NOT NULL,
  event text NOT NULL,
  user_id uuid,
  old_status text,
  new_status text,
  amount numeric,
  asset_id uuid,
  to_address text,
  block_reason_at_time text,
  kyc_approved_at_time boolean,
  suspended_at_time boolean,
  withdrawal_locked_at_time boolean,
  auth_banned_until_at_time timestamptz,
  db_role text,
  jwt_role text,
  jwt_sub text,
  session_id text,
  ip_address text,
  user_agent text,
  endpoint text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_wsa_user ON public.withdrawal_security_audit(user_id, created_at DESC);
CREATE INDEX idx_wsa_wid ON public.withdrawal_security_audit(withdrawal_id);
GRANT SELECT ON public.withdrawal_security_audit TO authenticated;
GRANT ALL ON public.withdrawal_security_audit TO service_role;
ALTER TABLE public.withdrawal_security_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read withdrawal audit" ON public.withdrawal_security_audit FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()),'admin'::app_role)));

CREATE TABLE public.security_block_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  action text NOT NULL,
  reason text NOT NULL,
  endpoint text,
  ip_address text,
  user_agent text,
  session_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_sbe_created ON public.security_block_events(created_at DESC);
GRANT SELECT ON public.security_block_events TO authenticated;
GRANT ALL ON public.security_block_events TO service_role;
ALTER TABLE public.security_block_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read block events" ON public.security_block_events FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()),'admin'::app_role)));

-- 3. Audit trigger (captures authorization state at the exact moment)
CREATE OR REPLACE FUNCTION public.audit_withdrawal_security()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE j jsonb := to_jsonb(NEW); o jsonb := CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END;
  uid uuid; p record; v_ban timestamptz; claims jsonb; hdrs jsonb;
BEGIN
  IF TG_OP='UPDATE' AND (o->>'status') IS NOT DISTINCT FROM (j->>'status') THEN RETURN NEW; END IF;
  uid := (j->>'user_id')::uuid;
  SELECT is_suspended, withdrawal_locked INTO p FROM profiles WHERE user_id = uid;
  SELECT banned_until INTO v_ban FROM auth.users WHERE id = uid;
  BEGIN claims := current_setting('request.jwt.claims', true)::jsonb; EXCEPTION WHEN others THEN claims := NULL; END;
  BEGIN hdrs := current_setting('request.headers', true)::jsonb; EXCEPTION WHEN others THEN hdrs := NULL; END;
  INSERT INTO withdrawal_security_audit(withdrawal_id, source_table, event, user_id, old_status, new_status, amount, asset_id, to_address,
    block_reason_at_time, kyc_approved_at_time, suspended_at_time, withdrawal_locked_at_time, auth_banned_until_at_time,
    db_role, jwt_role, jwt_sub, session_id, ip_address, user_agent)
  VALUES ((j->>'id')::uuid, TG_TABLE_NAME, CASE WHEN TG_OP='INSERT' THEN 'created' ELSE 'status_change' END, uid,
    o->>'status', j->>'status', NULLIF(j->>'amount','')::numeric, NULLIF(j->>'asset_id','')::uuid,
    COALESCE(j->>'to_address', j->>'destination_address', j->>'wallet_address'),
    withdrawal_block_reason(uid), is_kyc_approved(uid), p.is_suspended, p.withdrawal_locked, v_ban,
    current_user, claims->>'role', claims->>'sub', claims->>'session_id',
    split_part(COALESCE(hdrs->>'x-forwarded-for', hdrs->>'cf-connecting-ip',''), ',', 1), hdrs->>'user-agent');
  RETURN NEW;
END $$;

-- 4. Execution-time enforcement (closes the request-then-ban race)
CREATE OR REPLACE FUNCTION public.enforce_withdrawal_eligibility()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE j jsonb := to_jsonb(NEW); r text; uid uuid;
BEGIN
  uid := (j->>'user_id')::uuid;
  IF TG_OP='UPDATE' THEN
    IF (to_jsonb(OLD)->>'status') IS NOT DISTINCT FROM (j->>'status') THEN RETURN NEW; END IF;
    IF lower(COALESCE(j->>'status','')) NOT IN ('processing','broadcasting','sent','approved','signing') THEN RETURN NEW; END IF;
  END IF;
  r := withdrawal_block_reason(uid);
  IF r IS NOT NULL THEN
    RAISE EXCEPTION 'WITHDRAWAL_BLOCKED: % (user %)', r, uid USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['custodial_withdrawals','bsk_withdrawal_requests','withdrawals'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_withdrawal_security ON public.%I', t);
    EXECUTE format('CREATE TRIGGER trg_audit_withdrawal_security AFTER INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.audit_withdrawal_security()', t);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_enforce_withdrawal_eligibility ON public.%I', t);
    EXECUTE format('CREATE TRIGGER trg_enforce_withdrawal_eligibility BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.enforce_withdrawal_eligibility()', t);
  END LOOP;
END $$;

-- 5. Edge function annotation (real client IP / session / endpoint)
CREATE OR REPLACE FUNCTION public.annotate_withdrawal_audit(p_withdrawal_id uuid, p_endpoint text, p_ip text, p_user_agent text, p_session_id text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE withdrawal_security_audit SET endpoint = p_endpoint, ip_address = COALESCE(NULLIF(p_ip,''), ip_address),
    user_agent = COALESCE(p_user_agent, user_agent), session_id = COALESCE(p_session_id, session_id)
  WHERE withdrawal_id = p_withdrawal_id AND event = 'created';
$$;
REVOKE EXECUTE ON FUNCTION public.annotate_withdrawal_audit(uuid,text,text,text,text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.annotate_withdrawal_audit(uuid,text,text,text,text) TO service_role;

-- 6. KYC self-approval guard (root cause)
CREATE OR REPLACE FUNCTION public.guard_kyc_self_approval()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r text := current_setting('request.jwt.claims', true)::jsonb->>'role';
BEGIN
  IF r IS NULL OR r = 'service_role' OR public.has_role(auth.uid(),'admin'::app_role) THEN RETURN NEW; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.final_status::text='approved' OR NEW.documents_status::text='approved' OR NEW.face_status::text='approved'
       OR NEW.mobile_status::text='approved' OR NEW.status='approved' OR NEW.final_approved_at IS NOT NULL OR NEW.final_approved_by IS NOT NULL
       OR NEW.reviewer_id IS NOT NULL OR NEW.documents_reviewed_by IS NOT NULL OR NEW.face_reviewed_by IS NOT NULL THEN
      INSERT INTO security_block_events(user_id, action, reason, endpoint) VALUES (auth.uid(),'kyc_insert','KYC_SELF_APPROVAL_ATTEMPT','kyc_profiles_new');
      RAISE EXCEPTION 'KYC approval fields can only be set by an admin' USING ERRCODE='insufficient_privilege';
    END IF;
  ELSE
    IF NEW.final_status IS DISTINCT FROM OLD.final_status AND NEW.final_status::text IN ('approved','face_verified','mobile_verified')
       OR NEW.documents_status IS DISTINCT FROM OLD.documents_status AND NEW.documents_status::text='approved'
       OR NEW.face_status IS DISTINCT FROM OLD.face_status AND NEW.face_status::text='approved'
       OR NEW.mobile_status IS DISTINCT FROM OLD.mobile_status AND NEW.mobile_status::text='approved'
       OR NEW.status IS DISTINCT FROM OLD.status AND NEW.status='approved'
       OR NEW.final_approved_at IS DISTINCT FROM OLD.final_approved_at OR NEW.final_approved_by IS DISTINCT FROM OLD.final_approved_by
       OR NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id OR NEW.documents_reviewed_by IS DISTINCT FROM OLD.documents_reviewed_by
       OR NEW.face_reviewed_by IS DISTINCT FROM OLD.face_reviewed_by THEN
      RAISE EXCEPTION 'KYC approval fields can only be set by an admin' USING ERRCODE='insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_kyc_self_approval ON public.kyc_profiles_new;
CREATE TRIGGER trg_guard_kyc_self_approval BEFORE INSERT OR UPDATE ON public.kyc_profiles_new FOR EACH ROW EXECUTE FUNCTION public.guard_kyc_self_approval();

-- 7. Admin report
CREATE OR REPLACE FUNCTION public.admin_security_events(p_days int DEFAULT 90)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE since timestamptz := now() - make_interval(days => GREATEST(p_days,1)); res jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin'::app_role) THEN RAISE EXCEPTION 'Admin only'; END IF;
  WITH w AS (
    SELECT cw.id, cw.user_id, cw.amount, cw.status, cw.to_address, cw.created_at, cw.completed_at, a.symbol,
           public.withdrawal_block_reason(cw.user_id) AS current_block, p.email,
           k.final_approved_by = cw.user_id AS self_kyc
    FROM custodial_withdrawals cw LEFT JOIN assets a ON a.id = cw.asset_id
    LEFT JOIN profiles p ON p.user_id = cw.user_id
    LEFT JOIN kyc_profiles_new k ON k.user_id = cw.user_id
    WHERE cw.created_at >= since)
  SELECT jsonb_build_object(
    'restricted_withdrawals', COALESCE((SELECT jsonb_agg(to_jsonb(w) ORDER BY w.created_at DESC) FROM w WHERE current_block IS NOT NULL OR self_kyc), '[]'),
    'audit_flagged', COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC) FROM (SELECT * FROM withdrawal_security_audit WHERE created_at >= since AND block_reason_at_time IS NOT NULL LIMIT 500) x), '[]'),
    'block_events', COALESCE((SELECT jsonb_agg(to_jsonb(b) ORDER BY b.created_at DESC) FROM (SELECT b.*, p.email FROM security_block_events b LEFT JOIN profiles p ON p.user_id=b.user_id WHERE b.created_at >= since ORDER BY b.created_at DESC LIMIT 500) b), '[]'),
    'self_approved_kyc', COALESCE((SELECT jsonb_agg(jsonb_build_object('user_id',k.user_id,'email',p.email,'final_approved_at',k.final_approved_at,'approved_by',k.final_approved_by))
        FROM kyc_profiles_new k LEFT JOIN profiles p ON p.user_id=k.user_id
        WHERE k.final_status='approved' AND (k.final_approved_by IS NULL OR k.final_approved_by = k.user_id
          OR NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id=k.final_approved_by AND r.role='admin'))), '[]'),
    'anomalies', COALESCE((SELECT jsonb_agg(an) FROM (
        SELECT jsonb_build_object('user_id', w1.user_id, 'email', max(w1.email), 'type','micro_test_then_large',
          'detail', count(*) FILTER (WHERE w1.amount < 0.001) || ' test withdrawals then max ' || max(w1.amount) || ' ' || max(w1.symbol),
          'at', max(w1.created_at)) an
        FROM w w1 GROUP BY w1.user_id, date_trunc('day', w1.created_at)
        HAVING count(*) FILTER (WHERE w1.amount < 0.001) >= 2 AND max(w1.amount) >= 1
        UNION ALL
        SELECT jsonb_build_object('user_id', w2.user_id, 'email', max(w2.email), 'type','burst',
          'detail', count(*) || ' withdrawals within one hour', 'at', max(w2.created_at))
        FROM w w2 GROUP BY w2.user_id, date_trunc('hour', w2.created_at) HAVING count(*) >= 5
        UNION ALL
        SELECT jsonb_build_object('user_id', w3.user_id, 'email', w3.email, 'type','new_account_withdrawal',
          'detail', 'Withdrew ' || w3.amount || ' ' || w3.symbol || ' within 24h of signup', 'at', w3.created_at)
        FROM w w3 JOIN auth.users u ON u.id = w3.user_id WHERE w3.created_at - u.created_at < interval '24 hours'
      ) q), '[]')
  ) INTO res;
  RETURN res;
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_security_events(int) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_security_events(int) TO authenticated, service_role;

-- 8. Re-freeze the banned account and revoke its fake KYC
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
UPDATE public.profiles SET is_suspended = true, withdrawal_locked = true, account_status = 'banned',
  suspension_reason = 'Fraud: self-approved KYC + unauthorized withdrawals', suspended_at = now()
WHERE user_id = 'c66168cb-d8de-47ea-9239-052364871280';
SELECT set_config('app.kyc_admin_demote', 'on', true);
UPDATE public.kyc_profiles_new SET final_status = 'rejected', status = 'rejected', documents_status = 'rejected',
  face_status = 'rejected', mobile_status = 'rejected', review_notes = 'Revoked: self-approved by user (security audit)'
WHERE user_id = 'c66168cb-d8de-47ea-9239-052364871280';