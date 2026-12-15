-- The public, read-only list (invariant 38). An idea is on it only once a
-- moderator says so: the day they did, or NULL for members only.
ALTER TABLE idea ADD COLUMN public_at TEXT;
