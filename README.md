# FB Cycling — painel do atleta

Versão web do painel do Felipe Baldonete / FB Cycling: financeiro PF e PJ, patrocinadores (com contrato e proposta em PDF), calendário de provas, treinos e relatório semanal. Funciona no computador e no celular, e pode ser instalada na tela inicial.

- **Front-end:** HTML + JS puro (`public/`), gráficos com Chart.js.
- **API:** Node + Express (`server/app.js`), rodando como função serverless na **Vercel** (`api/index.js`).
- **Banco:** PostgreSQL no **Neon** (`db/schema.sql`). Contratos e propostas ficam no próprio banco (até 3 MB cada).
- **Login:** e-mail e senha. Os usuários são criados por linha de comando (não há cadastro aberto).

## Rodar no computador

```powershell
npm install
npm run user:create -- seu@email.com "Seu Nome" "uma-senha-forte"
npm run dev
```

Abra http://localhost:3000. Sem `DATABASE_URL`, os dados ficam num Postgres local na pasta `.pglite` (só para testes).

## Colocar no ar (Neon + Vercel)

### 1. Banco no Neon
1. Crie uma conta em https://neon.tech e um projeto (região **São Paulo / `sa-east-1`** se disponível, senão `us-east-1`).
2. Em **Connect**, copie a *connection string* (a versão **pooled**).
3. Crie o arquivo `.env` a partir do `.env.example` e preencha:
   - `DATABASE_URL` = a string do Neon
   - `SESSION_SECRET` = gere com `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
4. Crie as tabelas e os usuários no Neon:
   ```powershell
   npm run db:migrate
   npm run user:create -- felipe@email.com "Felipe" "senha-forte-do-felipe"
   npm run user:create -- vaner@email.com "Vaner" "senha-forte-do-vaner"
   ```

### 2. App na Vercel
1. Suba esta pasta para um repositório no GitHub (o `.gitignore` já deixa `.env` de fora).
2. Em https://vercel.com → **Add New → Project** → importe o repositório (Framework: *Other*, sem build).
3. Em **Settings → Environment Variables**, cadastre `DATABASE_URL` e `SESSION_SECRET` (os mesmos do `.env`).
4. Deploy. O site fica em `https://<nome>.vercel.app`.

> Por que Vercel + Neon: as duas camadas “dormem” sem custo quando ninguém usa, mas acordam em menos de um segundo, bem diferente dos ~30–60 s do plano grátis do Render.

## Trazer os dados do HTML antigo

Os dados do arquivo antigo ficavam só no navegador de quem usava. Para migrar:
1. Abra o HTML antigo **no mesmo navegador** em que ele era usado.
2. F12 → **Console** → `copy(localStorage.getItem('atleta_v1'))` → Enter.
3. No app novo, clique em **Importar dados do HTML antigo** (rodapé), cole e importe.

Importe só uma vez: repetir duplica os registros.

## Gerenciar usuários

- Trocar senha: rode `npm run user:create` de novo com o mesmo e-mail.
- Remover: no SQL Editor do Neon, `DELETE FROM usuarios WHERE email = '...';`

## Estrutura

```
api/index.js        função da Vercel (encaminha /api/* para o Express)
server/app.js       rotas da API
server/auth.js      senha (scrypt) e cookie de sessão assinado
server/db.js        conexão Neon (ou PGlite local)
db/schema.sql       tabelas
scripts/            migrate e create-user
public/             front-end (index.html, app.js, styles.css, ícones)
dev.js              servidor local
```
