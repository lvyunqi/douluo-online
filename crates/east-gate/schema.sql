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
    active_soul_slot smallint NOT NULL DEFAULT 1 CHECK (active_soul_slot BETWEEN 1 AND 2),
    spiritual_seals smallint NOT NULL DEFAULT 0 CHECK (spiritual_seals BETWEEN 0 AND 6),
    current_hp_centi bigint CHECK (current_hp_centi >= 0),
    current_sp_centi bigint CHECK (current_sp_centi >= 0),
    resource_revision bigint NOT NULL DEFAULT 0 CHECK (resource_revision >= 0),
    awakening_event_id bytea UNIQUE CHECK (awakening_event_id IS NULL OR octet_length(awakening_event_id) = 16),
    awakening_rules_version smallint,
    rules_version smallint NOT NULL DEFAULT 1,
    revision bigint NOT NULL DEFAULT 0,
    CHECK (array_ndims(points) = 1 AND array_lower(points, 1) = 1 AND array_length(points, 1) = 5),
    CHECK (array_position(points, NULL) IS NULL AND 0 <= ALL(points)),
    CHECK (points[1]+points[2]+points[3]+points[4]+points[5] <= 4*(COALESCE(level, 1)-1)),
    CHECK (level IS NOT NULL OR (xp_into_level = 0 AND current_hp_centi IS NULL AND current_sp_centi IS NULL)),
    CHECK (awakening_event_id IS NULL OR level IS NOT NULL)
);

ALTER TABLE east_gate_player_growth
    ADD COLUMN IF NOT EXISTS active_soul_slot smallint NOT NULL DEFAULT 1 CHECK (active_soul_slot BETWEEN 1 AND 2),
    ADD COLUMN IF NOT EXISTS spiritual_seals smallint NOT NULL DEFAULT 0 CHECK (spiritual_seals BETWEEN 0 AND 6),
    ADD COLUMN IF NOT EXISTS current_hp_centi bigint CHECK (current_hp_centi >= 0),
    ADD COLUMN IF NOT EXISTS current_sp_centi bigint CHECK (current_sp_centi >= 0),
    ADD COLUMN IF NOT EXISTS resource_revision bigint NOT NULL DEFAULT 0 CHECK (resource_revision >= 0),
    ADD COLUMN IF NOT EXISTS awakening_event_id bytea UNIQUE CHECK (awakening_event_id IS NULL OR octet_length(awakening_event_id) = 16),
    ADD COLUMN IF NOT EXISTS awakening_rules_version smallint;

CREATE TABLE IF NOT EXISTS east_gate_player_martial_soul (
    player_id integer NOT NULL REFERENCES east_gate_player_growth(player_id) ON DELETE CASCADE,
    slot_no smallint NOT NULL CHECK (slot_no BETWEEN 1 AND 2),
    soul_id text NOT NULL,
    name text NOT NULL,
    form text NOT NULL CHECK (form IN ('beast','tool','body')),
    quality text NOT NULL CHECK (quality IN ('waste','common','excellent','top','divine')),
    mutation text NOT NULL CHECK (mutation IN ('none','beneficial','unstable')),
    role text NOT NULL,
    innate_level smallint NOT NULL CHECK (innate_level BETWEEN 1 AND 20),
    unringed_level_cap smallint NOT NULL CHECK (unringed_level_cap IN (10,20)),
    experience_multiplier_bps smallint NOT NULL CHECK (experience_multiplier_bps BETWEEN 9200 AND 10800),
    affinity_bps smallint NOT NULL CHECK (affinity_bps BETWEEN 9500 AND 10500),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (player_id, slot_no)
);

CREATE TABLE IF NOT EXISTS east_gate_player_soul_ring (
    player_id integer NOT NULL,
    weapon_slot smallint NOT NULL CHECK (weapon_slot BETWEEN 1 AND 2),
    ring_slot smallint NOT NULL CHECK (ring_slot BETWEEN 1 AND 9),
    years integer NOT NULL CHECK (years >= 10),
    beast_id text NOT NULL,
    element smallint CHECK (element BETWEEN 1 AND 9),
    first_skill_id text NOT NULL,
    second_skill_id text,
    absorbed_level smallint NOT NULL CHECK (absorbed_level BETWEEN 10 AND 150),
    absorbed_at timestamptz NOT NULL DEFAULT now(),
    source_event_id text NOT NULL,
    PRIMARY KEY (player_id, weapon_slot, ring_slot),
    UNIQUE (player_id, source_event_id),
    FOREIGN KEY (player_id, weapon_slot)
        REFERENCES east_gate_player_martial_soul(player_id, slot_no) ON DELETE CASCADE,
    CHECK (years < 100000 OR second_skill_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS east_gate_player_soul_ring_reward (
    player_id integer NOT NULL REFERENCES east_gate_player_growth(player_id) ON DELETE CASCADE,
    event_id bytea NOT NULL CHECK (octet_length(event_id) = 16),
    weapon_slot smallint NOT NULL CHECK (weapon_slot BETWEEN 1 AND 2),
    ring_slot smallint NOT NULL CHECK (ring_slot BETWEEN 1 AND 9),
    years integer NOT NULL CHECK (years >= 10),
    beast_id text NOT NULL,
    element smallint CHECK (element BETWEEN 1 AND 9),
    first_skill_id text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (player_id, event_id),
    UNIQUE (player_id, weapon_slot, ring_slot)
);

-- A divine soul can take its first ring from 10, or postpone it until 20.
CREATE OR REPLACE FUNCTION east_gate_ring_gate(p_next integer, p_first_level integer)
RETURNS integer IMMUTABLE LANGUAGE sql AS $$
    SELECT least(99, 10 * (p_next + CASE WHEN p_first_level >= 20 THEN 1 ELSE 0 END));
$$;

CREATE OR REPLACE FUNCTION east_gate_xp_needed(p_level integer,p_multiplier integer)
RETURNS integer IMMUTABLE STRICT LANGUAGE sql AS $$
    SELECT CASE WHEN p_level >= 150 THEN 0 ELSE
      greatest(1, (((600 + 100*p_level + 4*p_level*p_level + 2)/5)*p_multiplier + 5000)/10000) END;
$$;

CREATE OR REPLACE FUNCTION east_gate_drop_training_soul_ring(
    p_player_id integer,
    p_event_id bytea,
    p_epoch bigint
)
RETURNS TABLE(event_id bytea,ring_slot smallint,years integer,beast_id text)
LANGUAGE plpgsql
AS $$
DECLARE
    v_level smallint;
    v_slot smallint;
    v_weapon smallint;
    v_years integer;
    v_first integer;
BEGIN
    SELECT g.level,g.active_soul_slot,
           (SELECT count(*)::smallint FROM east_gate_player_soul_ring r
            WHERE r.player_id=g.player_id AND r.weapon_slot=g.active_soul_slot) + 1,
           (SELECT r.absorbed_level FROM east_gate_player_soul_ring r
            WHERE r.player_id=g.player_id AND r.weapon_slot=g.active_soul_slot AND r.ring_slot=1)
      INTO v_level,v_weapon,v_slot,v_first
      FROM east_gate_player_growth g
     WHERE g.player_id=p_player_id AND g.level IS NOT NULL
       AND (p_epoch IS NULL OR EXISTS (
           SELECT 1 FROM east_gate_world_lease lease
           WHERE lease.world AND lease.epoch=p_epoch AND lease.expires_at>clock_timestamp() FOR SHARE
       ))
     FOR UPDATE;
    IF NOT FOUND OR v_slot NOT BETWEEN 1 AND 9 OR v_level < east_gate_ring_gate(v_slot,v_first)
       OR east_gate_ring_gate(v_slot,v_first) = 99 THEN
        RETURN;
    END IF;

    v_years := CASE
        WHEN v_slot <= 2 THEN 10
        WHEN v_slot <= 4 THEN 100
        WHEN v_slot <= 6 THEN 1000
        ELSE 10000
    END;
    INSERT INTO east_gate_player_soul_ring_reward(
        player_id,event_id,weapon_slot,ring_slot,years,beast_id,element,first_skill_id
    ) VALUES (
        p_player_id,p_event_id,v_weapon,v_slot,v_years,
        'training-meadow-wind-spirit-rabbit',9,CASE WHEN v_slot=7 THEN 'martial_soul_avatar' ELSE 'wind_scar' END
    ) ON CONFLICT DO NOTHING;
    RETURN QUERY SELECT reward.event_id,reward.ring_slot,reward.years,reward.beast_id
      FROM east_gate_player_soul_ring_reward reward
     WHERE reward.player_id=p_player_id AND reward.event_id=p_event_id;
END;
$$;

CREATE OR REPLACE FUNCTION east_gate_absorb_training_soul_ring(
    p_account_id bigint,
    p_session_digest bytea,
    p_event_id bytea,
    p_expected_revision bigint
)
RETURNS boolean
LANGUAGE plpgsql
AS $$
DECLARE
    v_player integer;
    v_revision bigint;
    v_level smallint;
    v_weapon smallint;
    v_ring_slot smallint;
    v_years integer;
    v_beast text;
    v_element smallint;
    v_skill text;
    v_next_slot smallint;
    v_minimum integer;
    v_first integer;
BEGIN
    SELECT p.id,g.revision,g.level,g.active_soul_slot,r.ring_slot,r.years,r.beast_id,r.element,r.first_skill_id,
           (SELECT count(*)::smallint FROM east_gate_player_soul_ring owned
            WHERE owned.player_id=p.id AND owned.weapon_slot=g.active_soul_slot) + 1,
           (SELECT owned.absorbed_level FROM east_gate_player_soul_ring owned
            WHERE owned.player_id=p.id AND owned.weapon_slot=g.active_soul_slot AND owned.ring_slot=1)
      INTO v_player,v_revision,v_level,v_weapon,v_ring_slot,v_years,v_beast,v_element,v_skill,v_next_slot,v_first
      FROM east_gate_active_session active
      JOIN east_gate_guest p ON p.account_id=active.account_id
      JOIN east_gate_player_growth g ON g.player_id=p.id
      JOIN east_gate_player_soul_ring_reward r ON r.player_id=p.id
     WHERE active.account_id=p_account_id AND active.digest=p_session_digest
       AND r.event_id=p_event_id AND r.weapon_slot=g.active_soul_slot AND g.level IS NOT NULL
     FOR UPDATE OF g,r;
    IF NOT FOUND OR v_revision <> p_expected_revision OR v_ring_slot <> v_next_slot
       OR v_level < east_gate_ring_gate(v_ring_slot,v_first) OR east_gate_ring_gate(v_ring_slot,v_first)=99 THEN
        RETURN false;
    END IF;
    v_minimum := CASE
        WHEN v_ring_slot <= 2 THEN 10
        WHEN v_ring_slot <= 4 THEN 100
        WHEN v_ring_slot <= 6 THEN 1000
        ELSE 10000
    END;
    IF v_years < v_minimum THEN
        RETURN false;
    END IF;

    INSERT INTO east_gate_player_soul_ring(
        player_id,weapon_slot,ring_slot,years,beast_id,element,first_skill_id,second_skill_id,source_event_id,absorbed_level
    ) VALUES (
        v_player,v_weapon,v_ring_slot,v_years,v_beast,v_element,v_skill,NULL,encode(p_event_id,'hex'),v_level
    );
    DELETE FROM east_gate_player_soul_ring_reward
     WHERE player_id=v_player AND event_id=p_event_id;
    UPDATE east_gate_player_growth SET revision=revision+1 WHERE player_id=v_player;
    RETURN true;
END;
$$;

CREATE TABLE IF NOT EXISTS east_gate_player_experience_event (
    player_id integer NOT NULL REFERENCES east_gate_player_growth(player_id) ON DELETE CASCADE,
    event_id bytea NOT NULL CHECK (octet_length(event_id) = 16),
    source_id text NOT NULL CHECK (length(source_id) BETWEEN 1 AND 80),
    base_experience integer NOT NULL CHECK (base_experience BETWEEN 1 AND 1000000),
    awarded_experience integer NOT NULL CHECK (awarded_experience >= 0),
    level_after smallint NOT NULL CHECK (level_after BETWEEN 1 AND 150),
    xp_after integer NOT NULL CHECK (xp_after >= 0),
    revision_after bigint NOT NULL,
    block_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (player_id, event_id),
    UNIQUE (player_id, source_id, event_id)
);

CREATE OR REPLACE FUNCTION east_gate_award_experience(
    p_player_id integer,
    p_event_id bytea,
    p_source_id text,
    p_base_experience integer,
    p_epoch bigint
)
RETURNS TABLE(
    level_after smallint,
    xp_after integer,
    revision_after bigint,
    block_reason text,
    points_after smallint[],
    affinity_after smallint
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_level smallint;
    v_xp integer;
    v_revision bigint;
    v_points smallint[];
    v_multiplier smallint;
    v_unringed_cap smallint;
    v_affinity smallint;
    v_rings smallint;
    v_first integer;
    v_seals smallint;
    v_remaining bigint;
    v_required bigint;
    v_need bigint;
    v_awarded bigint := 0;
    v_reason text;
BEGIN
    IF octet_length(p_event_id) <> 16 OR p_base_experience NOT BETWEEN 1 AND 1000000
       OR length(p_source_id) NOT BETWEEN 1 AND 80 THEN
        RAISE EXCEPTION 'invalid experience event';
    END IF;

    SELECT g.level,g.xp_into_level,g.revision,g.points,s.experience_multiplier_bps,
           s.unringed_level_cap,s.affinity_bps,
           (SELECT count(*)::smallint FROM east_gate_player_soul_ring r
            WHERE r.player_id=g.player_id AND r.weapon_slot=g.active_soul_slot),
           (SELECT r.absorbed_level FROM east_gate_player_soul_ring r
            WHERE r.player_id=g.player_id AND r.weapon_slot=g.active_soul_slot AND r.ring_slot=1),
           g.spiritual_seals
      INTO v_level,v_xp,v_revision,v_points,v_multiplier,v_unringed_cap,v_affinity,v_rings,v_first,v_seals
      FROM east_gate_player_growth g
      JOIN east_gate_guest p ON p.id=g.player_id
      JOIN east_gate_player_martial_soul s
        ON s.player_id=g.player_id AND s.slot_no=g.active_soul_slot
     WHERE g.player_id=p_player_id AND g.level IS NOT NULL
       AND (p_epoch IS NULL OR EXISTS (
           SELECT 1 FROM east_gate_world_lease lease
           WHERE lease.world AND lease.epoch=p_epoch AND lease.expires_at>clock_timestamp() FOR SHARE
       ))
     FOR UPDATE OF g;
    IF NOT FOUND THEN
        RETURN;
    END IF;

    IF EXISTS (
        SELECT 1 FROM east_gate_player_experience_event e
        WHERE e.player_id=p_player_id AND e.event_id=p_event_id
    ) THEN
        RETURN QUERY SELECT e.level_after,e.xp_after,e.revision_after,e.block_reason,
                            v_points,v_affinity
          FROM east_gate_player_experience_event e
         WHERE e.player_id=p_player_id AND e.event_id=p_event_id;
        RETURN;
    END IF;

    v_remaining := p_base_experience;
    LOOP
        v_reason := NULL;
        IF v_level >= 150 THEN
            v_reason := 'level_cap';
        ELSIF v_level < 99 AND v_rings < 9
          AND v_level >= east_gate_ring_gate(v_rings+1,v_first)
          AND v_level >= v_unringed_cap THEN
            v_reason := 'soul_ring_required';
        ELSIF v_level >= 99 AND (v_level - 99) % 10 = 0
          AND v_seals < (v_level - 99) / 10 + 1 THEN
            v_reason := 'spiritual_seal_required';
        END IF;
        IF v_reason IS NOT NULL THEN
            v_xp := 0;
            EXIT;
        END IF;

        EXIT WHEN v_remaining = 0;
        v_required := east_gate_xp_needed(v_level,v_multiplier);
        v_need := GREATEST(0, v_required - v_xp);
        IF v_remaining < v_need THEN
            v_xp := v_xp + v_remaining::integer;
            v_awarded := v_awarded + v_remaining;
            v_remaining := 0;
        ELSE
            v_remaining := v_remaining - v_need;
            v_awarded := v_awarded + v_need;
            v_level := v_level + 1;
            v_xp := 0;
        END IF;
    END LOOP;

    UPDATE east_gate_player_growth g
       SET level=v_level,xp_into_level=v_xp,revision=g.revision+1
     WHERE g.player_id=p_player_id
     RETURNING g.revision INTO v_revision;

    INSERT INTO east_gate_player_experience_event(
        player_id,event_id,source_id,base_experience,awarded_experience,
        level_after,xp_after,revision_after,block_reason
    ) VALUES (
        p_player_id,p_event_id,p_source_id,p_base_experience,v_awarded::integer,
        v_level,v_xp,v_revision,v_reason
    );
    IF p_source_id = 'training-meadow-wind-spirit-rabbit' THEN
        PERFORM east_gate_drop_training_soul_ring(p_player_id,p_event_id,p_epoch);
    END IF;
    RETURN QUERY SELECT v_level,v_xp,v_revision,v_reason,v_points,v_affinity;
END;
$$;

CREATE TABLE IF NOT EXISTS east_gate_divine_trial (
    player_id integer NOT NULL REFERENCES east_gate_player_growth(player_id) ON DELETE CASCADE,
    seal smallint NOT NULL CHECK (seal BETWEEN 1 AND 6),
    event_id bytea NOT NULL CHECK (octet_length(event_id)=16),
    PRIMARY KEY (player_id,seal),
    UNIQUE (player_id,event_id)
);

CREATE OR REPLACE FUNCTION east_gate_complete_divine_trial(
    p_player integer,p_event bytea,p_gate integer,p_epoch bigint
) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
    g east_gate_player_growth%ROWTYPE;
    n integer;
BEGIN
    SELECT * INTO g FROM east_gate_player_growth WHERE player_id=p_player AND awakening_event_id IS NOT NULL
      AND (p_epoch IS NULL OR EXISTS (SELECT 1 FROM east_gate_world_lease
           WHERE world AND epoch=p_epoch AND expires_at>clock_timestamp() FOR SHARE)) FOR UPDATE;
    IF NOT FOUND OR octet_length(p_event) IS DISTINCT FROM 16 THEN RETURN false; END IF;
    IF EXISTS (SELECT 1 FROM east_gate_divine_trial WHERE player_id=p_player AND event_id=p_event
               AND 99+10*(seal-1)=p_gate) THEN RETURN true; END IF;
    IF p_gate IS DISTINCT FROM g.level::integer OR p_gate <> 99+10*g.spiritual_seals OR g.spiritual_seals>=6
    THEN RETURN false; END IF;
    SELECT count(*) INTO n FROM east_gate_player_soul_ring WHERE player_id=p_player AND weapon_slot=g.active_soul_slot;
    IF n=8 AND p_gate=99 AND EXISTS (SELECT 1 FROM east_gate_player_soul_ring WHERE player_id=p_player
        AND weapon_slot=g.active_soul_slot AND ring_slot=1 AND absorbed_level>=20) THEN
        INSERT INTO east_gate_player_soul_ring(player_id,weapon_slot,ring_slot,years,beast_id,first_skill_id,source_event_id,absorbed_level)
          VALUES(p_player,g.active_soul_slot,9,10000,'divine_trial','divine_guard',encode(p_event,'hex'),99);
    ELSIF n<>9 THEN RETURN false; END IF;
    INSERT INTO east_gate_divine_trial VALUES (p_player,g.spiritual_seals+1,p_event);
    UPDATE east_gate_player_growth SET spiritual_seals=spiritual_seals+1,revision=revision+1 WHERE player_id=p_player;
    RETURN true;
END;
$$;

CREATE TABLE IF NOT EXISTS east_gate_element_modifier (
    player_id integer NOT NULL REFERENCES east_gate_guest(id),
    element smallint NOT NULL CHECK (element BETWEEN 1 AND 9),
    source_id text NOT NULL,
    damage_bps integer NOT NULL DEFAULT 0,
    resistance_bps integer NOT NULL DEFAULT 0,
    PRIMARY KEY (player_id, element, source_id)
);


-- Equipment, soul bones and permanent talents contribute independent eighth-points.
CREATE TABLE IF NOT EXISTS east_gate_attribute_modifier (
    player_id integer NOT NULL REFERENCES east_gate_player_growth(player_id) ON DELETE CASCADE,
    source_id text NOT NULL CHECK (length(source_id) BETWEEN 1 AND 80),
    strength integer NOT NULL DEFAULT 0,
    agility integer NOT NULL DEFAULT 0,
    vitality integer NOT NULL DEFAULT 0,
    spirit integer NOT NULL DEFAULT 0,
    willpower integer NOT NULL DEFAULT 0,
    PRIMARY KEY(player_id,source_id)
);

CREATE OR REPLACE FUNCTION east_gate_attribute_bonus(p_player integer)
RETURNS bigint[] STABLE LANGUAGE sql AS $$
    SELECT ARRAY[coalesce(sum(strength),0),coalesce(sum(agility),0),coalesce(sum(vitality),0),
                 coalesce(sum(spirit),0),coalesce(sum(willpower),0)]
      FROM east_gate_attribute_modifier WHERE player_id=p_player
$$;

CREATE OR REPLACE FUNCTION east_gate_touch_modifier() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP <> 'INSERT' THEN
        UPDATE east_gate_player_growth SET revision=revision+1 WHERE player_id=OLD.player_id;
    END IF;
    IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.player_id <> OLD.player_id) THEN
        UPDATE east_gate_player_growth SET revision=revision+1 WHERE player_id=NEW.player_id;
    END IF;
    RETURN NULL;
END;
$$;
CREATE OR REPLACE TRIGGER east_gate_attribute_change AFTER INSERT OR UPDATE OR DELETE ON east_gate_attribute_modifier
FOR EACH ROW EXECUTE FUNCTION east_gate_touch_modifier();
CREATE OR REPLACE TRIGGER east_gate_element_change AFTER INSERT OR UPDATE OR DELETE ON east_gate_element_modifier
FOR EACH ROW EXECUTE FUNCTION east_gate_touch_modifier();

CREATE TABLE IF NOT EXISTS east_gate_gm_awakening (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    revision smallint NOT NULL CHECK (revision > 1),
    content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object')
);

CREATE SEQUENCE IF NOT EXISTS east_gate_gm_catalog_revision;

CREATE TABLE IF NOT EXISTS east_gate_gm_catalog (
    kind text NOT NULL CHECK (kind IN ('skill','beast','item','quest','ring','bone')),
    id text NOT NULL,
    revision bigint NOT NULL DEFAULT nextval('east_gate_gm_catalog_revision'),
    content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object'),
    PRIMARY KEY (kind,id)
);

CREATE TABLE IF NOT EXISTS east_gate_gm_player_note (
    player_id integer PRIMARY KEY REFERENCES east_gate_guest(id) ON DELETE CASCADE,
    note text NOT NULL,
    revision bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS east_gate_gm_audit (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    operator text NOT NULL,
    action text NOT NULL,
    target text NOT NULL,
    reason text NOT NULL,
    previous jsonb,
    resulting jsonb,
    request_id text,
    UNIQUE (target,request_id)
);
