# cloudflared - terminal SSH dans le navigateur

Ouvre un terminal du serveur depuis une page web, sur un poste sans clé SSH. Cloudflare Access vérifie
l'identité, `cloudflared` relie le serveur à Cloudflare (liaison sortante, aucun port ouvert), et `sshd`
accepte un certificat de courte durée signé par Cloudflare. Ce n'est pas un accès de secours : si Docker,
SSH ou Cloudflare tombe, il reste la clé du PC et la console KVM
([`acces-secours-ssh.md`](../../docs/exploitation/acces-secours-ssh.md)).

Stack **indépendante**, déployée à la main depuis `~/apps/InSeconds/deploy/cloudflared`, jamais par la CI.

## Mise en place

Garder une session SSH ouverte jusqu'à la fin des vérifications.

1. **Compte du serveur** : son nom doit être le début de l'adresse email du compte Cloudflare (la partie
   avant `@`), c'est le nom que Cloudflare inscrit dans le certificat. Il n'a ni mot de passe ni clé SSH.

   ```bash
   sudo useradd --create-home --shell /bin/bash --badname <compte>   # --badname : le nom peut contenir un point
   echo '<compte> ALL=(ALL) NOPASSWD: ALL' | sudo tee /etc/sudoers.d/terminal-web > /dev/null
   sudo chmod 440 /etc/sudoers.d/terminal-web && sudo visudo -c
   ```

   L'ajouter aussi à la ligne `AllowUsers` de `/etc/ssh/sshd_config.d/10-hardening.conf`, à côté de `debian`.

2. **Accès Cloudflare, avant le tunnel** (sinon l'adresse répondrait un temps sans contrôle) : Zero Trust >
   Access controls > Applications, application « self-hosted » sur le sous-domaine choisi.
   - Une seule règle « Allow », pour l'adresse email du compte.
   - Une seule méthode de connexion : « Cloudflare ». Le code par email reste décoché.
   - Session courte, et rendu dans le navigateur en « SSH ».
   - Second code propre à Cloudflare (« independent MFA ») si l'offre le permet.
3. **Certificat** : Access controls > Service credentials > SSH, générer le certificat de l'application et
   copier sa clé **publique** dans `/etc/ssh/cloudflare-access-ca.pub` (droits 644). Cloudflare classe ce
   mécanisme comme ancien ; son remplaçant demande un logiciel sur le poste, ce qu'on veut éviter ici.
4. **SSH** : copier `sshd-cloudflare-access.conf`, puis vérifier avant de recharger.

   ```bash
   sudo install -m 644 sshd-cloudflare-access.conf /etc/ssh/sshd_config.d/20-cloudflare-access.conf
   sudo sed -i 's/<compte>/LE_COMPTE/' /etc/ssh/sshd_config.d/20-cloudflare-access.conf
   sudo sshd -t && sudo systemctl reload ssh
   sudo sshd -T -C user=LE_COMPTE,host=x,addr=127.0.0.1 | grep -i trustedusercakeys   # le fichier de la clé
   sudo sshd -T -C user=debian,host=x,addr=127.0.0.1 | grep -i trustedusercakeys      # none
   ```

5. **Tunnel** : Networking > Tunnels, créer le tunnel, puis une route « Published application » du même
   sous-domaine vers `SSH`, `localhost:22`, avec la validation du jeton Access par le tunnel (« Protect with
   Access ») si la route la propose. Mettre son jeton dans `.env`, puis démarrer.

   ```bash
   cp .env.example .env && chmod 600 .env   # puis éditer TUNNEL_TOKEN
   docker compose up -d
   docker logs cloudflared 2>&1 | grep -c 'Registered tunnel connection'   # 4
   ```

Vérifier : la page demande la connexion Cloudflare en navigation privée, le terminal s'ouvre, `sudo -n true`
passe, et `ssh vpsovh` depuis le PC marche toujours.

## Usage

Sur un poste qui n'est pas à soi : fenêtre de navigation privée, fermée à la fin, et aucun secret affiché.
Cloudflare ne coupe pas un terminal déjà ouvert quand la session Access expire.

## Mise à jour et retrait

Depuis `ssh vpsovh`, jamais depuis le terminal web : arrêter le conteneur coupe la session en cours.

**Ne jamais supprimer l'application Access avant le tunnel** : l'adresse mènerait alors à `sshd` sans
contrôle de Cloudflare, et hors de portée de fail2ban (ces connexions viennent de `localhost`).

- **Mettre à jour** : Dependabot propose chaque mois la nouvelle version de l'image. Une fois la PR en prod
  (`main`), lancer `docker compose up -d` dans ce dossier sur le serveur.
- **Couper tout de suite** : `docker compose down` ; sans accès au serveur, supprimer le tunnel dans Cloudflare.
- **Retirer**, dans cet ordre :
  1. `docker compose down`, puis supprimer dans Cloudflare le tunnel, et ensuite l'application ;
  2. effacer `/etc/ssh/sshd_config.d/20-cloudflare-access.conf` et `/etc/ssh/cloudflare-access-ca.pub`,
     puis `sudo sshd -t && sudo systemctl reload ssh` ;
  3. retirer le compte de `AllowUsers`, puis `sudo rm /etc/sudoers.d/terminal-web && sudo userdel --remove <compte>`.
