# config

`denylist.txt` lives here on your machine only (it is gitignored). One name per line.
CI and Vercel read the same list from the `DIST_DENYLIST` secret, comma-separated.
With no list, `dist guard check` stops with exit 2 instead of passing.
