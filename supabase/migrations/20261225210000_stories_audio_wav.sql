-- Autorise le format WAV généré par le découpage navigateur des musiques de stories.
-- Le bucket conservait uniquement les types image/vidéo, d'où le rejet audio/wav.
UPDATE storage.buckets
SET allowed_mime_types = (
  SELECT ARRAY(
    SELECT DISTINCT mime
    FROM unnest(COALESCE(allowed_mime_types, ARRAY[]::text[]) || ARRAY['audio/wav']::text[]) AS mime
    ORDER BY mime
  )
)
WHERE id = 'rocy-stories';
