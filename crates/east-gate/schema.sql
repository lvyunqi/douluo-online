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

CREATE TABLE IF NOT EXISTS east_gate_account (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    login_key text NOT NULL UNIQUE,
    password_phc text NOT NULL,
    auth_version bigint NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE east_gate_guest
    ADD COLUMN IF NOT EXISTS account_id bigint REFERENCES east_gate_account(id),
    ADD COLUMN IF NOT EXISTS display_name text,
    ADD COLUMN IF NOT EXISTS appearance jsonb CHECK (jsonb_typeof(appearance) = 'object'),
    ADD COLUMN IF NOT EXISTS birth_city_id text,
    ADD COLUMN IF NOT EXISTS birth_point_id text,
    ADD COLUMN IF NOT EXISTS birth_catalog_version smallint CHECK (birth_catalog_version > 0),
    ADD COLUMN IF NOT EXISTS respawn_point_id text,
    ADD COLUMN IF NOT EXISTS first_entry_pending boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS east_gate_one_character_per_account
    ON east_gate_guest (account_id) WHERE account_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS east_gate_session (
    digest bytea PRIMARY KEY CHECK (octet_length(digest) = 32),
    account_id bigint NOT NULL REFERENCES east_gate_account(id),
    expires_at timestamptz NOT NULL,
    auth_version bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS east_gate_session_account ON east_gate_session(account_id);
CREATE INDEX IF NOT EXISTS east_gate_session_expiry ON east_gate_session(expires_at);

CREATE OR REPLACE VIEW east_gate_active_session AS
    SELECT s.digest,s.account_id,s.expires_at
    FROM east_gate_session s JOIN east_gate_account a ON a.id=s.account_id
    WHERE s.auth_version=a.auth_version AND s.expires_at>now();

CREATE TABLE IF NOT EXISTS east_gate_play_ticket (
    digest bytea PRIMARY KEY CHECK (octet_length(digest) = 32),
    session_digest bytea NOT NULL REFERENCES east_gate_session(digest) ON DELETE CASCADE,
    player_id integer NOT NULL REFERENCES east_gate_guest(id),
    expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS east_gate_ticket_session ON east_gate_play_ticket(session_digest);
CREATE INDEX IF NOT EXISTS east_gate_ticket_expiry ON east_gate_play_ticket(expires_at);

CREATE TABLE IF NOT EXISTS east_gate_auth_quota (
    key text PRIMARY KEY,
    window_no bigint NOT NULL,
    attempts integer NOT NULL
);
CREATE INDEX IF NOT EXISTS east_gate_quota_window ON east_gate_auth_quota(window_no);

CREATE TABLE IF NOT EXISTS east_gate_recovery_code (
    digest bytea PRIMARY KEY CHECK (octet_length(digest) = 32),
    account_id bigint NOT NULL UNIQUE REFERENCES east_gate_account(id)
);

CREATE TABLE IF NOT EXISTS east_gate_player_growth (
    player_id integer PRIMARY KEY REFERENCES east_gate_guest(id),
    level smallint CHECK (level BETWEEN 1 AND 150),
    xp_into_level integer NOT NULL DEFAULT 0 CHECK (xp_into_level >= 0),
    points smallint[] NOT NULL DEFAULT '{0,0,0,0,0}',
    rules_version smallint NOT NULL DEFAULT 1,
    revision bigint NOT NULL DEFAULT 0,
    CHECK (array_ndims(points) = 1 AND array_lower(points, 1) = 1 AND array_length(points, 1) = 5),
    CHECK (array_position(points, NULL) IS NULL AND 0 <= ALL(points)),
    CHECK (points[1]+points[2]+points[3]+points[4]+points[5] <= 4*(COALESCE(level, 1)-1)),
    CHECK (level IS NOT NULL OR xp_into_level = 0)
);

CREATE TABLE IF NOT EXISTS east_gate_element_modifier (
    player_id integer NOT NULL REFERENCES east_gate_guest(id),
    element smallint NOT NULL CHECK (element BETWEEN 1 AND 9),
    source_id text NOT NULL,
    damage_bps integer NOT NULL DEFAULT 0,
    resistance_bps integer NOT NULL DEFAULT 0,
    PRIMARY KEY (player_id, element, source_id)
);
COMMIT;
