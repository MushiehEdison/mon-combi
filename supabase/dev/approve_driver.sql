-- DEV ONLY. Run with a trusted postgres/admin SQL role on a disposable test project.
-- Replace these IDs before running. Never expose this workflow to the client app.
\set driver_id '00000000-0000-0000-0000-000000000000'
\set reviewer_id '00000000-0000-0000-0000-000000000000'

-- Approve a complete driver's account and all six submitted document types.
-- update public.driver_profiles
-- set verification_status = 'valide', rejection_reason = null, updated_at = now()
-- where user_id = :'driver_id'::uuid;
-- update public.documents
-- set status = 'valide', reviewed_by = :'reviewer_id'::uuid, reviewed_at = now(),
--     rejection_reason = null, updated_at = now()
-- where driver_id = :'driver_id'::uuid;

-- Refuse the account and provide a reason visible to the driver.
-- update public.driver_profiles
-- set verification_status = 'refuse', rejection_reason = 'Motif de test à remplacer', is_online = false, updated_at = now()
-- where user_id = :'driver_id'::uuid;

-- Refuse specific documents and provide a separate correction message per row.
-- update public.documents
-- set status = 'refuse', reviewed_by = :'reviewer_id'::uuid, reviewed_at = now(),
--     rejection_reason = 'Document illisible, merci de renvoyer une photo nette.', updated_at = now()
-- where driver_id = :'driver_id'::uuid and doc_type = 'permis';

-- Resubmission must be performed by the driver in the app after replacing refused files.
