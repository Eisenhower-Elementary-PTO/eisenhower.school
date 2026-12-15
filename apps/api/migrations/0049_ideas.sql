-- Ideas: short, members-only suggestions that can be voted up (invariant 38).
--
-- ANONYMITY IS THE ABSENCE OF DATA. An anonymous idea has a NULL
-- author_user_id and nothing else here can stand in for it: the id is random
-- (a ULID would encode the creation time), the only timestamps are
-- school-local DAYS, and the rowid is assigned at random by the insert so row
-- order says nothing about posting order. Do not add a created_at, an author
-- hash, or a per-user posting counter to any of these tables.

CREATE TABLE idea_round (
  id         TEXT PRIMARY KEY,
  question   TEXT NOT NULL,
  closes_on  TEXT NOT NULL,              -- school-local day, inclusive
  created_by TEXT REFERENCES user(id),
  created_on TEXT NOT NULL
);

CREATE TABLE idea (
  id             TEXT PRIMARY KEY,       -- random, never a ULID
  round_id       TEXT REFERENCES idea_round(id),   -- NULL = the open board
  body           TEXT NOT NULL,
  byline         TEXT NOT NULL CHECK (byline IN ('named', 'staff')),
  author_user_id TEXT REFERENCES user(id),
  -- The name a named idea is signed with, chosen by the author. NULL reads as
  -- "a member".
  author_person_id TEXT REFERENCES person(id),
  -- pending → approved → live (anonymous only); named ideas start live.
  status         TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'live', 'hidden')),
  posted_on      TEXT NOT NULL,
  live_on        TEXT,
  hidden_reason  TEXT,
  -- SHA-256 of the receipt kept on an anonymous author's own device.
  receipt_hash   TEXT,
  CHECK (byline = 'named' OR (author_user_id IS NULL AND author_person_id IS NULL))
);
CREATE INDEX idx_idea_status ON idea (status, round_id);
CREATE INDEX idx_idea_author ON idea (author_user_id, posted_on);

-- No timestamp: who voted is never served, and when is never kept.
CREATE TABLE idea_vote (
  idea_id TEXT NOT NULL REFERENCES idea(id),
  user_id TEXT NOT NULL REFERENCES user(id),
  PRIMARY KEY (idea_id, user_id)
);
CREATE INDEX idx_idea_vote_user ON idea_vote (user_id);
