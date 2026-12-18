-- ROCYINTER : retirer les politiques de téléversement historiques non utilisées.
-- Aucun des fichiers/pages GitHub actuels n'utilise les buckets photos-produits ou audios.
-- Les lectures publiques de photos-produits sont conservées pour compatibilité des anciennes URLs.

DROP POLICY IF EXISTS "Envoyer photo" ON storage.objects;
DROP POLICY IF EXISTS "lecture audio" ON storage.objects;
DROP POLICY IF EXISTS "upload audio" ON storage.objects;
