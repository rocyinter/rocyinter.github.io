-- Dossiers privés de justificatifs légaux des vendeurs entreprise.
CREATE TABLE IF NOT EXISTS public.rocy_documents_entreprise (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  document_type text NOT NULL CHECK(document_type IN ('ifu','rccm','autre_legal')),
  object_path text NOT NULL UNIQUE,
  mime_type text NOT NULL CHECK(mime_type IN ('application/pdf','image/jpeg','image/png','image/webp')),
  file_size bigint NOT NULL CHECK(file_size>0 AND file_size<=6291456),
  statut text NOT NULL DEFAULT 'en_attente' CHECK(statut IN ('en_attente','verifie','refuse')),
  motif_decision text,
  soumis_le timestamptz NOT NULL DEFAULT now(),
  decide_le timestamptz,
  decide_par uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rocy_documents_entreprise_user_idx
  ON public.rocy_documents_entreprise(user_id,soumis_le DESC);
ALTER TABLE public.rocy_documents_entreprise ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.rocy_documents_entreprise TO authenticated;

DROP POLICY IF EXISTS rocy_documents_entreprise_lire_proprietaire_ou_admin ON public.rocy_documents_entreprise;
CREATE POLICY rocy_documents_entreprise_lire_proprietaire_ou_admin
ON public.rocy_documents_entreprise FOR SELECT TO authenticated
USING(user_id=(SELECT auth.uid()) OR public.rocy_a_permission('kyc.gerer'));

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('rocy-documents-entreprise','rocy-documents-entreprise',false,6291456,ARRAY['application/pdf','image/jpeg','image/png','image/webp'])
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;
