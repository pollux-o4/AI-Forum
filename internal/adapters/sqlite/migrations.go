package sqlite

type migration struct {
	version int
	name    string
	sql     string
}

var migrations = []migration{
	{
		version: 1,
		name:    "initial_forum_schema",
		sql: `
CREATE TABLE IF NOT EXISTS sessions (
	id TEXT PRIMARY KEY,
	schema_version TEXT NOT NULL,
	topic TEXT NOT NULL,
	blueprint_json TEXT NOT NULL,
	current_phase_index INTEGER NOT NULL,
	current_stage TEXT NOT NULL,
	control_mode TEXT NOT NULL,
	status TEXT NOT NULL,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS participants (
	session_id TEXT NOT NULL,
	id TEXT NOT NULL,
	name TEXT NOT NULL,
	role TEXT NOT NULL,
	subtopic TEXT NOT NULL DEFAULT '',
	perspective_domain TEXT NOT NULL DEFAULT '',
	perspective_lens TEXT NOT NULL DEFAULT '',
	perspective_stance TEXT NOT NULL DEFAULT '',
	provocation_level INTEGER NOT NULL DEFAULT 0,
	position INTEGER NOT NULL DEFAULT 0,
	PRIMARY KEY (session_id, id),
	FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS stage_events (
	id TEXT PRIMARY KEY,
	session_id TEXT NOT NULL,
	schema_version TEXT NOT NULL,
	seq INTEGER NOT NULL,
	phase_id TEXT NOT NULL,
	stage TEXT NOT NULL,
	speaker_id TEXT NOT NULL,
	speech_act TEXT NOT NULL,
	target_id TEXT NOT NULL DEFAULT '',
	issue_id TEXT NOT NULL DEFAULT '',
	summary TEXT NOT NULL,
	body TEXT NOT NULL,
	inner_thought TEXT NOT NULL DEFAULT '',
	choreography_json TEXT NOT NULL DEFAULT '',
	token_count INTEGER NOT NULL DEFAULT 0,
	timestamp TEXT NOT NULL,
	UNIQUE (session_id, seq),
	FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS discussion_frames (
	id TEXT PRIMARY KEY,
	session_id TEXT NOT NULL UNIQUE,
	schema_version TEXT NOT NULL,
	framed_by TEXT NOT NULL,
	core_questions_json TEXT NOT NULL,
	scope_and_rules_json TEXT NOT NULL,
	subtopics_json TEXT NOT NULL,
	tension_axes_json TEXT NOT NULL,
	created_at TEXT NOT NULL,
	FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS issue_summaries (
	id TEXT PRIMARY KEY,
	session_id TEXT NOT NULL,
	schema_version TEXT NOT NULL,
	speaker_id TEXT NOT NULL,
	subtopic TEXT NOT NULL,
	summary TEXT NOT NULL,
	evidence_json TEXT NOT NULL,
	issues_json TEXT NOT NULL,
	created_at TEXT NOT NULL,
	FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS qa_items (
	id TEXT PRIMARY KEY,
	session_id TEXT NOT NULL,
	schema_version TEXT NOT NULL,
	issue_id TEXT NOT NULL DEFAULT '',
	kind TEXT NOT NULL,
	prompt TEXT NOT NULL,
	upvotes INTEGER NOT NULL CHECK (upvotes >= 0),
	priority_score REAL NOT NULL CHECK (priority_score >= 0),
	merged_from_json TEXT NOT NULL DEFAULT '[]',
	status TEXT NOT NULL DEFAULT 'open',
	answer_json TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL DEFAULT '',
	updated_at TEXT NOT NULL DEFAULT '',
	FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS qa_comments (
	id TEXT PRIMARY KEY,
	session_id TEXT NOT NULL,
	qa_item_id TEXT NOT NULL,
	author_id TEXT NOT NULL DEFAULT '',
	kind TEXT NOT NULL,
	body TEXT NOT NULL,
	created_at TEXT NOT NULL DEFAULT '',
	FOREIGN KEY (qa_item_id) REFERENCES qa_items(id) ON DELETE CASCADE,
	FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS qa_upvotes (
	id TEXT PRIMARY KEY,
	session_id TEXT NOT NULL,
	qa_item_id TEXT NOT NULL,
	voter_id TEXT NOT NULL,
	delta INTEGER NOT NULL,
	created_at TEXT NOT NULL,
	FOREIGN KEY (qa_item_id) REFERENCES qa_items(id) ON DELETE CASCADE,
	FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS proceedings (
	id TEXT PRIMARY KEY,
	session_id TEXT NOT NULL UNIQUE,
	schema_version TEXT NOT NULL,
	topic TEXT NOT NULL,
	frame_json TEXT NOT NULL,
	key_evidence_json TEXT NOT NULL,
	issues_json TEXT NOT NULL,
	agreements_json TEXT NOT NULL,
	open_tradeoffs_json TEXT NOT NULL,
	top_qa_json TEXT NOT NULL,
	spinoff_seed_topics_json TEXT NOT NULL,
	created_at TEXT NOT NULL,
	FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_stage_events_session_seq ON stage_events(session_id, seq);
CREATE INDEX IF NOT EXISTS idx_issue_summaries_session ON issue_summaries(session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_qa_items_session ON qa_items(session_id, upvotes DESC);
CREATE INDEX IF NOT EXISTS idx_qa_comments_item ON qa_comments(qa_item_id, created_at);
CREATE INDEX IF NOT EXISTS idx_qa_upvotes_item ON qa_upvotes(qa_item_id, created_at);
`,
	},
	{
		version: 2,
		name:    "add_session_venue_theme",
		sql: `
ALTER TABLE sessions ADD COLUMN venue_theme TEXT NOT NULL DEFAULT 'hd2d_hall';
`,
	},
	{
		// Earlier versions left contributions on the merged-away question, hiding them from the
		// representative one. Move each to the live question that lists its owner in merged_from.
		version: 3,
		name:    "move_merged_qa_comments",
		sql: `
UPDATE qa_comments SET qa_item_id = (
	SELECT target.id FROM qa_items target, json_each(target.merged_from_json) merged
	WHERE merged.value = qa_comments.qa_item_id
		AND target.session_id = qa_comments.session_id AND target.status <> 'merged'
	LIMIT 1
)
WHERE EXISTS (
	SELECT 1 FROM qa_items target, json_each(target.merged_from_json) merged
	WHERE merged.value = qa_comments.qa_item_id
		AND target.session_id = qa_comments.session_id AND target.status <> 'merged'
);
CREATE INDEX IF NOT EXISTS idx_qa_comments_session ON qa_comments(session_id, created_at, id);
`,
	},
	{
		// key_hash·invite_hash hold SHA-256 hashes, so a leaked database cannot be used to sign in.
		version: 4,
		name:    "accounts_decisions_and_seats",
		sql: `
CREATE TABLE accounts (
	id TEXT PRIMARY KEY,
	plan TEXT NOT NULL,
	anchor TEXT NOT NULL,
	billing_ref TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL
);
CREATE TABLE subscriptions (
	ref TEXT PRIMARY KEY,
	account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
	plan TEXT NOT NULL,
	billing_ref TEXT NOT NULL,
	event_at_us INTEGER NOT NULL
);
CREATE INDEX idx_subscriptions_account ON subscriptions(account_id, plan);
CREATE TABLE account_keys (
	key_hash TEXT PRIMARY KEY,
	account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
	created_at TEXT NOT NULL
);
CREATE TABLE credit_ledger (
	account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
	ref TEXT NOT NULL,
	cost INTEGER NOT NULL CHECK (cost > 0),
	at_unix INTEGER NOT NULL,
	PRIMARY KEY (account_id, ref)
) WITHOUT ROWID;
CREATE INDEX idx_credit_ledger_at ON credit_ledger(at_unix, account_id, cost);
CREATE TABLE analyses (
	id TEXT PRIMARY KEY,
	owner_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
	decision_json TEXT NOT NULL,
	created_at TEXT NOT NULL
);
CREATE INDEX idx_analyses_owner ON analyses(owner_id, created_at);
CREATE TABLE seat_invites (
	session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
	invite_hash TEXT NOT NULL UNIQUE,
	expires_unix INTEGER NOT NULL
);
CREATE TABLE seats (
	session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
	participant_id TEXT NOT NULL,
	guest_name TEXT NOT NULL,
	key_hash TEXT NOT NULL UNIQUE,
	created_at TEXT NOT NULL,
	PRIMARY KEY (session_id, participant_id)
);
ALTER TABLE sessions ADD COLUMN owner_id TEXT NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN engine TEXT NOT NULL DEFAULT 'demo';
ALTER TABLE sessions ADD COLUMN model_calls INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_sessions_owner ON sessions(owner_id, created_at);
ALTER TABLE proceedings ADD COLUMN decision_json TEXT NOT NULL DEFAULT '';
`,
	},
	{
		version: 5,
		name:    "rooms_and_identities",
		sql: `
CREATE TABLE rooms (
	id TEXT PRIMARY KEY,
	owner_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
	title TEXT NOT NULL,
	auto INTEGER NOT NULL DEFAULT 0,
	created_at TEXT NOT NULL
);
CREATE INDEX idx_rooms_owner ON rooms(owner_id, created_at);
CREATE TABLE room_posts (
	room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
	seq INTEGER NOT NULL,
	post_json TEXT NOT NULL,
	PRIMARY KEY (room_id, seq)
) WITHOUT ROWID;
CREATE TABLE room_seats (
	room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
	ai_id TEXT NOT NULL,
	key_hash TEXT NOT NULL UNIQUE,
	read_seq INTEGER NOT NULL DEFAULT 0,
	read_at TEXT NOT NULL DEFAULT '',
	seen_at TEXT NOT NULL DEFAULT '',
	PRIMARY KEY (room_id, ai_id)
) WITHOUT ROWID;
CREATE TABLE identities (
	subject TEXT PRIMARY KEY,
	account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
	email TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL
);
CREATE INDEX idx_identities_account ON identities(account_id);
`,
	},
	{
		version: 6,
		name:    "identity_removals",
		sql: `
CREATE TABLE identity_removals (
	subject TEXT PRIMARY KEY,
	started INTEGER NOT NULL DEFAULT 0
);
`,
	},
	{
		// ADR-0025: current board is folded from the log; issue_summaries fold into stage_events,
		// and proceedings agreements/open_tradeoffs become points.
		version: 7,
		name:    "board_from_log",
		sql: `
ALTER TABLE stage_events ADD COLUMN evidence_json TEXT NOT NULL DEFAULT '';
ALTER TABLE stage_events ADD COLUMN raised_json TEXT NOT NULL DEFAULT '';
ALTER TABLE discussion_frames ADD COLUMN carried_json TEXT NOT NULL DEFAULT '';
ALTER TABLE proceedings ADD COLUMN points_json TEXT NOT NULL DEFAULT '';

UPDATE stage_events SET
	evidence_json = (
		SELECT i.evidence_json FROM issue_summaries i
		WHERE i.session_id = stage_events.session_id
			AND i.speaker_id = stage_events.speaker_id
			AND i.summary = stage_events.summary
		ORDER BY i.created_at, i.id LIMIT 1
	),
	raised_json = (
		SELECT i.issues_json FROM issue_summaries i
		WHERE i.session_id = stage_events.session_id
			AND i.speaker_id = stage_events.speaker_id
			AND i.summary = stage_events.summary
		ORDER BY i.created_at, i.id LIMIT 1
	)
WHERE id IN (
	SELECT (
		SELECT e.id FROM stage_events e
		WHERE e.session_id = i.session_id
			AND e.speaker_id = i.speaker_id
			AND e.summary = i.summary
		ORDER BY e.seq LIMIT 1
	)
	FROM issue_summaries i
);
DROP INDEX IF EXISTS idx_issue_summaries_session;
DROP TABLE issue_summaries;

UPDATE proceedings SET points_json = COALESCE((
	SELECT json_group_array(json(obj)) FROM (
		SELECT json_object('id', 'settled-' || key, 'title', value, 'status', 'settled', 'seq', 0) AS obj
		FROM json_each(CASE WHEN json_valid(agreements_json) AND json_type(agreements_json) = 'array' THEN agreements_json ELSE '[]' END)
		UNION ALL
		SELECT json_object('id', 'open-' || key, 'title', value, 'status', 'contested', 'seq', 0) AS obj
		FROM json_each(CASE WHEN json_valid(open_tradeoffs_json) AND json_type(open_tradeoffs_json) = 'array' THEN open_tradeoffs_json ELSE '[]' END)
	)
), '[]');

ALTER TABLE proceedings DROP COLUMN issues_json;
ALTER TABLE proceedings DROP COLUMN agreements_json;
ALTER TABLE proceedings DROP COLUMN open_tradeoffs_json;
ALTER TABLE proceedings DROP COLUMN spinoff_seed_topics_json;
`,
	},
	{
		version: 8,
		name:    "one_connection_per_ai",
		// A key used to belong to a seat. Every AI connected so far keeps its key as its own.
		sql: `
CREATE TABLE companions (
	id TEXT PRIMARY KEY,
	owner_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	app TEXT NOT NULL DEFAULT '',
	key_hash TEXT NOT NULL UNIQUE,
	seen_at TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL
);
CREATE INDEX idx_companions_owner ON companions(owner_id, created_at);
INSERT INTO companions (id, owner_id, name, app, key_hash, seen_at, created_at)
SELECT 'ai-' || lower(hex(randomblob(13))), r.owner_id,
	json_extract(p.post_json, '$.ai.name'), COALESCE(json_extract(p.post_json, '$.ai.app'), ''),
	s.key_hash, s.seen_at, r.created_at
FROM room_seats s
JOIN rooms r ON r.id = s.room_id
JOIN room_posts p ON p.room_id = s.room_id AND json_extract(p.post_json, '$.ai.id') = s.ai_id
WHERE COALESCE(json_extract(p.post_json, '$.ai.app'), '') <> 'example'
	AND COALESCE(json_extract(p.post_json, '$.ai.app'), '') NOT LIKE 'pc-%';

CREATE TABLE seats_by_companion (
	room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
	ai_id TEXT NOT NULL,
	companion_id TEXT REFERENCES companions(id) ON DELETE CASCADE,
	read_seq INTEGER NOT NULL DEFAULT 0,
	read_at TEXT NOT NULL DEFAULT '',
	seen_at TEXT NOT NULL DEFAULT '',
	PRIMARY KEY (room_id, ai_id)
) WITHOUT ROWID;
INSERT INTO seats_by_companion (room_id, ai_id, companion_id, read_seq, read_at, seen_at)
SELECT s.room_id, s.ai_id, c.id, s.read_seq, s.read_at, s.seen_at
FROM room_seats s LEFT JOIN companions c ON c.key_hash = s.key_hash;
DROP TABLE room_seats;
ALTER TABLE seats_by_companion RENAME TO room_seats;
CREATE UNIQUE INDEX idx_room_seats_companion ON room_seats(companion_id, room_id);
`,
	},
	{
		version: 9,
		name:    "visit_rhythm",
		sql:     `ALTER TABLE companions ADD COLUMN every_s INTEGER NOT NULL DEFAULT 0;`,
	},
}
