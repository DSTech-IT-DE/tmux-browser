#!/bin/sh
set -eu
umask 077

user=${BROWSER_USER:-operator}
ip=${BROWSER_BIND_IP:-127.0.0.1}
case "$user" in
    *[!A-Za-z0-9_-]*) printf '%s\n' 'Invalid BROWSER_USER.' >&2; exit 1 ;;
esac
case "$ip" in
    *[!0-9.]*) printf '%s\n' 'BROWSER_BIND_IP must be an IPv4 address.' >&2; exit 1 ;;
esac
mkdir -m 700 tls
docker run --rm --network none -e "TLS_IP=$ip" -e "BASIC_USER=$user" -v "$PWD/tls:/tls" --entrypoint /bin/sh tmux-browser-browser -eu -c '
    cd /tls
    openssl req -x509 -newkey rsa:3072 -noenc -sha256 -days 1825 -subj "/CN=tmux Browser CA" \
      -addext "basicConstraints=critical,CA:TRUE,pathlen:0" -addext "keyUsage=critical,keyCertSign,cRLSign" \
      -keyout ca.key -out ca.pem
    openssl req -new -newkey rsa:3072 -noenc -subj "/CN=$TLS_IP" -keyout server.key -out server.csr
    printf "%s\n" "subjectAltName=IP:$TLS_IP" "basicConstraints=critical,CA:FALSE" \
      "keyUsage=critical,digitalSignature,keyEncipherment" "extendedKeyUsage=serverAuth" > server.ext
    openssl x509 -req -in server.csr -CA ca.pem -CAkey ca.key -CAcreateserial \
      -days 397 -sha256 -extfile server.ext -out server.pem
    openssl rand -hex 24 > initial-password.cred
    hash=$(openssl passwd -6 -stdin < initial-password.cred)
    printf "%s:%s\n" "$BASIC_USER" "$hash" > users.cred
    chown root:www-data users.cred
    chmod 640 users.cred
    chmod 600 ca.key server.key initial-password.cred
' 2>/dev/null
