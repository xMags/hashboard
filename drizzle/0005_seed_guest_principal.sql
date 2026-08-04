-- Seed the Guest principal: the synthetic actor behind every anonymous
-- link-write edit (see src/lib/constants.ts GUEST_PRINCIPAL_ID). A plain
-- INSERT — no table rebuild — satisfying principals_agent_owner_ck
-- (kind 'human' with NULL owner_id). created_at is supplied because the
-- column's default is a JS $defaultFn, not a SQL DEFAULT.
-- Guest is excluded from humanCount (bootstrap), setRole, assignment, and
-- pickers; it can never authenticate (no oidc_subject, no credentials).
INSERT INTO `principals` (`id`, `kind`, `display_name`, `role`, `created_at`)
VALUES ('00000000-0000-4000-8000-000000000001', 'human', 'Guest', 'user', 1785801600000);
