ELIZA 0.1.0
Serve this directory over HTTPS or localhost (not file://).
From this directory: python3 -m http.server 3001
Then open http://localhost:3001/
The first visit may reload once to install the isolated offline shell.
Only /app/nlp/eliza is launched. There is no general REPL or personal home/session UI.
/home and /tmp are temporary; /app is read-only to the VM. Reload/restart loses conversation data.
No app network, persistent storage, native bridge or audible backend is supplied in this initial host.
Source files and data are shipped, not encrypted. See notices.html; review distribution rights.
Rebuild to a new output directory; existing output is never deleted or overwritten.
