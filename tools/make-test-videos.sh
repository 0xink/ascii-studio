#!/usr/bin/env bash
# Generates deterministic synthetic test clips (no downloads) into test-videos/.
# Each one targets a feature: dithering/banding, edges, detail, colour, hard pixels, seamless loops.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p test-videos
OUT=test-videos
ENC=(-c:v libx264 -pix_fmt yuv420p -crf 18 -preset medium -movflags +faststart -an)
mk() { local name=$1; shift; [[ -f "$OUT/$name" && -z "${FORCE:-}" ]] && { echo "skip $name (exists; FORCE=1 to rebuild)"; return; }
       echo "→ $name"; ffmpeg -hide_banner -loglevel error -y "$@" "${ENC[@]}" "$OUT/$name"; }

# smooth greyscale gradients, slowly rotating → banding vs dithering
mk gradient.mp4 -f lavfi -i "gradients=s=1280x720:r=30:n=2:c0=black:c1=white:x0=0:y0=0:x1=1280:y1=720:speed=0.004:d=6,format=gray"
# radial colour gradient → duotone / palette / gradient maps
mk gradient-color.mp4 -f lavfi -i "gradients=s=1280x720:r=30:n=5:type=radial:speed=0.01:d=6"
# moving shapes, text and sweeps → edge/directional chars and shape matching
mk testsrc2.mp4 -f lavfi -i "testsrc2=s=1280x720:r=30:d=6"
# zooming fractal → fine detail, glow, palettes
mk mandelbrot.mp4 -f lavfi -i "mandelbrot=s=1280x720:r=30:start_scale=3:end_scale=0.02:end_pts=300" -t 8
# colour accuracy
mk rgbtest.mp4 -f lavfi -i "rgbtestsrc=s=1280x720:r=30:d=3"
mk smptehdbars.mp4 -f lavfi -i "smptehdbars=s=1280x720:r=30:d=3"
# game of life, upscaled with hard edges → mosaic / blocks / half-block
mk life.mp4 -f lavfi -i "life=s=320x180:r=15:mold=12:ratio=0.12:life_color=#33ff88:death_color=#ff3366:mold_color=#1a0b33,scale=1280:720:flags=neighbor" -t 8
# 1D cellular automaton scrolling → crisp diagonal structure
mk cellauto.mp4 -f lavfi -i "cellauto=s=320x180:r=30:rule=110:scroll=1:start_full=0,scale=1280:720:flags=neighbor" -t 6
# perfectly periodic plasma (4 s) → seamless-loop export test
mk plasma-loop.mp4 -f lavfi -i "nullsrc=s=640x360:r=30:d=4,geq=r='128+60*sin(X/31+2*PI*T/4)+60*sin(hypot(X-320,Y-180)/19-2*PI*T/2)':g='128+60*sin(Y/23-2*PI*T/4)+60*sin((X+Y)/41+2*PI*T/4)':b='128+90*sin(hypot(X-160,Y-90)/27+2*PI*T/4)'"

ls -lh "$OUT"
