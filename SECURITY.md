# Security

BlueDraft opens files you choose: drawings (`.bdraft`), ChemDraw files and other chemical files. A file from someone
else is data only — it cannot run code: files are read by BlueDraft's own readers (ChemDraw XML by a small XML reader
of its own, no `eval`), and names, labels and text are always shown as text, never as HTML. The plugins are BlueDraft's own; plugin code cannot be loaded from
files. The desktop app reads and writes only files you opened or saved in the session,
opens web links in your browser, and installs updates only when their signature matches BlueDraft's key. BlueDraft
uses the network only to check for updates when you ask (or tick the box) and to look up PubChem when you allow it.

Please report a security problem privately through GitHub's "Report a vulnerability" (Security tab of the repository)
rather than in a public issue.
