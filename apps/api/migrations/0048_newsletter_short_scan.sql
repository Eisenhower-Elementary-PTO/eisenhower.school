-- 0048_newsletter_short_scan.sql — anonymous scan tallies for the printed
-- newsletter's short-link QR codes.
--
-- A printed code encodes https://go.eisenhower.school/<issue>/<link> instead of
-- the long url (smaller, sparser code), and the redirect counts each follow.
-- Same posture as 0042: a TALLY, never a log. One row per issue x school-local
-- day x link, holding a count — no IP, user agent, cookie or member id, so "who
-- scanned" can never be served because it is never held.
--
-- `link_key` is 'issue' (the masthead code) or the 5-character key of one
-- destination in the issue (shortLinkKey, @sd/shared). The key space is bounded
-- by the links the issue actually carries: the redirect counts an unrecognised
-- key under 'issue', so a script cannot mint rows by inventing keys.
--
-- Like the 0042 tables this REFERENCES newsletter_issue, so the drafts-only
-- issue DELETE clears it inside its batch (an issue can be published, scanned,
-- then unpublished back into a deletable draft).

CREATE TABLE newsletter_short_scan (
  issue_id TEXT NOT NULL REFERENCES newsletter_issue(id),
  day TEXT NOT NULL,          -- yyyy-mm-dd, school-local
  link_key TEXT NOT NULL,     -- 'issue', or a shortLinkKey
  scans INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (issue_id, day, link_key)
);
