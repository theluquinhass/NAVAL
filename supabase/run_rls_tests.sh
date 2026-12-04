#!/usr/bin/env bash
# Executa a suíte de RLS em um PostgreSQL local descartável (Docker).
# Nunca conecta em projetos remotos nem usa service_role.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
container="naval-rls-test-$$"

cleanup() {
    docker rm -f "$container" >/dev/null 2>&1 || true
}
trap cleanup EXIT

if ! command -v docker >/dev/null 2>&1; then
    echo "Docker é necessário para rodar os testes de RLS." >&2
    exit 1
fi

docker run -d --name "$container" \
    -e POSTGRES_PASSWORD=test \
    -e POSTGRES_DB=naval \
    postgres:16-alpine >/dev/null

# The official image starts a temporary server to initialize the database and
# then restarts it: answering pg_isready once is not enough (the tests could
# hit the restart). Wait for the end of the init, then for a real query.
ready=false
for _ in $(seq 1 60); do
    if docker logs "$container" 2>&1 | grep -q 'PostgreSQL init process complete' \
        && docker exec "$container" psql -U postgres -d naval -tAc 'select 1' >/dev/null 2>&1; then
        ready=true
        break
    fi
    sleep 1
done
if [ "$ready" != true ]; then
    echo "O PostgreSQL de teste não ficou pronto em 60 segundos." >&2
    docker logs "$container" 2>&1 | tail -20 >&2
    exit 1
fi

docker cp "$root/supabase/rls_local_shim.sql" "$container:/tmp/shim.sql" >/dev/null
docker exec "$container" psql -U postgres -d naval \
    -v ON_ERROR_STOP=1 --single-transaction -q -f /tmp/shim.sql

docker cp "$root/supabase/migrations" "$container:/tmp/migrations" >/dev/null
docker exec "$container" sh -c '
    for file in $(ls /tmp/migrations/*.sql | sort); do
        psql -U postgres -d naval -v ON_ERROR_STOP=1 --single-transaction -q -f "$file" || exit 1
    done
'

docker cp "$root/supabase/rls_tests.sql" "$container:/tmp/rls-tests.sql" >/dev/null
docker exec "$container" psql -U postgres -d naval \
    -v ON_ERROR_STOP=1 -P pager=off -f /tmp/rls-tests.sql
