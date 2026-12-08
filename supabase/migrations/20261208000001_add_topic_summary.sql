-- ============================================================================
-- CrisIsStudent — Añadir resumen persistente a temas (topics)
-- ============================================================================

ALTER TABLE public.topics
  ADD COLUMN IF NOT EXISTS summary_md text,
  ADD COLUMN IF NOT EXISTS summary_updated_at timestamptz;
