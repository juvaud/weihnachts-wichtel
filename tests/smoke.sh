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

DATABASE_PATH=$DB PORT=$PORT ORIGIN=$B LINK_PREVIEW_ALLOW_PRIVATE=1 BODY_SIZE_LIMIT=8M node build >"$TMP/server.log" 2>&1 &
SERVER=$!
# Sample shop pages for the link preview
SHOP=$TMP/shop
mkdir -p "$SHOP"
cat >"$SHOP/shop.html" <<'HTML'
<html><head><title>Shop</title><meta property="og:title" content="Nicht das">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Product","name":"Kaffeem&uuml;hle &quot;Deluxe&quot;",
"offers":{"@type":"Offer","price":"89.90","priceCurrency":"EUR"}}]}</script></head><body></body></html>
HTML
cat >"$SHOP/amazon.html" <<'HTML'
<html><head><title>Amazon.de: Lego Burg : Spielzeug</title></head><body>
<span id="productTitle" class="a-size-large">   LEGO Burg
 10305   </span>
<div id="corePriceDisplay_desktop_feature_div"><span class="a-price"><span class="a-offscreen">1.299,00&nbsp;€</span></span></div>
</body></html>
HTML
python3 -m http.server 3124 --bind 127.0.0.1 --directory "$SHOP" >/dev/null 2>&1 &
SHOPSERVER=$!
trap 'kill $SERVER $SHOPSERVER; rm -rf "$TMP"' EXIT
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
get julian / >/dev/null; lacks "list not done yet" "Liste fertig"
post anna "/meine-liste?/done" -d value=1 >/dev/null
sql "UPDATE wishes SET created_at = created_at - 20"
sql "UPDATE recipient_status SET list_done_at = list_done_at - 10"
post anna "/meine-liste?/add" -d title=Nachzügler -d price=5 -d priority=3 >/dev/null
get julian / >/dev/null; contains "givers see wishes added after done" "+1 seit fertig"
get julian "/fuer/$(sql "SELECT id FROM users WHERE name = 'Anna'")" >/dev/null; contains "late wish marked on planning page" "neu seit „fertig“"
post anna "/meine-liste?/done" -d value=1 >/dev/null
get julian / >/dev/null; lacks "marking done again clears the new count" "seit fertig"
post anna "/meine-liste?/delete" -d id=$(sql "SELECT id FROM wishes WHERE title = 'Nachzügler'") >/dev/null
get anna /meine-liste >/dev/null; contains "anna sees her list marked done" "Doch noch nicht fertig"
get julian / >/dev/null; contains "givers see the list is done" "Liste fertig"
post anna "/meine-liste?/done" -d value=0 >/dev/null
get julian / >/dev/null; lacks "anna can take it back" "Liste fertig"
post anna "/meine-liste?/done" -d value=1 >/dev/null
preview() { c -b "$D/anna" --get --data-urlencode "url=$1" "$B/link-vorschau"; }
check "preview from JSON-LD" "$(preview http://127.0.0.1:3124/shop.html)" '{"title":"Kaffeemühle \"Deluxe\"","price_cents":8990}'
check "preview from amazon page" "$(preview http://127.0.0.1:3124/amazon.html)" '{"title":"LEGO Burg 10305","price_cents":129900}'
check "preview of a dead link is empty" "$(preview http://127.0.0.1:3124/fehlt.html)" '{"title":null,"price_cents":null}'
check "preview needs a login" "$(get anon "/link-vorschau?url=x")" "303 $B/login"
check "bad price rejected" "$(post anna "/meine-liste?/add" -d title=X -d price=abc -d priority=2)" "400"

ANNA_ID=$(sql "SELECT id FROM users WHERE name = 'Anna'")
WISH=$(sql "SELECT id FROM wishes WHERE title = 'Kaffeemühle'")
BOOK=$(sql "SELECT id FROM wishes WHERE title = 'Buch'")

# --- Images ---
echo iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg== | base64 -d >"$TMP/bild.png"
post anna "/meine-liste?/add" -F title=Lampe -F price=30 -F priority=2 -F image=@"$TMP/bild.png" >/dev/null
LAMP=$(sql "SELECT id FROM wishes WHERE title = 'Lampe'")
IMG=$(sql "SELECT image FROM wishes WHERE id = $LAMP")
[ -f "$TMP/bilder/$IMG" ] && pass "image stored" || fail "image stored ($IMG)"
check "owner sees the image" "$(get anna /bild/$IMG)" "200 "
check "givers see the image" "$(get tom /bild/$IMG)" "200 "
check "image needs a login" "$(get anon /bild/$IMG)" "303 $B/login"
check "non-images rejected" "$(post anna "/meine-liste?/add" -F title=X -F priority=2 -F image=@tests/smoke.sh)" "400"
post anna "/meine-liste?/update" -F id=$LAMP -F title=Lampe -F priority=2 -F remove_image=on >/dev/null
check "image removed" "$(sql "SELECT COALESCE(image, '-') FROM wishes WHERE id = $LAMP")" "-"
[ ! -e "$TMP/bilder/$IMG" ] && pass "removed image file deleted" || fail "removed image file deleted"
post anna "/meine-liste?/update" -F id=$LAMP -F title=Lampe -F priority=2 -F image=@"$TMP/bild.png" >/dev/null
check "image added later" "$(sql "SELECT image IS NOT NULL FROM wishes WHERE id = $LAMP")" "1"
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

# --- Thumbs down, newest comments first ---
vote_of() { sql "SELECT value FROM votes WHERE wish_id = $BOOK AND voter_id = (SELECT id FROM users WHERE name = 'Tom')"; }
post tom "$PLAN?/vote" -d wish=$BOOK -d value=-1 >/dev/null; check "thumbs down" "$(vote_of)" "-1"
post tom "$PLAN?/vote" -d wish=$BOOK -d value=1 >/dev/null; check "switch to thumbs up" "$(vote_of)" "1"
post tom "$PLAN?/vote" -d wish=$BOOK -d value=1 >/dev/null; check "same thumb takes the vote back" "$(vote_of)" ""
post tom "$PLAN?/vote" -d wish=$BOOK -d value=-1 >/dev/null
post julian "$PLAN?/comment" -d wish=$WISH -d body=NEUERWUNSCHKOMMENTAR >/dev/null
get julian "$PLAN" >/dev/null
contains "thumbs down shown" "👎 1"
before "newest general comment first" NOCHWAS ALLGEMEINGEHEIM
before "newest wish comment first" NEUERWUNSCHKOMMENTAR GEHEIMKOMMENTAR
post tom "$PLAN?/comment" --data-urlencode 'body=Gibt es hier: https://example.org/muehle?farbe=rot. <b>FETT</b>' >/dev/null
get julian "$PLAN" >/dev/null
contains "links in comments open in a new tab" '<a href="https://example.org/muehle?farbe=rot" target="_blank"'
lacks "comment text is not rendered as HTML" "<b>FETT</b>"

# --- Buying with the amount paid, settlement ---
check "amount required when settling up" "$(post tom "$PLAN?/bought" -d wish=$WISH -d paid=)" "400"
check "only the buyer marks as bought" "$(post julian "$PLAN?/bought" -d wish=$WISH -d paid=70)" "403"
post tom "$PLAN?/bought" -d wish=$WISH -d paid=60 >/dev/null
get julian "$PLAN" >/dev/null; contains "selection uses the paid amount" "84,99"
contains "select button says what it means" "Wird geschenkt"
get tom "$PLAN" >/dev/null; contains "buyer gets the amount dialog" "<dialog"; contains "paid amount shown" "gekauft für 60"
# 60 € for Anna, shared by Julian and Tom: Julian owes Tom 30 €
get julian /abrechnung >/dev/null
contains "julian pays tom" "Du überweist <strong>Tom</strong>"
contains "transfer amount" $'30\xc2\xa0€'
contains "unbought selection noted" "ausgewähltes Geschenk ist"
contains "share explained as a fraction" "1/2 von allem"
get tom /abrechnung >/dev/null; contains "tom gets paid by julian" "<strong>Julian</strong> überweist dir"
get anna /abrechnung >/dev/null
contains "anna is not involved" "alles ausgeglichen"
lacks "anna sees no share for herself" "Geschenken für Anna"
lacks "anna sees no transfers of others" "überweist dir"; lacks "anna pays nobody" "Du überweist"
lacks "anna not told about her open gifts" "nicht gekauft"

# --- Gift ideas from the givers ---
post julian "$PLAN?/idea" -F title=GUTSCHEINIDEE -F price=15 -F priority=2 -F image=@"$TMP/bild.png" >/dev/null
IDEA=$(sql "SELECT id FROM wishes WHERE title = 'GUTSCHEINIDEE'")
IDEAIMG=$(sql "SELECT image FROM wishes WHERE id = $IDEA")
check "givers see the idea's image" "$(get tom /bild/$IDEAIMG)" "200 "
check "recipient never sees the idea's image" "$(get anna /bild/$IDEAIMG)" "404 "
check "only the author edits an idea" "$(post tom "$PLAN?/updateIdea" -d wish=$IDEA -d title=TOMSIDEE -d priority=2)" "403"
check "ideas from the list cannot be edited by givers" "$(post julian "$PLAN?/updateIdea" -d wish=$BOOK -d title=X -d priority=2)" "403"
post julian "$PLAN?/updateIdea" -d wish=$IDEA -d title=GUTSCHEINIDEE -d price=20 -d priority=2 >/dev/null
check "author edits the idea, image stays" "$(sql "SELECT price_cents || '/' || (image = '$IDEAIMG') FROM wishes WHERE id = $IDEA")" "2000/1"
post tom "$PLAN?/vote" -d wish=$IDEA -d value=1 >/dev/null
get tom "$PLAN" >/dev/null; contains "givers see the idea" "GUTSCHEINIDEE"; contains "idea shows its author" "Idee von Julian"
before "own wishes before ideas, even with more votes" Buch GUTSCHEINIDEE
post anna "/meine-liste?/update" -d id=$IDEA -d title=HACK -d price=1 -d priority=2 >/dev/null
post anna "/meine-liste?/delete" -d id=$IDEA >/dev/null
check "anna cannot edit or delete the idea" "$(sql "SELECT title FROM wishes WHERE id = $IDEA")" "GUTSCHEINIDEE"
check "anna cannot delete the idea from the planning page" "$(post anna "$PLAN?/deleteIdea" -d wish=$IDEA)" "403"
check "list wishes cannot be deleted by givers" "$(post tom "$PLAN?/deleteIdea" -d wish=$BOOK)" "403"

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
	lacks "no idea leak on $page" "GUTSCHEINIDEE"
	lacks "no idea image leak on $page" "$IDEAIMG"
done
post tom "$PLAN?/deleteIdea" -d wish=$IDEA >/dev/null
check "givers can remove ideas" "$(sql "SELECT COUNT(*) FROM wishes WHERE id = $IDEA")" "0"
[ ! -e "$TMP/bilder/$IDEAIMG" ] && pass "removed idea's image file deleted" || fail "removed idea's image file deleted"
get anna / >/dev/null; lacks "anna not listed on own dashboard" "href=\"$PLAN\""

# --- Permissions ---
check "non-admin blocked from admin" "$(get tom /admin)" "403 "
check "foreign origin rejected (CSRF)" "$(curl -s -b "$D/tom" -H 'Origin: https://evil.example' -o /dev/null -w '%{http_code}' "$B$PLAN?/vote" -d wish=$WISH)" "403"

# --- Locks ---
post julian "$PLAN?/finalize" -d value=1 >/dev/null
check "selection locked after finalize" "$(post julian "$PLAN?/select" -d wish=$BOOK)" "409"
sql "UPDATE events SET wishlist_deadline = '2000-01-01', vote_deadline = '2000-01-02'"
check "wishlist stays editable after the deadline" "$(post anna "/meine-liste?/add" -d title=Spät -d price=1 -d priority=2)" "200"
check "wishes cannot be deleted after the deadline" "$(post anna "/meine-liste?/delete" -d id=$BOOK)" "409"

# --- Settlement switched off ---
check "admin switches settlement off" "$(post julian "/admin?/event" -d wishlist_deadline=2000-01-01 -d vote_deadline=2000-01-02 -d budget=120)" "200"
check "settlement page gone" "$(get julian /abrechnung)" "404 "
post tom "$PLAN?/unbought" -d wish=$WISH >/dev/null
check "amount optional without settlement" "$(post tom "$PLAN?/bought" -d wish=$WISH -d paid=)" "200"
check "bought without amount" "$(sql "SELECT bought || '/' || COALESCE(paid_cents, '-') FROM wishes WHERE id = $WISH")" "1/-"

# --- Starting the round over ---
check "only admins can reset" "$(post tom "/admin?/reset" -d confirm=on)" "403"
check "reset needs the checkbox" "$(post julian "/admin?/reset" -d x=1)" "400"
check "reset" "$(post julian "/admin?/reset" -d confirm=on)" "200"
check "everything planned is gone" "$(sql "SELECT (SELECT COUNT(*) FROM wishes) + (SELECT COUNT(*) FROM votes) + (SELECT COUNT(*) FROM comments) + (SELECT COUNT(*) FROM recipient_status)")" "0"
check "people stay" "$(sql "SELECT COUNT(*) FROM users")" "3"
ls "$TMP"/backups/wichtel-*-vor-neustart.db >/dev/null 2>&1 && pass "backup before reset" || fail "backup before reset"

check "logout" "$(post tom /logout -d x=1)" "303"
check "logged out user redirected" "$(get tom /)" "303 $B/login"

exit $FAILED
