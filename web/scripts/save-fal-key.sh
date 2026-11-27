#!/bin/sh
# Saves a fal.ai API key to a private file that scripts/make-sounds.mjs reads.
# The key is typed or pasted at a hidden prompt, so it never appears on screen
# or in shell history. Written for plain sh so it runs the same under any shell.
#
# Usage: sh scripts/save-fal-key.sh

printf 'Paste your fal key here and press Return (nothing will show as you paste): '
stty -echo
IFS= read -r key
stty echo
printf '\n'

if [ -z "$key" ]; then
  echo "No key entered. Nothing was saved."
  exit 1
fi

mkdir -p "$HOME/.config/haikai"
printf 'FAL_KEY=%s\n' "$key" > "$HOME/.config/haikai/fal.env"
chmod 600 "$HOME/.config/haikai/fal.env"
echo "Saved. Tell Claude the key is saved."
