# Consulta do sistema (servidor compartilhado)

> Para publicar com Fly.io, Railway ou outra plataforma com Docker, veja o **DEPLOY.md**. Este README descreve a instalação em uma VPS.

Servidor Node.js para a equipe consultar boletins (PDF), arquivos .txt e a base padrão do sistema.
Um único login para a equipe, busca por palavra, leitura com as imagens dos boletins, lixeira e backup diário.

## O que ele faz
- **Login único** (usuário e senha no arquivo `.env`). 5 senhas erradas seguidas bloqueiam aquele IP por 15 minutos.
- **Envio** de PDFs e .txt pela página (arquivos ou pasta). Arquivos repetidos são reconhecidos e ignorados.
- **Busca** por palavra, sem diferenciar acentos nem maiúsculas. "rol" também acha "rols". Palavras comuns ("de", "o") são ignoradas.
- **Leitura**: página do boletim como imagem, com botão para ver só o texto.
- **Lixeira**: excluir manda para a lixeira; dá para restaurar ou apagar de vez.
- **Base padrão**: envie o .zip; ela é lida no navegador e só os arquivos de configuração (alguns KB) vão para o servidor.
- **Zip de cliente**: continua só na memória do navegador e nunca vai para o servidor. Dá para comparar com a base padrão.
- **Backup**: todo dia às 03:00 (fuso do servidor) é gerado UM arquivo (banco + PDFs) que substitui o anterior. A página tem os botões **Gerar agora** e **Baixar**.

## Instalação (Ubuntu 22.04/24.04, com um domínio apontando para o servidor)

1. Instale o Node.js 22 e o Caddy:
   ```
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
   sudo apt install -y nodejs unzip caddy
   ```
2. Copie o projeto para `/opt/consulta` e instale as dependências:
   ```
   sudo adduser --system --group consulta
   sudo unzip consulta-servidor.zip -d /opt && sudo mv /opt/consulta-servidor /opt/consulta
   cd /opt/consulta && sudo npm ci --omit=dev
   sudo chown -R consulta:consulta /opt/consulta
   ```
3. Crie o `.env` (copie de `.env.example`) e preencha `USUARIO` e `SENHA_EQUIPE`:
   ```
   sudo -u consulta cp .env.example .env && sudo -u consulta nano .env
   sudo chmod 600 /opt/consulta/.env
   ```
4. Ligue o serviço:
   ```
   sudo cp consulta.service /etc/systemd/system/
   sudo systemctl daemon-reload && sudo systemctl enable --now consulta
   ```
5. HTTPS com o Caddy: copie `Caddyfile.example` para `/etc/caddy/Caddyfile`, troque o domínio e rode `sudo systemctl reload caddy`.
6. Libere só as portas 80 e 443: `sudo ufw allow 80,443/tcp && sudo ufw allow OpenSSH && sudo ufw enable`.

Se o `npm ci` reclamar de compilação (node-gyp), instale `sudo apt install -y build-essential python3` e rode de novo. O projeto já traz um `.npmrc` que pula a compilação, porque o banco de dados usado (better-sqlite3) vem com o binário pronto.

Acesse `https://seu-dominio`. A porta 3000 fica só dentro do servidor (o Caddy faz a ponte).

## Importar os boletins que você já tem
- **Pela página:** botão **Enviar pasta** (aponte a pasta dos boletins). Funciona, mas depende da sua internet.
- **No servidor (mais rápido):** envie a pasta por `scp -r pasta usuario@servidor:/tmp/boletins` e rode
  `cd /opt/consulta && sudo -u consulta node importar-pasta.js /tmp/boletins`.
  Pode rodar de novo quando quiser: o que já existe é ignorado.

## Backup e restauração
- O arquivo fica em `dados/backup/backup.zip` e é substituído a cada dia. Baixe pela página quando quiser ter uma cópia no seu computador.
- Como o backup novo substitui o anterior e fica no mesmo servidor, **a cópia que você baixa é a sua proteção contra perda do servidor ou de um erro que se repita no backup do dia seguinte.**
- Para restaurar: pare o serviço, descompacte o `backup.zip` dentro de `dados/` (fica `dados/consulta.db` e `dados/pdfs/`), ajuste o dono (`chown -R consulta:consulta dados`) e ligue o serviço.

## Observações
- Troca de senha: edite `SENHA_EQUIPE` no `.env` e rode `sudo systemctl restart consulta`.
- A senha curta funciona com o bloqueio de tentativas, mas é a parte mais fraca do sistema. Senhas mais longas protegem melhor.
- PDFs escaneados (só imagem) são aceitos e podem ser vistos, mas não aparecem na busca por texto. O envio avisa quantos vieram sem texto.
- Teste local sem HTTPS: coloque `EXIGIR_HTTPS=0` no `.env` e acesse `http://127.0.0.1:3000`.
