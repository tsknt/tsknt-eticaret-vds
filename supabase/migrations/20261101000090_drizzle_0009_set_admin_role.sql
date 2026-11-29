CREATE OR REPLACE FUNCTION public.set_admin_role(_user_id uuid, _make_admin boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Bu işlem için yönetici yetkisi gerekir'; END IF;
  IF _user_id = auth.uid() AND NOT _make_admin THEN RAISE EXCEPTION 'Kendi yönetici yetkinizi kaldıramazsınız'; END IF;
  IF _make_admin THEN
    INSERT INTO public.user_roles(user_id, role) SELECT _user_id, 'admin'
    WHERE NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role='admin');
  ELSE
    DELETE FROM public.user_roles WHERE user_id=_user_id AND role='admin';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_admin_role(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_admin_role(uuid, boolean) TO authenticated;