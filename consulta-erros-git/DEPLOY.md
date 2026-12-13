# Publicar na internet (plataforma com disco permanente)

O servidor grava o banco de busca e os PDFs em disco, então precisa de uma hospedagem com **disco permanente**
(volume). Por isso a Vercel não serve para esta versão: as funções dela não guardam arquivos.
A recomendação é a **Fly.io**, na região de São Paulo (`gru`). Já vem pronto: `Dockerfile` e `fly.toml`.

> O Dockerfile e o fly.toml não foram testados numa publicação real. Se algum passo falhar, a mensagem de erro
> da Fly costuma dizer o que ajustar. Confira também os preços atuais no site deles antes de criar o serviço.

## Opção A: Fly.io (recomendada)

1. Instale o `flyctl` (https://fly.io/docs/flyctl/install/) e entre: `fly auth login`.
2. Na pasta do projeto, edite o `fly.toml` e troque o nome em `app = "..."` por um nome só seu.
3. Crie o app sem publicar ainda, aproveitando o `fly.toml` que já existe:
   ```
   fly launch --no-deploy --copy-config
   ```
4. Crie o disco permanente (5 GB; aumente se precisar):
   ```
   fly volumes create dados --region gru --size 5
   ```
5. Defina o login (a senha fica guardada como segredo, não no código):
   ```
   fly secrets set USUARIO=Equipe SENHA_EQUIPE='a-senha-da-equipe'
   ```
6. Publique:
   ```
   fly deploy
   ```
7. Acesse `https://NOME-DO-APP.fly.dev`. Para usar um domínio seu: `fly certs add consulta.seudominio.com.br` e
   aponte o DNS como a Fly indicar.

Mantenha **uma única máquina** (o banco é um arquivo no disco): `fly scale count 1`.
A memória está em 1 GB porque a leitura de PDFs grandes consome RAM; com 256 MB pode travar.

## Opção B: Railway (ou outra plataforma com Docker)
1. Crie um projeto a partir do repositório (ou `railway up`). Ele usa o `Dockerfile`.
2. Adicione um **Volume** montado em `/data`.
3. Em Variables: `USUARIO`, `SENHA_EQUIPE` e `TRUST_PROXY` (comece com 1; veja a nota abaixo).
4. Gere o domínio público nas configurações do serviço.

## Opção C: VPS própria
Siga o `README.md` (Node + Caddy + systemd).

## Nota sobre o bloqueio de tentativas
O bloqueio de senha usa o IP do visitante. `TRUST_PROXY` diz quantos servidores intermediários existem na frente
do app (Fly.io: 1). Se o bloqueio ficar valendo para todo mundo ao mesmo tempo, o número está pequeno demais
para a plataforma: aumente para 2.

## Depois de publicar
1. Abra o endereço, entre com o usuário e a senha.
2. Envie a base padrão (zip) e os boletins (**Enviar pasta**). Arquivos repetidos são ignorados.
3. Clique em **Gerar agora** em Backup e depois em **Baixar**: guarde essa cópia no seu computador. O backup
   automático fica no mesmo disco do servidor, então a sua cópia é a proteção real.
4. Para trocar a senha: `fly secrets set SENHA_EQUIPE='nova'` (reinicia sozinho).
