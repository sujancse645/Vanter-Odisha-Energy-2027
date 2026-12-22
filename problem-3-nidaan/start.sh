#!/bin/sh
cd "$(dirname "$0")/server" && { [ -d node_modules ] || npm install; } && npm start
