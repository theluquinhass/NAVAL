# Deploy de produção do NAVAL

Passo a passo para colocar o NAVAL no ar. Os passos marcados com **(humano)** são decisões ou acessos que só o dono do projeto faz: agentes de IA não aplicam migrations no Supabase remoto nem mexem em contas de pagamento.

Como o NAVAL roda em produção:

```
Navegador ──https──▶ proxy com TLS (Caddy/Traefik/PaaS) ──▶ nginx :8080 (container web)
                                                               ├── /        → SPA (React)
                                                               └── /api/... → API :3000 (container api, sem porta no host)
```

A API só é alcançada pelo prefixo `/api`. Por isso, em produção:

- Webhook do Asaas: `https://<domínio>/api/webhooks/asaas`
- `API_PUBLIC_URL`: `https://<domínio>/api`
- Retorno do Checkout: `https://<domínio>/api/billing/return` (montado sozinho a partir do `API_PUBLIC_URL`)

## 1. Servidor (VPS) e domínio (humano)

Use um VPS com **Ubuntu 24.04 LTS**, 2 vCPU e **4 GB de RAM** (o build do frontend no Docker passa de 1 GB), **no Brasil (São Paulo)**: o Supabase do projeto fica em `sa-east-1` (São Paulo), cada ação do painel faz várias consultas ao banco, então a API precisa ficar perto dele, e manter servidor e banco no Brasil evita transferência internacional de dados (LGPD, arts. 33 a 36). Crie o servidor já com a sua chave SSH.

No seu provedor de domínio, crie um registro **A** `app.seudominio.com.br` → IP do servidor.

### 1.1 Usuário, SSH e firewall

Conectado como `root` (`ssh root@IP`):

```bash
apt update && apt -y upgrade
adduser naval && usermod -aG sudo naval
rsync --archive --chown=naval:naval ~/.ssh /home/naval

# Só chave SSH, sem login de root (arquivo 00- vence os padrões da nuvem)
printf 'PermitRootLogin no\nPasswordAuthentication no\n' > /etc/ssh/sshd_config.d/00-naval.conf
systemctl restart ssh

ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw --force enable
apt -y install unattended-upgrades && dpkg-reconfigure -f noninteractive unattended-upgrades

# Swap de 2 GB: evita o build ser morto por falta de memória
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

**Antes de fechar essa sessão**, abra outro terminal e teste `ssh naval@IP`. Daqui em diante use sempre o usuário `naval`.

### 1.2 Docker

```bash
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# Logs dos containers com tamanho limitado (o padrão cresce sem fim)
echo '{"log-driver":"json-file","log-opts":{"max-size":"10m","max-file":"3"}}' | sudo tee /etc/docker/daemon.json
sudo systemctl restart docker
sudo usermod -aG docker naval   # saia e entre de novo no SSH para valer
```

### 1.3 Caddy (HTTPS automático)

```bash
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install -y caddy
```

`/etc/caddy/Caddyfile` (troque o domínio):

```
app.seudominio.com.br {
    encode zstd gzip
    reverse_proxy 127.0.0.1:8080 {
        # Porta de origem do cliente para o registro de acesso (Decreto 12.975/2026).
        header_up X-Client-Port {remote_port}
    }
}
```

`sudo systemctl reload caddy`. O Caddy emite e renova o certificado sozinho assim que o DNS aponta para o servidor e as portas 80/443 estão abertas. Ele também descarta `X-Forwarded-For` vindo da internet, então a API enxerga o IP real de cada cliente.

### 1.4 Código

Repositório privado: crie uma chave só de leitura no servidor e cadastre em **GitHub → NAVAL → Settings → Deploy keys** (sem permissão de escrita):

```bash
ssh-keygen -t ed25519 -f ~/.ssh/naval_deploy -N "" -C "naval-vps"
cat ~/.ssh/naval_deploy.pub          # cole no GitHub
printf 'Host github.com\n  IdentityFile ~/.ssh/naval_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
sudo mkdir -p /opt/naval && sudo chown naval:naval /opt/naval
git clone git@github.com:theluquinhass/NAVAL.git /opt/naval
```

### 1.5 Variáveis do servidor

Em `/opt/naval`, crie três arquivos (veja a seção 4 para o conteúdo dos dois primeiros) e deixe-os legíveis só pelo dono:

```bash
cd /opt/naval
cp apps/backend/.env.example apps/backend/.env && nano apps/backend/.env
cp apps/frontend/.env.example apps/frontend/.env && nano apps/frontend/.env
printf 'NAVAL_PUBLIC_ORIGIN=https://app.seudominio.com.br\nNAVAL_HTTP_PORT=127.0.0.1:8080\n' > .env
chmod 600 .env apps/backend/.env apps/frontend/.env
```

O `.env` da raiz é lido pelo Docker Compose: `NAVAL_PUBLIC_ORIGIN` vira o `CORS_ORIGIN` da API e `NAVAL_HTTP_PORT=127.0.0.1:8080` publica o nginx **só para o próprio servidor**. Isso importa: portas publicadas pelo Docker passam por cima do ufw, e sem o `127.0.0.1` a porta 8080 ficaria aberta na internet sem HTTPS.

## 2. Banco de dados (Supabase de produção)

1. **(humano)** Rode `supabase/verify_migrations.sql` no SQL Editor (é somente leitura) e veja o que está `PENDENTE`.
2. **(humano)** Antes da `202611290004_billing_subscriptions.sql`: ela deixa **isenta para sempre** toda barbearia que já existir no momento em que for aplicada. Apague barbearias de teste antes (a conta de demonstração pode ficar, ela deve ser isenta).
3. Antes da `202611300001_subscription_enforcement.sql`, confira que nenhum agendamento passa dos novos limites (senão a migration falha e volta atrás):
   ```sql
   select count(*) from public.appointments
    where char_length(customer_name) > 100 or char_length(customer_phone) > 25;
   ```
   E que o slug é único (a migration `202611250005` cria o índice):
   ```sql
   select indexname from pg_indexes where tablename = 'barbershops' and indexname = 'barbershops_slug_key';
   ```
4. **(humano)** Aplique, em ordem, as migrations pendentes de `supabase/migrations/`. As últimas são:
   `202611290001` → `0002` → `0003` → `0004` → `0005` → `0006` → `0007` → `202611300001` → `202612010001` → `202612020001` → `202612030001` → `0002` → `202612040001` → `0002` → `0003` → `0004`.
   As três últimas (`202612040002` a `0004`) trazem a recusa de avisos registrada, a exclusão de cliente, a exportação, a exclusão de conta e o aceite dos Termos (ver `docs/compliance/diagnostico.md`).
   **Antes de liberar a exclusão de conta em produção**, teste num projeto de homologação: ela apaga o usuário em `auth.users` com uma função `security definer`, e o teste local usa um `auth` simplificado.
5. Rode o `verify_migrations.sql` de novo: tudo deve aparecer `APLICADA`.
6. Localmente, antes de aplicar, a suíte `supabase/run_rls_tests.sh` deve terminar em `TODOS OS TESTES DE RLS PASSARAM`.

> Depois da `202611300001`, o banco recusa dados do painel a quem não tem assinatura (RLS e RPCs com o código `PT402`). Suba o backend desta versão junto: ele traduz `PT402` para `402 SUBSCRIPTION_REQUIRED`.

## 3. Supabase Auth (humano)

1. Em **Authentication → URL Configuration**: Site URL = `https://<domínio>` e Redirect URLs com `https://<domínio>/redefinir-senha` (o link de redefinição de senha abre a tela de nova senha).
2. Configure um SMTP próprio (ex.: Resend, remetente `nao-responda@<domínio>`): o SMTP padrão do Supabase envia poucos e-mails por hora.
3. Em **Emails → Templates**, cole os modelos do NAVAL de [`supabase/email-templates/`](../supabase/email-templates/README.md) (cadastro, redefinição de senha, troca de e-mail), com os assuntos listados lá.
4. Dê o papel de admin à sua conta (veja "Painel admin" no README).

## 4. Variáveis de ambiente

`apps/backend/.env` (nunca commitar):

| Variável | Produção |
|---|---|
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | do projeto de produção |
| `SUPABASE_SERVICE_ROLE_KEY` | chave secreta (`sb_secret_...`) |
| `ASAAS_API_KEY` | chave de **produção**, entre aspas simples: `'$aact_...'` |
| `ASAAS_BASE_URL` | `https://api.asaas.com/v3` (vazio = sandbox, e a API avisa na subida) |
| `ASAAS_WEBHOOK_TOKEN` | 32 a 255 caracteres, ex.: `openssl rand -hex 32` |
| `API_PUBLIC_URL` | `https://<domínio>/api` |
| `RESEND_API_KEY`, `EMAIL_FROM` | Chave do Resend (permissão de envio, domínio verificado) e remetente. Envia a confirmação da assinatura e o aviso de novo agendamento ao dono; sem a chave, a API avisa na subida e não envia |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Notificação no celular (Web Push). Gere o par uma vez com `npx web-push generate-vapid-keys` (em `apps/backend`); `VAPID_SUBJECT` é um contato `mailto:` ou `https://`. Não troque o par depois: os aparelhos já ativados param de receber. Sem as três, a API avisa na subida e o push fica desligado |

`apps/frontend/.env`: `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` (públicas; nada de segredo em `VITE_*`). O `VITE_API_URL` já é `/api` no build de produção.

No `.env` da raiz do projeto (seção 1.5): `NAVAL_PUBLIC_ORIGIN=https://<domínio>`. Ele vira o `CORS_ORIGIN` da API, que precisa ser **exatamente** a origem do navegador: sem isso toda gravação responde 403. A API não sobe em produção com `CORS_ORIGIN` vazio ou `*`.

Ao subir, a API escreve no log `[startup] cobrança incompleta: ...` se faltar alguma variável de cobrança. Sem elas, barbearias novas não conseguem assinar e ficam bloqueadas.

## 5. Subir

```bash
./naval prod
./naval status
curl -s https://<domínio>/api/health     # {"status":"ok"}
```

`./naval restart prod` recria os containers e relê os `.env`. Em um redeploy, a API termina as requisições em andamento antes de sair (SIGTERM).

Para publicar uma versão nova (no servidor, em `/opt/naval`):

```bash
git pull
./naval prod          # rebuild e troca os containers; espera os health checks
docker image prune -f # limpa as imagens antigas
```

Se a versão nova trouxer migrations, aplique-as no Supabase **antes ou junto** do `./naval prod` (seção 2).

## 6. Asaas de produção (humano)

1. Na conta de produção do Asaas: **Integrações → Webhooks → Adicionar**.
2. URL `https://<domínio>/api/webhooks/asaas`, o mesmo `ASAAS_WEBHOOK_TOKEN`, envio sequencial, fila de sincronização ativada, seu e-mail para alertas.
3. Eventos:
   - cobranças: `PAYMENT_CREATED`, `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_OVERDUE`;
   - devoluções: `PAYMENT_REFUNDED`, `PAYMENT_CHARGEBACK_REQUESTED`, `PAYMENT_CHARGEBACK_DISPUTE` (estorno feito no painel do Asaas ou contestação no cartão: o NAVAL tira o período que aquela cobrança pagou);
   - assinatura: `SUBSCRIPTION_CREATED`, `SUBSCRIPTION_DELETED`, `SUBSCRIPTION_INACTIVATED` (cartão cadastrado no Checkout é ligado à barbearia; assinatura apagada no painel do Asaas vira cancelada no NAVAL).

   Sem os eventos de devolução e de assinatura, um estorno ou chargeback feito fora do app não chega ao NAVAL, e a barbearia continua com o acesso do período estornado.
4. **Reembolso em 7 dias** (botão "Desistir e receber o reembolso"): a chave da API precisa poder estornar cobranças. Deixe **saldo** na conta do Asaas: o estorno integral de Pix logo após o recebimento é recusado quando o saldo não cobre as taxas, que o Asaas não devolve. Se o estorno falhar, o plano já fica cancelado e o barbeiro vê que a devolução está garantida. Confira em Asaas → Cobranças e estorne à mão se ele não tentar de novo. Cada reembolso feito fica em `billing_events` com id `naval-refund:<id do pagamento>`.

## 7. Teste de ponta a ponta

1. Criar conta e barbearia → cai na tela de assinatura (status `pending`).
2. Assinar com Pix e com cartão → o webhook chega e o painel libera.
3. Página pública `/book/<slug>`: agendar um horário.
4. Cancelar o plano em Configurações → Assinatura e reativar com cartão (o retorno passa por `/api/billing/return`).
5. Abrir `/admin/barbershops` com a conta admin.

## Suporte aos donos

O item **Suporte** do menu lateral abre o WhatsApp da equipe NAVAL com a mensagem já preenchida (barbearia, link e e-mail da conta). Para trocar o número, edite `SUPPORT_WHATSAPP_NUMBER` em `apps/frontend/src/utils/support.js` (só dígitos, com 55 e DDD) e publique o frontend de novo.

## O que já está protegido

- Limite de requisições por IP: agendamento público (10/min para criar, 120/min para consultar), webhook (120/min) e checkout (20/min). As respostas acima do limite são `429 RATE_LIMITED`.
- nginx: `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS, corpo de até 1 MB.
- Containers com usuário sem privilégios, sistema de arquivos só leitura e `no-new-privileges`. A API não fica exposta no host.

## Registros de acesso (Marco Civil, art. 15)

A API grava um registro por requisição (data e hora UTC, IP, porta de origem, método, rota sem query, status e conta) em arquivos diários `access-AAAA-MM-DD.jsonl` no volume `access-logs` (`/var/log/naval` no container). Arquivos com mais de 186 dias são apagados sozinhos, na subida e uma vez por dia.

- São sigilosos: só abra no servidor, quando houver ordem judicial ou incidente. Ex.: `docker compose -f compose.prod.yaml exec api sh -c 'grep "203.0.113.7" /var/log/naval/access-2026-12-03.jsonl'`.
- A porta de origem só chega certa se o Caddy enviar `X-Client-Port` (seção 1.3).
- Se o log da subida mostrar `ACCESS_LOG_DIR vazio`, os registros não estão sendo guardados.
- Inclua o volume no backup do servidor, se houver: os registros precisam sobreviver 6 meses.

## Pendências conhecidas (depois do primeiro deploy)

- `Content-Security-Policy` no nginx: precisa liberar o script inline de tema em `apps/frontend/index.html` (mover para arquivo ou usar hash) e o domínio do Supabase em `connect-src`.
- O limite de requisições fica na memória de cada instância da API. Com mais de uma instância, use um limite no proxy (ex.: `limit_req` do nginx) ou um armazenamento compartilhado.
- CI: rodar também `supabase/run_rls_tests.sh` e o build das imagens Docker.
- Backups: confira os backups automáticos do plano do Supabase.
