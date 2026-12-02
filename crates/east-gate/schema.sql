BEGIN;
SELECT pg_advisory_xact_lock(35220471, 1);

CREATE TABLE IF NOT EXISTS east_gate_guest (
    id integer PRIMARY KEY CHECK (id BETWEEN 10000000 AND 99999999),
    credential bytea NOT NULL UNIQUE CHECK (octet_length(credential) = 32),
    x integer NOT NULL DEFAULT 0,
    z integer NOT NULL DEFAULT 0
);

ALTER TABLE east_gate_guest
    ADD COLUMN IF NOT EXISTS expanded_x integer,
    ADD COLUMN IF NOT EXISTS expanded_z integer,
    ADD COLUMN IF NOT EXISTS video_settings bytea CHECK (octet_length(video_settings) = 14);

CREATE TABLE IF NOT EXISTS east_gate_world_lease (
    world boolean PRIMARY KEY DEFAULT true CHECK (world),
    holder bytea NOT NULL DEFAULT ''::bytea,
    node text NOT NULL DEFAULT '',
    epoch bigint NOT NULL DEFAULT 0,
    expires_at timestamptz NOT NULL DEFAULT '-infinity'
);

INSERT INTO east_gate_world_lease DEFAULT VALUES ON CONFLICT DO NOTHING;
COMMIT;
