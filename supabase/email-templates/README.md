# Modelos de e-mail do Supabase Auth

E-mails transacionais do NAVAL (cadastro, senha, troca de e-mail) com a identidade visual do app: faixa grafite `#1A1815`, marca dourada `#E0AC4E`, títulos serifados.

O HTML é feito para clientes de e-mail: layout em tabelas, estilos inline, botão "à prova de balas", largura máxima de 560 px e ajuste para celular via `@media`. Não usa imagens externas nem fontes da web; a marca "N" é texto.

## Onde colar

Supabase → projeto **NAVALDB** → **Authentication → Emails → Templates**. Em cada modelo, cole o assunto e o HTML inteiro do arquivo:

| Modelo no Supabase | Arquivo | Assunto |
|---|---|---|
| Confirm signup | `confirm-signup.html` | `Confirme seu cadastro no NAVAL` |
| Reset Password | `reset-password.html` | `Redefina sua senha do NAVAL` |
| Change Email Address | `change-email.html` | `Confirme seu novo e-mail no NAVAL` |

Variáveis usadas (preenchidas pelo Supabase): `{{ .ConfirmationURL }}`, `{{ .Email }}` e, na troca de e-mail, `{{ .NewEmail }}`. Não altere essas expressões.

## Requisitos para o link funcionar
- **Authentication → URL Configuration:**
  - Site URL `https://appnaval.com`;
  - em **Redirect URLs**, `https://appnaval.com/redefinir-senha` e `http://localhost:5173/redefinir-senha`.
- **SMTP próprio** (Resend, remetente `nao-responda@appnaval.com`), para os e-mails não pararem no limite do serviço padrão.

## Testar
Depois de salvar, use **Esqueci minha senha** em `/login` com uma conta sua e confira o e-mail no Gmail, no celular e na caixa de spam.
