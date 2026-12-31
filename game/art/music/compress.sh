#!/bin/sh
# Makes the soundtrack the game plays from the downloaded files: AAC at 96 kbit/s, all equally loud (-14 LUFS).
# Usage: put the files named below in originals/ (not in git; where they come from: public/music/metadata.json), then
#   sh game/art/music/compress.sh
set -eu
cd "$(dirname "$0")"
out=../../public/music

track() { # original, name in the game
  loud=$(ffmpeg -hide_banner -nostats -i "originals/$1" -map 0:a -af ebur128 -f null - 2>&1 | awk '$1 == "I:" { l = $2 } END { print l }')
  ffmpeg -hide_banner -loglevel error -y -i "originals/$1" -map 0:a -af "volume=$(awk "BEGIN { print -14 - ($loud) }")dB" \
    -c:a aac -b:a 96k -movflags +faststart "$out/$2.m4a"
}

track "Anders - Into World Unknown.mp3" into-world-unknown
track "Anders - Sixth Mass Extinction.mp3" sixth-mass-extinction
track "Anders - Path of Stars.mp3" path-of-stars
