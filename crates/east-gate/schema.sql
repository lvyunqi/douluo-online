CREATE TABLE IF NOT EXISTS east_gate_guest (
    id integer PRIMARY KEY CHECK (id BETWEEN 10000000 AND 99999999),
    credential bytea NOT NULL UNIQUE CHECK (octet_length(credential) = 32),
    x integer NOT NULL DEFAULT 0,
    z integer NOT NULL DEFAULT 0
);

ALTER TABLE east_gate_guest
    ADD COLUMN IF NOT EXISTS expanded_x integer,
    ADD COLUMN IF NOT EXISTS expanded_z integer,
    ADD COLUMN IF NOT EXISTS video_settings bytea CHECK (octet_length(video_settings) = 14),
    ADD COLUMN IF NOT EXISTS original_motion boolean NOT NULL DEFAULT false;
