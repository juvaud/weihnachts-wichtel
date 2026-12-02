#!/bin/sh
# Volumes and bind mounts are often created by Docker as root. Make the data directory
# writable for the app, then drop privileges and run as the unprivileged `node` user.
set -e
if [ "$(id -u)" = 0 ]; then
	mkdir -p /data
	chown -R node:node /data
	exec setpriv --reuid=node --regid=node --init-groups "$@"
fi
exec "$@"
