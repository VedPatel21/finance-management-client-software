-- Drop existing policies for the 'loan_assets' bucket to avoid conflicts.
-- Note: If these policies don't exist, these commands will show an error, which is safe to ignore.
DROP POLICY IF EXISTS "Allow select access to organization's loan assets" ON storage.objects;
DROP POLICY IF EXISTS "Allow insert access to organization's loan assets" ON storage.objects;
DROP POLICY IF EXISTS "Allow update access to organization's loan assets" ON storage.objects;
DROP POLICY IF EXISTS "Allow delete access to organization's loan assets" ON storage.objects;
DROP POLICY IF EXISTS loan_assets_storage_select ON storage.objects;
DROP POLICY IF EXISTS loan_assets_storage_insert ON storage.objects;
DROP POLICY IF EXISTS loan_assets_storage_update ON storage.objects;
DROP POLICY IF EXISTS loan_assets_storage_delete ON storage.objects;

-- Helper function to get the organization ID for the current user
CREATE OR REPLACE FUNCTION public.current_user_org_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT org_id FROM public.profiles WHERE id = auth.uid();
$$;

-- Helper function to get the organization ID from a loan ID
CREATE OR REPLACE FUNCTION public.get_loan_org_id(p_loan_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT org_id FROM public.loans WHERE id = p_loan_id;
$$;

-- Policy for viewing/downloading files in 'loan_assets'
CREATE POLICY "Allow select access to organization's loan assets"
ON storage.objects FOR SELECT USING (
  bucket_id = 'loan_assets' AND
  get_loan_org_id(((storage.foldername(name))[1])::uuid) = current_user_org_id()
);

-- Policy for uploading files to 'loan_assets'
CREATE POLICY "Allow insert access to organization's loan assets"
ON storage.objects FOR INSERT WITH CHECK (
  bucket_id = 'loan_assets' AND
  get_loan_org_id(((storage.foldername(name))[1])::uuid) = current_user_org_id()
);

-- Policy for updating files in 'loan_assets'
CREATE POLICY "Allow update access to organization's loan assets"
ON storage.objects FOR UPDATE USING (
  bucket_id = 'loan_assets' AND
  get_loan_org_id(((storage.foldername(name))[1])::uuid) = current_user_org_id()
);

-- Policy for deleting files from 'loan_assets'
CREATE POLICY "Allow delete access to organization's loan assets"
ON storage.objects FOR DELETE USING (
  bucket_id = 'loan_assets' AND
  get_loan_org_id(((storage.foldername(name))[1])::uuid) = current_user_org_id()
);
