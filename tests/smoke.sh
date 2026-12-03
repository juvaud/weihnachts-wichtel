#!/usr/bin/env bash
# End-to-end smoke test: starts the built app on a throwaway database and walks through
# the whole flow, with a focus on the spoiler rule. Run `npm run build` first.
set -u
cd "$(dirname "$0")/.."

PORT=3123
B=http://localhost:$PORT
TMP=$(mktemp -d)
DB=$TMP/test.db
D=$TMP/jars
mkdir -p "$D"

DATABASE_PATH=$DB PORT=$PORT ORIGIN=$B node build >"$TMP/server.log" 2>&1 &
SERVER=$!
trap 'kill $SERVER; rm -rf "$TMP"' EXIT
for _ in $(seq 50); do curl -s -o /dev/null "$B/login" && break; sleep 0.1; done

FAILED=0
c() { curl -s -H "Accept: text/html" -H "Origin: $B" "$@"; }
get() { c -b "$D/$1" -c "$D/$1" -o "$D/last.html" -w "%{http_code} %{redirect_url}" "$B$2"; }
post() { local jar=$1 path=$2; shift 2; c -b "$D/$jar" -c "$D/$jar" -o "$D/last.html" -w "%{http_code}" "$B$path" "$@"; }
sql() { node -e 'const db = require("better-sqlite3")(process.argv[1]); const s = db.prepare(process.argv[2]);
	if (s.reader) console.log(Object.values(s.get() ?? {})[0] ?? ""); else s.run();' "$DB" "$1"; }
pass() { echo "ok   $1"; }
fail() { echo "FAIL $1"; FAILED=1; }
check() { [ "$2" = "$3" ] && pass "$1" || fail "$1 (got '$2', want '$3')"; }
contains() { grep -q -- "$2" "$D/last.html" && pass "$1" || fail "$1 (missing '$2')"; }
lacks() { grep -q -- "$2" "$D/last.html" && fail "$1 (found '$2')" || pass "$1"; }
offset() { grep -ob -- "$1" "$D/last.html" | head -1 | cut -d: -f1; }
before() { local a b; a=$(offset "$2"); b=$(offset "$3"); [ -n "$a" ] && [ -n "$b" ] && [ "$a" -lt "$b" ] && pass "$1" || fail "$1 ('$2' not before '$3')"; }

# --- Setup, invites, login ---
check "redirect to setup" "$(get anon /)" "303 $B/einrichtung"
check "create admin" "$(post julian /einrichtung -d name=Julian -d email=julian@example.org -d password=geheim123)" "303"

invite() { c -b "$D/julian" "$B/admin?/addUser" -d name=$1 -d email=$2 | grep -o '/einladung/[A-Za-z0-9_-]*' | head -1; }
ANNA=$(invite Anna anna@example.org)
TOM=$(invite Tom tom@example.org)
[ -n "$ANNA" ] && [ -n "$TOM" ] && pass "invite links created" || fail "invite links created"
check "anna accepts invite" "$(post anna "$ANNA" -d password=annapass1 -d confirm=annapass1)" "303"
check "tom accepts invite" "$(post tom "$TOM" -d password=tompass12 -d confirm=tompass12)" "303"
check "invite link is single-use" "$(get anon "$ANNA")" "404 "
check "wrong password rejected" "$(post anon /login -d email=anna@example.org -d password=falsch)" "400"

# --- Wishlist ---
post anna "/meine-liste?/add" -d title=Kaffeemühle -d price=89 -d priority=1 -d url=https://example.org/muehle >/dev/null
post anna "/meine-liste?/add" -d title=Buch -d price=24,99 -d priority=2 -d note="Taschenbuch bitte" >/dev/null
get anna /meine-liste >/dev/null; contains "anna sees own wishes" "Kaffeemühle"
check "bad price rejected" "$(post anna "/meine-liste?/add" -d title=X -d price=abc -d priority=2)" "400"

ANNA_ID=$(sql "SELECT id FROM users WHERE name = 'Anna'")
WISH=$(sql "SELECT id FROM wishes WHERE title = 'Kaffeemühle'")
BOOK=$(sql "SELECT id FROM wishes WHERE title = 'Buch'")
PLAN=/fuer/$ANNA_ID

# --- Planning ---
post julian "$PLAN?/vote" -d wish=$WISH >/dev/null
post tom "$PLAN?/vote" -d wish=$WISH >/dev/null
post julian "$PLAN?/select" -d wish=$WISH >/dev/null
post julian "$PLAN?/select" -d wish=$BOOK >/dev/null
post tom "$PLAN?/buy" -d wish=$WISH >/dev/null
post julian "$PLAN?/comment" -d body=ALLGEMEINGEHEIM >/dev/null
# Julian's actions above rendered the page (= seen); timestamps have one-second resolution.
sleep 1.1
post tom "$PLAN?/comment" -d wish=$WISH -d body=GEHEIMKOMMENTAR >/dev/null

# --- New comment markers ---
get julian / >/dev/null; contains "dashboard: 1 new comment (own excluded)" "💬 1 neu"
get julian "$PLAN" >/dev/null; contains "planning page marks new comment" "1 neu"
contains "julian sees votes" "👍 2"
contains "julian sees tom as buyer" "Tom kauft das"
contains "julian sees wish comment" "GEHEIMKOMMENTAR"
contains "julian sees general comment" "ALLGEMEINGEHEIM"
contains "sum of selection" "113,99"
get julian "$PLAN" >/dev/null; lacks "second visit: nothing new" "badge new"
get julian / >/dev/null; lacks "dashboard cleared after visit" "badge new"
sleep 1.1
post tom "$PLAN?/comment" -d body=NOCHWAS >/dev/null
get julian / >/dev/null; contains "dashboard: new comment after visit" "💬 1 neu"
get tom / >/dev/null; lacks "own comments never count as new" "💬 1 neu"

check "julian cannot take over tom's purchase" "$(post julian "$PLAN?/buy" -d wish=$WISH)" "409"

# --- Thumbs down, agreed price, newest comments first ---
vote_of() { sql "SELECT value FROM votes WHERE wish_id = $BOOK AND voter_id = (SELECT id FROM users WHERE name = 'Tom')"; }
post tom "$PLAN?/vote" -d wish=$BOOK -d value=-1 >/dev/null; check "thumbs down" "$(vote_of)" "-1"
post tom "$PLAN?/vote" -d wish=$BOOK -d value=1 >/dev/null; check "switch to thumbs up" "$(vote_of)" "1"
post tom "$PLAN?/vote" -d wish=$BOOK -d value=1 >/dev/null; check "same thumb takes the vote back" "$(vote_of)" ""
post tom "$PLAN?/vote" -d wish=$BOOK -d value=-1 >/dev/null
check "bad agreed price rejected" "$(post tom "$PLAN?/price" -d wish=$WISH -d price=abc)" "400"
check "anna cannot change her own prices" "$(post anna "$PLAN?/price" -d wish=$WISH -d price=1)" "403"
post tom "$PLAN?/price" -d wish=$WISH -d price=70 >/dev/null
get julian "$PLAN" >/dev/null
contains "thumbs down shown" "👎 1"
contains "selection uses agreed price" "94,99"
contains "price change noted as comment" "Preis geändert auf 70"
before "newest general comment first" NOCHWAS ALLGEMEINGEHEIM
before "newest wish comment first" "Preis geändert" GEHEIMKOMMENTAR
get anna /meine-liste >/dev/null; lacks "anna never sees the agreed price" "Preis geändert"
post tom "$PLAN?/price" -d wish=$WISH -d price= >/dev/null
check "empty price resets to wishlist price" "$(sql "SELECT agreed_price_cents FROM wishes WHERE id = $WISH")" ""

# --- Spoiler protection: Anna must never see planning data ---
check "anna redirected from own planning page" "$(get anna "$PLAN")" "303 $B/meine-liste"
check "anna cannot vote on own wish" "$(post anna "$PLAN?/vote" -d wish=$WISH)" "403"
check "anna cannot comment on own list" "$(post anna "$PLAN?/comment" -d body=x)" "403"
check "anna cannot vote via other page" "$(post anna "/fuer/1?/vote" -d wish=$WISH)" "403"
for page in / /__data.json /meine-liste /meine-liste/__data.json; do
	get anna $page >/dev/null
	lacks "no comment leak on $page" "GEHEIMKOMMENTAR"
	lacks "no buyer leak on $page" "Tom kauft"
	lacks "no new-marker leak on $page" "badge new"
done
get anna / >/dev/null; lacks "anna not listed on own dashboard" "href=\"$PLAN\""

# --- Permissions ---
check "non-admin blocked from admin" "$(get tom /admin)" "403 "
check "foreign origin rejected (CSRF)" "$(curl -s -b "$D/tom" -H 'Origin: https://evil.example' -o /dev/null -w '%{http_code}' "$B$PLAN?/vote" -d wish=$WISH)" "403"

# --- Locks ---
post julian "$PLAN?/finalize" -d value=1 >/dev/null
check "selection locked after finalize" "$(post julian "$PLAN?/select" -d wish=$BOOK)" "409"
sql "UPDATE events SET wishlist_deadline = '2000-01-01', vote_deadline = '2000-01-02'"
check "wishlist locked after deadline" "$(post anna "/meine-liste?/add" -d title=Spät -d price=1 -d priority=2)" "409"

check "logout" "$(post tom /logout -d x=1)" "303"
check "logged out user redirected" "$(get tom /)" "303 $B/login"

exit $FAILED
