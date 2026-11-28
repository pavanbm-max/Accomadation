-- =============================================================================
-- MIGRATION: Production Security Hardening (Pre-Deployment Audit Fixes)
--
-- Fixes:
-- 1. R-01 (Critical IDOR): Restrict get_public_registration strictly to
--    cryptographic scan_token (removes sequential reference_id enumeration).
-- 2. R-02 (Critical RLS): Drop overly permissive public SELECT policy on
--    registration_images; restrict SELECT strictly to staff/admin.
-- 3. R-04 (High Tampering): Revoke anon/authenticated direct INSERT on
--    registrations so all bookings go through SECURITY DEFINER RPCs.
-- 4. R-06 (High Dead Code): Drop dev_simulate_payment function.
-- 5. R-10 (Config Sync): Set per_night_fee = 200 in public.settings.
-- =============================================================================

-- 1. Drop developer payment simulator function from database
DROP FUNCTION IF EXISTS public.dev_simulate_payment(TEXT, TEXT);

-- 2. Sync per_night_fee to 200 in settings
UPDATE public.settings
SET per_night_fee = 200
WHERE id = 1;

-- 3. Lock down registration_images SELECT to staff/admin only
DROP POLICY IF EXISTS "Public can view own registration images" ON public.registration_images;

-- 4. Lock down registrations table strictly to staff/admin (public uses SECURITY DEFINER RPCs only)
DROP POLICY IF EXISTS "Public can insert registrations" ON public.registrations;
DROP POLICY IF EXISTS "Anyone can create registration" ON public.registrations;
DROP POLICY IF EXISTS "Public and staff can insert registrations" ON public.registrations;
DROP POLICY IF EXISTS "Public can view registrations" ON public.registrations;
DROP POLICY IF EXISTS "Staff and public can update registrations" ON public.registrations;

DROP POLICY IF EXISTS "Staff can view registrations" ON public.registrations;
CREATE POLICY "Staff can view registrations" ON public.registrations
  FOR SELECT USING (public.is_staff());

DROP POLICY IF EXISTS "Staff can insert registrations" ON public.registrations;
CREATE POLICY "Staff can insert registrations" ON public.registrations
  FOR INSERT WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "Staff can update registrations" ON public.registrations;
CREATE POLICY "Staff can update registrations" ON public.registrations
  FOR UPDATE USING (public.is_staff());

-- 4b. Safe SECURITY DEFINER RPC for student dual-proof submission (gated by cryptographic scan_token)
CREATE OR REPLACE FUNCTION public.submit_dual_payment_proofs(
  p_scan_token TEXT,
  p_screenshot_path TEXT,
  p_admin_note TEXT,
  p_transaction_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg RECORD;
BEGIN
  SELECT id, payment_status
  INTO v_reg
  FROM public.registrations
  WHERE scan_token = TRIM(p_scan_token);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration not found for scan token';
  END IF;

  IF v_reg.payment_status IN ('paid', 'paid_at_desk', 'refunded') THEN
    RAISE EXCEPTION 'Registration is already finalized (%)', v_reg.payment_status;
  END IF;

  UPDATE public.registrations
  SET
    payment_status = 'under_review',
    screenshot_path = p_screenshot_path,
    admin_note = p_admin_note,
    screenshot_review_reason = NULL,
    transaction_id = COALESCE(NULLIF(TRIM(p_transaction_id), ''), transaction_id)
  WHERE id = v_reg.id;

  RETURN jsonb_build_object('success', true, 'id', v_reg.id, 'status', 'under_review');
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_dual_payment_proofs(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- 5. Fix get_public_registration IDOR: lookup ONLY by cryptographic scan_token
CREATE OR REPLACE FUNCTION public.get_public_registration(p_scan_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg RECORD;
  v_clean TEXT;
BEGIN
  PERFORM public.expire_stale_registrations();
  v_clean := TRIM(p_scan_token);

  SELECT 
    id,
    reference_id,
    scan_token,
    full_name,
    email,
    phone,
    gender,
    college_or_organisation,
    check_in_date,
    check_out_date,
    nights,
    rate_per_night,
    flat_fee,
    amount,
    payment_status,
    payment_method,
    transaction_id,
    paid_at,
    screenshot_path,
    screenshot_review_reason,
    created_at,
    expires_at,
    room_number
  INTO v_reg
  FROM public.registrations
  WHERE scan_token = v_clean;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', v_reg.id,
    'reference_id', v_reg.reference_id,
    'scan_token', v_reg.scan_token,
    'full_name', v_reg.full_name,
    'email', v_reg.email,
    'phone', v_reg.phone,
    'gender', v_reg.gender,
    'college_or_organisation', v_reg.college_or_organisation,
    'check_in_date', v_reg.check_in_date,
    'check_out_date', v_reg.check_out_date,
    'nights', v_reg.nights,
    'rate_per_night', v_reg.rate_per_night,
    'flat_fee', v_reg.flat_fee,
    'amount', v_reg.amount,
    'payment_status', v_reg.payment_status,
    'payment_method', v_reg.payment_method,
    'transaction_id', v_reg.transaction_id,
    'paid_at', v_reg.paid_at,
    'screenshot_path', v_reg.screenshot_path,
    'screenshot_review_reason', v_reg.screenshot_review_reason,
    'created_at', v_reg.created_at,
    'expires_at', v_reg.expires_at,
    'room_number', v_reg.room_number
  );
END;
$$;
