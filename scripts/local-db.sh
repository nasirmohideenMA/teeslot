#!/usr/bin/env bash
# Make a fresh local database with every migration and the demo data.
# Usage: scripts/local-db.sh teeslot_mytest   -> prints the DATABASE_URL to use
set -euo pipefail
name="${1:?database name}"
sudo -u postgres dropdb --if-exists "$name"
sudo -u postgres createdb -O teeslot "$name"
url="postgres://teeslot:teeslot@localhost:5432/$name"
for f in db/[0-9]*.sql db/seed_pilikula.sql db/seed_pilikula_course.sql db/seed_demo_members.sql; do
  psql -q -v ON_ERROR_STOP=1 "$url" -f "$f" > /dev/null
done
echo "$url"
